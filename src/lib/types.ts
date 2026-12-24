export type Priority = 'high' | 'medium' | 'low';

export interface Project {
  id: string;
  title: string;
  notes: string;
  priority: Priority;
  due_date: string | null;
  status: 'active' | 'done';
  created_at: string;
}

/** Time set aside for a to-do. */
export interface Slot {
  date: string;
  start: string;
  end: string;
  /** You chose this time, so nothing moves it by itself. */
  fixed?: true;
}

export interface Task {
  id: string;
  /** Null for a general task that belongs to no project. */
  project_id: string | null;
  title: string;
  notes: string;
  priority: Priority;
  due_date: string | null;
  minutes: number | null;
  done_at: string | null;
  created_at: string;
  /** Both are missing until the planned tasks SQL file has been run. */
  due_time?: string | null;
  slots?: Slot[];
  /** Missing or null when the app picks one from the title. */
  color?: string | null;
}

/** Something that happens at the same time every week. */
export interface Routine {
  id: string;
  title: string;
  /** 0 is Sunday, as in Date.getDay(). */
  days: number[];
  start_time: string;
  /** An end at or before the start means the next day. */
  end_time: string;
  skip_dates: string[];
  /** Missing or null when the app picks one from the title. */
  color?: string | null;
}

/** A one-off. All-day events have no times and may span several dates. */
export interface OneOff {
  id: string;
  title: string;
  date: string;
  end_date: string | null;
  start_time: string | null;
  end_time: string | null;
  /** Missing or null when the app picks one from the title. */
  color?: string | null;
}

export interface Fact {
  id: string;
  text: string;
  created_at: string;
}

export interface SleepDay {
  wake: string;
  sleep: string;
}

/** A spell when the normal routine doesn't hold, such as a holiday or a week of early shifts. */
export interface RoutineChange {
  id: string;
  title: string;
  from: string;
  /** The last day, or null while it has no end yet. */
  to: string | null;
  /** Weekly activities that stop meanwhile, by id. */
  off: 'all' | string[];
  /** Weekly activities at other times. Without days, it keeps its own. */
  times: { routine: string; days?: number[]; start: string; end: string }[];
  /** Weekly activities that only happen meanwhile. */
  extra: { title: string; days: number[]; start: string; end: string }[];
  sleep: (Partial<SleepDay> & { days?: number[] }) | null;
}

export interface Profile {
  id: string;
  name: string;
  /** Seven entries, Sunday first. A sleep time at or before waking means after midnight. */
  sleep_week: SleepDay[];
  permissions: Permissions;
  /** Missing until the routine changes SQL file has been run. In the order they were made: later ones win. */
  changes?: RoutineChange[];
  /** The last day the good morning message was seen. */
  greeted_on: string | null;
}

/** Whether the agent goes ahead with a kind of change or asks first. */
export type Permission = 'do' | 'ask';
export type Permissions = Record<'add' | 'change' | 'delete', Permission>;

export interface Message {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  created_at: string;
}

export interface EmailSettings {
  id: string;
  address: string;
  timezone: string;
  itinerary: boolean;
  reminder: boolean;
  reminder_time: string;
  token_hash: string;
}

/** A summary of an email in Gmail, written by the mail function. */
export interface Email {
  id: string;
  gmail_id: string;
  sender: string;
  subject: string;
  received_at: string;
  importance: 'high' | 'normal' | 'low';
  summary: string;
  action: string;
  due_date: string | null;
  dismissed: boolean;
}

export interface MailStatus {
  id: string;
  sender_seen_at: string | null;
  reader_seen_at: string | null;
  last_sent_at: string | null;
}

export interface Tables {
  profiles: Profile;
  projects: Project;
  tasks: Task;
  routines: Routine;
  events: OneOff;
  facts: Fact;
  messages: Message;
  email_settings: EmailSettings;
  emails: Email;
  mail_status: MailStatus;
}

export type TableName = keyof Tables;
export type Data = { [K in TableName]: Tables[K][] };

/** Parents come first, so rows can be inserted in this order. */
export const TABLES: TableName[] = ['profiles', 'projects', 'tasks', 'routines', 'events', 'facts', 'messages', 'email_settings', 'emails', 'mail_status'];

export const emptyData = (): Data => ({
  profiles: [], projects: [], tasks: [], routines: [], events: [], facts: [], messages: [], email_settings: [], emails: [], mail_status: [],
});

export const defaultProfile = (id: string): Profile => ({
  id,
  name: '',
  sleep_week: Array.from({ length: 7 }, () => ({ wake: '07:00', sleep: '23:00' })),
  permissions: { add: 'do', change: 'do', delete: 'ask' },
  greeted_on: null,
});
