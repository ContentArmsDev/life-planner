import { readFileSync, readdirSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';
import { beforeAll, expect, it } from 'vitest';

// Runs the real migrations on an in-memory Postgres with small stand-ins for what Supabase provides.
const db = new PGlite();
const A = '00000000-0000-0000-0000-00000000000a';
const B = '00000000-0000-0000-0000-00000000000b';
const P = '00000000-0000-0000-0000-000000000001';

const as = async (user: string | null, sql: string) => {
  await db.exec(`reset role; select set_config('test.uid', '${user ?? ''}', false); set role ${user ? 'authenticated' : 'anon'};`);
  try {
    return (await db.query(sql)).rows;
  } finally {
    await db.exec('reset role');
  }
};

beforeAll(async () => {
  await db.exec(`
    create role anon; create role authenticated; create role service_role bypassrls;
    create schema auth; create table auth.users (id uuid primary key);
    create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.uid', true), '')::uuid $$;
    grant usage on schema auth, public to anon, authenticated, service_role;
    create publication supabase_realtime;
    alter default privileges in schema public grant all on tables to anon, authenticated;
    insert into auth.users values ('${A}'), ('${B}');`);
  for (const f of readdirSync('supabase/migrations').sort()) await db.exec(readFileSync(`supabase/migrations/${f}`, 'utf8'));
  await as(A, `insert into projects (id, title) values ('${P}', 'Mine')`);
}, 60_000);

it('keeps each person to their own rows', async () => {
  expect(await as(A, 'select title from projects')).toEqual([{ title: 'Mine' }]);
  expect(await as(B, 'select title from projects')).toEqual([]);
  expect(await as(B, `update projects set title = 'x' returning id`)).toEqual([]);
  expect(await as(B, 'delete from projects returning id')).toEqual([]);
});

it('blocks writing rows for, or attached to, someone else', async () => {
  await expect(as(B, `insert into projects (title, user_id) values ('x', '${A}')`)).rejects.toThrow(/row-level security/);
  await expect(as(B, `insert into tasks (title, project_id) values ('x', '${P}')`)).rejects.toThrow(/foreign key/);
  await expect(as(B, `insert into profiles (id, sleep_week) values ('${A}', '[1,2,3,4,5,6,7]')`)).rejects.toThrow(/row-level security/);
});

it('gives signed-out visitors nothing', async () => {
  for (const t of ['profiles', 'projects', 'tasks', 'routines', 'events', 'facts', 'messages', 'email_settings', 'emails', 'mail_status', 'sent_mail']) {
    await expect(as(null, `select * from ${t}`)).rejects.toThrow(/permission denied/);
  }
});

it('deletes the steps with their project, and only those', async () => {
  await as(A, `insert into tasks (title, project_id) values ('step', '${P}'), ('general', null)`);
  await as(A, 'delete from projects');
  expect(await as(A, 'select title from tasks')).toEqual([{ title: 'general' }]);
});

it('accepts what the app saves for the timetable', async () => {
  await as(A, `insert into routines (title, days, start_time, end_time) values ('Work', '{1,2}', '09:00', '17:00')`);
  await as(A, `insert into events (title, date) values ('Holiday', '2026-12-25')`);
  await expect(as(A, `insert into routines (title, days, start_time, end_time) values ('x', '{7}', '09:00', '17:00')`)).rejects.toThrow(/check/);
  await expect(as(A, `insert into events (title, date, start_time) values ('x', '2026-12-25', '09:00')`)).rejects.toThrow(/check/);
});

it('keeps email private, and lets the mail function do only its own job', async () => {
  const hash = 'a'.repeat(64);
  await as(A, `insert into email_settings (address, timezone, token_hash) values ('me@example.com', 'Europe/London', '${hash}')`);
  await as(A, `insert into emails (gmail_id, sender, subject, received_at, importance, summary) values ('m1', 'Bank', 'Hi', now(), 'high', 's')`);
  expect(await as(B, 'select * from emails')).toEqual([]);
  expect(await as(B, 'select * from email_settings')).toEqual([]);
  await expect(as(A, `insert into mail_status (id) values ('${A}')`)).rejects.toThrow(/permission denied/);
  await expect(as(A, 'select * from sent_mail')).rejects.toThrow(/permission denied/);

  await db.exec('set role service_role');
  try {
    expect((await db.query('select address from email_settings')).rows).toHaveLength(1);
    await db.exec(`insert into sent_mail (user_id, kind, day) values ('${A}', 'itinerary', '2026-12-23')`);
    await expect(db.exec('delete from tasks')).rejects.toThrow(/permission denied/);
    await expect(db.exec('select * from messages')).rejects.toThrow(/permission denied/);
  } finally {
    await db.exec('reset role');
  }
});

it('keeps the times planned for a to-do', async () => {
  await as(A, `insert into tasks (title, due_time, slots) values ('planned', '17:00', '[{"date":"2026-12-26","start":"10:00","end":"11:00"}]')`);
  expect(await as(A, `select due_time, slots from tasks where title = 'planned'`)).toEqual([{ due_time: '17:00:00', slots: [{ date: '2026-12-26', start: '10:00', end: '11:00' }] }]);
  await expect(as(A, `insert into tasks (title, slots) values ('x', '{}')`)).rejects.toThrow(/check/);
});
