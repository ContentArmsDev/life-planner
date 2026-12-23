import { useState } from 'react';
import { usePlanner } from '../lib/planner';
import { describeDate, describeDateInline, formatLength } from '../lib/schedule';
import type { Task } from '../lib/types';
import { TaskEditor } from './editors';
import { calm, flySeed } from './World';

export function TaskRow({ task, showProject = true }: { task: Task; showProject?: boolean }) {
  const { data, save, today } = usePlanner();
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
        <span className="task-title">{task.title}</span>
        <span className="task-meta">
          {task.due_date && <span className={late ? 'late' : ''}>{late ? `Was due ${describeDateInline(task.due_date, today)}` : describeDate(task.due_date, today)}</span>}
          {task.priority !== 'medium' && <span className={`priority ${task.priority}`}>{task.priority === 'high' ? 'High priority' : 'Low priority'}</span>}
          {task.minutes && <span>{formatLength(task.minutes)}</span>}
          {project && <span>{project.title}</span>}
        </span>
      </button>
      {editing && <TaskEditor task={task} onClose={() => setEditing(false)} />}
    </li>
  );
}
