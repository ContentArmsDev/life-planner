import { useState } from 'react';
import { usePlanner } from '../lib/planner';
import { addDays } from '../lib/schedule';
import { TaskEditor } from './editors';

const WHEN = [['today', 'Today'], ['tomorrow', 'Tomorrow'], ['none', 'No date']] as const;

/** One line to add a task. `askWhen` adds a choice of day. */
export function QuickAdd({ projectId = null, label, askWhen = false }: { projectId?: string | null; label: string; askWhen?: boolean }) {
  const { save, today } = usePlanner();
  const [title, setTitle] = useState('');
  const [when, setWhen] = useState<(typeof WHEN)[number][0]>('today');
  const [details, setDetails] = useState(false);
  const due_date = !askWhen || when === 'none' ? null : when === 'today' ? today : addDays(today, 1);
  // The dialog holds its own form, so it has to sit outside this one.
  return (
    <>
      <form
        className="quick-add"
        onSubmit={(e) => {
          e.preventDefault();
          if (!title.trim()) return;
          void save('tasks', {
            id: crypto.randomUUID(), project_id: projectId, title: title.trim(), notes: '', priority: 'medium',
            due_date, minutes: null, done_at: null, created_at: new Date().toISOString(),
          });
          setTitle('');
        }}
      >
        <input aria-label={label} placeholder={label} value={title} maxLength={200} onChange={(e) => setTitle(e.target.value)} />
        {askWhen && (
          <select aria-label="When" value={when} onChange={(e) => setWhen(e.target.value as typeof when)}>
            {WHEN.map(([value, name]) => <option key={value} value={value}>{name}</option>)}
          </select>
        )}
        <button type="submit" className="primary">Add</button>
        <button type="button" className="quiet" onClick={() => setDetails(true)}>More details</button>
      </form>
      {details && <TaskEditor task={{ title, project_id: projectId, due_date }} onClose={() => { setDetails(false); setTitle(''); }} />}
    </>
  );
}
