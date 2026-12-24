import { describe, expect, it } from 'vitest';
import { clashes, findOptions, findTime, makeWay, needOf, placeTask, rethink, slotLength, type Plan } from '../src/lib/arrange';
import { isOver, pretends, tellAll } from '../src/lib/honest';
import { defaultProfile, type Task } from '../src/lib/types';

const task = (id: string, t: Partial<Task> = {}): Task =>
  ({ id, project_id: null, title: id, notes: '', priority: 'medium', due_date: null, minutes: 60, done_at: null, created_at: id, ...t });
// Wednesday at 12:40, with work from nine to five on weekdays.
const plan = (p: Partial<Plan> = {}): Plan => ({
  today: '2026-12-23', minutes: 760, profile: defaultProfile('me'), events: [], tasks: [],
  routines: [{ id: 'R', title: 'Work', days: [1, 2, 3, 4, 5], start_time: '09:00', end_time: '17:00', skip_dates: [] }], ...p,
});
const busy = (id: string, date: string, start_time: string, end_time: string) => ({ id, title: id, date, end_date: null, start_time, end_time });

describe('finding a time', () => {
  it('stays awake, after now, off other plans and before the deadline', () => {
    for (const minutes of [15, 60, 150, 400, 700]) for (const now of [430, 760, 1300, 1400]) for (const due of ['2026-12-23', '2026-12-26', null]) {
      const p = plan({ minutes: now, events: [busy('E', '2026-12-26', '10:00', '12:00')], tasks: [task('x', { slots: [{ date: '2026-12-24', start: '18:00', end: '19:00' }] })] });
      const slots = findTime(p, needOf(task('t', { minutes, due_date: due, due_time: due && '20:00:00' })));
      if (!slots) continue;
      expect(slots.reduce((n, s) => n + slotLength(s), 0)).toBeGreaterThanOrEqual(minutes);
      slots.forEach((s, i) => {
        expect(clashes(p, s)).toEqual([]);
        expect(s.start >= '07:00' && s.end <= '23:00' && s.end > s.start).toBe(true);
        if (s.date === p.today) expect(s.start >= `${String(Math.floor(now / 60)).padStart(2, '0')}:${String(now % 60).padStart(2, '0')}`).toBe(true);
        if (due) expect(s.date < due || (s.date === due && s.end <= '20:00')).toBe(true);
        if (i) expect(`${s.date}${s.start}` >= `${slots[i - 1]!.date}${slots[i - 1]!.end}`).toBe(true);
      });
    }
  });

  it('keeps to what was asked for', () => {
    const [s] = findOptions(plan(), { minutes: 60, priority: 'medium', from: '2026-12-26', to: '2026-12-27', part: 'afternoon' });
    expect(s).toEqual({ date: '2026-12-26', start: '12:00', end: '13:00' });
    expect(findOptions(plan(), { minutes: 60, priority: 'medium', to: '2026-12-24', after: '09:00', before: '17:00' })).toEqual([]);
  });

  it('spreads work out, and does overdue things soon', () => {
    const full = [task('a', { slots: [{ date: '2026-12-23', start: '17:15', end: '20:15' }] })];
    expect(findTime(plan({ tasks: full }), needOf(task('t')))![0]!.date).toBe('2026-12-24');
    expect(findTime(plan(), needOf(task('t', { due_date: '2026-12-01' })))![0]!.date).toBe('2026-12-23');
  });
});

describe('making room', () => {
  // Tonight is the only time before the deadline, and something that can wait is in it.
  const evening = [busy('Early', '2026-12-23', '17:00', '20:00'), busy('Late', '2026-12-23', '21:00', '23:00')];
  const waiting = task('waiting', { slots: [{ date: '2026-12-23', start: '20:00', end: '21:00' }] });
  const urgent = task('urgent', { due_date: '2026-12-23' });

  it('moves something that can wait, and tells which', () => {
    const [first, moved] = placeTask(plan({ events: evening, tasks: [waiting] }), urgent)!;
    expect(first!.slots).toEqual(waiting.slots);
    expect(moved!.id).toBe('waiting');
    expect(moved!.slots![0]!.date > '2026-12-23').toBe(true);
  });

  it('never moves a time you chose, or drops something that is due too', () => {
    expect(placeTask(plan({ events: evening, tasks: [{ ...waiting, slots: [{ ...waiting.slots![0]!, fixed: true }] }] }), urgent)).toBeNull();
    expect(placeTask(plan({ events: evening, tasks: [{ ...waiting, due_date: '2026-12-23' }] }), urgent)).toBeNull();
  });

  it('moves only the sitting that something landed on', () => {
    const split = task('split', { minutes: 120, slots: [{ date: '2026-12-24', start: '18:00', end: '19:00' }, { date: '2026-12-26', start: '10:00', end: '11:00' }] });
    const { moved, stuck } = makeWay(plan({ events: [busy('E', '2026-12-26', '10:30', '12:00')], tasks: [split] }));
    expect(stuck).toEqual([]);
    expect(moved[0]!.slots).toHaveLength(2);
    expect(moved[0]!.slots).toContainEqual(split.slots![0]);
    expect(makeWay(plan({ events: [busy('E', '2026-12-26', '10:30', '12:00')], tasks: moved })).moved).toEqual([]);
  });

  it('rethinks everything without two things at once', () => {
    const tasks = Array.from({ length: 12 }, (_, i) => task(`t${String(i).padStart(2, '0')}`, { minutes: 90, due_date: i % 3 ? null : '2026-12-27', slots: i % 2 ? [{ date: '2026-12-30', start: '20:00', end: '21:30' }] : [] }));
    const { changed, failed } = rethink(plan({ tasks }));
    expect(failed).toEqual([]);
    const after = tasks.map((t) => changed.find((c) => c.id === t.id) ?? t);
    for (const t of after) for (const s of t.slots!) expect(clashes(plan({ tasks: after }), s, t.id)).toEqual([]);
  });
});

it('spots claims, and lets ordinary talk through', () => {
  for (const s of ['Done!', 'I’ve moved it to Friday.', 'I have just added that.', "I'll schedule it for you.", 'Your gym has been moved.', 'Sure, I’m adding it now.', 'It is now booked.', 'I’ll remember that.', 'Okay. I moved the dentist.']) expect(pretends(s), s).toBe(true);
  for (const s of ['You have work until five.', 'Shall I add it?', 'If you like, I’ll move it.', 'I haven’t added anything.', 'Your dentist is booked for Tuesday.', 'Would you like me to plan it?', 'Tomorrow you’re free after work.', 'You’ve done a lot this week.', 'I can’t move that.', 'You planned that for Sunday.']) expect(pretends(s), s).toBe(false);
});

it('says days as people do, but not inside names', () => {
  expect(tellAll(['Add event “Sun 27 Dec party”, Sun 27 Dec, 10:00 to 11:00', 'Remember “Likes tea”'], '2026-12-23')).toBe('I’ve added “Sun 27 Dec party”, Sunday, 10:00 to 11:00.');
  expect(tellAll(['Delete project “X” and its 1 step', 'Usual sleep: up at 09:00, Sat Sun'], '2026-12-23')).toBe('I’ve deleted the project “X” and its 1 step. I’ve changed your usual sleep: up at 09:00, Saturday Sunday.');
});

it('ends a conversation after ten quiet minutes', () => {
  const at = Date.parse('2026-12-23T10:00:00Z');
  const m = [{ created_at: '2026-12-23T09:00:00Z' }, { created_at: '2026-12-23T10:00:00+00:00' }];
  expect([isOver([], at), isOver(m, at + 9 * 60_000), isOver(m, at + 10 * 60_000)]).toEqual([false, false, true]);
});
