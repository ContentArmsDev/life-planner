import { useState } from 'react';
import { describeSlot, isPast, nextSlot, wasMissed } from '../lib/arrange';
import { colorOf } from '../lib/colors';
import { usePlanner } from '../lib/planner';
import { describeDateInline, formatLength } from '../lib/schedule';
import type { Task } from '../lib/types';
import { TaskEditor } from './editors';
import { calm, flySeed } from './World';

export function TaskRow({ task, showProject = true }: { task: Task; showProject?: boolean }) {
  const { data, save, today, minutes } = usePlanner();
  const [editing, setEditing] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const setDone = (box: HTMLInputElement) => {
    const done_at = box.checked ? new Date().toISOString() : null;
    const finish = () => void save('tasks', { ...task, done_at }).then(() => setLeaving(false));
    if (!done_at || calm.matches) return finish();
    flySeed(box);
    setLeaving(true);
    setTimeout(finish, 380);
  };
  const project = showProject && data.projects.find((p) => p.id === task.project_id);
  const late = !task.done_at && task.due_date !== null && task.due_date < today;
  const now = { today, minutes };
  const planned = !task.done_at && nextSlot(task, now);
  const more = (task.slots ?? []).filter((s) => !isPast(s, now)).length - 1;
  return (
    <li className={`task ${task.done_at ? 'is-done' : ''} ${leaving ? 'is-leaving' : ''}`}>
      <input
        type="checkbox"
        aria-label={`Done: ${task.title}`}
        checked={leaving || !!task.done_at}
        disabled={leaving}
        onChange={(e) => setDone(e.target)}
      />
      <button type="button" className="task-body" onClick={() => setEditing(true)}>
        <span className="task-title"><i className={`swatch c-${colorOf(task)}`} />{task.title}</span>
        <span className="task-meta">
          {task.due_date && <span className={late ? 'late' : ''}>{late ? `Was due ${describeDateInline(task.due_date, today)}` : `Due ${describeDateInline(task.due_date, today)}`}{task.due_time && ` by ${task.due_time.slice(0, 5)}`}</span>}
          {planned && <span className="planned">Planned {describeSlot(planned, today).replace(/^(Today|Tomorrow)/, (w) => w.toLowerCase())}{more > 0 && `, and ${more} more`}</span>}
          {wasMissed(task, now) && <span className="late">Missed its time</span>}
          {task.priority !== 'medium' && <span className={`priority ${task.priority}`}>{task.priority === 'high' ? 'High priority' : 'Low priority'}</span>}
          {task.minutes && <span>{formatLength(task.minutes)}</span>}
          {project && <span>{project.title}</span>}
        </span>
      </button>
      {editing && <TaskEditor task={task} onClose={() => setEditing(false)} />}
    </li>
  );
}
