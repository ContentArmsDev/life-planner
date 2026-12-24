import { colorOf, type Color } from './colors';
import type { OneOff, Priority, Profile, Project, Routine, RoutineChange, Task } from './types';

export const DAY = 1440;
export const DAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

/** Minutes are counted from midnight of the day in question, so 1500 is 1 am the next day. */
export interface Block {
  key: string;
  /** 'temporary' is an activity that belongs to a routine change, and its id is the change's. 'task' is time set aside for a to-do. */
  kind: 'routine' | 'event' | 'temporary' | 'task';
  id: string;
  title: string;
  color: Color;
  /** The date the item belongs to, which differs from the shown day after midnight. */
  date: string;
  start: number;
  end: number;
}

export interface Gap {
  start: number;
  end: number;
}

const pad = (n: number) => String(n).padStart(2, '0');

export const toDateKey = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

export function fromDateKey(key: string): Date {
  const [y = 0, m = 1, d = 1] = key.split('-').map(Number);
  return new Date(y, m - 1, d);
}

export function addDays(key: string, n: number): string {
  const d = fromDateKey(key);
  d.setDate(d.getDate() + n);
  return toDateKey(d);
}

export const weekday = (key: string) => fromDateKey(key).getDay();

/** The Monday on or before a date. */
export const weekStart = (key: string) => addDays(key, -((weekday(key) + 6) % 7));

/** Accepts "HH:MM" and the "HH:MM:SS" that Postgres returns. */
export function toMinutes(time: string): number {
  const [h = 0, m = 0] = time.split(':').map(Number);
  return h * 60 + m;
}

export function formatMinutes(min: number): string {
  const m = ((min % DAY) + DAY) % DAY;
  return `${pad(Math.floor(m / 60))}:${pad(m % 60)}`;
}

export function formatLength(min: number): string {
  const h = Math.floor(min / 60);
  const m = min % 60;
  return [h && `${h} h`, m && `${m} min`].filter(Boolean).join(' ') || '0 min';
}

/** The routine changes that cover a date. */
export const changesOn = (key: string, changes: RoutineChange[] = []) =>
  changes.filter((c) => c.from <= key && (!c.to || key <= c.to));

export function awakeWindow(profile: Profile, key: string): Gap {
  const day = { ...(profile.sleep_week[weekday(key)] ?? { wake: '07:00', sleep: '23:00' }) };
  for (const { sleep } of changesOn(key, profile.changes)) {
    if (!sleep || (sleep.days && !sleep.days.includes(weekday(key)))) continue;
    day.wake = sleep.wake ?? day.wake;
    day.sleep = sleep.sleep ?? day.sleep;
  }
  const start = toMinutes(day.wake);
  const sleep = toMinutes(day.sleep);
  return { start, end: sleep <= start ? sleep + DAY : sleep };
}

/** The day you are living in: at 00:30 with a 01:00 bedtime, it is still yesterday. */
export function plannerNow(profile: Profile, now: Date): { date: string; minutes: number } {
  const date = toDateKey(now);
  const minutes = now.getHours() * 60 + now.getMinutes();
  const yesterday = addDays(date, -1);
  if (minutes + DAY < awakeWindow(profile, yesterday).end) return { date: yesterday, minutes: minutes + DAY };
  return { date, minutes };
}

/** When a weekly activity happens on a date once every change is counted, or null if it doesn't. */
function routineOn(r: Routine, key: string, changes: RoutineChange[]): { from: string; to: string } | null {
  if (r.skip_dates.includes(key)) return null;
  const day = weekday(key);
  let on = r.days.includes(day) ? { from: r.start_time, to: r.end_time } : null;
  for (const c of changes) {
    const other = c.times.find((t) => t.routine === r.id && (t.days ?? r.days).includes(day));
    if (other) on = { from: other.start, to: other.end };
    else if (c.off === 'all' || c.off.includes(r.id)) on = null;
  }
  return on;
}

function timesOn(key: string, routines: Routine[], events: OneOff[], all: RoutineChange[], tasks: Task[]): Block[] {
  const span = (from: string, to: string) => {
    const start = toMinutes(from);
    const end = toMinutes(to);
    return { start, end: end <= start ? end + DAY : end };
  };
  const day = weekday(key);
  const changes = changesOn(key, all);
  return [
    ...routines.flatMap((r) => {
      const on = routineOn(r, key, changes);
      return on ? [{ key: `${r.id}:${key}`, kind: 'routine' as const, id: r.id, title: r.title, color: colorOf(r), date: key, ...span(on.from, on.to) }] : [];
    }),
    ...changes.flatMap((c) => c.extra.flatMap((x, i) =>
      x.days.includes(day)
        ? [{ key: `${c.id}:${i}:${key}`, kind: 'temporary' as const, id: c.id, title: x.title, color: 'yellow' as const, date: key, ...span(x.start, x.end) }]
        : [])),
    ...events.flatMap((e) =>
      e.date === key && e.start_time && e.end_time
        ? [{ key: e.id, kind: 'event' as const, id: e.id, title: e.title, color: colorOf(e), date: key, ...span(e.start_time, e.end_time) }]
        : [],
    ),
    // A finished to-do gives its time back.
    ...tasks.flatMap((t) => (t.done_at ? [] : t.slots ?? []).flatMap((s, i) =>
      s.date === key ? [{ key: `${t.id}:${i}`, kind: 'task' as const, id: t.id, title: t.title, color: colorOf(t), date: key, ...span(s.start, s.end) }] : [])),
  ];
}

/** Everything timed that touches the range, including spill-over from the days either side. */
export function blocksFor(key: string, range: Gap, routines: Routine[], events: OneOff[], changes: RoutineChange[] = [], tasks: Task[] = []): Block[] {
  return [-1, 0, 1]
    .flatMap((n) =>
      timesOn(addDays(key, n), routines, events, changes, tasks).map((b) => ({ ...b, start: b.start + n * DAY, end: b.end + n * DAY })),
    )
    .filter((b) => b.end > range.start && b.start < range.end)
    .sort((a, b) => a.start - b.start || a.end - b.end);
}

export const allDayOn = (key: string, events: OneOff[]) =>
  events.filter((e) => !e.start_time && e.date <= key && key <= (e.end_date ?? e.date));

export function freeGaps(range: Gap, blocks: Block[], shortest = 30): Gap[] {
  const gaps: Gap[] = [];
  let at = range.start;
  for (const b of blocks) {
    if (b.start - at >= shortest) gaps.push({ start: at, end: b.start });
    at = Math.max(at, b.end);
  }
  if (range.end - at >= shortest) gaps.push({ start: at, end: range.end });
  return gaps;
}

/** Places overlapping blocks side by side. */
export function inLanes<T extends Gap>(blocks: T[]): (T & { lane: number; lanes: number })[] {
  const out: (T & { lane: number; lanes: number })[] = [];
  let group: (T & { lane: number; lanes: number })[] = [];
  let ends: number[] = [];
  const close = () => {
    for (const g of group) g.lanes = ends.length;
    out.push(...group);
    group = [];
    ends = [];
  };
  for (const b of [...blocks].sort((x, y) => x.start - y.start || y.end - x.end)) {
    if (ends.length && ends.every((e) => e <= b.start)) close();
    const open = ends.findIndex((e) => e <= b.start);
    const lane = open === -1 ? ends.length : open;
    ends[lane] = b.end;
    group.push({ ...b, lane, lanes: 1 });
  }
  close();
  return out;
}

const RANK: Record<Priority, number> = { high: 0, medium: 1, low: 2 };

/** Soonest date first, undated last, then by priority. */
export function byUrgency(a: Pick<Task, 'due_date' | 'priority' | 'created_at'>, b: typeof a): number {
  return (
    (a.due_date ?? '9999').localeCompare(b.due_date ?? '9999') ||
    RANK[a.priority] - RANK[b.priority] ||
    a.created_at.localeCompare(b.created_at)
  );
}

/** A project step to offer when there is spare time. Overdue and due-today steps are already on the day's list. */
export function suggestStep(
  projects: Project[], tasks: Task[], today: string, freeMinutes: number,
): { project: Project; task: Task } | null {
  for (const project of projects.filter((p) => p.status === 'active').sort(byUrgency)) {
    const task = tasks
      .filter((t) => t.project_id === project.id && !t.done_at && !(t.due_date && t.due_date <= today) && !t.slots?.some((s) => s.date >= today))
      .filter((t) => (t.minutes ?? 0) <= freeMinutes)
      .sort(byUrgency)[0];
    if (task) return { project, task };
  }
  return null;
}

export function describeDate(key: string, today: string): string {
  if (key === today) return 'Today';
  if (key === addDays(today, 1)) return 'Tomorrow';
  if (key === addDays(today, -1)) return 'Yesterday';
  const sameYear = key.slice(0, 4) === today.slice(0, 4);
  return fromDateKey(key).toLocaleDateString('en-GB', {
    weekday: 'short', day: 'numeric', month: 'short', year: sameYear ? undefined : 'numeric',
  });
}

/** The same, for use in the middle of a sentence. */
export const describeDateInline = (key: string, today: string) =>
  describeDate(key, today).replace(/^(Today|Tomorrow|Yesterday)$/, (word) => word.toLowerCase());
