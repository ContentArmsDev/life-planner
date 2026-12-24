import { useEffect, useState, type ReactNode } from 'react';
import { useClawdMood } from '../lib/clawd';
import { usePlanner } from '../lib/planner';
import { allDayOn, awakeWindow, blocksFor, DAY, formatMinutes, type Block } from '../lib/schedule';
import { useSky, weatherAt, weatherWords } from '../lib/weather';
import { Clawd, type Mood } from '../ui/Clawd';
import { nextAlarm, useClockwork } from './clockwork';
import { Chalk, Dots, Flip, Letters, Orbit, Poster, Radio, Seven, Water } from './moreFaces';
import { Digits } from './motion';
import { useSettings, type Extra, type Face } from './settings';
import { refresh, useSpotify } from './spotify';
import { partOfDay, timeInWords } from './words';

/** Ticks at the start of each second or minute, so the clock never lags. */
export function useNow(every: 1000 | 60_000): Date {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    const tick = () => { setNow(new Date()); timer = setTimeout(tick, every - (Date.now() % every) + 5); };
    tick();
    return () => clearTimeout(timer);
  }, [every]);
  return now;
}

export function timeOf(d: Date, hours24: boolean): string {
  const h = hours24 ? String(d.getHours()).padStart(2, '0') : String(d.getHours() % 12 || 12);
  return `${h}:${String(d.getMinutes()).padStart(2, '0')}`;
}
export const longDate = (d: Date) => d.toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' });
export const shortTime = (minutes: number, hours24: boolean) => {
  if (hours24) return formatMinutes(minutes);
  const m = ((minutes % DAY) + DAY) % DAY;
  return `${Math.floor(m / 60) % 12 || 12}${m % 60 ? `:${String(m % 60).padStart(2, '0')}` : ''} ${m < 720 ? 'am' : 'pm'}`;
};

/** What is on now or soon, from the timetable and one-offs. */
export function useDay() {
  const { data, profile, today, minutes } = usePlanner();
  const awake = awakeWindow(profile, today);
  const blocks = blocksFor(today, awake, data.routines, data.events, profile.changes, data.tasks);
  return { today, minutes, awake, blocks, next: blocks.find((b) => b.start > minutes), current: blocks.find((b) => b.start <= minutes && b.end > minutes), allDay: allDayOn(today, data.events) };
}

/** The small lines that go with a clock face, as chosen in settings. */
export function Lines({ now, leave = [] }: { now: Date; leave?: Extra[] }) {
  const { extras, hours24 } = useSettings();
  const { alarms } = useClockwork();
  const { sky } = useSky();
  const { today, minutes, next } = useDay();
  const wants = (e: Extra) => extras.includes(e) && !leave.includes(e);
  const weather = weatherWords(sky, today, minutes);
  const alarm = nextAlarm(alarms, now.getTime());
  return (
    <ul className="lines">
      {wants('date') && <li>{longDate(now)}</li>}
      {wants('weather') && weather && <li>{weather}</li>}
      {wants('next') && next && <li><b>{next.title}</b> at {shortTime(next.start, hours24)}</li>}
      {wants('alarm') && alarm && alarm.at - now.getTime() < 24 * 3_600_000 && <li>Alarm at {timeOf(new Date(alarm.at), hours24)}</li>}
    </ul>
  );
}

function Plain({ now }: { now: Date }) {
  const { hours24 } = useSettings();
  return <div className="face plain"><Digits className="huge">{timeOf(now, hours24)}</Digits></div>;
}

/** The waking day as one strip, with everything on it in its place. */
function DayFace({ now }: { now: Date }) {
  const { hours24 } = useSettings();
  const { minutes, awake, blocks, current } = useDay();
  const length = awake.end - awake.start;
  const at = (m: number) => `${Math.max(0, Math.min(100, ((m - awake.start) / length) * 100))}%`;
  const width = (b: Block) => `${((Math.min(b.end, awake.end) - Math.max(b.start, awake.start)) / length) * 100}%`;
  const ticks = Array.from({ length: Math.floor(length / 180) + 1 }, (_, i) => Math.ceil(awake.start / 60) * 60 + i * 180).filter((m) => m < awake.end - 40);
  const on = minutes >= awake.start && minutes <= awake.end;
  return (
    <div className="face day">
      <Digits className="large">{timeOf(now, hours24)}</Digits>
      <Lines now={now} />
      <div className="strip" role="img" aria-label={blocks.map((b) => `${b.title} at ${formatMinutes(b.start)}`).join(', ') || 'Nothing planned today'}>
        <div className="track">
          {on && <span className="gone" style={{ width: at(minutes) }} />}
          {blocks.map((b) => <span key={b.key} className={`slot ${b.kind}${b === current ? ' current' : ''}${b.end <= minutes ? ' over' : ''}`} style={{ left: at(b.start), width: width(b) }}><i>{b.title}</i></span>)}
          {on && <span className="needle" style={{ left: at(minutes) }} />}
        </div>
        {ticks.map((m) => <span key={m} className="tick" style={{ left: at(m) }}>{shortTime(m, hours24)}</span>)}
      </div>
    </div>
  );
}

export const point = (minutes: number, r: number) => {
  const a = (minutes / 720) * Math.PI * 2 - Math.PI / 2;
  return `${(100 + r * Math.cos(a)).toFixed(2)} ${(100 + r * Math.sin(a)).toFixed(2)}`;
};
export const arc = (from: number, to: number, r: number) => `M${point(from, r)}A${r} ${r} 0 ${to - from > 360 ? 1 : 0} 1 ${point(to, r)}`;

/** Hands, with the next twelve hours of plans around the rim. */
function Dial({ now }: { now: Date }) {
  const { minutes, blocks } = useDay();
  const m = now.getMinutes();
  const h = (now.getHours() % 12) * 60 + m;
  const soon = blocks.filter((b) => b.end > minutes && b.start < minutes + 710);
  return (
    <div className="face dial">
      <svg viewBox="0 0 200 200" role="img" aria-label={formatMinutes(now.getHours() * 60 + m)}>
        <circle cx="100" cy="100" r="91" className="rim" />
        {soon.map((b) => <path key={b.key} className={`plan ${b.kind}`} d={arc(Math.max(b.start, minutes), Math.min(b.end, minutes + 710), 91)} />)}
        {Array.from({ length: 12 }, (_, i) => <path key={i} className="mark" d={`M${point(i * 60, 78)}L${point(i * 60, i % 3 ? 73 : 67)}`} />)}
        <path className="hour" d={`M${point(h + 360, 10)}L${point(h, 42)}`} />
        <path className="minute" d={`M${point(m * 12 + 360, 12)}L${point(m * 12, 68)}`} />
        <circle cx="100" cy="100" r="4.5" className="pin" />
      </svg>
      <Lines now={now} />
    </div>
  );
}

export type SkyWord = 'clear' | 'cloud' | 'rain' | 'snow' | 'fog' | 'storm';
export function skyWord(w: NonNullable<ReturnType<typeof weatherAt>>): SkyWord {
  return w.thunder ? 'storm' : w.snow > 0.2 ? 'snow' : w.rain > 0.2 ? 'rain' : w.fog > 0.5 ? 'fog' : w.cloud > 0.5 ? 'cloud' : 'clear';
}

export function SkyIcon({ word, night }: { word: SkyWord; night: boolean }) {
  const cloud = <path className="puff" d="M12 34a8 8 0 0 1 1-16 11 11 0 0 1 21-2 9 9 0 0 1 2 18z" />;
  return (
    <svg className="sky-icon" viewBox="0 0 48 48" aria-hidden="true">
      {word === 'clear' && (night ? <path className="moon" d="M31 8a16 16 0 1 0 9 22A14 14 0 0 1 31 8z" /> : <circle className="sun" cx="24" cy="24" r="12" />)}
      {word === 'cloud' && <>{!night && <circle className="sun" cx="33" cy="16" r="8" />}{cloud}</>}
      {word === 'fog' && <path className="fall" d="M8 16h32M12 24h28M8 32h26" />}
      {(word === 'rain' || word === 'storm' || word === 'snow') && <g transform="translate(0 -6)">{cloud}</g>}
      {word === 'rain' && <path className="fall" d="M16 34l-3 7M25 34l-3 7M34 34l-3 7" />}
      {word === 'storm' && <path className="sun" d="M26 30l-8 9h6l-2 7 9-10h-6l3-6z" />}
      {word === 'snow' && <path className="fall dots" d="M15 36v.1M24 41v.1M33 36v.1" />}
    </svg>
  );
}

/** The weather hour by hour, from now. */
export function useHours(count: number, step = 1) {
  const { sky } = useSky();
  const { today, minutes } = usePlanner();
  return Array.from({ length: count }, (_, i) => (i ? Math.floor(minutes / 60) * 60 + i * 60 * step : minutes)).flatMap((minute) => {
    const w = weatherAt(sky, today, minute);
    const m = minute % DAY;
    return w ? [{ minute, word: skyWord(w), temperature: Math.round(w.temperature), night: sky?.sun ? m < sky.sun.rise || m > sky.sun.set : m < 420 || m > 1200 }] : [];
  });
}

function SkyFace({ now }: { now: Date }) {
  const { hours24 } = useSettings();
  const hours = useHours(6, 2);
  const { sky } = useSky();
  const { today, minutes } = usePlanner();
  return (
    <div className="face sky">
      <Digits className="large">{timeOf(now, hours24)}</Digits>
      {hours[0]
        ? <p className="outside"><SkyIcon word={hours[0].word} night={hours[0].night} /><b>{hours[0].temperature}°</b><span>{weatherWords(sky, today, minutes)?.split(', ')[1]}</span></p>
        : <p className="outside none">Choose where you are in settings to see the weather.</p>}
      <ol className="hours">{hours.slice(1).map((h) => <li key={h.minute}><span>{shortTime(h.minute, hours24)}</span><SkyIcon word={h.word} night={h.night} /><b>{h.temperature}°</b></li>)}</ol>
    </div>
  );
}

function Words({ now }: { now: Date }) {
  const { lead, hour } = timeInWords(now);
  return (
    <div className="face words">
      <time dateTime={timeOf(now, true)}><span>{lead}</span><strong className={/clock/.test(hour) ? 'full' : undefined}>{hour}</strong></time>
      {!/mid/.test(hour) && <p>{partOfDay(now.getHours())}</p>}
      <Lines now={now} />
    </div>
  );
}

interface FaceProps {
  now: Date;
  /** On the clock itself, and not a small picture of it in settings. */
  live?: boolean;
  /** What Clawd does while it is talking with you. */
  mood?: Mood | null;
}

/** Pictures kept loaded for when there is no internet. */
const held: HTMLImageElement[] = [];

/** Clawd with everything it does on the website: dressed for the weather, asleep at bedtime, and up for a game when you tap it. */
function ClawdFace({ now, live = false, mood }: FaceProps) {
  const { hours24 } = useSettings();
  const usual = useClawdMood();
  const { now: song } = useSpotify();
  // Music may have been started from a phone, so it looks now and then.
  useEffect(() => {
    if (!live) return;
    void refresh();
    const t = setInterval(() => void refresh(), 60_000);
    return () => clearInterval(t);
  }, [live]);
  const [greeting, setGreeting] = useState(live);
  useEffect(() => { const t = setTimeout(() => setGreeting(false), 5000); return () => clearTimeout(t); }, []);
  const [online, setOnline] = useState(navigator.onLine);
  // Fetched ahead, because it is too late once the internet has gone.
  useEffect(() => {
    if (!live || held.length) return;
    held.push(...['loop.gif', 'loop-2.gif', 'still.png'].map((f) => Object.assign(new Image(), { src: `./clawd/offline/${f}` })));
  }, [live]);
  useEffect(() => {
    const update = () => setOnline(navigator.onLine);
    window.addEventListener('online', update);
    window.addEventListener('offline', update);
    return () => { window.removeEventListener('online', update); window.removeEventListener('offline', update); };
  }, []);
  const resting: Mood = !online ? 'offline' : song?.playing ? (song.title.length % 2 ? 'disco' : 'radio') : greeting && usual !== 'my-bed' ? 'hello' : usual;
  return (
    <div className="face with-clawd">
      <Digits className="large">{timeOf(now, hours24)}</Digits>
      <Lines now={now} />
      <div className="friend"><Clawd mood={mood ?? resting} play={live} lively={live} /></div>
    </div>
  );
}

const FACE: Record<Face, (p: FaceProps) => ReactNode> = {
  plain: Plain, day: DayFace, flip: Flip, water: Water, dial: Dial, letters: Letters, sky: SkyFace, poster: Poster, seven: Seven,
  orbit: Orbit, chalk: Chalk, radio: Radio, dots: Dots, words: Words, clawd: ClawdFace,
};

export function ClockFace({ face, ...rest }: { face: Face } & Omit<FaceProps, 'now'>) {
  const now = useNow(60_000);
  const Shown = FACE[face];
  return <Shown now={now} {...rest} />;
}
