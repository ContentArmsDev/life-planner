import { addDays, allDayOn, awakeWindow, blocksFor, byUrgency, freeGaps, suggestStep, type Block } from './schedule';
import type { Email, OneOff, Profile, Project, Routine, Task } from './types';

export interface PlanRows {
  projects: Project[];
  tasks: Task[];
  routines: Routine[];
  events: OneOff[];
  emails: Email[];
}

/** Open tasks that count: a finished project's leftovers don't. */
function openTasks({ projects, tasks }: PlanRows): Task[] {
  const active = new Set(projects.filter((p) => p.status === 'active').map((p) => p.id));
  return tasks.filter((t) => !t.done_at && (!t.project_id || active.has(t.project_id))).sort(byUrgency);
}

export const importantEmails = (emails: Email[]) =>
  emails.filter((e) => e.importance === 'high' && !e.dismissed).sort((a, b) => b.received_at.localeCompare(a.received_at));

/** What the good morning message and the itinerary email both say. */
export function dayBrief(profile: Profile, rows: PlanRows, today: string, minutes: number) {
  const awake = awakeWindow(profile, today);
  const blocks: Block[] = blocksFor(today, awake, rows.routines, rows.events, profile.changes, openTasks(rows));
  const left = blocks.filter((b) => b.end > minutes);
  const free = freeGaps({ start: Math.max(minutes, awake.start), end: awake.end }, left);
  const longest = Math.max(0, ...free.map((g) => g.end - g.start));
  return {
    awake, blocks, left, longest,
    allDay: allDayOn(today, rows.events),
    due: openTasks(rows).filter((t) => t.due_date && t.due_date <= today),
    idea: longest ? suggestStep(rows.projects, rows.tasks, today, longest) : null,
    emails: importantEmails(rows.emails),
  };
}

/** Things worth a nudge later in the day: anything due by now, and high-priority tasks due tomorrow. */
export const stillToDo = (rows: PlanRows, today: string) =>
  openTasks(rows).filter((t) => t.due_date && (t.due_date <= today || (t.priority === 'high' && t.due_date === addDays(today, 1))));
