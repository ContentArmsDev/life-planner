import { useState, type CSSProperties } from 'react';
import { DAY, formatMinutes } from '../lib/schedule';
import { arc, Lines, timeOf, useDay } from './faces';
import { useSettings } from './settings';
import { DOTS, litLetters, LETTERS, SEGMENTS } from './shapes';

interface Now { now: Date }
const vars = (v: Record<string, string | number>) => v as CSSProperties;
const useTime = (now: Date) => timeOf(now, useSettings().hours24);

/** One card of a station board. The old top half falls, then the new bottom half lands on the old one. */
function Flap({ shown }: { shown: string }) {
  const [card, setCard] = useState({ shown, before: '' });
  if (card.shown !== shown) setCard({ shown, before: card.shown });
  const { before } = card;
  return (
    <span className="flap" key={`${before}${shown}`}>
      <i className="top">{shown}</i><i className="bottom">{before || shown}</i>
      {before && <><i className="top fall">{before}</i><i className="bottom land">{shown}</i></>}
    </span>
  );
}
export function Flip({ now }: Now) {
  const time = useTime(now).padStart(5, ' ');
  return (
    <div className="face flip">
      <time aria-label={time.trim()}><span className="pair"><Flap shown={time[0]!} /><Flap shown={time[1]!} /></span><span className="pair"><Flap shown={time[3]!} /><Flap shown={time[4]!} /></span></time>
      <Lines now={now} />
    </div>
  );
}

/** A bedside clock radio, with the unlit segments just showing. */
export function Seven({ now }: Now) {
  const { hours24 } = useSettings();
  const [h, m] = useTime(now).split(':') as [string, string];
  const digit = (c: string, x: number, key: string) => (
    <g key={key} transform={`translate(${x} 0)`}>{Object.entries(SEGMENTS.shape).map(([s, points]) => <polygon key={s} points={points} className={SEGMENTS.lit[c]?.includes(s) ? 'lit' : ''} />)}</g>
  );
  return (
    <div className="face seven">
      <svg viewBox="-6 -6 312 122" role="img" aria-label={`${h}:${m}`}>
        <g transform="skewX(-7) translate(12 0)">
          {[...h.padStart(2, ' ')].map((c, i) => digit(c, i * 68, `h${i}`))}
          <circle className="lit" cx="143" cy="35" r="6" /><circle className="lit" cx="143" cy="76" r="6" />
          {[...m].map((c, i) => digit(c, 161 + i * 68, `m${i}`))}
        </g>
      </svg>
      <div className="under">{!hours24 && <p className="half"><b className={now.getHours() < 12 ? 'lit' : ''}>AM</b> <b className={now.getHours() < 12 ? '' : 'lit'}>PM</b></p>}<Lines now={now} /></div>
    </div>
  );
}

/** A board of dots. The ones that make up the time swell, and the rest shrink. */
export function Dots({ now }: Now) {
  const time = useTime(now).padStart(5, ' ');
  const lit = new Set<number>();
  let x = 3;
  for (const c of time) {
    const shape = DOTS[c]!;
    shape.forEach((row, y) => [...row].forEach((on, i) => { if (on === '#') lit.add((y + 2) * 31 + x + i); }));
    x += shape[0]!.length + 1;
  }
  return (
    <div className="face dots">
      <div className="board" role="img" aria-label={time.trim()}>{Array.from({ length: 31 * 11 }, (_, i) => <i key={i} className={lit.has(i) ? 'lit' : undefined} />)}</div>
      <Lines now={now} />
    </div>
  );
}

/** Hours and minutes too big for the screen, printed over each other. */
export function Poster({ now }: Now) {
  const [h, m] = useTime(now).split(':');
  return <div className="face poster"><time aria-label={`${h}:${m}`}><b className="h" key={h}>{h}</b><b className="m" key={`m${m}`}>{m}</b></time><Lines now={now} /></div>;
}

/** The hour and the minute as two planets, each with the way it has come behind it. */
export function Orbit({ now }: Now) {
  const m = now.getMinutes();
  const hour = (now.getHours() % 12) * 60 + m;
  const trail = (at: number, r: number, long: number) => Array.from({ length: 12 }, (_, i) => (
    <path key={i} d={arc(at - (long * (i + 1)) / 12, at - (long * i) / 12 + 1, r)} style={{ opacity: (1 - i / 12) * 0.7 }} />
  ));
  const spin = (at: number) => vars({ transform: `rotate(${at / 2}deg)` });
  return (
    <div className="face orbit">
      <svg viewBox="0 0 200 200" aria-hidden="true">
        {[[22, 40], [170, 30], [184, 120], [40, 172], [120, 12], [150, 180], [8, 110]].map(([x, y]) => <circle key={x} className="star" cx={x} cy={y} r=".9" />)}
        <circle className="path" cx="100" cy="100" r="46" /><circle className="path" cx="100" cy="100" r="84" />
        <circle className="halo" cx="100" cy="100" r="30" /><circle className="sun" cx="100" cy="100" r="15" />
        <g className="trail one">{trail(hour + 720, 46, 200)}</g><g className="trail two">{trail(m * 12 + 720, 84, 200)}</g>
        <g className="planet" style={spin(hour)}><circle className="one" cx="100" cy="54" r="7.5" /></g>
        <g className="planet" style={spin(m * 12)}><circle className="two" cx="100" cy="16" r="5" /></g>
      </svg>
      <div><time>{useTime(now)}</time><Lines now={now} /></div>
    </div>
  );
}

/** The dial of an old radio. The day slides past the needle, with your plans printed on it. */
export function Radio({ now }: Now) {
  const { hours24 } = useSettings();
  const { blocks } = useDay();
  const at = now.getHours() * 60 + now.getMinutes();
  const WIDE = 0.3; // rem for each minute
  const marks = Array.from({ length: 49 }, (_, i) => (Math.floor(at / 10) - 24 + i) * 10);
  return (
    <div className="face radio">
      <div className="top"><time>{useTime(now)}</time><Lines now={now} /></div>
      <div className="window" aria-hidden="true">
        <div className="tape" style={{ transform: `translateX(${-at * WIDE}rem)` }}>
          {marks.map((m) => <span key={m} className={m % 60 ? m % 30 ? 'short' : 'half' : 'hour'} style={{ left: `${m * WIDE}rem` }}>{m % 60 === 0 && <b>{hours24 ? ((m + DAY) % DAY) / 60 : ((m + DAY) % 720) / 60 || 12}</b>}</span>)}
          {blocks.filter((b) => b.end > at - 240 && b.start < at + 240).map((b) => <em key={b.key} className={b.start <= at && b.end > at ? 'on' : ''} style={{ left: `${b.start * WIDE}rem`, width: `${(b.end - b.start) * WIDE - 0.3}rem` }}>{b.title}</em>)}
        </div>
        <i className="needle" />
      </div>
    </div>
  );
}

/** A square of letters where the time lights up as a sentence. The four dots count the minutes in between. */
export function Letters({ now }: Now) {
  const lit = litLetters(now.getHours(), now.getMinutes());
  return (
    <div className="face letters">
      <div className="square" role="img" aria-label={formatMinutes(now.getHours() * 60 + now.getMinutes())}>{[...LETTERS.join('')].map((c, i) => <i key={i} className={lit.has(i) ? 'lit' : undefined}>{c}</i>)}</div>
      <div className="side"><Lines now={now} /><p className="extra" aria-hidden="true">{[1, 2, 3, 4].map((n) => <i key={n} className={now.getMinutes() % 5 >= n ? 'lit' : undefined} />)}</p></div>
    </div>
  );
}

/** Written on a board by hand. */
export function Chalk({ now }: Now) {
  const time = useTime(now);
  return (
    <div className="face chalk">
      <time key={time}>{time}</time>
      <svg viewBox="0 0 400 40" aria-hidden="true"><path pathLength="1" d="M6 24C70 8 150 10 214 16s120 8 178-6" /><path pathLength="1" d="M40 34c80-10 190-12 300-10" /></svg>
      <Lines now={now} />
    </div>
  );
}

/** Water that rises through the hour, and empties as the next one begins. */
export function Water({ now }: Now) {
  const time = useTime(now);
  const full = 6 + (now.getMinutes() / 59) * 90;
  const inside = <><time>{time}</time><Lines now={now} /></>;
  return (
    <div className="face water">
      <div className="dry">{inside}</div>
      <div className="wet" aria-hidden="true" style={vars({ '--dry': `${100 - full}%` })}>
        <div className="body"><svg key={time} viewBox="0 0 240 6" preserveAspectRatio="none"><path d="M0 3Q15 0 30 3T60 3T90 3T120 3T150 3T180 3T210 3T240 3V6H0z" /></svg></div>
        <div className="same">{inside}</div>
      </div>
    </div>
  );
}

