import { useState } from 'react';
import { placeTask } from '../lib/arrange';
import { usePlanner } from '../lib/planner';
import { addDays, formatLength } from '../lib/schedule';
import type { Task } from '../lib/types';
import { TaskEditor } from './editors';

const WHEN = [['today', 'Due today'], ['tomorrow', 'Due tomorrow'], ['week', 'Within a week'], ['none', 'No due date']] as const;
const LENGTHS = [15, 30, 45, 60, 90, 120, 180, 240];

/** One line to add a task. `askWhen` adds its due date and length, and Clawd then finds a time for it. */
export function QuickAdd({ projectId = null, label, askWhen = false }: { projectId?: string | null; label: string; askWhen?: boolean }) {
  const { data, profile, minutes: now, save, today } = usePlanner();
  const [minutes, setMinutes] = useState<number | null>(null);
  const [trouble, setTrouble] = useState('');
  const [title, setTitle] = useState('');
  const [when, setWhen] = useState<(typeof WHEN)[number][0]>('today');
  const [details, setDetails] = useState(false);
  const due_date = !askWhen || when === 'none' ? null : addDays(today, { today: 0, tomorrow: 1, week: 7 }[when]);
  // The dialog holds its own form, so it has to sit outside this one.
  return (
    <>
      <form
        className="quick-add"
        onSubmit={(e) => {
          e.preventDefault();
          if (!title.trim()) return;
          const task: Task = {
            id: crypto.randomUUID(), project_id: projectId, title: title.trim(), notes: '', priority: 'medium',
            due_date, minutes, done_at: null, created_at: new Date().toISOString(), due_time: null, slots: [],
          };
          const placed = minutes ? placeTask({ today, minutes: now, profile, routines: data.routines, events: data.events, tasks: data.tasks }, task) : [task];
          setTrouble(placed ? '' : `Added, but there’s no free time for “${task.title}” before it’s due.`);
          void save('tasks', ...(placed ?? [task]));
          setTitle('');
        }}
      >
        <input aria-label={label} placeholder={label} value={title} maxLength={200} onChange={(e) => setTitle(e.target.value)} />
        {askWhen && (
          <select aria-label="When" value={when} onChange={(e) => setWhen(e.target.value as typeof when)}>
            {WHEN.map(([value, name]) => <option key={value} value={value}>{name}</option>)}
          </select>
        )}
        {askWhen && (
          <select aria-label="How long it takes" value={minutes ?? ''} onChange={(e) => setMinutes(Number(e.target.value) || null)}>
            <option value="">Any length</option>
            {LENGTHS.map((n) => <option key={n} value={n}>{formatLength(n)}</option>)}
          </select>
        )}
        <button type="submit" className="primary">Add</button>
        <button type="button" className="quiet" onClick={() => setDetails(true)}>More details</button>
      </form>
      {trouble && <p role="status">{trouble}</p>}
      {details && <TaskEditor task={{ title, project_id: projectId, due_date, minutes }} onClose={() => { setDetails(false); setTitle(''); }} />}
    </>
  );
}
