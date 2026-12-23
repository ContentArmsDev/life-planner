import { describe, expect, it } from 'vitest';
import { awakeWindow, blocksFor, freeGaps, inLanes, plannerNow, suggestStep, weekStart } from '../src/lib/schedule';
import { defaultProfile, type OneOff, type Project, type Routine, type Task } from '../src/lib/types';

// 2026-12-23 is a Wednesday.
const profile = defaultProfile('me');
const routine = (r: Partial<Routine>): Routine => ({ id: 'r', title: 'Work', days: [3], start_time: '09:00:00', end_time: '17:00:00', skip_dates: [], ...r });
const event = (e: Partial<OneOff>): OneOff => ({ id: 'e', title: 'Dentist', date: '2026-12-23', end_date: null, start_time: '10:00', end_time: '11:00', ...e });
const awake = awakeWindow(profile, '2026-12-23');

describe('a day', () => {
  it('leaves the time around a routine free', () => {
    expect(freeGaps(awake, blocksFor('2026-12-23', awake, [routine({})], []))).toEqual([{ start: 420, end: 540 }, { start: 1020, end: 1380 }]);
  });
  it('honours skipped dates and other weekdays', () => {
    expect(blocksFor('2026-12-23', awake, [routine({ skip_dates: ['2026-12-23'] })], [])).toEqual([]);
    expect(blocksFor('2026-12-24', awake, [routine({})], [])).toEqual([]);
  });
  it('carries a night shift into the next morning', () => {
    const night = routine({ start_time: '22:00', end_time: '08:00' });
    const [block] = blocksFor('2026-12-24', awake, [night], []);
    expect(block).toMatchObject({ start: -120, end: 480, date: '2026-12-23' });
    expect(freeGaps(awake, [block!])).toEqual([{ start: 480, end: 1380 }]);
  });
  it('does not count overlapping things twice', () => {
    expect(freeGaps(awake, blocksFor('2026-12-23', awake, [routine({})], [event({})]))).toHaveLength(2);
  });
  it('ignores all-day events when working out free time', () => {
    expect(blocksFor('2026-12-23', awake, [], [event({ start_time: null, end_time: null })])).toEqual([]);
  });
});

describe('late nights', () => {
  const late = { ...profile, sleep_week: profile.sleep_week.map(() => ({ wake: '08:00', sleep: '01:00' })) };
  it('stays on the same day until bedtime', () => {
    expect(plannerNow(late, new Date(2026, 11, 24, 0, 30))).toEqual({ date: '2026-12-23', minutes: 1470 });
    expect(plannerNow(late, new Date(2026, 11, 24, 1, 0))).toEqual({ date: '2026-12-24', minutes: 60 });
  });
  it('shows an after-midnight event at the end of the evening', () => {
    const [block] = blocksFor('2026-12-23', awakeWindow(late, '2026-12-23'), [], [event({ date: '2026-12-24', start_time: '00:15', end_time: '00:45' })]);
    expect(block).toMatchObject({ start: 1455, end: 1485 });
  });
});

it('starts the week on Monday', () => {
  expect(weekStart('2026-12-23')).toBe('2026-12-21');
  expect(weekStart('2026-12-27')).toBe('2026-12-21');
});

it('puts only overlapping blocks side by side', () => {
  const lanes = inLanes([{ start: 0, end: 60 }, { start: 30, end: 90 }, { start: 90, end: 120 }]);
  expect(lanes.map((l) => [l.lane, l.lanes])).toEqual([[0, 2], [1, 2], [0, 1]]);
});

it('suggests a step that fits, from the most urgent active project', () => {
  const project = (id: string, p: Partial<Project>): Project => ({ id, title: id, notes: '', priority: 'medium', due_date: null, status: 'active', created_at: '1', ...p });
  const task = (id: string, t: Partial<Task>): Task => ({ id, project_id: null, title: id, notes: '', priority: 'medium', due_date: null, minutes: null, done_at: null, created_at: '1', ...t });
  const projects = [project('a', { priority: 'high', status: 'done' }), project('b', { priority: 'low' }), project('c', { priority: 'high' })];
  const tasks = [task('a1', { project_id: 'a' }), task('b1', { project_id: 'b' }), task('c1', { project_id: 'c', minutes: 90 }), task('c2', { project_id: 'c', minutes: 20 })];
  expect(suggestStep(projects, tasks, '2026-12-23', 30)?.task.id).toBe('c2');
  expect(suggestStep(projects, tasks, '2026-12-23', 10)?.task.id).toBe('b1');
});

describe('routine changes', () => {
  const change = { id: 'c', title: 'Break', from: '2026-12-22', to: '2026-12-24', off: [] as string[] | 'all', times: [], extra: [], sleep: null };
  const on = (date: string, ...changes: object[]) =>
    blocksFor(date, awake, [routine({ days: [1, 2, 3, 4, 5] })], [], changes.map((c) => ({ ...change, ...c }))).map((b) => [b.kind, b.start, b.end]);
  it('turns activities off only between its dates', () => {
    expect(on('2026-12-23', { off: 'all' })).toEqual([]);
    expect(on('2026-12-25', { off: 'all' })).toHaveLength(1);
    expect(on('2027-06-02', { off: 'all', to: null })).toEqual([]);
  });
  it('lets the later change win, and can move an activity to another day', () => {
    const early = { times: [{ routine: routine({}).id, start: '06:00', end: '10:00' }] };
    expect(on('2026-12-23', { off: 'all' }, early)).toEqual([['routine', 360, 600]].filter(([, , end]) => Number(end) > awake.start));
    expect(on('2026-12-23', early, { off: 'all' })).toEqual([]);
    expect(on('2026-12-26', { to: null, times: [{ routine: routine({}).id, start: '10:00', end: '12:00', days: [6] }] })).toEqual([['routine', 600, 720]]);
  });
  it('adds its own activities and sleep times', () => {
    expect(on('2026-12-23', { off: 'all', extra: [{ title: 'Skiing', days: [3], start: '10:00', end: '15:00' }] })).toEqual([['temporary', 600, 900]]);
    expect(awakeWindow({ ...profile, changes: [{ ...change, sleep: { wake: '10:00', days: [3] } }] }, '2026-12-23')).toEqual({ start: 600, end: 1380 });
    expect(awakeWindow({ ...profile, changes: [{ ...change, sleep: { wake: '10:00', days: [3] } }] }, '2026-12-24').start).toBe(420);
  });
});
