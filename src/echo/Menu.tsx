import { useState, type CSSProperties, type ReactNode } from 'react';
import { usePlanner } from '../lib/planner';
import { useSky, weatherWords } from '../lib/weather';
import { countdown, nextAlarm, useClockwork } from './clockwork';
import { shortTime, SkyIcon, timeOf, useDay, useHours, useNow } from './faces';
import { COLOURS, useSettings } from './settings';
import { useSpotify } from './spotify';
import type { Visual } from './tools';
import type { Assistant } from './useAssistant';

const ICONS = {
  talk: 'M4 10v4M8 6.500v11M12 3.500v17M16 7.500v9M20 10v4',
  day: 'M4 9.500h16M8 3.500v3.500M16 3.500v3.500M6 5.500h12a2 2 0 0 1 2 2V18a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V7.500a2 2 0 0 1 2-2z',
  tasks: 'M4 12.500l5 5L20 6.500',
  alarm: 'M12 8.500V13l3 2M5 3.500L2.500 6M19 3.500L21.500 6M12 21a8 8 0 1 0 0-16 8 8 0 0 0 0 16z',
  music: 'M9 18V5.500l11-2V16M9 18a2.700 2.700 0 1 1-5.400 0A2.700 2.700 0 0 1 9 18zM20 16a2.700 2.700 0 1 1-5.400 0 2.700 2.700 0 0 1 5.400 0z',
  web: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM3.500 12h17M12 3c5 5 5 13 0 18M12 3c-5 5-5 13 0 18',
  settings: 'M4 7h9M19 7h1M4 17h1M11 17h9M16 10a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM8 20a3 3 0 1 0 0-6 3 3 0 0 0 0 6z',
};
const Icon = ({ name }: { name: keyof typeof ICONS }) => <svg className="icon" viewBox="0 0 24 24" aria-hidden="true"><path d={ICONS[name]} /></svg>;

const TRY = ['What have I got on today?', 'Set a timer for 10 minutes', 'Show me a picture of a giraffe', 'What’s the weather like?', 'What can you see?'];

/** Each tile already says the most useful thing behind it, so often there is no need to open it. */
export function Menu({ assistant, leaving, close }: { assistant: Assistant; leaving: boolean; close(): void }) {
  const { data, today, minutes } = usePlanner();
  const { hours24, colour } = useSettings();
  const { next, current } = useDay();
  const { timers, alarms } = useClockwork();
  const { now: song } = useSpotify();
  const { sky } = useSky();
  const [hour] = useHours(1);
  const clock = useNow(1000);
  const [typing, setTyping] = useState('');
  const pick = (what: () => void) => () => { close(); what(); };
  const show = (v: Visual) => pick(() => assistant.show(v));

  const open = data.tasks.filter((t) => !t.done_at).length;
  const timer = [...timers].sort((a, b) => a.ends - b.ends)[0];
  const alarm = nextAlarm(alarms, clock.getTime());
  const tiles: [name: string, says: string, icon: ReactNode, act: () => void][] = [
    ['Talk', 'or say “Hey Clawd”', <Icon name="talk" />, pick(assistant.talk)],
    ['Today', next ? `${next.title}, ${shortTime(next.start, hours24)}` : current ? current.title : 'Nothing else on', <Icon name="day" />, show({ kind: 'day', date: today })],
    ['To do', open ? `${open} left` : 'All done', <Icon name="tasks" />, show({ kind: 'tasks' })],
    ['Weather', hour ? `${hour.temperature}°, ${weatherWords(sky, today, minutes)?.split(', ')[1] ?? ''}` : 'Not set up', <SkyIcon word={hour?.word ?? 'cloud'} night={hour?.night ?? false} />, show({ kind: 'weather' })],
    ['Alarms', timer ? `${countdown(timer.ends, clock.getTime())} left` : alarm ? timeOf(new Date(alarm.at), hours24) : 'None set', <Icon name="alarm" />, show({ kind: 'timers' })],
    ['Music', song ? song.title : 'Spotify', <Icon name="music" />, show({ kind: 'music' })],
    ['Browser', 'Search and watch', <Icon name="web" />, show({ kind: 'web' })],
    ['Settings', COLOURS.find(([c]) => c === colour)?.[1] ?? 'Through the day', <Icon name="settings" />, show({ kind: 'settings' })],
  ];
  return (
    <div className={`menu${leaving ? ' leaving' : ''}`} onClick={(e) => { if (e.target === e.currentTarget) close(); }}>
      <div className="tiles">{tiles.map(([name, says, icon, act], i) => (
        <button key={name} type="button" className={i ? undefined : 'main'} style={{ '--n': i } as CSSProperties} onClick={act}>{icon}<span><b>{name}</b><small>{says}</small></span></button>
      ))}</div>
      <form className="type" onSubmit={(e) => { e.preventDefault(); if (typing.trim()) { close(); assistant.ask(typing.trim()); setTyping(''); } }}>
        <input value={typing} onChange={(e) => setTyping(e.target.value)} placeholder={`Type, or say “${TRY[Math.floor(minutes / 5) % TRY.length]}”`} aria-label="Type instead of talking" /><button type="submit">Ask</button>
      </form>
    </div>
  );
}
