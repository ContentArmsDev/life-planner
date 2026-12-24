import {
  addDays, allDayOn, awakeWindow, blocksFor, byUrgency, DAY, describeDate, formatMinutes, freeGaps, toMinutes, type Gap,
} from './schedule';
import type { OneOff, Priority, Profile, Routine, Slot, Task } from './types';

/** Finds the best time for things. The rules live here and not with the language model, which is poor at sums and can't be checked. */

export interface Plan {
  today: string;
  minutes: number;
  profile: Profile;
  routines: Routine[];
  events: OneOff[];
  tasks: Task[];
}

export type Part = 'morning' | 'afternoon' | 'evening';

/** What someone asked for. Everything is optional, and times are HH:MM. */
export interface Wish {
  from?: string;
  to?: string;
  after?: string;
  before?: string;
  part?: Part;
}

export interface Need extends Wish {
  minutes: number;
  priority: Priority;
  due?: string | null;
  dueTime?: string | null;
}

const PARTS: Record<Part, Gap> = { morning: { start: 0, end: 720 }, afternoon: { start: 720, end: 1020 }, evening: { start: 1020, end: DAY } };
/** How many points each day of waiting costs. */
const HURRY: Record<Priority, number> = { high: 8, medium: 3, low: 1.5 };
const LOOK_AHEAD = 28;
/** Used for a to-do nobody gave a length. */
export const USUAL_LENGTH = 30;

export const needOf = (t: Task, wish: Wish = {}): Need =>
  ({ minutes: t.minutes ?? USUAL_LENGTH, priority: t.priority, due: t.due_date, dueTime: t.due_time, ...wish });

const startOf = (s: Slot) => toMinutes(s.start);
const endOf = (s: Slot) => (toMinutes(s.end) <= startOf(s) ? DAY : toMinutes(s.end));
export const slotLength = (s: Slot) => endOf(s) - startOf(s);
const inOrder = (a: Slot, b: Slot) => a.date.localeCompare(b.date) || a.start.localeCompare(b.start);

/** Whether a slot has gone by. */
export const isPast = (s: Slot, now: { today: string; minutes: number }) => s.date < now.today || (s.date === now.today && endOf(s) <= now.minutes);
const hasBegun = (s: Slot, now: { today: string; minutes: number }) => s.date < now.today || (s.date === now.today && startOf(s) <= now.minutes);

/** The next time set aside for a to-do, if there is one. */
export const nextSlot = (t: Task, now: { today: string; minutes: number }) => [...(t.slots ?? [])].sort(inOrder).find((s) => !isPast(s, now));
/** Its time went by and it still isn't done. */
export const wasMissed = (t: Task, now: { today: string; minutes: number }) => !t.done_at && !!t.slots?.length && !nextSlot(t, now);

export const describeSlot = (s: Slot, today: string) => `${describeDate(s.date, today)}, ${s.start.slice(0, 5)} to ${s.end.slice(0, 5)}`;

interface Option { slot: Slot; score: number }

/** The best start on each day that has room, for something that has to be done in one go. */
function options(plan: Plan, need: Need): Option[] {
  const { today, minutes: now, profile } = plan;
  const first = need.from && need.from > today ? need.from : today;
  // Something overdue is still worth doing, as soon as it fits.
  const due = need.due && need.due >= today ? need.due : null;
  const furthest = addDays(first, need.due && !due ? 2 : LOOK_AHEAD);
  const last = [need.to, due, furthest].filter((d): d is string => !!d).sort()[0]!;
  const wanted = need.part && PARTS[need.part];
  const found: Option[] = [];

  for (let date = first, wait = 0; date <= last; date = addDays(date, 1), wait++) {
    const awake = awakeWindow(profile, date);
    const blocks = blocksFor(date, awake, plan.routines, plan.events, profile.changes, plan.tasks);
    const range = {
      // Time to get up and to wind down, unless a time was asked for. Now needs a few minutes' notice.
      start: Math.max(need.after ? toMinutes(need.after) : awake.start + 30, awake.start, date === today ? now + 5 : 0),
      end: Math.min(need.before ? toMinutes(need.before) : awake.end - 30, awake.end, DAY - 1, date === due && need.dueTime ? toMinutes(need.dueTime) : DAY),
    };
    const already = blocks.filter((b) => b.kind === 'task').reduce((sum, b) => sum + b.end - b.start, 0);
    const day = wait * HURRY[need.priority]
      + already / 12
      // The last day leaves nothing to spare, and a day out or a holiday isn't for chores.
      + (date === due && wait > 0 ? 12 : 0)
      + (allDayOn(date, plan.events).length ? 20 : 0);

    let best: Option | null = null;
    for (const gap of freeGaps(range, blocks.filter((b) => b.end > range.start && b.start < range.end), need.minutes)) {
      for (let at = Math.ceil(gap.start / 15) * 15; at + need.minutes <= gap.end; at += 15) {
        const end = at + need.minutes;
        const near = (m: number) => blocks.some((b) => Math.abs(b.end - m) < 10 || Math.abs(b.start - m) < 10);
        const score = day + (at - range.start) / 240
          // Room to breathe between things.
          + (near(at) ? 3 : 0) + (near(end) ? 3 : 0)
          + (wanted ? (at < wanted.start || end > wanted.end ? 30 : 0) : at < 480 || end > 1260 ? 9 : 0);
        if (!best || score < best.score) best = { score, slot: { date, start: formatMinutes(at), end: formatMinutes(end) } };
      }
    }
    if (best) found.push(best);
  }
  return found.sort((a, b) => a.score - b.score);
}

/** A few good times on different days, best first. */
export const findOptions = (plan: Plan, need: Need, count = 3): Slot[] => options(plan, need).slice(0, count).map((o) => o.slot);

const stand = (id: string, slots: Slot[]): Task =>
  ({ id, project_id: null, title: '', notes: '', priority: 'medium', due_date: null, minutes: null, done_at: null, created_at: '', slots });

/** Times for a whole to-do. Long ones are split into sittings. Null when it doesn't fit. */
export function findTime(plan: Plan, need: Need, split = true): Slot[] | null {
  const whole = need.minutes <= 150 || !split ? options(plan, need)[0] : undefined;
  if (whole) return [whole.slot];
  if (!split || need.minutes < 60) return null;
  for (const longest of [120, 90, 60, 45, 30]) {
    if (longest >= need.minutes) continue;
    const count = Math.ceil(need.minutes / longest);
    const each = Math.ceil(need.minutes / count / 5) * 5;
    const slots: Slot[] = [];
    for (let i = 0, left = need.minutes; i < count && left > 0; i++, left -= each) {
      const next = options({ ...plan, tasks: [...plan.tasks, stand('sittings', slots)] }, { ...need, minutes: Math.min(each, left) })[0];
      if (!next) break;
      slots.push(next.slot);
    }
    if (slots.reduce((sum, s) => sum + slotLength(s), 0) >= need.minutes) return slots.sort(inOrder);
  }
  return null;
}

const swapIn = (tasks: Task[], changed: Task[]) => tasks.map((t) => changed.find((c) => c.id === t.id) ?? t);

/** May be moved to make room: planned by Clawd, not begun, and not a time you chose. */
const movable = (t: Task, plan: Plan) => !t.done_at && !!t.slots?.length && t.slots.every((s) => !s.fixed && !hasBegun(s, plan));

/**
 * Finds time for a to-do. If nothing is free before it is due, less urgent to-dos move out of the way, but only when each of them
 * still gets a time of its own. The to-do comes first in the answer, then the ones that moved. Null when it can't be done.
 */
export function placeTask(plan: Plan, task: Task, wish: Wish = {}, split = true): Task[] | null {
  const need = needOf(task, wish);
  // Asked for a certain time, so later shuffling should leave it there.
  const mark = !!(wish.from || wish.to || wish.after || wish.before);
  const others = plan.tasks.filter((t) => t.id !== task.id);
  const put = (slots: Slot[]): Task => ({ ...task, slots: slots.map((s) => (mark ? { ...s, fixed: true as const } : s)) });
  const free = findTime({ ...plan, tasks: others }, need, split);
  if (free) return [put(free)];

  const spare = others.filter((t) => movable(t, plan)).sort((a, b) => -byUrgency(a, b));
  const attempt = (moving: Task[]): Task[] | null => {
    let tasks = others.filter((t) => !moving.includes(t));
    const slots = findTime({ ...plan, tasks }, need, split);
    if (!slots) return null;
    const placed = put(slots);
    tasks = [...tasks, placed];
    const moved: Task[] = [];
    for (const t of [...moving].sort(byUrgency)) {
      const times = findTime({ ...plan, tasks }, needOf(t));
      if (!times) return null;
      const next = { ...t, slots: times };
      tasks.push(next);
      if (JSON.stringify(times) !== JSON.stringify(t.slots)) moved.push(next);
    }
    return [placed, ...moved];
  };
  // Moving one thing upsets the least.
  for (const t of spare) {
    const done = attempt([t]);
    if (done) return done;
  }
  for (let n = 2; n <= Math.min(spare.length, 12); n++) {
    const done = attempt(spare.slice(0, n));
    if (done) return done;
  }
  return null;
}

/** What a stretch of time runs into, leaving out one item. */
export function clashes(plan: Plan, slot: Slot, but = '') {
  const range = { start: startOf(slot), end: toMinutes(slot.end) <= startOf(slot) ? toMinutes(slot.end) + DAY : toMinutes(slot.end) };
  return blocksFor(slot.date, range, plan.routines, plan.events, plan.profile.changes, plan.tasks).filter((b) => b.id !== but);
}

/** Gives new times to to-dos that something else now sits on top of. `stuck` ones have nowhere to go, or are at a time you chose. */
export function makeWay(plan: Plan): { moved: Task[]; stuck: Task[] } {
  const moved: Task[] = [];
  const stuck: Task[] = [];
  let tasks = plan.tasks;
  for (const task of [...plan.tasks].filter((t) => !t.done_at && t.slots?.length).sort(byUrgency)) {
    let slots = task.slots!;
    let trouble = false;
    for (const slot of task.slots!) {
      if (hasBegun(slot, plan) || !clashes({ ...plan, tasks: [] }, slot).length) continue;
      const rest = slots.filter((s) => s !== slot);
      const time = slot.fixed ? null : findTime({ ...plan, tasks: swapIn(tasks, [{ ...task, slots: rest }]) }, { ...needOf(task), minutes: slotLength(slot) }, false);
      if (time) slots = [...rest, ...time].sort(inOrder);
      else trouble = true;
    }
    if (slots !== task.slots) {
      const next = { ...task, slots };
      moved.push(next);
      tasks = swapIn(tasks, [next]);
    }
    if (trouble) stuck.push(task);
  }
  return { moved, stuck };
}

/** To-dos that should have a time and don't: missed ones, and ones with a due date or a length. Steps of a project only count once they are due. */
export const needsTime = (tasks: Task[], now: { today: string; minutes: number }) =>
  tasks.filter((t) => !t.done_at && !nextSlot(t, now) && (t.slots?.length || t.due_date || (t.minutes && !t.project_id))).sort(byUrgency);

/** Plans afresh everything that Clawd may move, along with what has no time yet. */
export function rethink(plan: Plan): { changed: Task[]; failed: Task[] } {
  const loose = plan.tasks.filter((t) => movable(t, plan));
  const empty = { ...plan, tasks: swapIn(plan.tasks, loose.map((t) => ({ ...t, slots: [] }))) };
  const done = placeAll(empty, [...loose, ...needsTime(plan.tasks, plan)]);
  // Never lose a time that something already had.
  if (done.failed.some((t) => loose.some((l) => l.id === t.id))) return placeAll(plan, needsTime(plan.tasks, plan));
  const same = (t: Task) => JSON.stringify(t.slots) === JSON.stringify(plan.tasks.find((o) => o.id === t.id)?.slots);
  return { ...done, changed: done.changed.filter((t) => !same(t)) };
}

/** Finds a time for each of these, most urgent first. */
export function placeAll(plan: Plan, which: Task[]): { changed: Task[]; failed: Task[] } {
  let tasks = plan.tasks;
  const changed = new Map<string, Task>();
  const failed: Task[] = [];
  for (const { id } of [...which].sort(byUrgency)) {
    const done = placeTask({ ...plan, tasks }, tasks.find((t) => t.id === id)!);
    if (!done) { failed.push(tasks.find((t) => t.id === id)!); continue; }
    for (const t of done) changed.set(t.id, t);
    tasks = swapIn(tasks, done);
  }
  return { changed: [...changed.values()], failed };
}
