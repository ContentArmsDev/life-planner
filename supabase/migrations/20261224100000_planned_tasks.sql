-- When a to-do has to be finished, and the times set aside for doing it.
alter table public.tasks
  add column if not exists due_time time,
  add column if not exists slots jsonb not null default '[]'
    check (jsonb_typeof(slots) = 'array');
notify pgrst, 'reload schema';
