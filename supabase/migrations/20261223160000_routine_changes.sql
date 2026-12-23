-- Spells when the normal routine doesn't hold, such as a holiday, new hours or a week of early shifts.
alter table public.profiles
  add column if not exists changes jsonb not null default '[]'
    check (jsonb_typeof(changes) = 'array');
notify pgrst, 'reload schema';
