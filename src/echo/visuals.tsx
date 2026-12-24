import { useEffect, useRef, useState } from 'react';
import { describeSlot, nextSlot, wasMissed } from '../lib/arrange';
import { usePlanner } from '../lib/planner';
import { addDays, allDayOn, awakeWindow, blocksFor, byUrgency, DAY_NAMES, describeDate, describeDateInline, formatLength, fromDateKey, weekday } from '../lib/schedule';
import type { Task } from '../lib/types';
import { useSky, weatherWords } from '../lib/weather';
import { countdown, lengthInWords, nextRings, removeAlarm, removeTimer, useClockwork } from './clockwork';
import { shortTime, SkyIcon, timeOf, useHours, useNow } from './faces';
import { SettingsPanel } from './SettingsPanel';
import { device, onEcho } from './device';
import { Digits } from './motion';
import { useSettings } from './settings';
import { SITES, toUrl, useRecent } from './sites';
import { control, refresh, useSpotify } from './spotify';
import type { Visual } from './tools';
import type { Assistant } from './useAssistant';

function useDate(date: string) {
  const { data, profile } = usePlanner();
  const awake = awakeWindow(profile, date);
  return { awake, blocks: blocksFor(date, awake, data.routines, data.events, profile.changes, data.tasks), allDay: allDayOn(date, data.events) };
}

function DayPlan({ date }: { date: string }) {
  const { data, today, minutes } = usePlanner();
  const { hours24 } = useSettings();
  const { blocks, allDay } = useDate(date);
  const due = data.tasks.filter((t) => !t.done_at && t.due_date && (date === today ? t.due_date <= date : t.due_date === date)).sort(byUrgency);
  const list = useRef<HTMLOListElement>(null);
  // Starts at what is on now, not at breakfast.
  useEffect(() => { list.current?.querySelector('.now, .later')?.scrollIntoView({ block: 'center' }); }, [date, blocks.length]);
  const stage = (b: { start: number; end: number }) => (date !== today || b.start > minutes ? 'later' : b.end > minutes ? 'now' : 'over');
  return (
    <section className="view plan">
      <h1>{describeDate(date, today)}</h1>
      {!blocks.length && !allDay.length && !due.length && <p className="empty">Nothing planned. The day is yours.</p>}
      <div className="columns">
        {(blocks.length > 0 || allDay.length > 0) && (
          <ol className="agenda" ref={list}>
            {allDay.map((e) => <li key={e.id} className="event later"><time>All day</time><b>{e.title}</b></li>)}
            {blocks.map((b) => <li key={b.key} className={`${b.kind} ${stage(b)}`}><time>{shortTime(b.start, hours24)}</time><b>{b.title}</b><span>{stage(b) === 'now' ? `until ${shortTime(b.end, hours24)}` : formatLength(b.end - b.start)}</span></li>)}
          </ol>
        )}
        {due.length > 0 && (
          <div className="due"><h2>To do</h2><ul>{due.slice(0, 5).map((t) => <li key={t.id} className={t.priority}>{t.title}{t.due_date! < today && <span> overdue</span>}</li>)}</ul>{due.length > 5 && <p>and {due.length - 5} more</p>}</div>
        )}
      </div>
    </section>
  );
}

function WeekDay({ date }: { date: string }) {
  const { today } = usePlanner();
  const { hours24 } = useSettings();
  const { blocks, allDay } = useDate(date);
  const all = [...allDay.map((e) => ({ key: e.id, title: e.title, kind: 'event', at: '' })), ...blocks.map((b) => ({ key: b.key, title: b.title, kind: b.kind, at: shortTime(b.start, hours24) }))];
  return (
    <li className={date === today ? 'today' : ''}>
      <h2>{DAY_NAMES[weekday(date)]!.slice(0, 3)} <b>{fromDateKey(date).getDate()}</b></h2>
      <ul>{all.slice(0, 5).map((x) => <li key={x.key} className={x.kind}><time>{x.at}</time>{x.title}</li>)}</ul>
      {all.length > 5 && <p>{all.length - 5} more</p>}
    </li>
  );
}

function Tasks() {
  const { data, today, minutes, save } = usePlanner();
  const names = new Map(data.projects.map((p) => [p.id, p.title]));
  const open = data.tasks.filter((t) => !t.done_at && (!t.project_id || data.projects.find((p) => p.id === t.project_id)?.status === 'active')).sort(byUrgency);
  const plannedFor = (t: Task) => {
    const slot = nextSlot(t, { today, minutes });
    return slot ? `planned ${describeSlot(slot, today).replace(/^(Today|Tomorrow)/, (w) => w.toLowerCase())}` : wasMissed(t, { today, minutes }) && 'missed its time';
  };
  return (
    <section className="view">
      <h1>To do</h1>
      {!open.length && <p className="empty">All done. Tell me when something comes up.</p>}
      <ul className="tasks">{open.slice(0, 30).map((t) => (
        <li key={t.id} className={t.priority}>
          <button type="button" className="tick-off" data-own aria-label={`Mark ${t.title} as done`} onClick={() => void save('tasks', { ...t, done_at: new Date().toISOString() })} />
          <b>{t.title}</b><span>{[t.due_date && `Due ${describeDateInline(t.due_date, today)}`, plannedFor(t), t.project_id && names.get(t.project_id)].filter(Boolean).join(', ')}</span>
        </li>
      ))}</ul>
    </section>
  );
}

function Projects() {
  const { data } = usePlanner();
  const projects = data.projects.filter((p) => p.status === 'active').sort(byUrgency);
  return (
    <section className="view">
      <h1>Projects</h1>
      {!projects.length && <p className="empty">No projects yet. Tell me about something you’d like to do.</p>}
      <ul className="projects">{projects.map((p) => {
        const steps = data.tasks.filter((t) => t.project_id === p.id);
        const done = steps.filter((t) => t.done_at).length;
        const next = steps.filter((t) => !t.done_at).sort(byUrgency)[0];
        return <li key={p.id}><b>{p.title}</b><span>{next ? `Next: ${next.title}` : steps.length ? 'Every step is done' : 'No steps yet'}</span>{steps.length > 0 && <progress value={done} max={steps.length} aria-label={`${done} of ${steps.length} steps done`} />}</li>;
      })}</ul>
    </section>
  );
}

function Weather() {
  const { sky, place } = useSky();
  const { today, minutes } = usePlanner();
  const { hours24 } = useSettings();
  const hours = useHours(9);
  if (!hours[0]) return <section className="view"><h1>Weather</h1><p className="empty">{place ? 'The weather couldn’t be loaded. It tries again every few minutes.' : 'Choose where you are in settings, and the weather appears here.'}</p></section>;
  const low = Math.min(...hours.map((h) => h.temperature));
  const spread = Math.max(1, Math.max(...hours.map((h) => h.temperature)) - low);
  const later = hours.slice(1);
  const rise = (t: number) => (t - low) / spread;
  // Each hour sits in the middle of its column, joined by curves that are level where they meet.
  const spots = later.map((h, i) => [(i + 0.5) * (800 / later.length), 88 - rise(h.temperature) * 76] as const);
  const curve = spots.map(([x, y], i) => { const [px, py] = spots[i - 1] ?? [x, y]; return i ? `C${(px + x) / 2} ${py} ${(px + x) / 2} ${y} ${x} ${y}` : `M${x} ${y}`; }).join('');
  return (
    <section className="view weather">
      <div className="outlook"><SkyIcon word={hours[0].word} night={hours[0].night} /><strong>{hours[0].temperature}°</strong><p><b>{weatherWords(sky, today, minutes)?.split(', ')[1]}</b>{place?.name.split(',')[0]}</p></div>
      <svg className="curve" viewBox="0 0 800 100" preserveAspectRatio="none" aria-hidden="true"><path className="line" d={curve} /></svg>
      <ol className="climb">{later.map((h) => (
        <li key={h.minute}><b style={{ transform: `translateY(${-rise(h.temperature) * 4}rem)` }}>{h.temperature}°</b><SkyIcon word={h.word} night={h.night} /><span>{shortTime(h.minute, hours24)}</span></li>
      ))}</ol>
    </section>
  );
}

function Timers() {
  const { timers, alarms } = useClockwork();
  const { hours24 } = useSettings();
  const now = useNow(1000).getTime();
  const days = (d: number[]) => (d.length === 7 ? 'every day' : d.join() === '1,2,3,4,5' ? 'weekdays' : d.join() === '0,6' ? 'weekends' : d.map((x) => DAY_NAMES[x]!.slice(0, 3)).join(', '));
  return (
    <section className="view timers">
      {!timers.length && !alarms.length && <><h1>Timers and alarms</h1><p className="empty">None set. Try “Hey Clawd, set a timer for ten minutes”.</p></>}
      {timers.length > 0 && <ul className={`running n${Math.min(3, timers.length)}`}>{timers.slice(0, 3).map((t) => (
        <li key={t.id}>
          <strong><Digits>{countdown(t.ends, now)}</Digits></strong>
          <span className="drain"><i style={{ transform: `scaleX(${Math.max(0, (t.ends - now) / (t.seconds * 1000))})` }} /></span>
          <p>{t.label || `${lengthInWords(t.seconds)} timer`}</p>
          <button type="button" onClick={() => removeTimer(t.id)}>Cancel</button>
        </li>
      ))}</ul>}
      {alarms.length > 0 && <ul className="alarms">{alarms.map((a) => {
        const next = nextRings(a, now)[0];
        return <li key={a.id}><strong>{next ? timeOf(new Date(next), hours24) : a.time}</strong><p>{a.days.length ? days(a.days) : next ? new Date(next).toLocaleDateString('en-GB', { weekday: 'long' }) : ''}{a.label && `, ${a.label}`}</p><button type="button" onClick={() => removeAlarm(a.id)}>Delete</button></li>;
      })}</ul>}
    </section>
  );
}

function Pictures({ visual }: { visual: Extract<Visual, { kind: 'pictures' }> }) {
  const [at, setAt] = useState(0);
  const [bad, setBad] = useState<string[]>([]);
  const good = visual.pictures.filter((p) => !bad.includes(p.src));
  const shown = good[at % Math.max(1, good.length)];
  if (!shown) return <section className="view"><h1>{visual.query}</h1><p className="empty">The pictures couldn’t be loaded. Check the Wi-Fi and ask again.</p></section>;
  return (
    <section className="view pictures">
      <img key={shown.src} src={shown.src} alt={shown.title} onError={() => setBad((b) => [...b, shown.src])} onClick={() => setAt((n) => n + 1)} />
      <p className="credit">{shown.credit}</p>
      {good.length > 1 && <ul className="others">{good.map((p, i) => <li key={p.src}><button type="button" aria-label={p.title} aria-pressed={p === shown} onClick={() => setAt(i)}><img src={p.src} alt="" /></button></li>)}</ul>}
    </section>
  );
}

function Camera({ stream, picture }: { stream: MediaStream | null; picture: string | null }) {
  const video = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    if (!video.current) return;
    video.current.srcObject = stream;
    if (stream) void video.current.play().catch(() => {});
  }, [stream]);
  return (
    <section className="view camera">
      {picture ? <img src={picture} alt="What the camera saw" /> : <video ref={video} muted playsInline />}
      <p className="credit">{picture ? 'This picture isn’t kept' : 'The camera is on'}</p>
    </section>
  );
}

function Music() {
  const { now, linked, problem } = useSpotify();
  const tick = useNow(1000).getTime();
  useEffect(() => {
    void refresh();
    const timer = setInterval(() => void refresh(), 10_000);
    return () => clearInterval(timer);
  }, []);
  if (!now) return <section className="view"><h1>Music</h1><p className="empty">{problem || (linked ? 'Nothing is playing. Ask for a song, an artist or a playlist.' : 'Link Spotify in settings, then ask for a song.')}</p></section>;
  const at = Math.min(now.length, now.progress + (now.playing ? tick - now.seen : 0));
  return (
    <section className="view music">
      {now.art && <><span className="wash" key={now.art} aria-hidden="true"><img src={now.art} alt="" /></span><img key={now.title} src={now.art} alt="" /></>}
      <div>
        <h1>{now.title}</h1>
        <p>{now.artist}</p>
        <span className="drain"><i style={{ transform: `scaleX(${Math.max(0, at / now.length)})` }} /></span>
        <div className="buttons">
          <button type="button" aria-label="Previous song" onClick={() => void control('previous').catch(() => {})}><svg viewBox="0 0 24 24"><path d="M6 5h2.5v14H6zM20 5v14L9.5 12z" /></svg></button>
          <button type="button" className="main" aria-label={now.playing ? 'Pause' : 'Play'} onClick={() => void control(now.playing ? 'pause' : 'resume').catch(() => {})}><svg viewBox="0 0 24 24"><path d={now.playing ? 'M7 5h3.5v14H7zM13.5 5H17v14h-3.5z' : 'M7 4.5v15L19.5 12z'} /></svg></button>
          <button type="button" aria-label="Next song" onClick={() => void control('next').catch(() => {})}><svg viewBox="0 0 24 24"><path d="M15.5 5H18v14h-2.5zM4 5v14l10.500-7z" /></svg></button>
        </div>
      </div>
    </section>
  );
}

/** Where the browser starts. What you open covers this page, and closing it comes back here. */
function Web() {
  const recent = useRecent();
  const [typed, setTyped] = useState('');
  const [problem, setProblem] = useState('');
  const go = async (url: string | null) => {
    if (!url) return;
    setProblem('');
    // On a computer there is already a browser around this page.
    if (!onEcho) return void window.open(url, '_blank', 'noopener');
    try { await device.browse(url); setTyped(''); } catch (e) { setProblem((e as Error).message); }
  };
  return (
    <section className="view web">
      <form className="type" onSubmit={(e) => { e.preventDefault(); (document.activeElement as HTMLElement | null)?.blur(); void go(toUrl(typed)); }}>
        <input value={typed} onChange={(e) => setTyped(e.target.value)} enterKeyHint="go" autoCapitalize="none" autoCorrect="off" spellCheck={false} placeholder="Search or type a web address" aria-label="Search or type a web address" />
        <button type="submit">Go</button>
      </form>
      {problem && <p role="alert">{problem}</p>}
      <div className="sites">{SITES.map(([name, url]) => <button type="button" key={name} onClick={() => void go(url)}>{name}</button>)}</div>
      {recent.length > 0 && <><h2>Recent</h2><div className="chips">{recent.map((host) => <button type="button" key={host} onClick={() => void go(`https://${host}`)}>{host}</button>)}</div></>}
    </section>
  );
}

export function View({ visual, assistant, account }: { visual: Visual; assistant: Assistant; account: string | null }) {
  switch (visual.kind) {
    case 'day': return <DayPlan date={visual.date} />;
    case 'week': return <section className="view"><ol className="week">{Array.from({ length: 7 }, (_, i) => <WeekDay key={i} date={addDays(visual.date, i)} />)}</ol></section>;
    case 'tasks': return <Tasks />;
    case 'projects': return <Projects />;
    case 'weather': return <Weather />;
    case 'timers': return <Timers />;
    case 'music': return <Music />;
    case 'pictures': return <Pictures key={visual.query} visual={visual} />;
    case 'camera': return <Camera stream={visual.stream} picture={visual.picture} />;
    case 'web': return <Web />;
    case 'settings': return <SettingsPanel assistant={assistant} account={account} first={visual.tab} />;
  }
}
