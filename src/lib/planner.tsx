import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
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
}

const Context = createContext<Planner | null>(null);

export function usePlanner(): Planner {
  const value = useContext(Context);
  if (!value) throw new Error('usePlanner needs a PlannerProvider');
  return value;
}

const FAILED = 'That change was not saved. Check your connection and try again.';

const OUT_OF_DATE = 'That needs a small database update first. Run supabase/migrations/20261223160000_routine_changes.sql in Supabase’s SQL Editor, then try again.';

export function PlannerProvider({ store, userId, loading, children }: {
  store: Store; userId: string; loading: ReactNode; children: ReactNode;
}) {
  const [data, setData] = useState<Data | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [now, setNow] = useState(() => new Date());
  // A reload that started before a change would bring the old value back, so it is dropped.
  const changes = useRef(0);
  const pending = useRef(0);

  const reload = useCallback(async () => {
    if (pending.current) return;
    const seen = changes.current;
    try {
      const fresh = await store.load();
      if (seen === changes.current) setData(fresh);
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

  const change = useCallback(async (apply: (d: Data) => Data, write: () => Promise<void>) => {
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
      setError((e as { code?: string } | null)?.code === 'PGRST204' ? OUT_OF_DATE : FAILED);
    }
    pending.current--;
    if (!ok) await reload();
    return ok;
  }, [reload]);

  const save = useCallback(<K extends TableName>(table: K, ...rows: Tables[K][]) =>
    change((d) => {
      const kept = (d[table] as { id: string }[]).filter((r) => !rows.some((n) => n.id === r.id));
      return { ...d, [table]: [...kept, ...rows] };
    }, () => store.save(table, rows)), [change, store]);

  const remove = useCallback((table: TableName, id: string) =>
    change((d) => {
      const next = { ...d, [table]: (d[table] as { id: string }[]).filter((r) => r.id !== id) };
      if (table === 'projects') next.tasks = next.tasks.filter((t) => t.project_id !== id);
      return next;
    }, () => store.remove(table, id)), [change, store]);

  const value = useMemo<Planner | null>(() => {
    if (!data) return null;
    const profile = { ...defaultProfile(userId), ...data.profiles[0] };
    const { date, minutes } = plannerNow(profile, now);
    return { data, profile, today: date, minutes, error, clearError: () => setError(null), save, remove };
  }, [data, userId, now, error, save, remove]);

  if (!value) return <>{error ? <p className="notice" role="alert">{error}</p> : loading}</>;
  return <Context value={value}>{children}</Context>;
}
