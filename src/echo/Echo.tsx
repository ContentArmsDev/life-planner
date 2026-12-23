import { useEffect, useMemo, useState, type CSSProperties, type FormEvent } from 'react';
import type { Session } from '@supabase/supabase-js';
import { PlannerProvider, usePlanner } from '../lib/planner';
import { awakeWindow } from '../lib/schedule';
import { cloudStore, localStore, supabase } from '../lib/store';
import { refreshSky } from '../lib/weather';
import { snooze, stopRinging, useClockwork } from './clockwork';
import { device, onEcho } from './device';
import { ClockFace, useNow } from './faces';
import { Clawd } from '../ui/Clawd';
import { Glow } from './Glow';
import { Menu } from './Menu';
import { Spoken, useLeaving } from './motion';
import { colourAt, useSettings } from './settings';
import { finishLinking } from './spotify';
import { useAssistant } from './useAssistant';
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
      <div className="friend"><Clawd mood="login" /></div>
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
  const [hour, setHour] = useState(() => new Date().getHours());
  useEffect(() => { const t = setInterval(() => setHour(new Date().getHours()), 30_000); return () => clearInterval(t); }, []);
  const looks = colour === 'auto' ? colourAt(hour) : colour;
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
    <div className="screen" data-colour={looks}>
      <Room key={looks} />
      {session === undefined ? null : supabase && !userId ? <SignIn /> : (
        <PlannerProvider key={userId ?? 'local'} store={store} userId={userId ?? 'local'} loading={<ClockAlone />}>
          <Display account={session?.user.email ?? null} />
        </PlannerProvider>
      )}
    </div>
  );
}

/** The light in the room. Its source crosses the screen as the day goes by, and nothing is redrawn in between. */
function Room() {
  const now = useNow(60_000);
  const day = (now.getHours() * 60 + now.getMinutes()) / 1440;
  return <div className="room lit" style={{ '--x': `${Math.round(5 + day * 90)}%`, '--y': `${Math.round(Math.abs(day - 0.5) * 90 - 10)}%` } as CSSProperties} aria-hidden="true" />;
}

/** Before the plan has loaded, or while there's no internet, it is still a clock. */
function ClockAlone() {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => { const t = setInterval(() => setNow(new Date()), 1000); return () => clearInterval(t); }, []);
  return <div className="face plain"><time className="huge">{now.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}</time></div>;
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

function Display({ account }: { account: string | null }) {
  const { minutes, today, profile } = usePlanner();
  const { face, dimAtNight } = useSettings();
  const assistant = useAssistant(supabase);
  const { phase, heard, reply, outcome, visual, approval, muted, volume, browser, level } = assistant;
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
  const words = menu && phase === 'idle' ? '' : phase === 'listening' ? (heard ? '' : 'Listening') : phase === 'thinking' ? heard : reply || heard;
  const quietView = visual?.kind === 'settings';
  const stage = useLeaving(visual, 220);
  const tiles = useLeaving(menu || null, 200);
  const alone = words && !quietView && !visual && !approval && phase !== 'listening';
  // On its own clock face, Clawd stays while you talk and the words go above it.
  const beside = face === 'clawd' && alone && words.length <= 320;
  const mood = phase === 'listening' ? 'voice-input' : phase === 'thinking' ? 'thinking' : words ? (outcome === 'failed' ? 'offline' : outcome === 'made' ? 'done' : reply.endsWith('?') ? 'ask' : 'idle-look') : null;

  // With the browser open the page behind stays put, and only the glow and the words are seen over it.
  return (
    <div className={`display${dim ? ' dim' : ''}${browser ? ' over-browser' : ''}${words && !quietView ? ' talking' : ''}${visual || menu || approval || (alone && !beside) ? ' away' : beside ? ' beside' : ''}${approval ? ' asking' : ''}${phase === 'listening' ? ' hearing' : ''}${visual?.kind === 'pictures' || visual?.kind === 'camera' ? ' on-picture' : ''}`}>
      {/* The clock lies over its button and lets taps through, so that Clawd can be tapped by itself. */}
      <button type="button" className="face-button" aria-label={visual || words ? 'Back to the clock' : 'Open the menu'} onClick={() => (visual || reply ? assistant.goHome() : setMenu(true))} tabIndex={visual ? -1 : 0} />
      <div className={`clock on-${face}`}><ClockFace face={face} live mood={mood} /></div>
      {stage.shown && <div className={`stage${stage.leaving ? ' leaving' : ''}`} key={stage.shown.kind}><View visual={stage.shown} assistant={assistant} account={account} /><button type="button" className="close" data-own aria-label="Back to the clock" onClick={assistant.goHome}><svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18" /></svg></button></div>}
      <Glow phase={phase} level={level} />
      {words && !quietView && <p className={`words${phase === 'thinking' ? ' yours' : ''}${visual || approval ? '' : ' alone'}${words.length > 160 ? ' long' : ''}`} role="status" key={words}><span><Spoken>{words}</Spoken></span></p>}
      {approval && (
        <div className="approval" role="dialog" aria-label="Shall I make these changes?">
          <ul>{approval.labels.map((l) => <li key={l}>{l}</li>)}</ul>
          <div className="buttons"><button type="button" className="main" onClick={() => approval.answer(true)}>Yes, do it</button><button type="button" onClick={() => approval.answer(false)}>No</button></div>
        </div>
      )}
      {tiles.shown && <Menu assistant={assistant} leaving={tiles.leaving} close={() => setMenu(false)} />}
      {muted && <p className="muted" role="status"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 5a3 3 0 0 1 6 0v6a3 3 0 0 1-6 0zM5.500 11a6.500 6.500 0 0 0 13 0M12 17.500V21M4 3l16 18" /></svg>Microphones are off</p>}
      {loud && <div className="loudness" role="status" aria-label={`Volume ${volume.level}`}><span><i style={{ transform: `scaleY(${volume.level / 100})` }} /></span><b>{volume.level}</b></div>}
      <Ringing />
    </div>
  );
}
