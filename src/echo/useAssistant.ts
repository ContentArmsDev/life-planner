import { useEffect, useRef, useState } from 'react';
import type { SupabaseClient } from '@supabase/supabase-js';
import { runAgent } from '../lib/agent';
import { clearChanges, isOver } from '../lib/honest';
import { AgentError, askGroq, transcribe } from '../lib/groq';
import { allowSound, useVoice } from '../lib/natural';
import { usePlanner } from '../lib/planner';
import type { Message } from '../lib/types';
import { listen, speak, stopSpeaking } from '../lib/voice';
import { useSky, weatherWords } from '../lib/weather';
import { addAlarm, addTimer, clockwork, lengthInWords, onceAt, removeTimer, ring, startClockwork, stopRinging } from './clockwork';
import { device, emit, on, onEcho } from './device';
import { clean, quick, withoutSpotifyTrouble, yesOrNo, type Quick } from './quick';
import { change, settings } from './settings';
import { isVideoSite, visited } from './sites';
import { control, refresh, setNames, spotifyNow, SpotifyError } from './spotify';
import { echoExtras, type Visual } from './tools';

export type Phase = 'idle' | 'listening' | 'thinking' | 'speaking';

const LINGER = 25_000;

/** `night` switches night mode by hand. */
export interface Around { night(on: boolean): void }

/** The whole assistant: hears you, works out what to do, talks and decides what is on the screen. */
export function useAssistant(db: SupabaseClient | null, around: Around) {
  const planner = usePlanner();
  const latest = useRef(planner);
  useEffect(() => { latest.current = planner; });
  const { sky } = useSky();
  const { chosen } = useVoice();
  const now = useRef({ sky, chosen });
  useEffect(() => { now.current = { sky, chosen }; });

  const [phase, setPhase] = useState<Phase>('idle');
  const [heard, setHeard] = useState('');
  const [reply, setReply] = useState('');
  const [visual, setVisual] = useState<Visual | null>(null);
  const [approval, setApproval] = useState<{ labels: string[]; answer(yes: boolean): void } | null>(null);
  /** How the last answer went, for the Clawd clock face. */
  const [outcome, setOutcome] = useState<'made' | 'failed' | null>(null);
  const [muted, setMuted] = useState(false);
  const [volume, setVolume] = useState({ level: 50, shown: 0 });
  const [browser, setBrowser] = useState(false);
  /** How loud you are while it listens. A ref, because the glow reads it on every frame. */
  const level = useRef(0);
  const browserOpen = useRef(false);
  const loudness = useRef(50);
  /** Whether a video site is open. */
  const watching = useRef(false);
  const answering = useRef<((yes: boolean) => void) | null>(null);
  const recording = useRef<AbortController | null>(null);
  /** Goes up each time you start again, so that older work knows to keep quiet. */
  const turn = useRef(0);
  const home = useRef<ReturnType<typeof setTimeout>>(undefined);

  const show = (next: Visual | null) => { clearTimeout(home.current); setVisual(next); };
  const lingerThenHome = () => {
    clearTimeout(home.current);
    home.current = setTimeout(() => { setVisual((v) => (v?.kind === 'settings' || v?.kind === 'web' ? v : null)); setReply(''); setHeard(''); }, LINGER);
  };

  const setLoudness = (to: number) => {
    const next = Math.max(0, Math.min(100, to));
    if (onEcho) void device.volume(next); else emit('volume', { level: next, shown: true });
  };

  const hush = () => {
    turn.current++;
    recording.current?.abort();
    if (onEcho) void device.stopHearing();
    stopSpeaking();
    answering.current?.(false);
    level.current = 0;
    setPhase('idle');
  };

  /** Back to the clock, and quiet. */
  const goHome = () => { hush(); show(null); setReply(''); setHeard(''); };

  const say = (words: string, mine: number) => new Promise<void>((resolve) => {
    if (mine !== turn.current) return resolve();
    setReply(words);
    setPhase('speaking');
    speak(words, now.current.chosen, resolve);
  });

  const hear = async (mine: number, straightAway: boolean): Promise<string | null> => {
    setPhase('listening');
    recording.current = new AbortController();
    const audio = onEcho ? await device.hear(straightAway) : await listen(recording.current.signal, (l) => { level.current = l; });
    level.current = 0;
    if (mine !== turn.current || !audio) return null;
    setPhase('thinking');
    return (await transcribe(db!, audio)) || null;
  };

  const doQuick = async (q: Quick): Promise<string | null> => {
    const clock = new Date();
    switch (q.do) {
      case 'stop': if (clockwork().ringing) stopRinging(); goHome(); return null;
      case 'home': if (browserOpen.current) void device.browser('close'); goHome(); return null;
      case 'hello': return 'Hello! What can I do for you?';
      case 'settings': show({ kind: 'settings' }); return null;
      case 'web': show({ kind: 'web' }); return null;
      case 'volume': setLoudness(q.to ?? loudness.current + q.by!); return null;
      case 'night': around.night(q.on); goHome(); return null;
      case 'brightness': change({ brightness: Math.max(5, Math.min(100, q.to ?? settings().brightness + q.by!)) }); return null;
      case 'time': return `It’s ${clock.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}.`;
      case 'date': return `It’s ${clock.toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' })}.`;
      case 'timer': addTimer(q.seconds, q.label); show({ kind: 'timers' }); return `${lengthInWords(q.seconds)}, starting now.`;
      case 'alarm': {
        const days = onceAt(q.time, null, clock.getTime());
        addAlarm(q.time, [], null);
        show({ kind: 'timers' });
        return `Alarm set for ${q.time} ${new Date(days).getDate() === clock.getDate() ? 'today' : 'tomorrow'}.`;
      }
      case 'timersLeft': {
        const { timers } = clockwork();
        show({ kind: 'timers' });
        return timers.length ? timers.map((t) => `${lengthInWords(Math.ceil((t.ends - clock.getTime()) / 1000))} left${t.label ? ` on ${t.label}` : ''}`).join(', and ') + '.' : 'You have no timers running.';
      }
      case 'cancelTimers': {
        const { timers } = clockwork();
        timers.forEach((t) => removeTimer(t.id));
        return timers.length ? (timers.length > 1 ? 'Timers cancelled.' : 'Timer cancelled.') : 'You have no timers running.';
      }
      case 'play': await control(q.action); return null;
      case 'music': {
        await refresh();
        const p = spotifyNow().now;
        if (p) show({ kind: 'music' });
        return p ? `This is ${p.title} by ${p.artist}.` : 'Nothing is playing on Spotify.';
      }
      case 'browser': await device.browser(q.action); return null;
    }
  };

  const approve = (labels: string[], mine: number) => new Promise<boolean>((resolve) => {
    const answer = (yes: boolean) => {
      if (answering.current !== answer) return;
      answering.current = null;
      setApproval(null);
      recording.current?.abort();
      if (onEcho) void device.stopHearing();
      stopSpeaking();
      if (mine === turn.current) setPhase('thinking');
      resolve(yes);
    };
    answering.current = answer;
    setApproval({ labels, answer });
    void (async () => {
      await say(labels.length === 1 ? `${labels[0]}. Shall I?` : `That’s ${labels.length} changes. Shall I make them?`, mine);
      // Two chances to answer aloud. The buttons stay for as long as it takes.
      for (let i = 0; i < 2 && answering.current === answer; i++) {
        const words = await hear(mine, false).catch(() => null);
        if (answering.current !== answer) return;
        const yes = words && yesOrNo(words);
        if (typeof yes === 'boolean') return answer(yes);
      }
      if (answering.current === answer) setPhase('idle');
    })();
  });

  const respond = async (text: string, mine: number): Promise<string | null> => {
    const q = quick(text, { ringing: clockwork().ringing !== null, browser: browserOpen.current });
    if (q) return doQuick(q);
    if (!db) return 'Sign in first, so that I can think.';
    const before = latest.current.data.messages;
    // The plan as it is now, in case it was changed on another screen.
    const { data, profile, today, minutes } = await latest.current.latest();
    latest.current = { ...latest.current, data, profile };
    const { save, remove } = latest.current;
    const add = (role: Message['role'], words: string) => latest.current.save('messages', { id: crypto.randomUUID(), role, text: words, created_at: new Date().toISOString() });
    const history = isOver(before) ? [] : withoutSpotifyTrouble([...data.messages].sort((a, b) => a.created_at.localeCompare(b.created_at)));
    if (isOver(before)) { clearChanges(); void latest.current.forgetChat(); }
    void add('user', text);
    const answer = await runAgent({
      plan: { profile: () => latest.current.profile, today, minutes, data, save, remove }, history, text,
      ask: (m, tools) => askGroq(db, m, tools),
      approve: (labels) => approve(labels, mine),
      onChange: () => { if (mine === turn.current) setOutcome('made'); },
      extras: echoExtras({
        db, today, weather: weatherWords(now.current.sky, today, minutes), browserOpen: browserOpen.current,
        show: (v) => { if (mine === turn.current) show(v); }, volume: setLoudness,
      }),
    });
    void add('assistant', answer);
    return answer;
  };

  const converse = async (first: string | null, straightAway: boolean) => {
    hush();
    const mine = turn.current;
    allowSound();
    if (clockwork().ringing) stopRinging();
    clearTimeout(home.current);
    setReply('');
    setHeard('');
    setOutcome(null);
    try {
      let text = first ?? (await hear(mine, straightAway));
      while (text && mine === turn.current) {
        if (!clean(text) && !quick(text, { ringing: false, browser: false })) break;
        setHeard(text);
        setPhase('thinking');
        const answer = await respond(text, mine);
        if (mine !== turn.current) return;
        if (!answer) break;
        await say(answer, mine);
        if (mine !== turn.current) return;
        // Only a question opens the microphone again.
        text = answer.trim().endsWith('?') ? await hear(mine, false) : null;
      }
    } catch (e) {
      if (mine !== turn.current) return;
      setOutcome('failed');
      const known = e instanceof AgentError || e instanceof SpotifyError;
      if (!known) console.error(e);
      const blocked = e instanceof DOMException && e.name === 'NotAllowedError';
      await say(known ? e.message : blocked ? 'I’m not allowed to use the microphone.' : 'Something went wrong. Try again.', mine);
    }
    if (mine !== turn.current) return;
    setPhase('idle');
    lingerThenHome();
  };

  const busy = phase !== 'idle';
  useEffect(() => { if (onEcho) void device.attention(busy); }, [busy]);

  const wake = useRef(() => {});
  useEffect(() => { wake.current = () => void converse(null, true); });

  useEffect(() => {
    const stop = [
      on('wake', () => {
        // Its name may only have been said in a video.
        if (settings().listening && !watching.current) wake.current(); else void device.stopHearing();
      }),
      on('talk', () => wake.current()),
      on('level', (l) => { level.current = l; }),
      on('muted', (m) => { setMuted(m); if (m) { turn.current++; setPhase('idle'); } }),
      on('quiet', () => stopRinging()),
      on('volume', (v) => { loudness.current = v.level; setVolume({ level: v.level, shown: v.shown ? Date.now() : 0 }); }),
      on('browser', (b) => { browserOpen.current = b.open; setBrowser(b.open); watching.current = b.open && (b.video === true || isVideoSite(b.url)); if (b.open) visited(b.url); }),
      startClockwork(),
    ];
    if (onEcho) {
      void device.hello().then((h) => {
        loudness.current = h.volume;
        setVolume({ level: h.volume, shown: 0 });
        setMuted(h.muted);
        setNames(h.names ?? [h.model]);
        if (h.ringing) ring(h.ringing);
        void device.sensitivity(settings().sensitivity);
      }).catch(console.error);
    }
    return () => { stop.forEach((f) => f()); stopSpeaking(); };
  }, []);

  return {
    phase, heard, reply, outcome, visual, approval, muted, volume, browser, level, show, goHome,
    ask: (text: string) => void converse(text, false),
    /** The same as saying the wake words. */
    talk: () => void converse(null, false),
    setLoudness,
    setSensitivity: (value: number) => { change({ sensitivity: value }); if (onEcho) void device.sensitivity(value); },
  };
}

export type Assistant = ReturnType<typeof useAssistant>;

