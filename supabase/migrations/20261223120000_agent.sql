-- What the agent may do without asking, the day the good morning message was last shown, and the conversation.

alter table public.profiles
  add column permissions jsonb not null default '{"add": "do", "change": "do", "delete": "ask"}'
    check (jsonb_typeof(permissions) = 'object'),
  add column greeted_on date;

create table public.messages (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  role text not null check (role in ('user', 'assistant')),
  text text not null check (text <> ''),
  created_at timestamptz not null default now()
);

create index on public.messages (user_id, created_at);
alter table public.messages enable row level security;
create policy "own rows" on public.messages for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
revoke all on public.messages from anon;
grant select, insert, update, delete on public.messages to authenticated;
alter publication supabase_realtime add table public.messages;
