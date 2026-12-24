import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { isOver } from './honest';
import { plannerNow } from './schedule';
import type { Store } from './store';
import { defaultProfile, emptyData, type Data, type Profile, type TableName, type Tables } from './types';

interface Planner {
  data: Data;
  profile: Profile;
  today: string;
  /** Minutes since midnight of `today`. */
  minutes: number;
  error: string | null;
  clearError(): void;
  save<K extends TableName>(table: K, ...rows: Tables[K][]): Promise<boolean>;
  remove(table: TableName, id: string): Promise<boolean>;
  /** Reads the plan again and hands over what it says now. Falls back to what is on the screen if that takes too long. */
  latest(): Promise<Pick<Planner, 'data' | 'profile' | 'today' | 'minutes'>>;
  /** Wipes the conversation. */
  forgetChat(): Promise<boolean>;
}

const Context = createContext<Planner | null>(null);

export function usePlanner(): Planner {
  const value = useContext(Context);
  if (!value) throw new Error('usePlanner needs a PlannerProvider');
  return value;
}

const FAILED = 'That change was not saved. Check your connection and try again.';

const outOfDate = (table: TableName, what = '') => `That needs a small database update first. Run supabase/migrations/${/'color'/.test(what) ? '20261224113000_colours' : table === 'tasks' ? '20261224100000_planned_tasks' : '20261223160000_routine_changes'}.sql in Supabase’s SQL Editor, then try again.`;

export function PlannerProvider({ store, userId, loading, children }: {
  store: Store; userId: string; loading: ReactNode; children: ReactNode;
}) {
  const [data, setData] = useState<Data | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [now, setNow] = useState(() => new Date());
  // A reload that started before a change would bring the old value back, so it is dropped.
  const changes = useRef(0);
  const pending = useRef(0);

  const reload = useCallback(async (): Promise<Data | undefined> => {
    if (pending.current) return;
    const seen = changes.current;
    try {
      const fresh = await store.load();
      if (seen !== changes.current) return;
      setData(fresh);
      return fresh;
    } catch {
      setError('Your plan could not be loaded. Check your connection. It will try again in a minute.');
    }
  }, [store]);

  useEffect(() => {
    void reload();
    const stop = store.watch(() => void reload());
    const refresh = () => {
      if (document.visibilityState !== 'visible') return;
      setNow(new Date());
      void reload();
    };
    document.addEventListener('visibilitychange', refresh);
    const minute = setInterval(refresh, 60_000);
    const clock = setInterval(() => setNow(new Date()), 10_000);
    return () => {
      stop();
      document.removeEventListener('visibilitychange', refresh);
      clearInterval(minute);
      clearInterval(clock);
    };
  }, [store, reload]);

  const change = useCallback(async (table: TableName, apply: (d: Data) => Data, write: () => Promise<void>) => {
    changes.current++;
    pending.current++;
    setData((d) => apply(d ?? emptyData()));
    let ok = true;
    try {
      await write();
      setError(null);
    } catch (e) {
      ok = false;
      // "No such column": the site is newer than the database.
      setError((e as { code?: string } | null)?.code === 'PGRST204' ? outOfDate(table, String((e as { message?: string }).message)) : FAILED);
    }
    pending.current--;
    if (!ok) await reload();
    return ok;
  }, [reload]);

  const save = useCallback(<K extends TableName>(table: K, ...rows: Tables[K][]) =>
    change(table, (d) => {
      const kept = (d[table] as { id: string }[]).filter((r) => !rows.some((n) => n.id === r.id));
      return { ...d, [table]: [...kept, ...rows] };
    }, () => store.save(table, rows)), [change, store]);

  const remove = useCallback((table: TableName, id: string) =>
    change(table, (d) => {
      const next = { ...d, [table]: (d[table] as { id: string }[]).filter((r) => r.id !== id) };
      if (table === 'projects') next.tasks = next.tasks.filter((t) => t.project_id !== id);
      return next;
    }, () => store.remove(table, id)), [change, store]);

  const shown = useRef<Data>(emptyData());
  if (data) shown.current = data;
  const latest = useCallback(async () => {
    const late = new Promise<undefined>((resolve) => setTimeout(resolve, 2500));
    const fresh = (await Promise.race([reload(), late])) ?? shown.current;
    const profile = { ...defaultProfile(userId), ...fresh.profiles[0] };
    const { date, minutes } = plannerNow(profile, new Date());
    return { data: fresh, profile, today: date, minutes };
  }, [reload, userId]);

  const forgetChat = useCallback(async () => {
    const newest = shown.current.messages.map((m) => m.created_at).sort((a, b) => Date.parse(a) - Date.parse(b)).at(-1);
    if (!newest) return true;
    return change('messages', (d) => ({ ...d, messages: d.messages.filter((m) => Date.parse(m.created_at) > Date.parse(newest)) }), () => store.forgetChat(newest));
  }, [change, store]);

  // Ten quiet minutes end the conversation, so that old talk isn't mistaken for the plan.
  const over = !!data && isOver(data.messages, now.getTime());
  useEffect(() => { if (over) void forgetChat(); }, [over, forgetChat]);

  const value = useMemo<Planner | null>(() => {
    if (!data) return null;
    const profile = { ...defaultProfile(userId), ...data.profiles[0] };
    const { date, minutes } = plannerNow(profile, now);
    return { data, profile, today: date, minutes, error, clearError: () => setError(null), save, remove, latest, forgetChat };
  }, [data, userId, now, error, save, remove, latest, forgetChat]);

  if (!value) return <>{error ? <p className="notice" role="alert">{error}</p> : loading}</>;
  return <Context value={value}>{children}</Context>;
}
