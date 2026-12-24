-- A colour chosen for a to-do, event or weekly activity. Empty means the app picks one from its name.
alter table public.tasks add column if not exists color text;
alter table public.events add column if not exists color text;
alter table public.routines add column if not exists color text;
notify pgrst, 'reload schema';
