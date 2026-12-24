import { useState } from 'react';
import { clashes, nextSlot, placeTask } from '../lib/arrange';
import { autoColor, COLOR_NAMES, COLORS, isColor, type Color } from '../lib/colors';
import { usePlanner } from '../lib/planner';
import { changesOn, DAY_NAMES, describeDateInline, formatMinutes, toMinutes } from '../lib/schedule';
import type { OneOff, Priority, Project, Routine, Task } from '../lib/types';
import { Dialog, Field } from './Dialog';

type Draft<T> = Partial<T>;

function PriorityField({ value, onChange }: { value: Priority; onChange(p: Priority): void }) {
  return (
    <Field label="Priority">
      <select value={value} onChange={(e) => onChange(e.target.value as Priority)}>
        <option value="high">High</option>
        <option value="medium">Medium</option>
        <option value="low">Low</option>
      </select>
    </Field>
  );
}

function ColorField({ row, set }: { row: { title: string; color?: string | null }; set(color: Color | null): void }) {
  const chosen = isColor(row.color) ? row.color : null;
  return (
    <fieldset className="colors">
      <legend>Colour</legend>
      <label className="auto"><input type="radio" name="color" checked={!chosen} onChange={() => set(null)} /><span className={`c-${autoColor(row.title)}`}>Clawd picks</span></label>
      {COLOR_NAMES.map((c) => (
        <label key={c} title={COLORS[c].name}><input type="radio" name="color" aria-label={COLORS[c].name} checked={chosen === c} onChange={() => set(c)} /><span className={`c-${c}`} /></label>
      ))}
    </fieldset>
  );
}

export function TaskEditor({ task, onClose }: { task: Draft<Task>; onClose(): void }) {
  const { data, profile, today, minutes, save, remove } = usePlanner();
  const [t, set] = useState<Task>(() => ({
    id: crypto.randomUUID(), project_id: null, title: '', notes: '', priority: 'medium',
    due_date: null, minutes: null, done_at: null, created_at: new Date().toISOString(), due_time: null, slots: [], ...task,
  }));
  const plan = { today, minutes, profile, routines: data.routines, events: data.events, tasks: data.tasks };
  const next = nextSlot(t, plan);
  const [when, setWhen] = useState<'clawd' | 'me' | 'none'>(next?.fixed ? 'me' : next || !task.id || t.slots?.length ? 'clawd' : 'none');
  const [own, setOwn] = useState({ date: next?.date ?? t.due_date ?? today, start: next?.start ?? '' });

  /** The to-do with its time, and any others that had to move for it. */
  const planned = (row: Task): Task[] | string => {
    if (row.done_at) return [row];
    if (when === 'none') return [{ ...row, slots: [] }];
    if (when === 'me') {
      if (!own.date || !own.start) return 'Choose the day and time you want to do it.';
      const start = own.start.slice(0, 5);
      const slot = { date: own.date, start, end: formatMinutes(toMinutes(start) + (row.minutes ?? 30)), fixed: true as const };
      const same = next?.date === slot.date && next.start === start;
      const others = same ? [] : clashes(plan, slot, row.id);
      if (others.length) return `That overlaps with ${others.map((b) => b.title).join(' and ')}.`;
      return [{ ...row, slots: [slot] }];
    }
    // No length means there is nothing to fit in.
    if (!row.minutes) return row.due_date || t.slots?.length ? 'Say how many minutes it takes, so that Clawd can find a time. Or choose “No set time”.' : [{ ...row, slots: [] }];
    const kept = next && !next.fixed && row.minutes === task.minutes && row.due_date === task.due_date && (row.due_time ?? null) === (task.due_time ?? null);
    if (kept) return [row];
    return placeTask(plan, row) ?? 'There’s no free time for that before it’s due. Give it a later date or fewer minutes, or choose “No set time”.';
  };
  return (
    <Dialog
      title={task.id ? 'Edit task' : 'Add a task'}
      saveLabel={task.id ? 'Save task' : 'Add task'}
      onClose={onClose}
      onSave={() => {
        const title = t.title.trim();
        if (!title) return 'Give the task a name.';
        const rows = planned({ ...t, title });
        if (typeof rows === 'string') return rows;
        void save('tasks', ...rows);
      }}
      remove={task.id ? { label: 'Delete task', confirm: 'Delete this task? It cannot be brought back.', run: () => void remove('tasks', t.id) } : undefined}
    >
      <Field label="Task"><input autoFocus value={t.title} maxLength={200} onChange={(e) => set({ ...t, title: e.target.value })} /></Field>
      <Field label="Project">
        <select value={t.project_id ?? ''} onChange={(e) => set({ ...t, project_id: e.target.value || null })}>
          <option value="">No project</option>
          {data.projects.filter((p) => p.status === 'active' || p.id === t.project_id).map((p) => <option key={p.id} value={p.id}>{p.title}</option>)}
        </select>
      </Field>
      <div className="row">
        <Field label="Due date"><input type="date" value={t.due_date ?? ''} onChange={(e) => set({ ...t, due_date: e.target.value || null })} /></Field>
        <Field label="By (optional)"><input type="time" value={t.due_time?.slice(0, 5) ?? ''} onChange={(e) => set({ ...t, due_time: e.target.value || null })} /></Field>
        <PriorityField value={t.priority} onChange={(priority) => set({ ...t, priority })} />
        <Field label="Minutes needed">
          <input type="number" min={1} max={1440} step={1} value={t.minutes ?? ''} onChange={(e) => set({ ...t, minutes: e.target.valueAsNumber || null })} />
        </Field>
      </div>
      <fieldset className="choice">
        <legend>When to do it</legend>
        {([['clawd', 'Clawd finds the best time'], ['me', 'I’ll choose'], ['none', 'No set time']] as const).map(([value, name]) => (
          <label key={value} className="check"><input type="radio" name="when" checked={when === value} onChange={() => setWhen(value)} />{name}</label>
        ))}
      </fieldset>
      {when === 'me' && (
        <div className="row">
          <Field label="Day"><input type="date" min={today} value={own.date} onChange={(e) => setOwn({ ...own, date: e.target.value })} /></Field>
          <Field label="Starts"><input type="time" value={own.start.slice(0, 5)} onChange={(e) => setOwn({ ...own, start: e.target.value })} /></Field>
        </div>
      )}
      <ColorField row={t} set={(color) => set({ ...t, color })} />
      <Field label="Notes"><textarea rows={3} value={t.notes} onChange={(e) => set({ ...t, notes: e.target.value })} /></Field>
    </Dialog>
  );
}

export function ProjectEditor({ project, onClose }: { project: Draft<Project>; onClose(): void }) {
  const { data, save, remove } = usePlanner();
  const [p, set] = useState<Project>(() => ({
    id: crypto.randomUUID(), title: '', notes: '', priority: 'medium', due_date: null,
    status: 'active', created_at: new Date().toISOString(), ...project,
  }));
  const steps = data.tasks.filter((t) => t.project_id === p.id).length;
  return (
    <Dialog
      title={project.id ? 'Edit project' : 'Plant a project'}
      saveLabel={project.id ? 'Save project' : 'Plant project'}
      onClose={onClose}
      onSave={() => {
        const title = p.title.trim();
        if (!title) return 'Give the project a name.';
        void save('projects', { ...p, title });
      }}
      remove={project.id ? {
        label: 'Delete project',
        confirm: steps ? `Delete this project and its ${steps} ${steps === 1 ? 'step' : 'steps'}? They cannot be brought back.` : 'Delete this project? It cannot be brought back.',
        run: () => void remove('projects', p.id),
      } : undefined}
    >
      <Field label="Project"><input autoFocus value={p.title} maxLength={200} onChange={(e) => set({ ...p, title: e.target.value })} /></Field>
      <div className="row">
        <Field label="Finish by" hint="Leave empty if there is no rush."><input type="date" value={p.due_date ?? ''} onChange={(e) => set({ ...p, due_date: e.target.value || null })} /></Field>
        <PriorityField value={p.priority} onChange={(priority) => set({ ...p, priority })} />
      </div>
      <Field label="Notes"><textarea rows={4} value={p.notes} onChange={(e) => set({ ...p, notes: e.target.value })} /></Field>
    </Dialog>
  );
}

/** `date` is the occurrence that was opened, so a single week can be skipped. */
export function RoutineEditor({ routine, date, onClose }: { routine: Draft<Routine>; date?: string; onClose(): void }) {
  const { profile, save, remove, today } = usePlanner();
  const spell = date && changesOn(date, profile.changes).findLast((c) => c.times.some((t) => t.routine === routine.id));
  const [r, set] = useState<Routine>(() => ({
    id: crypto.randomUUID(), title: '', days: [], start_time: '09:00', end_time: '10:00', skip_dates: [], ...routine,
  }));
  const toggle = (d: number) => set({ ...r, days: r.days.includes(d) ? r.days.filter((x) => x !== d) : [...r.days, d].sort() });
  return (
    <Dialog
      title={routine.id ? 'Edit weekly activity' : 'Add a weekly activity'}
      saveLabel={routine.id ? 'Save activity' : 'Add activity'}
      onClose={onClose}
      onSave={() => {
        const title = r.title.trim();
        if (!title) return 'Give the activity a name.';
        if (!r.days.length) return 'Choose at least one day.';
        if (!r.start_time || !r.end_time) return 'Set a start and an end time.';
        if (r.start_time.slice(0, 5) === r.end_time.slice(0, 5)) return 'The start and end times are the same.';
        void save('routines', { ...r, title });
      }}
      extra={routine.id && date && (
        <button type="button" onClick={() => { void save('routines', { ...(routine as Routine), skip_dates: [...r.skip_dates, date] }); onClose(); }}>
          Skip {describeDateInline(date, today)}
        </button>
      )}
      remove={routine.id ? { label: 'Delete activity', confirm: 'Delete this activity from every week? It cannot be brought back.', run: () => void remove('routines', r.id) } : undefined}
    >
      {spell && <p>These are the usual times. “{spell.title}” has its own for now, which you can change in your week.</p>}
      <Field label="Activity"><input autoFocus value={r.title} maxLength={200} placeholder="Work, school, gym" onChange={(e) => set({ ...r, title: e.target.value })} /></Field>
      <fieldset className="days">
        <legend>Days</legend>
        {[1, 2, 3, 4, 5, 6, 0].map((d) => (
          <label key={d}><input type="checkbox" checked={r.days.includes(d)} onChange={() => toggle(d)} /><span>{DAY_NAMES[d]!.slice(0, 3)}</span></label>
        ))}
      </fieldset>
      <div className="row">
        <Field label="Starts"><input type="time" value={r.start_time.slice(0, 5)} onChange={(e) => set({ ...r, start_time: e.target.value })} /></Field>
        <Field label="Ends" hint={r.end_time && r.end_time.slice(0, 5) < r.start_time.slice(0, 5) ? 'Ends the next day.' : undefined}>
          <input type="time" value={r.end_time.slice(0, 5)} onChange={(e) => set({ ...r, end_time: e.target.value })} />
        </Field>
      </div>
      <ColorField row={r} set={(color) => set({ ...r, color })} />
      {r.skip_dates.filter((d) => d >= today).sort().map((d) => (
        <p key={d} className="skipped">
          Skipped on {describeDateInline(d, today)}
          <button type="button" className="quiet" onClick={() => set({ ...r, skip_dates: r.skip_dates.filter((x) => x !== d) })}>Put it back</button>
        </p>
      ))}
    </Dialog>
  );
}

export function EventEditor({ event, onClose }: { event: Draft<OneOff>; onClose(): void }) {
  const { save, remove, today } = usePlanner();
  const [e, set] = useState<OneOff>(() => ({
    id: crypto.randomUUID(), title: '', date: today, end_date: null, start_time: '12:00', end_time: '13:00', ...event,
  }));
  const allDay = e.start_time === null;
  return (
    <Dialog
      title={event.id ? 'Edit event' : 'Add an event'}
      saveLabel={event.id ? 'Save event' : 'Add event'}
      onClose={onClose}
      onSave={() => {
        const title = e.title.trim();
        if (!title) return 'Give the event a name.';
        if (!e.date) return 'Choose a date.';
        if (allDay && e.end_date && e.end_date < e.date) return 'The last day is before the first day.';
        if (!allDay && (!e.start_time || !e.end_time)) return 'Set a start and an end time.';
        if (!allDay && e.start_time!.slice(0, 5) === e.end_time!.slice(0, 5)) return 'The start and end times are the same.';
        void save('events', { ...e, title, end_date: allDay ? e.end_date : null });
      }}
      remove={event.id ? { label: 'Delete event', confirm: 'Delete this event? It cannot be brought back.', run: () => void remove('events', e.id) } : undefined}
    >
      <Field label="Event"><input autoFocus value={e.title} maxLength={200} placeholder="Dentist, birthday, trip" onChange={(x) => set({ ...e, title: x.target.value })} /></Field>
      <label className="check">
        <input type="checkbox" checked={allDay} onChange={(x) => set({ ...e, start_time: x.target.checked ? null : '12:00', end_time: x.target.checked ? null : '13:00' })} />
        All day
      </label>
      <div className="row">
        <Field label={allDay ? 'First day' : 'Date'}><input type="date" value={e.date} onChange={(x) => set({ ...e, date: x.target.value })} /></Field>
        {allDay ? (
          <Field label="Last day"><input type="date" min={e.date} value={e.end_date ?? e.date} onChange={(x) => set({ ...e, end_date: x.target.value || null })} /></Field>
        ) : (
          <>
            <Field label="Starts"><input type="time" value={e.start_time?.slice(0, 5) ?? ''} onChange={(x) => set({ ...e, start_time: x.target.value })} /></Field>
            <Field label="Ends" hint={e.end_time && e.end_time.slice(0, 5) < e.start_time!.slice(0, 5) ? 'Ends the next day.' : undefined}>
              <input type="time" value={e.end_time?.slice(0, 5) ?? ''} onChange={(x) => set({ ...e, end_time: x.target.value })} />
            </Field>
          </>
        )}
      </div>
      <ColorField row={e} set={(color) => set({ ...e, color })} />
    </Dialog>
  );
}
