import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { emptyData, TABLES, type Data, type TableName, type Tables, type Task } from './types';

/** Where rows are kept. The app talks only to this, so screens don't care which one is in use. */
export interface Store {
  load(): Promise<Data>;
  save<K extends TableName>(table: K, rows: Tables[K][]): Promise<void>;
  remove(table: TableName, id: string): Promise<void>;
  /** Deletes the messages up to and including this time. */
  forgetChat(upTo: string): Promise<void>;
  /** Calls back when another device or tab changes something. Returns a function that stops listening. */
  watch(onChange: () => void): () => void;
}

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string | undefined;

/** Null until the Supabase details are filled in; the app then saves in this browser only. */
export const supabase: SupabaseClient | null =
  url && key ? createClient(url, key, { auth: { flowType: 'pkce' } }) : null;

const LOCAL_KEY = 'life-planner';

const MAIL_TABLES: TableName[] = ['email_settings', 'emails', 'mail_status'];
/** "No such table", from the API and from Postgres. */
const MISSING = ['PGRST205', '42P01'];

export const localStore: Store = {
  async load() {
    const raw = localStorage.getItem(LOCAL_KEY);
    return raw ? { ...emptyData(), ...(JSON.parse(raw) as Partial<Data>) } : emptyData();
  },
  async save(table, rows) {
    const data = await this.load();
    const kept = (data[table] as { id: string }[]).filter((r) => !rows.some((n) => n.id === r.id));
    localStorage.setItem(LOCAL_KEY, JSON.stringify({ ...data, [table]: [...kept, ...rows] }));
  },
  async remove(table, id) {
    const data = await this.load();
    const next = { ...data, [table]: (data[table] as { id: string }[]).filter((r) => r.id !== id) };
    if (table === 'projects') next.tasks = next.tasks.filter((t) => t.project_id !== id);
    localStorage.setItem(LOCAL_KEY, JSON.stringify(next));
  },
  async forgetChat(upTo) {
    const data = await this.load();
    localStorage.setItem(LOCAL_KEY, JSON.stringify({ ...data, messages: data.messages.filter((m) => Date.parse(m.created_at) > Date.parse(upTo)) }));
  },
  watch(onChange) {
    const listen = (e: StorageEvent) => e.key === LOCAL_KEY && onChange();
    window.addEventListener('storage', listen);
    return () => window.removeEventListener('storage', listen);
  },
};

export function cloudStore(db: SupabaseClient): Store {
  return {
    async load() {
      const data = emptyData();
      await Promise.all(
        TABLES.map(async (table) => {
          // Supabase returns at most 1,000 rows per request.
          const rows: unknown[] = [];
          if (table === 'messages') {
            const { data: recent, error } = await db.from(table).select('*').order('created_at', { ascending: false }).limit(100);
            if (error) throw error;
            data.messages = recent;
            return;
          }
          for (;;) {
            const { data: page, error } = await db.from(table).select('*').order('id').range(rows.length, rows.length + 999);
            // The site can be updated before its newest database file has been run. Everything else should still work.
            if (error && MAIL_TABLES.includes(table) && MISSING.includes(error.code)) return;
            if (error) throw error;
            rows.push(...page);
            if (page.length < 1000) break;
          }
          (data as Record<TableName, unknown[]>)[table] = rows;
        }),
      );
      return data;
    },
    async save(table, rows) {
      let { error } = await db.from(table).upsert(rows as never[]);
      // Before the planned tasks SQL file has been run, a to-do without a time can still be saved the old way.
      if (error?.code === 'PGRST204' && table === 'tasks' && (rows as Task[]).every((t) => !t.slots?.length && !t.due_time)) {
        ({ error } = await db.from(table).upsert((rows as Task[]).map(({ slots: _, due_time: __, ...t }) => t) as never[]));
      }
      if (error) throw error;
    },
    async forgetChat(upTo) {
      const { error } = await db.from('messages').delete().lte('created_at', upTo);
      if (error) throw error;
    },
    async remove(table, id) {
      const { error } = await db.from(table).delete().eq('id', id);
      if (error) throw error;
    },
    watch(onChange) {
      let timer: ReturnType<typeof setTimeout>;
      const soon = () => {
        clearTimeout(timer);
        timer = setTimeout(onChange, 300);
      };
      const channel = db.channel('planner').on('postgres_changes', { event: '*', schema: 'public' }, soon).subscribe();
      return () => {
        clearTimeout(timer);
        void db.removeChannel(channel);
      };
    },
  };
}
