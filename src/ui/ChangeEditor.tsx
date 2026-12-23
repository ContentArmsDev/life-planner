import { useState } from 'react';
import { usePlanner } from '../lib/planner';
import { DAY_NAMES } from '../lib/schedule';
import type { RoutineChange } from '../lib/types';
import { Dialog, Field } from './Dialog';

/** A spell when the normal routine doesn't hold. Clawd makes the same thing when you tell it about one. */
export function ChangeEditor({ change, onClose }: { change?: RoutineChange; onClose(): void }) {
  const { data, profile, today, save } = usePlanner();
  const [c, set] = useState<RoutineChange>(() => change ?? {
    id: crypto.randomUUID(), title: '', from: today, to: null, off: [], times: [], extra: [], sleep: null,
  });
  const others = (profile.changes ?? []).filter((x) => x.id !== c.id);
  const store = (changes: RoutineChange[]) => void save('profiles', { ...profile, changes });

  const timesOf = (id: string) => c.times.find((t) => t.routine === id);
  const isOff = (id: string) => c.off === 'all' || c.off.includes(id);
  const setRoutine = (id: string, how: string) => {
    const off = (c.off === 'all' ? data.routines.map((r) => r.id) : c.off).filter((x) => x !== id);
    const times = c.times.filter((t) => t.routine !== id);
    const r = data.routines.find((x) => x.id === id)!;
    if (how === 'off') off.push(id);
    if (how === 'moved') times.push({ routine: id, start: r.start_time.slice(0, 5), end: r.end_time.slice(0, 5) });
    set({ ...c, off, times });
  };
  const setTimes = (id: string, part: { start?: string; end?: string }) =>
    set({ ...c, times: c.times.map((t) => (t.routine === id ? { ...t, ...part } : t)) });
  const setExtra = (i: number, part: Partial<RoutineChange['extra'][number]>) =>
    set({ ...c, extra: c.extra.map((x, n) => (n === i ? { ...x, ...part } : x)) });

  return (
    <Dialog
      title={change ? 'Edit routine change' : 'My routine is changing'}
      saveLabel={change ? 'Save change' : 'Add change'}
      onClose={onClose}
      onSave={() => {
        const title = c.title.trim();
        if (!title) return 'Give the change a name, such as Christmas break.';
        if (!c.from) return 'Choose the first day.';
        if (c.to && c.to < c.from) return 'The last day is before the first day.';
        if (c.times.some((t) => !t.start || !t.end || t.start === t.end)) return 'Set different start and end times for each activity.';
        if (c.extra.some((x) => !x.title.trim() || !x.days.length || !x.start || !x.end || x.start === x.end)) return 'Each extra activity needs a name, a day, and different start and end times.';
        if (c.sleep && !c.sleep.wake && !c.sleep.sleep) return 'Set at least one sleep time.';
        if (c.off !== 'all' && !c.off.length && !c.times.length && !c.extra.length && !c.sleep) return 'Choose at least one thing that is different.';
        const next = { ...c, title };
        store(change ? (profile.changes ?? []).map((x) => (x.id === c.id ? next : x)) : [...others, next]);
      }}
      remove={change ? { label: 'Delete change', confirm: 'Delete this change? Your normal routine comes back on all of its days, past ones too.', run: () => store(others) } : undefined}
    >
      <Field label="What’s happening?"><input autoFocus value={c.title} maxLength={200} placeholder="Christmas break, early shifts, exams" onChange={(e) => set({ ...c, title: e.target.value })} /></Field>
      <div className="row">
        <Field label="First day"><input type="date" value={c.from} onChange={(e) => set({ ...c, from: e.target.value })} /></Field>
        <Field label="Last day" hint="Leave empty if you don’t know yet."><input type="date" min={c.from} value={c.to ?? ''} onChange={(e) => set({ ...c, to: e.target.value || null })} /></Field>
      </div>
      {data.routines.map((r) => {
        const moved = timesOf(r.id);
        return (
          <div key={r.id} className="row changed">
            <Field label={r.title}>
              <select value={moved ? 'moved' : isOff(r.id) ? 'off' : 'same'} onChange={(e) => setRoutine(r.id, e.target.value)}>
                <option value="same">As normal</option>
                <option value="off">Off</option>
                <option value="moved">Different times</option>
              </select>
            </Field>
            {moved && <Field label="Starts"><input type="time" value={moved.start} onChange={(e) => setTimes(r.id, { start: e.target.value })} /></Field>}
            {moved && <Field label="Ends"><input type="time" value={moved.end} onChange={(e) => setTimes(r.id, { end: e.target.value })} /></Field>}
          </div>
        );
      })}
      {c.extra.map((x, i) => (
        <fieldset key={i} className="extra">
          <legend>Extra activity</legend>
          <Field label="Activity"><input value={x.title} maxLength={200} onChange={(e) => setExtra(i, { title: e.target.value })} /></Field>
          <div className="days">
            {[1, 2, 3, 4, 5, 6, 0].map((d) => (
              <label key={d}><input type="checkbox" checked={x.days.includes(d)} onChange={() => setExtra(i, { days: x.days.includes(d) ? x.days.filter((n) => n !== d) : [...x.days, d].sort() })} /><span>{DAY_NAMES[d]!.slice(0, 3)}</span></label>
            ))}
          </div>
          <div className="row">
            <Field label="Starts"><input type="time" value={x.start} onChange={(e) => setExtra(i, { start: e.target.value })} /></Field>
            <Field label="Ends"><input type="time" value={x.end} onChange={(e) => setExtra(i, { end: e.target.value })} /></Field>
          </div>
          <button type="button" className="quiet" onClick={() => set({ ...c, extra: c.extra.filter((_, n) => n !== i) })}>Remove</button>
        </fieldset>
      ))}
      <div className="actions"><button type="button" onClick={() => set({ ...c, extra: [...c.extra, { title: '', days: [], start: '10:00', end: '11:00' }] })}>Add something extra</button></div>
      <label className="check">
        <input type="checkbox" checked={!!c.sleep} onChange={(e) => set({ ...c, sleep: e.target.checked ? { ...profile.sleep_week[1]! } : null })} />
        Different sleep times
      </label>
      {c.sleep && (
        <div className="row">
          <Field label="Wake up" hint="An empty time stays as usual."><input type="time" value={c.sleep.wake ?? ''} onChange={(e) => set({ ...c, sleep: { ...c.sleep, wake: e.target.value || undefined } })} /></Field>
          <Field label="Go to sleep"><input type="time" value={c.sleep.sleep ?? ''} onChange={(e) => set({ ...c, sleep: { ...c.sleep, sleep: e.target.value || undefined } })} /></Field>
        </div>
      )}
    </Dialog>
  );
}
