import { useEffect, useRef, useState } from 'react';
import { needsTime, placeAll } from '../lib/arrange';
import { colorOf } from '../lib/colors';
import { usePlanner } from '../lib/planner';
import type { Bloom } from '../lib/scene';
import { useClawdMood } from '../lib/clawd';
import {
  addDays, allDayOn, awakeWindow, blocksFor, byUrgency, changesOn, describeDateInline, formatLength, formatMinutes, freeGaps, fromDateKey, plannerNow, suggestStep, type Block,
} from '../lib/schedule';
import { sunOn, useSky, weatherWords } from '../lib/weather';
import type { Task } from '../lib/types';
import { ChangeEditor } from '../ui/ChangeEditor';
import { EventEditor, RoutineEditor, TaskEditor } from '../ui/editors';
import { Inbox } from '../ui/Inbox';
import { QuickAdd } from '../ui/QuickAdd';
import { TaskRow } from '../ui/TaskRow';
import { SkyOffer } from '../ui/Place';
import { Walk } from '../ui/Walk';
import { seconds } from '../ui/World';

function greeting(minutes: number, name: string) {
  const part = minutes % 1440 < 240 || minutes >= 1320 ? 'It’s late' : minutes < 720 ? 'Good morning' : minutes < 1080 ? 'Good afternoon' : 'Good evening';
  return name ? `${part}, ${name}` : part;
}

/** Tasks finished today, as flowers. New ones start growing when they first appear. */
function useBlooms(): Bloom[] {
  const { data, profile, today } = usePlanner();
  const seen = useRef(new Map<string, number>());
  const first = useRef(true);
  const blooms = data.tasks.flatMap((t) => {
    if (!t.done_at) return [];
    const at = plannerNow(profile, new Date(t.done_at));
    return at.date === today ? [{ id: t.id, at: at.minutes }] : [];
  }).map((b, i) => {
    if (!seen.current.has(b.id)) seen.current.set(b.id, seconds() + (first.current ? 0.8 + i * 0.12 : 0.25));
    return { ...b, since: seen.current.get(b.id)! };
  });
  first.current = false;
  return blooms;
}

/** The world above ground is today. Below it, the deeper a task lies, the further off it is. */
export function Today() {
  const { data, profile, today, minutes, save } = usePlanner();
  const [unfit, setUnfit] = useState<string[]>([]);
  const [open, setOpen] = useState<Block | null>(null);
  const [viewed, setViewed] = useState<number | null>(null);
  const [round, setRound] = useState(0);
  const [cheer, setCheer] = useState(false);

  const awake = awakeWindow(profile, today);
  const blocks = blocksFor(today, awake, data.routines, data.events, profile.changes, data.tasks);
  const gaps = freeGaps(awake, blocks);
  const allDay = allDayOn(today, data.events);
  const asleep = minutes < awake.start || minutes >= awake.end;
  const current = blocks.filter((b) => b.start <= minutes && minutes < b.end);
  const next = blocks.find((b) => b.start > minutes);
  const blooms = useBlooms();

  const before = useRef(blooms.length);
  useEffect(() => {
    const more = blooms.length > before.current;
    before.current = blooms.length;
    if (!more) return;
    setCheer(true);
    const timer = setTimeout(() => setCheer(false), 3500);
    return () => clearTimeout(timer);
  }, [blooms.length]);

  const activeProjects = new Set(data.projects.filter((p) => p.status === 'active').map((p) => p.id));
  const openTasks = data.tasks.filter((t) => !t.done_at && (!t.project_id || activeProjects.has(t.project_id))).sort(byUrgency);
  const week = addDays(today, 7);
  const due = openTasks.filter((t) => t.due_date && t.due_date <= today);
  const deeper: [string, Task[]][] = [
    ['Next 7 days', openTasks.filter((t) => t.due_date && t.due_date > today && t.due_date <= week)],
    ['Later', openTasks.filter((t) => t.due_date && t.due_date > week)],
    // Undated project steps stay with their project, so a big project doesn't bury everything else.
    ['No date', openTasks.filter((t) => !t.due_date && !t.project_id)],
  ];
  const done = data.tasks.filter((t) => t.done_at).sort((a, b) => b.done_at!.localeCompare(a.done_at!)).slice(0, 20);
  const layers = deeper.filter(([, tasks]) => tasks.length);

  // Ones with a length that lost their time, or never got one.
  const loose = needsTime(openTasks, { today, minutes }).filter((t) => t.minutes && !unfit.includes(t.id));
  const fitIn = () => {
    const { changed, failed } = placeAll({ today, minutes, profile, routines: data.routines, events: data.events, tasks: data.tasks }, loose);
    setUnfit([...unfit, ...failed.map((t) => t.id)]);
    if (changed.length) void save('tasks', ...changed);
  };

  const freeUntil = next ? Math.min(next.start, awake.end) : awake.end;
  const freeNow = asleep || current.length ? 0 : freeUntil - minutes;
  const suggestion = freeNow >= 15 ? suggestStep(data.projects, data.tasks, today, freeNow) : null;

  const usual = useClawdMood();
  const status = asleep ? 'This is your sleep time.'
    : current.length ? `${current.map((b) => b.title).join(' and ')} until ${formatMinutes(Math.max(...current.map((b) => b.end)))}.`
    : next ? `You’re free until ${next.title} at ${formatMinutes(next.start)}.`
    : 'You’re free for the rest of the day.';

  const { sky } = useSky();
  const words = weatherWords(sky, today, viewed ?? minutes);

  return (
    <>
      <header className="sky-head">
        <div>
          <h1>{greeting(minutes, profile.name)}</h1>
          <p>{fromDateKey(today).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' })}. {status}</p>
          {allDay.map((e) => <p key={e.id} className={`all-day c-${colorOf(e)}`}>Today: {e.title}</p>)}
          {changesOn(today, profile.changes).map((c) => <p key={c.id} className="all-day temporary">{c.title}{c.to ? `, until ${describeDateInline(c.to, today)}` : ''}</p>)}
          <SkyOffer />
        </div>
        <div className="clock">
          <time>{formatMinutes(viewed ?? minutes)}</time>
          {words && <p>{words}</p>}
          {words && <a className="credit" href="https://open-meteo.com/" target="_blank" rel="noreferrer">Weather by Open-Meteo.com</a>}
          {viewed !== null && <button type="button" onClick={() => { setViewed(null); setRound(round + 1); }}>Back to now</button>}
        </div>
      </header>
      <Walk sun={sunOn(sky, today)} key={`${today}-${round}`} awake={awake} blocks={blocks} gaps={gaps} blooms={blooms} now={minutes} mood={cheer ? 'done' : usual} onOpen={setOpen} onView={setViewed} />

      <section className="layer depth-0">
        <div className="layer-in split">
          <div className="stack">
            <h2>To do today</h2>
            <QuickAdd label="Add a task" askWhen />
            {loose.length > 0 && (
              <div className="suggestion">
                <p>{loose.length === 1 ? `“${loose[0]!.title}” has no time set aside.` : `${loose.length} to-dos have no time set aside.`}</p>
                <div className="actions"><button type="button" onClick={fitIn}>Find {loose.length === 1 ? 'a time' : 'times'}</button></div>
              </div>
            )}
            {unfit.length > 0 && <p role="status">There’s no free time for {data.tasks.filter((t) => unfit.includes(t.id)).map((t) => `“${t.title}”`).join(' or ')} before it’s due.</p>}
            {due.length > 0
              ? <ul className="tasks">{due.map((t) => <TaskRow key={t.id} task={t} />)}</ul>
              : <p className="empty">{blooms.length ? `All clear. You grew ${blooms.length} ${blooms.length === 1 ? 'flower' : 'flowers'} today.` : 'Nothing is due today. Each task you finish grows a flower in the meadow.'}</p>}
          </div>
          <div className="stack">
            {suggestion && (
              <div className="suggestion">
                <h3>You have {formatLength(freeNow)} free</h3>
                <p>You could work on <a href={`#/projects/${suggestion.project.id}`}>{suggestion.project.title}</a>. Next step:</p>
                <ul className="tasks"><TaskRow key={suggestion.task.id} task={suggestion.task} showProject={false} /></ul>
              </div>
            )}
            <Inbox />
            {!data.routines.length && <p className="empty">Add the hours when you’re usually busy, so your free time is right. <a href="#/timetable">Open your week</a></p>}
          </div>
        </div>
      </section>
      {layers.map(([name, tasks], i) => (
        <section key={name} className={`layer depth-${i + 1}`}>
          <div className="layer-in stack">
            <h2>{name}</h2>
            <ul className="tasks">{tasks.map((t) => <TaskRow key={t.id} task={t} />)}</ul>
          </div>
        </section>
      ))}
      {done.length > 0 && (
        <section className={`layer depth-${layers.length + 1}`}>
          <details className="layer-in"><summary>Recently done</summary><ul className="tasks">{done.map((t) => <TaskRow key={t.id} task={t} />)}</ul></details>
        </section>
      )}
      <OpenBlock block={open} onClose={() => setOpen(null)} />
    </>
  );
}

export function OpenBlock({ block, onClose }: { block: Block | null; onClose(): void }) {
  const { data, profile } = usePlanner();
  if (!block) return null;
  if (block.kind === 'event') {
    const event = data.events.find((e) => e.id === block.id);
    return event ? <EventEditor event={event} onClose={onClose} /> : null;
  }
  if (block.kind === 'temporary') {
    const change = profile.changes?.find((c) => c.id === block.id);
    return change ? <ChangeEditor change={change} onClose={onClose} /> : null;
  }
  if (block.kind === 'task') {
    const task = data.tasks.find((t) => t.id === block.id);
    return task ? <TaskEditor task={task} onClose={onClose} /> : null;
  }
  const routine = data.routines.find((r) => r.id === block.id);
  return routine ? <RoutineEditor routine={routine} date={block.date} onClose={onClose} /> : null;
}
