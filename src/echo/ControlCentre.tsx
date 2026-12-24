import { useEffect, useRef, useState, type CSSProperties, type PointerEvent, type ReactNode } from 'react';
import { countdown, nextAlarm, useClockwork } from './clockwork';
import { device, on, onEcho, type Speaker } from './device';
import { timeOf, useNow } from './faces';
import { change, useSettings } from './settings';
import { control, refresh, useSpotify } from './spotify';
import type { Visual } from './tools';
import type { Assistant } from './useAssistant';

const ICONS = {
  volume: 'M4 9.500v5h3.500L12 18.500v-13L7.500 9.500zM15.500 9a4 4 0 0 1 0 6M18 6.500a8 8 0 0 1 0 11',
  sun: 'M12 16.500a4.500 4.500 0 1 0 0-9 4.500 4.500 0 0 0 0 9zM12 2v2M12 20v2M2 12h2M20 12h2M5 5l1.400 1.400M17.600 17.600L19 19M19 5l-1.400 1.400M6.400 17.600L5 19',
  moon: 'M20 14.500A8.500 8.500 0 0 1 9.500 4a8.500 8.500 0 1 0 10.500 10.500z',
  bluetooth: 'M7 7.500l10 9L12 21V3l5 4.500-10 9',
  ear: 'M12 3.500a3 3 0 0 0-3 3V11a3 3 0 0 0 6 0V6.500a3 3 0 0 0-3-3zM5.500 11a6.500 6.500 0 0 0 13 0M12 17.500V21',
  wifi: 'M2.500 9.500a14 14 0 0 1 19 0M5.500 13a9.500 9.500 0 0 1 13 0M8.700 16.300a5 5 0 0 1 6.600 0M12 20h.01',
  alarm: 'M12 8.500V13l3 2M5 3.500L2.500 6M19 3.500L21.500 6M12 21a8 8 0 1 0 0-16 8 8 0 0 0 0 16z',
  settings: 'M4 7h9M19 7h1M4 17h1M11 17h9M16 10a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM8 20a3 3 0 1 0 0-6 3 3 0 0 0 0 6z',
};
type Name = keyof typeof ICONS;
const Icon = ({ name }: { name: Name }) => <svg className="icon" viewBox="0 0 24 24" aria-hidden="true"><path d={ICONS[name]} /></svg>;

/** A tall bar that you drag anywhere on, so that it is easy to hit from the side of the bed. */
function Level({ label, icon, value, least = 0, set }: { label: string; icon: Name; value: number; least?: number; set(v: number): void }) {
  const move = (e: PointerEvent<HTMLDivElement>) => {
    if (e.type === 'pointerdown') e.currentTarget.setPointerCapture(e.pointerId);
    else if (!e.currentTarget.hasPointerCapture(e.pointerId)) return;
    const { top, height } = e.currentTarget.getBoundingClientRect();
    const next = Math.max(least, Math.min(100, Math.round((1 - (e.clientY - top) / height) * 20) * 5));
    if (next !== value) set(next);
  };
  const keys: Record<string, number> = { ArrowUp: 5, ArrowRight: 5, ArrowDown: -5, ArrowLeft: -5 };
  return (
    <div className="level" role="slider" tabIndex={0} aria-label={label} aria-orientation="vertical" aria-valuemin={least} aria-valuemax={100} aria-valuenow={value}
      onPointerDown={move} onPointerMove={move} onKeyDown={(e) => { if (keys[e.key]) set(Math.max(least, Math.min(100, value + keys[e.key]!))); }}>
      <i style={{ transform: `translateY(${100 - value}%)` }} /><b>{value}</b><Icon name={icon} />
    </div>
  );
}

export interface ControlsProps { assistant: Assistant; night: boolean; setNight(on: boolean): void; leaving: boolean; close(): void }

/** Slides in from the right of the clock with what you reach for most. */
export function ControlCentre({ assistant, night, setNight, leaving, close }: ControlsProps) {
  const { brightness, listening, hours24 } = useSettings();
  const { now: song, linked } = useSpotify();
  const { timers, alarms } = useClockwork();
  const clock = useNow(1000);
  const [speakers, setSpeakers] = useState<Speaker[]>([]);
  useEffect(() => { if (linked) void refresh(); }, [linked]);
  useEffect(() => {
    if (!onEcho) return;
    const stop = on('bluetooth', setSpeakers);
    // An older version of the app doesn't know this yet.
    void device.bluetoothList().catch(() => {});
    return stop;
  }, []);

  const start = useRef<{ x: number; y: number } | null>(null);
  const open = (v: Visual) => () => { close(); assistant.show(v); };
  const timer = [...timers].sort((a, b) => a.ends - b.ends)[0];
  const alarm = nextAlarm(alarms, clock.getTime());
  const tiles: [name: string, says: string, icon: Name, on: boolean | null, act: () => void][] = [
    ['Night mode', night ? 'On' : 'Off', 'moon', night, () => setNight(!night)],
    ['Hey Clawd', assistant.muted ? 'Mics are off' : listening ? 'Listening' : 'Not listening', 'ear', listening && !assistant.muted, () => change({ listening: !listening })],
    ['Bluetooth', speakers.find((s) => s.connected)?.name ?? 'Connect', 'bluetooth', speakers.some((s) => s.connected), open({ kind: 'settings', tab: 'bluetooth' })],
    ['Wi-Fi', navigator.onLine ? 'Connected' : 'Not connected', 'wifi', navigator.onLine, () => { if (onEcho) void device.wifiSettings(); }],
    ['Alarms', timer ? `${countdown(timer.ends, clock.getTime())} left` : alarm ? timeOf(new Date(alarm.at), hours24) : 'None set', 'alarm', null, open({ kind: 'timers' })],
    ['Settings', 'And colours', 'settings', null, open({ kind: 'settings' })],
  ];
  const button = (label: string, path: string, act: 'previous' | 'pause' | 'resume' | 'next'): ReactNode => (
    <button type="button" aria-label={label} onClick={() => void control(act).catch(() => {})}><svg viewBox="0 0 24 24"><path d={path} /></svg></button>
  );
  return (
    <div className={`controls${leaving ? ' leaving' : ''}`} role="dialog" aria-label="Control centre" onClick={(e) => { if (e.target === e.currentTarget) close(); }}
      onPointerDown={(e) => { start.current = (e.target as Element).closest('.level') ? null : { x: e.clientX, y: e.clientY }; }}
      onPointerMove={(e) => {
        const from = start.current;
        // Pushed back to where it came from.
        if (from && e.clientX - from.x > 60 && Math.abs(e.clientY - from.y) < e.clientX - from.x) { start.current = null; close(); }
      }}>
      <section className={song ? 'with-song' : undefined}>
        <Level label="Volume" icon="volume" value={assistant.volume.level} set={assistant.setLoudness} />
        <Level label="Brightness" icon="sun" value={brightness} least={5} set={(v) => change({ brightness: v })} />
        <div className="switches">{tiles.map(([name, says, icon, isOn, act], i) => (
          <button key={name} type="button" aria-pressed={isOn ?? undefined} style={{ '--n': i } as CSSProperties} onClick={act}><Icon name={icon} /><span><b>{name}</b><small>{says}</small></span></button>
        ))}</div>
        {song && <div className="playing">{song.art && <img src={song.art} alt="" />}<p><b>{song.title}</b><small>{song.artist}</small></p>
          {button('Previous song', 'M6 5h2.5v14H6zM20 5v14L9.5 12z', 'previous')}
          {song.playing ? button('Pause', 'M7 5h3.5v14H7zM13.5 5H17v14h-3.5z', 'pause') : button('Play', 'M7 4.5v15L19.5 12z', 'resume')}
          {button('Next song', 'M15.5 5H18v14h-2.5zM4 5v14l10.500-7z', 'next')}
        </div>}
      </section>
    </div>
  );
}
