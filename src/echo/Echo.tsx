import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import type { Session } from '@supabase/supabase-js';
import { PlannerProvider, usePlanner } from '../lib/planner';
import { awakeWindow } from '../lib/schedule';
import { cloudStore, localStore, supabase } from '../lib/store';
import { refreshSky } from '../lib/weather';
import { snooze, stopRinging, useClockwork } from './clockwork';
import { device, onEcho } from './device';
import { ClockFace } from './faces';
import { useSettings } from './settings';
import { finishLinking } from './spotify';
import { useAssistant, type Phase } from './useAssistant';
import { View } from './visuals';

function SignIn() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [problem, setProblem] = useState('');
  const [busy, setBusy] = useState(false);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    const { error } = await supabase!.auth.signInWithPassword({ email, password });
    setBusy(false);
    if (error) setProblem(error.code === 'invalid_credentials' ? 'That email and password don’t match.' : `Sign-in failed: ${error.message}`);
  };
  return (
    <form className="sign-in" onSubmit={submit}>
      <h1>Sign in to Life Planner</h1>
      <label>Email<input type="email" required autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} /></label>
      <label>Password<input type="password" required autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} /></label>
      {problem && <p role="alert">{problem}</p>}
      <button type="submit" disabled={busy}>Sign in</button>
    </form>
  );
}

export function Echo() {
  const { colour } = useSettings();
  const [session, setSession] = useState<Session | null | undefined>(supabase ? undefined : null);
  useEffect(() => {
    if (!supabase) return;
    const { data } = supabase.auth.onAuthStateChange((_event, next) => setSession(next));
    return () => data.subscription.unsubscribe();
  }, []);
  useEffect(() => { void finishLinking(); }, []);
  const userId = session?.user.id;
  const store = useMemo(() => (supabase && userId ? cloudStore(supabase) : localStore), [userId]);
  return (
    <div className="screen" data-colour={colour}>
      {session === undefined ? null : supabase && !userId ? <SignIn /> : (
        <PlannerProvider key={userId ?? 'local'} store={store} userId={userId ?? 'local'} loading={<ClockAlone />}>
          <Display account={session?.user.email ?? null} />
        </PlannerProvider>
      )}
    </div>
  );
}

/** Before the plan has loaded, or while there's no internet, it is still a clock. */
function ClockAlone() {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => { const t = setInterval(() => setNow(new Date()), 1000); return () => clearInterval(t); }, []);
  return <div className="face plain"><time className="huge">{now.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}</time></div>;
}

/** Light that rises from the bottom edge while Clawd listens, and moves with your voice. */
function Glow({ phase, level }: { phase: Phase; level: { current: number } }) {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (phase !== 'listening') return;
    let frame = 0;
    let shown = 0;
    const draw = () => {
      // Quick to rise and slow to fall, like a flame.
      const to = level.current;
      shown += (to - shown) * (to > shown ? 0.4 : 0.08);
      box.current?.style.setProperty('--loud', shown.toFixed(3));
      frame = requestAnimationFrame(draw);
    };
    draw();
    return () => { cancelAnimationFrame(frame); box.current?.style.setProperty('--loud', '0'); };
  }, [phase, level]);
  return <div className={`glow ${phase}`} ref={box} aria-hidden="true"><i /><i /><i /></div>;
}

function Ringing() {
  const { ringing } = useClockwork();
  if (!ringing) return null;
  return (
    <div className="ringing" role="alertdialog" aria-label={ringing.kind === 'alarm' ? 'Alarm' : 'Timer finished'}>
      <time>{new Date().toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}</time>
      <p>{ringing.label || (ringing.kind === 'alarm' ? 'Time to get up' : 'Your timer has finished')}</p>
      <div className="buttons"><button type="button" className="main" onClick={stopRinging}>Stop</button>{ringing.kind === 'alarm' && <button type="button" onClick={() => snooze()}>Snooze 9 minutes</button>}</div>
    </div>
  );
}

const TRY = ['What have I got on today?', 'Set a timer for 10 minutes', 'Show me a picture of a giraffe', 'What’s the weather like?', 'What can you see?'];

function Display({ account }: { account: string | null }) {
  const { minutes, today, profile } = usePlanner();
  const { face, dimAtNight } = useSettings();
  const assistant = useAssistant(supabase);
  const { phase, heard, reply, visual, approval, muted, volume, browser, level } = assistant;
  useEffect(() => { void refreshSky(); }, [minutes]);

  const awake = awakeWindow(profile, today);
  const quietHours = dimAtNight && (minutes < awake.start || minutes >= awake.end);
  const resting = phase === 'idle' && !visual && !approval;
  const dim = quietHours && resting;
  useEffect(() => { if (onEcho) void device.brightness(dim ? 1 : 80); }, [dim]);

  const [loud, setLoud] = useState(false);
  useEffect(() => {
    if (!volume.shown) return;
    setLoud(true);
    const t = setTimeout(() => setLoud(false), 1600);
    return () => clearTimeout(t);
  }, [volume]);

  const [menu, setMenu] = useState(false);
  const [typing, setTyping] = useState('');
  const pick = (what: () => void) => () => { setMenu(false); what(); };
  const words = phase === 'listening' ? (heard ? '' : 'Listening') : phase === 'thinking' ? heard : reply || heard;
  const quietView = visual?.kind === 'settings';

  // With the browser open the page behind stays put, and only the glow and the words are seen over it.
  return (
    <div className={`display${dim ? ' dim' : ''}${browser ? ' over-browser' : ''}${words && !quietView ? ' talking' : ''}${visual?.kind === 'pictures' || visual?.kind === 'camera' ? ' on-picture' : ''}`}>
      <button type="button" className="face-button" aria-label="Open the menu" onClick={() => (visual || reply ? assistant.goHome() : setMenu(true))} tabIndex={visual ? -1 : 0}>
        <ClockFace face={face} />
      </button>
      {visual && <div className="stage"><View visual={visual} assistant={assistant} account={account} /><button type="button" className="close" data-own aria-label="Back to the clock" onClick={assistant.goHome}><svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18" /></svg></button></div>}
      {words && !quietView && phase !== 'listening' && <div className={`shade${visual || approval ? '' : ' alone'}`} />}
      <Glow phase={phase} level={level} />
      {words && !quietView && <p className={`words${phase === 'thinking' ? ' yours' : ''}${visual || approval ? '' : ' alone'}${words.length > 160 ? ' long' : ''}`} role="status">{words}</p>}
      {approval && (
        <div className="approval" role="dialog" aria-label="Shall I make these changes?">
          <ul>{approval.labels.map((l) => <li key={l}>{l}</li>)}</ul>
          <div className="buttons"><button type="button" className="main" onClick={() => approval.answer(true)}>Yes, do it</button><button type="button" onClick={() => approval.answer(false)}>No</button></div>
        </div>
      )}
      {menu && (
        <div className="menu" onClick={(e) => { if (e.target === e.currentTarget) setMenu(false); }}>
          <div className="buttons">
            <button type="button" className="main" onClick={pick(assistant.talk)}>Talk</button>
            <button type="button" onClick={pick(() => assistant.show({ kind: 'day', date: today }))}>Today</button>
            <button type="button" onClick={pick(() => assistant.show({ kind: 'tasks' }))}>To do</button>
            <button type="button" onClick={pick(() => assistant.show({ kind: 'timers' }))}>Alarms</button>
            <button type="button" onClick={pick(() => assistant.show({ kind: 'music' }))}>Music</button>
            <button type="button" onClick={pick(() => assistant.show({ kind: 'web' }))}>Browser</button>
            <button type="button" onClick={pick(() => assistant.show({ kind: 'weather' }))}>Weather</button>
            <button type="button" onClick={pick(() => assistant.show({ kind: 'settings' }))}>Settings</button>
          </div>
          <form className="type" onSubmit={(e) => { e.preventDefault(); if (typing.trim()) { setMenu(false); assistant.ask(typing.trim()); setTyping(''); } }}>
            <input value={typing} onChange={(e) => setTyping(e.target.value)} placeholder="Type instead of talking" aria-label="Type instead of talking" /><button type="submit">Ask</button>
          </form>
          <p>Or say “Hey Clawd”, then something like “{TRY[Math.floor(minutes / 5) % TRY.length]}”</p>
        </div>
      )}
      {muted && <p className="muted" role="status"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 5a3 3 0 0 1 6 0v6a3 3 0 0 1-6 0zM5.500 11a6.500 6.500 0 0 0 13 0M12 17.500V21M4 3l16 18" /></svg>Microphones are off</p>}
      {loud && <div className="loudness" role="status" aria-label={`Volume ${volume.level}`}><i style={{ transform: `scaleY(${volume.level / 100})` }} /></div>}
      <Ringing />
    </div>
  );
}
