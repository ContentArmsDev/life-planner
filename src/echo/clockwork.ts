import { useSyncExternalStore } from 'react';
import { device, on, onEcho } from './device';

export interface Timer { id: string; label: string; seconds: number; ends: number }
export interface Alarm {
  id: string;
  label: string;
  time: string;
  /** 0 is Sunday. Empty for an alarm that rings once. */
  days: number[];
  /** When a one-off alarm rings. */
  at: number | null;
}
export interface Ringing { id: string; kind: 'timer' | 'alarm'; label: string }
interface State { timers: Timer[]; alarms: Alarm[]; ringing: Ringing | null }

const KEY = 'life-planner-alarms';

const read = (): State => {
  try { return { timers: [], alarms: [], ...JSON.parse(globalThis.localStorage?.getItem(KEY) ?? '{}'), ringing: null }; } catch { return { timers: [], alarms: [], ringing: null }; }
};
let state = read();
const watchers = new Set<() => void>();
export const clockwork = () => state;
export const useClockwork = () => useSyncExternalStore((w) => { watchers.add(w); return () => watchers.delete(w); }, clockwork);

/** The next times an alarm rings, soonest first. */
export function nextRings(a: Alarm, now: number, howMany = 1): number[] {
  if (a.at !== null) return a.at > now ? [a.at] : [];
  const [h = 0, m = 0] = a.time.split(':').map(Number);
  const out: number[] = [];
  for (let i = 0; i <= 7 * howMany && out.length < howMany; i++) {
    const d = new Date(now);
    // Setting the clock face, not adding hours, keeps 7:00 at 7:00 when the clocks change.
    d.setDate(d.getDate() + i);
    d.setHours(h, m, 0, 0);
    if (d.getTime() > now && a.days.includes(d.getDay())) out.push(d.getTime());
  }
  return out;
}

export function nextAlarm(alarms: Alarm[], now: number): { alarm: Alarm; at: number } | null {
  return alarms.flatMap((alarm) => nextRings(alarm, now).map((at) => ({ alarm, at }))).sort((a, b) => a.at - b.at)[0] ?? null;
}

/** When a one-off alarm for a time of day, and maybe a date, should ring. */
export function onceAt(time: string, date: string | null, now: number): number {
  const [h = 0, m = 0] = time.split(':').map(Number);
  const d = new Date(now);
  if (date) { const [y = 0, mo = 1, day = 1] = date.split('-').map(Number); d.setFullYear(y, mo - 1, day); }
  d.setHours(h, m, 0, 0);
  if (!date && d.getTime() <= now) d.setDate(d.getDate() + 1);
  return d.getTime();
}

/** The app needs real moments. A fortnight of each repeating alarm covers a page that isn't opened for a while. */
const schedule = () => {
  const now = Date.now();
  const list = [
    ...state.timers.map((t) => ({ id: t.id, at: t.ends, label: t.label })),
    ...state.alarms.flatMap((a) => nextRings(a, now, a.at === null ? Math.max(1, a.days.length * 2) : 1).map((at) => ({ id: a.id, at, label: a.label }))),
  ];
  if (onEcho) void device.alarms(list).catch(console.error);
};

function set(next: Partial<State>, reschedule = true) {
  state = { ...state, ...next };
  localStorage.setItem(KEY, JSON.stringify({ timers: state.timers, alarms: state.alarms }));
  watchers.forEach((w) => w());
  if (reschedule) schedule();
}

export function addTimer(seconds: number, label = ''): Timer {
  const timer = { id: crypto.randomUUID(), label, seconds, ends: Date.now() + seconds * 1000 };
  set({ timers: [...state.timers, timer].sort((a, b) => a.ends - b.ends) });
  return timer;
}

export function addAlarm(time: string, days: number[], date: string | null, label = ''): Alarm {
  const alarm = { id: crypto.randomUUID(), label, time, days, at: days.length ? null : onceAt(time, date, Date.now()) };
  set({ alarms: [...state.alarms, alarm] });
  return alarm;
}

export const removeTimer = (id: string) => set({ timers: state.timers.filter((t) => t.id !== id) });
export const removeAlarm = (id: string) => set({ alarms: state.alarms.filter((a) => a.id !== id) });

/* In a browser there is no app to ring, so the page beeps. */
let sound: { stop(): void } | null = null;
function beep() {
  const audio = new AudioContext();
  const play = () => [0, 0.18, 0.36].forEach((t, i) => {
    const o = audio.createOscillator();
    const g = audio.createGain();
    o.frequency.value = [660, 880, 1100][i]!;
    g.gain.setValueAtTime(0.25, audio.currentTime + t);
    g.gain.exponentialRampToValueAtTime(0.001, audio.currentTime + t + 0.5);
    o.connect(g).connect(audio.destination);
    o.start(audio.currentTime + t);
    o.stop(audio.currentTime + t + 0.5);
  });
  play();
  const timer = setInterval(play, 1500);
  return { stop: () => { clearInterval(timer); void audio.close(); } };
}

export function ring(id: string) {
  const timer = state.timers.find((t) => t.id === id);
  const alarm = state.alarms.find((a) => a.id === id);
  if (!timer && !alarm) { if (onEcho) void device.stopRinging(); return; }
  // One that has rung once is finished with.
  set({
    ringing: { id, kind: timer ? 'timer' : 'alarm', label: (timer ?? alarm)!.label },
    timers: state.timers.filter((t) => t.id !== id),
    alarms: state.alarms.filter((a) => a.id !== id || a.at === null),
  });
  if (!onEcho) sound ??= beep();
}

export function stopRinging() {
  sound?.stop();
  sound = null;
  if (onEcho) void device.stopRinging();
  set({ ringing: null }, false);
}

export function snooze(minutes = 9) {
  const label = state.ringing?.label ?? '';
  stopRinging();
  addTimer(minutes * 60, label || 'Snooze');
}

let last = Date.now();
/** Starts the clockwork. Rings that were missed while the page was away are dropped after ten minutes. */
export function startClockwork(): () => void {
  if (onEcho) {
    schedule();
    return on('ring', ({ id }) => ring(id));
  }
  const tick = setInterval(() => {
    const now = Date.now();
    const due = [
      ...state.timers.filter((t) => t.ends <= now && now - t.ends < 600_000).map((t) => t.id),
      ...state.alarms.filter((a) => (a.at !== null ? a.at <= now && now - a.at < 600_000 : nextRings(a, Math.max(last, now - 600_000)).some((at) => at <= now))).map((a) => a.id),
    ];
    last = now;
    due.forEach(ring);
  }, 500);
  return () => clearInterval(tick);
}

export function lengthInWords(seconds: number): string {
  const parts = [[Math.floor(seconds / 3600), 'hour'], [Math.floor(seconds / 60) % 60, 'minute'], [Math.round(seconds % 60), 'second']] as const;
  return parts.filter(([n]) => n).map(([n, word]) => `${n} ${word}${n === 1 ? '' : 's'}`).join(' and ') || 'no time';
}

/** 4:05, or 1:04:05 for an hour or more. */
export function countdown(ends: number, now: number): string {
  const s = Math.max(0, Math.ceil((ends - now) / 1000));
  const pad = (n: number) => String(n).padStart(2, '0');
  return s >= 3600 ? `${Math.floor(s / 3600)}:${pad(Math.floor(s / 60) % 60)}:${pad(s % 60)}` : `${Math.floor(s / 60)}:${pad(s % 60)}`;
}

