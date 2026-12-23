import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { beforeAll, expect, it, vi } from 'vitest';
import { readerManifest, readerScript, senderScript } from '../src/lib/gmailScripts';
import { defaultProfile, type Email, type EmailSettings, type Task } from '../src/lib/types';
import { mailDue, wallClock } from '../supabase/mail/compose';

const TOKEN = 't'.repeat(64);
const settings: EmailSettings = { id: 'me', address: 'me@example.com', timezone: 'Europe/London', itinerary: true, reminder: true, reminder_time: '17:00:00', token_hash: 'x' };
const task = (t: Partial<Task>): Task => ({ id: 't', project_id: null, title: 'Pay rent', notes: '', priority: 'medium', due_date: '2026-07-01', minutes: null, done_at: null, created_at: '1', ...t });
const email = (e: Partial<Email>): Email => ({ id: 'e', gmail_id: 'g', sender: 'Bank', subject: 's', received_at: '2026-07-01T05:00:00Z', importance: 'high', summary: 'Your card expires.', action: 'Order a new one', due_date: null, dismissed: false, ...e });
const rows = { projects: [], tasks: [task({})], routines: [], events: [], emails: [email({ sender: '<b>Bank</b>' })] };
const due = (at: string, sent: { kind: string; day: string }[] = [], r = rows) => mailDue(settings, { ...defaultProfile('me'), name: 'Sam' }, r, sent, new Date(at));

it('uses the clock where the person is, in summer and winter', () => {
  expect(wallClock(new Date('2026-07-01T23:30:00Z'), 'Europe/London').getHours()).toBe(0);
  expect(wallClock(new Date('2026-12-01T23:30:00Z'), 'Europe/London').getHours()).toBe(23);
});

it('sends the itinerary once, from waking up', () => {
  // Waking at 07:00 in July is 06:00 UTC.
  expect(due('2026-07-01T05:59:00Z')).toEqual([]);
  const [mail] = due('2026-07-01T06:05:00Z');
  expect(mail).toMatchObject({ kind: 'itinerary', day: '2026-07-01', subject: 'Your Wednesday: 0 things on, 1 to finish' });
  expect(mail!.text).toContain('Good morning, Sam.');
  expect(mail!.html).not.toContain('<b>Bank');
  expect(due('2026-07-01T06:05:00Z', [{ kind: 'itinerary', day: '2026-07-01' }])).toEqual([]);
  expect(due('2026-07-01T11:30:00Z')).toEqual([]);
});

it('sends a reminder only when something still needs doing', () => {
  expect(due('2026-07-01T16:05:00Z').map((m) => m.subject)).toEqual(['Reminder: Pay rent']);
  expect(due('2026-07-01T16:05:00Z', [], { ...rows, emails: [], tasks: [task({ due_date: '2026-07-02' })] })).toEqual([]);
  expect(due('2026-07-01T16:05:00Z', [], { ...rows, emails: [], tasks: [task({ due_date: '2026-07-02', priority: 'high' })] })[0]!.text).toContain('Pay rent (due tomorrow)');
});

// The function is tested as the single file that gets pasted into Supabase.
let handle: (req: Request) => Promise<Response>;
const requests: { url: string; method: string; body: any }[] = [];
let groq: Response[] = [];
let tables: Record<string, unknown[]> = {};
beforeAll(async () => {
  const before = readFileSync('supabase/functions/mail/index.ts', 'utf8');
  execFileSync('node', ['scripts/bundle-mail.mjs']);
  expect(readFileSync('supabase/functions/mail/index.ts', 'utf8')).toBe(before);
  const env: Record<string, string> = { SUPABASE_URL: 'https://db.test', SUPABASE_SECRET_KEYS: '{"default":"sb_secret_x"}', GROQ_API_KEY: 'k' };
  vi.stubGlobal('Deno', { env: { get: (k: string) => env[k] }, serve: (h: typeof handle) => { handle = h; } });
  vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
    requests.push({ url, method: init.method!, body: init.body ? JSON.parse(init.body as string) : null });
    if (url.includes('groq')) return groq.shift()!;
    if (init.method !== 'GET') return new Response(null, { status: 201 });
    return Response.json(tables[url.split('/rest/v1/')[1]!.split('?')[0]!] ?? []);
  });
  vi.spyOn(console, 'error').mockImplementation(() => {});
  const path = '../supabase/functions/mail/index.ts';
  await import(/* @vite-ignore */ path);
});
const post = (body: object) => {
  requests.length = 0;
  return handle(new Request('https://f.test', { method: 'POST', body: JSON.stringify(body) }));
};

it('refuses anyone without the code', async () => {
  tables = {};
  expect((await post({ action: 'outbox' })).status).toBe(401);
  expect((await post({ action: 'outbox', token: TOKEN })).status).toBe(401);
  expect(requests).toHaveLength(1);
});

it('names the user in every database request', async () => {
  tables = { email_settings: [settings] };
  expect((await post({ action: 'outbox', token: TOKEN })).status).toBe(200);
  for (const r of requests.slice(1)) expect(r.url.includes('id=eq.me') || r.body?.id === 'me').toBe(true);
});

const incoming = (id: string) => ({ id, from: '"The Bank" <a@b.c>', subject: 'Card', date: '2026-07-01T05:00:00Z', body: 'x'.repeat(5000) });
const answer = (emails: object[]) => Response.json({ choices: [{ message: { content: JSON.stringify({ emails }) } }] });

it('sums up new email, skips known email, and cleans what the model says', async () => {
  tables = { email_settings: [settings], emails: [{ gmail_id: 'old' }] };
  groq = [new Response('{}', { status: 429 }), answer([{ n: 1, importance: 'urgent!!', summary: 'S'.repeat(900), due: '2026-02-31' }])];
  expect((await post({ action: 'inbox', token: TOKEN, emails: [incoming('old'), incoming('new')] })).status).toBe(200);
  const saved = requests.find((r) => r.method === 'POST' && r.url.includes('/emails'))!.body;
  expect(saved).toHaveLength(1);
  expect(saved[0]).toMatchObject({ gmail_id: 'new', sender: 'The Bank', importance: 'normal', due_date: null });
  expect(saved[0].summary).toHaveLength(300);
  expect(JSON.stringify(saved)).not.toContain('xxxx');
});

it('asks for the email again when Groq is unavailable, and rejects odd ids', async () => {
  tables = { email_settings: [settings] };
  groq = [1, 2, 3].map(() => new Response('{}', { status: 429 }));
  expect((await post({ action: 'inbox', token: TOKEN, emails: [incoming('new')] })).status).toBe(503);
  expect((await post({ action: 'inbox', token: TOKEN, emails: [incoming('a),user_id=eq.x')] })).status).toBe(400);
});

// Google's services, just far enough to run the scripts.
function google(answers: (data: any) => { code: number; body: object }, extra: object = {}) {
  const store = new Map<string, string>();
  const calls: any[] = [];
  const mails: any[] = [];
  const world: any = {
    Date, JSON, Math, Number, String, Error,
    PropertiesService: { getScriptProperties: () => ({ getProperty: (k: string) => store.get(k) ?? null, setProperty: (k: string, v: string) => store.set(k, v) }) },
    UrlFetchApp: { fetch: (_url: string, o: any) => {
      const data = JSON.parse(o.payload);
      calls.push(data);
      const a = answers(data);
      return { getResponseCode: () => a.code, getContentText: () => JSON.stringify(a.body) };
    } },
    MailApp: { sendEmail: (m: any) => mails.push(m) },
    Utilities: { newBlob: (d: number[]) => ({ getDataAsString: () => Buffer.from(d).toString() }) },
    ...extra,
  };
  return { world, calls, mails, store };
}
const fill = { url: 'https://db.test/functions/v1/mail', token: TOKEN, address: 'me@example.com' };

it('sender script: sends once, even if saying so fails', () => {
  let up = false;
  const mail = { kind: 'itinerary', day: '2026-07-01', subject: 's', text: 't', html: 'h' };
  const g = google((d) => d.action === 'outbox' ? { code: 200, body: { emails: [mail] } } : { code: up ? 200 : 500, body: {} });
  runInNewContext(senderScript(fill), g.world);
  expect(() => g.world.run()).toThrow('Life Planner answered 500');
  up = true;
  g.world.run();
  expect(g.mails).toEqual([{ to: 'me@example.com', subject: 's', body: 't', htmlBody: 'h', name: 'Clawd' }]);
});

it('reader script: sends the oldest first and keeps its place until they are accepted', () => {
  let code = 503;
  const start = Date.parse('2026-07-01T00:00:00Z');
  const ids = Array.from({ length: 20 }, (_, i) => String(i));
  const bytes = (s: string) => [...Buffer.from(s)];
  const g = google(() => ({ code, body: {} }), { Gmail: { Users: { Messages: {
    list: (_me: string, o: any) => {
      const after = Number(o.q.match(/after:(\d+)/)[1]) * 1000;
      return { messages: ids.filter((i) => start + Number(i) * 60_000 >= after).reverse().map((id) => ({ id })) };
    },
    get: (_me: string, id: string) => ({
      id, internalDate: String(start + Number(id) * 60_000), snippet: 'snip',
      payload: { headers: [{ name: 'From', value: 'A' }, { name: 'SUBJECT', value: 'B' }], mimeType: 'multipart/alternative',
        parts: [{ mimeType: 'text/html', body: { data: bytes('<style>p{}</style><p>Hello&nbsp;<b>you</b></p>') } }] },
    }),
  } } } });
  g.store.set('since', String(start));
  runInNewContext(readerScript(fill), g.world);
  expect(() => g.world.run()).toThrow('503');
  expect(g.store.get('since')).toBe(String(start));
  code = 200;
  g.world.run();
  g.world.run();
  g.world.run();
  const sent = g.calls.slice(1).map((c) => c.emails.map((e: any) => e.id));
  expect(sent[0]).toEqual(ids.slice(0, 15));
  expect(sent[1]).toEqual(ids.slice(14));
  expect(sent[2]).toEqual([]);
  expect(g.calls[1].emails[0]).toMatchObject({ subject: 'B', body: 'Hello you' });
});

it('reader script may only read Gmail', () => {
  const scopes: string[] = JSON.parse(readerManifest).oauthScopes;
  expect(scopes.filter((s) => s.includes('mail'))).toEqual(['https://www.googleapis.com/auth/gmail.readonly']);
});
