import { useEffect, useLayoutEffect, useRef, useState, type PointerEvent } from 'react';
import type { Bloom } from '../lib/scene';
import { formatLength, formatMinutes, type Block, type Gap } from '../lib/schedule';
import { Clawd, type Mood } from './Clawd';
import type { Sun } from '../lib/scene';
import { calm, useWorld } from './World';

/** Your day as a walk. Scroll or drag along it, and the sky changes to that time. Clawd stands at now. */
export function Walk({ sun, awake, blocks, gaps, blooms, now, mood, onOpen, onView }: {
  sun: Sun | undefined;
  awake: Gap; blocks: Block[]; gaps: Gap[]; blooms: Bloom[]; now: number; mood: Mood; onOpen(b: Block): void;
  /** The time being looked at, or null when it is now. */
  onView(minute: number | null): void;
}) {
  const view = useWorld();
  const scroller = useRef<HTMLDivElement>(null);
  const following = useRef(true);
  const drag = useRef<{ x: number; from: number; moved: boolean } | null>(null);
  const [perMinute] = useState(() => (innerWidth < 760 ? 1.7 : 2.4));
  const here = Math.min(Math.max(now, awake.start), awake.end);
  const px = (m: number) => (m - awake.start) * perMinute;

  useLayoutEffect(() => {
    view.current.walk = { scroller: scroller.current!, start: awake.start, perMinute };
    view.current.plots = blocks;
    view.current.blooms = blooms;
  });
  useEffect(() => () => { Object.assign(view.current, { walk: null, plots: [], blooms: [] }); }, [view]);

  // Arrive by strolling up to now from a little earlier in the day.
  useEffect(() => {
    const el = scroller.current!;
    if (!following.current) return;
    const goal = px(here);
    if (calm.matches || Math.abs(goal - el.scrollLeft) < 8) { el.scrollLeft = goal; return; }
    const from = el.scrollLeft || Math.max(0, goal - 420);
    const started = performance.now();
    let frame = requestAnimationFrame(function step(t) {
      if (!following.current) return;
      const p = Math.min(1, Math.max(0, (t - started) / 1400));
      el.scrollLeft = from + (goal - from) * (1 - (1 - p) ** 3);
      if (p < 1) frame = requestAnimationFrame(step);
    });
    return () => cancelAnimationFrame(frame);
  }, [here, awake.start, perMinute]);

  const wander = () => { following.current = false; };
  const report = () => {
    if (following.current) return;
    const at = awake.start + scroller.current!.scrollLeft / perMinute;
    onView(Math.abs(at - here) < 6 ? null : Math.round(at / 5) * 5);
  };

  const onDown = (e: PointerEvent) => {
    wander();
    if (e.pointerType === 'mouse' && e.button === 0) drag.current = { x: e.clientX, from: scroller.current!.scrollLeft, moved: false };
  };
  const onMove = (e: PointerEvent) => {
    const d = drag.current;
    if (!d) return;
    if (!d.moved && Math.abs(e.clientX - d.x) < 5) return;
    if (!d.moved) scroller.current!.setPointerCapture(e.pointerId);
    d.moved = true;
    scroller.current!.scrollLeft = d.from - (e.clientX - d.x);
  };
  const onUp = () => { setTimeout(() => { drag.current = null; }); };

  // Signs that would touch are raised to the next height.
  const ends = [-Infinity, -Infinity, -Infinity];
  const signs = blocks.map((b) => {
    const x = px(Math.max(b.start, awake.start));
    const free = ends.findIndex((end) => end < x);
    const level = free === -1 ? 0 : free;
    ends[level] = x + 40 + Math.max(b.title.length * 9.5, 110);
    return { b, x, level };
  });

  return (
    <div
      ref={scroller} className="walk" tabIndex={0} role="group" aria-label="Your day. Scroll sideways to look through it."
      onScroll={report} onWheel={(e) => { if (e.deltaX) wander(); }} onKeyDown={(e) => { if (e.key.startsWith('Arrow')) wander(); }}
      onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp}
    >
      <div className="walk-track" style={{ width: `calc(${px(awake.end)}px + 100cqw)` }}>
        {signs.map(({ b, x, level }) => (
          <button
            key={b.key} type="button" className={`sign ${b.kind} c-${b.color} level-${level} ${b.end <= now ? 'gone' : ''}`} style={{ left: `calc(50cqw + ${x}px)` }}
            onClick={() => { if (!drag.current?.moved) onOpen(b); }}
          >
            <span>{b.title}</span><small>{formatMinutes(b.start)} to {formatMinutes(b.end)}</small>
          </button>
        ))}
        {gaps.map((g) => (g.end - g.start) * perMinute > 110 && (
          <span key={g.start} className="free" style={{ left: `calc(50cqw + ${px(g.start)}px)`, width: (g.end - g.start) * perMinute }}>{formatLength(g.end - g.start)} free</span>
        ))}
        <span className="edge" style={{ left: '50cqw' }}>Wake up {formatMinutes(awake.start)}</span>
        <span className="edge" style={{ left: `calc(50cqw + ${px(awake.end)}px)` }}>Sleep {formatMinutes(awake.end)}</span>
        {sun && ([['Sunrise', sun.rise], ['Sunset', sun.set]] as const).map(([word, at]) => at > awake.start && at < awake.end && (
          <span key={word} className="edge sun" style={{ left: `calc(50cqw + ${px(at)}px)` }}>{word} {formatMinutes(at)}</span>
        ))}
        <div className="walker" style={{ left: `calc(50cqw + ${px(here)}px)` }} onClickCapture={(e) => { if (drag.current?.moved) e.stopPropagation(); }}><Clawd mood={mood} alone scale={1.5} play /></div>
      </div>
    </div>
  );
}
