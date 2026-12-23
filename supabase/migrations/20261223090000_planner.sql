-- Life Planner tables. Every row belongs to one signed-in person, and nobody else can read or change it.

create table public.profiles (
  id uuid primary key default auth.uid() references auth.users (id) on delete cascade,
  name text not null default '',
  sleep_week jsonb not null check (jsonb_typeof(sleep_week) = 'array' and jsonb_array_length(sleep_week) = 7)
);

create table public.projects (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  title text not null check (title <> ''),
  notes text not null default '',
  priority text not null default 'medium' check (priority in ('high', 'medium', 'low')),
  due_date date,
  status text not null default 'active' check (status in ('active', 'done')),
  created_at timestamptz not null default now(),
  unique (id, user_id)
);

create table public.tasks (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  project_id uuid,
  title text not null check (title <> ''),
  notes text not null default '',
  priority text not null default 'medium' check (priority in ('high', 'medium', 'low')),
  due_date date,
  minutes integer check (minutes > 0),
  done_at timestamptz,
  created_at timestamptz not null default now(),
  -- Checks the owner too, so a task can never point at someone else's project.
  foreign key (project_id, user_id) references public.projects (id, user_id) on delete cascade
);

create table public.routines (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  title text not null check (title <> ''),
  days smallint[] not null check (cardinality(days) > 0 and days <@ array[0, 1, 2, 3, 4, 5, 6]::smallint[]),
  start_time time not null,
  end_time time not null check (end_time <> start_time),
  skip_dates date[] not null default '{}'
);

create table public.events (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  title text not null check (title <> ''),
  date date not null,
  end_date date check (end_date >= date),
  start_time time,
  end_time time check (end_time <> start_time),
  check ((start_time is null) = (end_time is null))
);

create table public.facts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  text text not null check (text <> ''),
  created_at timestamptz not null default now()
);

create index on public.projects (user_id);
create index on public.tasks (user_id);
create index on public.tasks (project_id);
create index on public.routines (user_id);
create index on public.events (user_id, date);
create index on public.facts (user_id);

alter table public.profiles enable row level security;
alter table public.projects enable row level security;
alter table public.tasks enable row level security;
alter table public.routines enable row level security;
alter table public.events enable row level security;
alter table public.facts enable row level security;

create policy "own rows" on public.profiles for all to authenticated
  using (id = (select auth.uid())) with check (id = (select auth.uid()));
create policy "own rows" on public.projects for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "own rows" on public.tasks for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "own rows" on public.routines for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "own rows" on public.events for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "own rows" on public.facts for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

revoke all on public.profiles, public.projects, public.tasks, public.routines, public.events, public.facts from anon;
grant select, insert, update, delete
  on public.profiles, public.projects, public.tasks, public.routines, public.events, public.facts to authenticated;

-- Lets the website and other screens update as soon as something changes.
alter publication supabase_realtime
  add table public.profiles, public.projects, public.tasks, public.routines, public.events, public.facts;
