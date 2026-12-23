import { expect, it } from 'vitest';
import { runAgent, TOOLS, type Change, type ChatMessage } from '../src/lib/agent';
import { defaultProfile, emptyData, type Data, type Message, type Permissions, type TableName } from '../src/lib/types';

// 2026-12-23 is a Wednesday. `answers` are the model's replies in order; the plan is a real in-memory one.
function setup(answers: Partial<ChatMessage>[], permissions: Partial<Permissions> = {}, yes = true) {
  const world = { data: emptyData() };
  const base = { notes: '', priority: 'medium' as const, due_date: null, created_at: '1' };
  world.data.projects = [{ ...base, id: 'P', title: 'Bookshelf', status: 'active' }];
  world.data.tasks = [{ ...base, id: 'T', title: 'Buy wood', project_id: 'P', minutes: null, done_at: null }];
  world.data.routines = [{ id: 'R', title: 'Work', days: [1, 2, 3, 4, 5], start_time: '09:00:00', end_time: '17:00:00', skip_dates: [] }];
  const asked: string[][] = [];
  const sent: ChatMessage[][] = [];
  const changes: Change[] = [];
  const put = (table: TableName, rows: { id: string }[]) => {
    const kept = (world.data[table] as { id: string }[]).filter((r) => !rows.some((n) => n.id === r.id));
    world.data = { ...world.data, [table]: [...kept, ...rows] } as Data;
  };
  world.data.profiles = [{ ...defaultProfile('me'), permissions: { ...defaultProfile('me').permissions, ...permissions } }];
  const run = (text = 'hi', history: Message[] = []) => runAgent({
    plan: {
      data: world.data, profile: () => world.data.profiles[0]!, today: '2026-12-23', minutes: 760,
      save: async (table, ...rows) => { put(table, rows); return true; },
      remove: async (table, id) => {
        world.data = { ...world.data, [table]: (world.data[table] as { id: string }[]).filter((r) => r.id !== id) } as Data;
        if (table === 'projects') world.data.tasks = world.data.tasks.filter((t) => t.project_id !== id);
        return true;
      },
    },
    history, text,
    ask: async (m) => { sent.push(structuredClone(m)); return { role: 'assistant', content: null, ...answers[sent.length - 1] }; },
    approve: async (labels) => { asked.push(labels); return yes; },
    onChange: (c) => changes.push(c),
  });
  return { world, asked, sent, changes, run };
}
const plan = (changes: object[], reply = 'All done.') =>
  ({ tool_calls: [{ id: 'c', type: 'function' as const, function: { name: 'change_plan', arguments: JSON.stringify({ changes, reply }) } }] });

it('tells the model about the day, using short names', async () => {
  const t = setup([{ content: 'Hello.' }]);
  expect(await t.run()).toBe('Hello.');
  const prompt = t.sent[0]![0]!.content!;
  expect(prompt).toContain('Wednesday 2026-12-23: awake 07:00-23:00; busy: 09:00-17:00 Work [r1]; free: 07:00-09:00, 17:00-23:00');
  expect(prompt).toContain('t1 Buy wood [p1]');
});

it('makes linked changes and replies in a single request', async () => {
  const t = setup([plan([
    { action: 'add', kind: 'project', title: 'Garden' },
    { action: 'add', kind: 'task', title: 'Dig', project: 'garden', date: '2026-12-24', minutes: 30 },
    { action: 'update', kind: 'task', ref: 't1', done: true },
  ])]);
  expect(await t.run()).toBe('All done.');
  expect(t.sent).toHaveLength(1);
  const garden = t.world.data.projects.find((p) => p.title === 'Garden')!;
  expect(t.world.data.tasks.find((x) => x.title === 'Dig')).toMatchObject({ project_id: garden.id, due_date: '2026-12-24', minutes: 30 });
  expect(t.world.data.tasks.find((x) => x.id === 'T')!.done_at).toBeTruthy();
  expect(t.changes.map((c) => c.label)).toEqual(['Add project “Garden”', 'Add task “Dig”, due Thu 24 Dec', 'Mark “Buy wood” as done']);
});

it('asks before deleting, and undo brings back a project with its steps', async () => {
  const t = setup([plan([{ action: 'delete', kind: 'project', ref: 'p1' }])]);
  await t.run();
  expect(t.asked).toEqual([['Delete project “Bookshelf” and its 1 step']]);
  expect(t.world.data.tasks).toEqual([]);
  await t.changes[0]!.undo();
  expect(t.world.data.projects.map((p) => p.id)).toEqual(['P']);
  expect(t.world.data.tasks.map((x) => x.id)).toEqual(['T']);
});

it('changes nothing after a no, and lets the model answer', async () => {
  const t = setup([plan([{ action: 'delete', kind: 'task', ref: 't1' }], 'Deleted!'), { content: 'OK, I left it.' }], {}, false);
  expect(await t.run()).toBe('OK, I left it.');
  expect(t.world.data.tasks).toHaveLength(1);
});

it('follows the permission settings', async () => {
  const t = setup([plan([{ action: 'add', kind: 'fact', title: 'Likes mornings' }])], { add: 'ask' });
  await t.run();
  expect(t.asked).toEqual([['Remember “Likes mornings”']]);
  const u = setup([plan([{ action: 'delete', kind: 'task', ref: 't1' }])], { delete: 'do' });
  await u.run();
  expect(u.asked).toEqual([]);
  expect(u.world.data.tasks).toEqual([]);
});

it.each([
  [{ action: 'update', kind: 'task', ref: 't9', title: 'x' }, 'No task has the ref'],
  [{ action: 'update', kind: 'task', ref: 'p1', title: 'x' }, 'No task has the ref'],
  [{ action: 'add', kind: 'task', title: 'x', date: '2026-02-30' }, 'real date'],
  [{ action: 'add', kind: 'event', title: 'x', date: '2026-12-24', start: '25:00', end: '26:00' }, 'HH:MM'],
  [{ action: 'add', kind: 'event', title: 'x', date: '2026-12-24', start: '10:00' }, 'both start and end'],
  [{ action: 'add', kind: 'routine', title: 'x', days: ['Mon'], start: '10:00', end: '11:00' }, 'full day name'],
  [{ action: 'add', kind: 'task', title: 'x', project: 'Nope' }, 'no project'],
  [{ action: 'add', kind: 'constructor', title: 'x' }, 'Unknown kind'],
])('rejects a bad change without saving any of the batch: %o', async (bad, message) => {
  const t = setup([plan([{ action: 'add', kind: 'task', title: 'Good one' }, bad]), { content: 'Sorry.' }]);
  expect(await t.run()).toBe('Sorry.');
  expect(t.world.data.tasks).toHaveLength(1);
  expect(t.sent[1]!.at(-1)!.content).toContain(message);
});

it('looks up a later week, survives broken arguments, and stops in the end', async () => {
  const look = { tool_calls: [{ id: 'l', type: 'function' as const, function: { name: 'look_up_week', arguments: '{"from":"2027-02-01"}' } }] };
  const broken = { tool_calls: [{ id: 'b', type: 'function' as const, function: { name: 'change_plan', arguments: '{oops' } }] };
  const t = setup([look, broken, broken, broken]);
  expect(await t.run()).toContain('couldn’t finish');
  expect(t.sent).toHaveLength(4);
  expect(t.sent[1]!.at(-1)!.content).toContain('Monday 2027-02-01');
});

it('keeps an event’s length when it moves, and skips one day of a routine', async () => {
  const t = setup([plan([{ action: 'update', kind: 'event', ref: 'e1', date: '2026-12-30' }, { action: 'update', kind: 'routine', ref: 'r1', skip_date: '2026-12-24' }])]);
  t.world.data.events = [{ id: 'E', title: 'Trip', date: '2026-12-26', end_date: '2026-12-28', start_time: null, end_time: null }];
  await t.run();
  expect(t.world.data.events[0]).toMatchObject({ date: '2026-12-30', end_date: '2027-01-01' });
  expect(t.world.data.routines[0]!.skip_dates).toEqual(['2026-12-24']);
  expect(t.changes[1]!.label).toBe('Skip “Work” on Thu 24 Dec');
});

it('fits a full plan inside Groq’s free limit of 8,000 tokens a minute', async () => {
  const t = setup([{ content: 'ok' }]);
  t.world.data.facts = Array.from({ length: 300 }, (_, i) => ({ id: `F${i}`, text: `Has a cousin called Sam number ${i}`, created_at: String(i).padStart(4, '0') }));
  t.world.data.tasks = Array.from({ length: 200 }, (_, i) => ({ ...t.world.data.tasks[0]!, id: `T${i}`, title: `Phone the garage about booking ${i}`, due_date: '2026-12-30' }));
  await t.run();
  // About four characters to a token. Facts and the conversation can fill 2,500 more, and the answer 2,000.
  const size = (t.sent[0]![0]!.content!.length + JSON.stringify(TOOLS).length) / 4;
  expect(size).toBeLessThan(5000);
});

it('asks about every change once it has read email, even with everything allowed', async () => {
  const read = { tool_calls: [{ id: 'm', type: 'function' as const, function: { name: 'read_emails', arguments: '{}' } }] };
  const t = setup([read, plan([{ action: 'add', kind: 'task', title: 'Pay the bill' }])], { add: 'do', change: 'do', delete: 'do' });
  t.world.data.emails = [{ id: 'E', gmail_id: 'g', sender: 'Power Co', subject: 'Bill', received_at: '2026-12-22T09:00:00Z', importance: 'high', summary: 'A bill is due.', action: 'Pay it', due_date: '2026-12-30', dismissed: false }];
  await t.run();
  expect(t.sent[0]![0]!.content).not.toContain('Power Co');
  expect(t.sent[1]!.at(-1)!.content).toContain('from Power Co, "Bill": A bill is due.');
  expect(t.asked).toEqual([['Add task “Pay the bill”']]);
});

const call = (changes: object[]) => ({ action: 'add', kind: 'temporary', ...Object.assign({}, ...changes) });

it('changes the routine for a while, everywhere, and puts it back', async () => {
  const t = setup([
    plan([call([{ title: 'Short days', date: '2026-12-24', end_date: '2026-12-31', times: [{ ref: 'r1', start: '10:00', end: '14:00' }], wake: '09:00' }])]),
    { content: 'ok' }, plan([{ action: 'update', kind: 'temporary', ref: 'c1', end_date: '2026-12-24' }]),
  ]);
  await t.run();
  expect(t.changes[0]!.label).toBe('Change routine for “Short days”, Thu 24 Dec to Thu 31 Dec');
  await t.run();
  const prompt = t.sent[1]![0]!.content!;
  expect(prompt).toContain('Wednesday 2026-12-23: awake 07:00-23:00; busy: 09:00-17:00 Work');
  expect(prompt).toContain('Thursday 2026-12-24: awake 09:00-23:00; busy: 10:00-14:00 Work');
  expect(prompt).toContain('c1 Short days: 2026-12-24 to 2026-12-31; r1 10:00-14:00; sleep: up 09:00');
  await t.run();
  expect(t.world.data.profiles[0]!.changes).toMatchObject([{ to: '2026-12-24', times: [{ start: '10:00' }] }]);
  await t.changes[1]!.undo();
  expect(t.world.data.profiles[0]!.changes![0]!.to).toBe('2026-12-31');
  await t.changes[0]!.undo();
  expect(t.world.data.profiles[0]!.changes).toEqual([]);
});

it('changes usual sleep times, and undo leaves later settings alone', async () => {
  const t = setup([plan([{ action: 'update', kind: 'sleep', days: ['Saturday', 'Sunday'], wake: '09:00' }])]);
  await t.run();
  expect(t.world.data.profiles[0]!.sleep_week.map((d) => d.wake)).toEqual(['09:00', '07:00', '07:00', '07:00', '07:00', '07:00', '09:00']);
  t.world.data.profiles = [{ ...t.world.data.profiles[0]!, name: 'New name' }];
  await t.changes[0]!.undo();
  expect(t.world.data.profiles[0]).toMatchObject({ name: 'New name', sleep_week: Array(7).fill({ wake: '07:00', sleep: '23:00' }) });
});

it.each([
  [{ title: 'x', date: '2026-12-24' }, 'what is different'],
  [{ title: 'x', date: '2026-12-24', end_date: '2026-12-01', off: ['all'] }, 'before the first day'],
  [{ title: 'x', date: '2026-12-24', off: ['work'] }, 'routine refs'],
  [{ title: 'x', date: '2026-12-24', times: [{ ref: 'r1', start: '9', end: '10:00' }] }, 'HH:MM'],
  [{ title: 'x', date: '2026-12-24', extra: [{ title: 'Gym', start: '09:00', end: '10:00', days: [] }] }, 'full day names'],
  [{ title: 'x', off: ['all'] }, 'first day'],
])('explains a bad routine change: %o', async (bad, message) => {
  const t = setup([plan([call([bad])]), { content: 'Sorry.' }]);
  await t.run();
  expect(t.sent[1]!.at(-1)!.content).toContain(message);
  expect(t.world.data.profiles[0]!.changes).toBeUndefined();
});

it('remembers dated facts, and keeps a long conversation within its room', async () => {
  const t = setup([{ content: 'Hi.' }]);
  t.world.data.facts = [{ id: 'F', text: 'Has a driving test on 4 January', created_at: '2026-12-20T10:00:00Z' }];
  await t.run('hello', Array.from({ length: 40 }, (_, i) => ({ id: `${i}`, role: i % 2 ? 'assistant' as const : 'user' as const, text: `${i} ${'x'.repeat(396)}`, created_at: `${i}` })));
  expect(t.sent[0]![0]!.content).toContain('f1 (2026-12-20) Has a driving test on 4 January');
  const talk = t.sent[0]!.slice(1);
  expect(talk).toHaveLength(13);
  expect(talk.at(-2)!.content).toMatch(/^39 /);
});
