-- Email: what to send and where, a short report on incoming mail, and a record of what was sent.

create table public.email_settings (
  id uuid primary key default auth.uid() references auth.users (id) on delete cascade,
  address text not null check (address ~ '^[^\s@,;]+@[^\s@,;]+$'),
  timezone text not null,
  itinerary boolean not null default true,
  reminder boolean not null default true,
  reminder_time time not null default '17:00',
  -- Only a fingerprint of the code in the Gmail scripts is kept, never the code itself.
  token_hash text not null unique check (token_hash ~ '^[0-9a-f]{64}$')
);

-- A summary of each email. The email itself stays in Gmail.
create table public.emails (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  gmail_id text not null,
  sender text not null,
  subject text not null,
  received_at timestamptz not null,
  importance text not null check (importance in ('high', 'normal', 'low')),
  summary text not null,
  action text not null default '',
  due_date date,
  dismissed boolean not null default false,
  unique (user_id, gmail_id)
);

-- When each script last checked in, so the site can show whether it is working.
create table public.mail_status (
  id uuid primary key references auth.users (id) on delete cascade,
  sender_seen_at timestamptz,
  reader_seen_at timestamptz,
  last_sent_at timestamptz
);

-- One row per email sent, so none goes out twice.
create table public.sent_mail (
  user_id uuid not null references auth.users (id) on delete cascade,
  kind text not null check (kind in ('itinerary', 'reminder')),
  day date not null,
  sent_at timestamptz not null default now(),
  primary key (user_id, kind, day)
);

alter table public.email_settings enable row level security;
alter table public.emails enable row level security;
alter table public.mail_status enable row level security;
alter table public.sent_mail enable row level security;

create policy "own rows" on public.email_settings for all to authenticated
  using (id = (select auth.uid())) with check (id = (select auth.uid()));
create policy "own rows" on public.emails for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "own status" on public.mail_status for select to authenticated
  using (id = (select auth.uid()));

revoke all on public.email_settings, public.emails, public.mail_status, public.sent_mail from anon, authenticated;
grant select, insert, update, delete on public.email_settings, public.emails to authenticated;
grant select on public.mail_status to authenticated;

-- The mail function runs without a signed-in user. It reads the plan and can change only the mail tables.
grant select on public.profiles, public.projects, public.tasks, public.routines, public.events, public.email_settings to service_role;
grant select, insert, update, delete on public.emails, public.mail_status, public.sent_mail to service_role;

alter publication supabase_realtime add table public.email_settings, public.emails, public.mail_status;
