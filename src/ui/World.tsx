import { createContext, useContext, useEffect, useRef, type ReactNode, type RefObject } from 'react';
import { sunOn, useSky, weatherAt } from '../lib/weather';
import { drawScene, inkOn, type Bloom, type Plot } from '../lib/scene';

/** What a page tells the world to show. Changed directly, because it is read on every frame. */
export interface View {
  /** The day as a long walk: a scrolling element, its first minute, and how wide a minute is. */
  walk: { scroller: HTMLElement; start: number; perMinute: number } | null;
  plots: Plot[];
  blooms: Bloom[];
  voice: number;
  /** Fixes the time shown in the sky, for the sunrise. */
  time: number | null;
}

export type SkyChoice = 'auto' | 'light' | 'dark';

const Context = createContext<RefObject<View> | null>(null);
export const useWorld = () => useContext(Context)!;

export const calm = window.matchMedia('(prefers-reduced-motion: reduce)');
export const seconds = () => performance.now() / 1000;

/** The one landscape that stays in place while pages change. Moving between pages walks along it. */
export function World({ page, stop, sky, minutes, today, children }: {
  page: string; stop: number; sky: SkyChoice; minutes: number; today: string; children: ReactNode;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const root = useRef<HTMLDivElement>(null);
  const view = useRef<View>({ walk: null, plots: [], blooms: [], voice: 0, time: null });
  const { sky: real } = useSky();
  const live = useRef({ minutes, stop, sky, page, today, real });
  live.current = { minutes, stop, sky, page, today, real };

  useEffect(() => {
    const el = canvas.current!;
    const ctx = el.getContext('2d')!;
    let camera = live.current.stop * 260;
    let frame = 0;
    let last = 0;
    let ink = '';
    let drawn = '';
    const draw = (ms: number) => {
      frame = requestAnimationFrame(draw);
      const { minutes: now, stop: at, sky: choice, today: date, real: outside } = live.current;
      const { walk, plots, blooms, voice, time } = view.current;
      const scroll = walk ? walk.scroller.scrollLeft : 0;
      const viewed = time ?? (walk ? walk.start + scroll / walk.perMinute : now);
      const goal = at * 260;
      const moving = Math.abs(goal - camera) > 0.5;
      // Twelve frames a second suits the pixels and spares the battery. Movement gets every frame.
      const key = `${viewed}|${el.clientWidth}|${el.clientHeight}|${goal}|${choice}|${now}|${blooms.length}|${plots.map((p) => p.color).join()}|${outside?.fetched}`;
      if (calm.matches ? key === drawn : !moving && key === drawn && ms - last < 80 && !voice) return;
      const box = el.getBoundingClientRect();
      if (box.bottom < 0 || !box.width) return;
      last = ms;
      drawn = key;
      camera = calm.matches || !moving ? goal : camera + (goal - camera) * 0.09;

      const unit = box.width < 760 ? 2 : 3;
      const w = Math.ceil(box.width / unit);
      const h = Math.ceil(box.height / unit);
      if (el.width !== w || el.height !== h) { el.width = w; el.height = h; }
      const shown = choice === 'light' ? 720 : choice === 'dark' ? 60 : viewed;
      const sun = choice === 'auto' ? sunOn(outside, date) : undefined;
      const weather = weatherAt(outside, date, viewed);
      drawScene(ctx, w, h, {
        time: shown, sun, weather, dawn: live.current.page === 'morning', t: calm.matches ? 1e6 : seconds(), camera: walk ? scroll / unit : camera, ground: h - Math.round(30 / unit),
        place: walk ? (m) => ((m - walk.start) * walk.perMinute - scroll) / unit + w / 2 : undefined,
        plots, blooms, now, voice,
      });
      const next = inkOn(shown, sun, weather);
      if (next !== ink) { ink = next; root.current!.style.setProperty('--sky-ink', ink); root.current!.dataset.sky = ink === '#ffffff' ? 'dark' : 'light'; }
    };
    frame = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(frame);
  }, []);

  return (
    <Context value={view}>
      <div ref={root} className={`world at-${page}`}>
        <canvas ref={canvas} className="scenery" aria-hidden="true" />
        {children}
      </div>
    </Context>
  );
}

/** Sends a seed flying up from something finished to the meadow. */
export function flySeed(from: Element) {
  if (calm.matches) return;
  const a = from.getBoundingClientRect();
  const b = document.querySelector('.walker')?.getBoundingClientRect();
  const seed = document.createElement('span');
  seed.className = 'seed';
  document.body.append(seed);
  const x0 = a.left + a.width / 2;
  const y0 = a.top + a.height / 2;
  const x1 = b ? b.left + b.width / 2 : innerWidth / 2;
  const y1 = b ? Math.max(b.bottom, 0) : -20;
  const peak = Math.min(y0, y1) - 60;
  seed.animate([
    { transform: `translate(${x0}px, ${y0}px) scale(1)` },
    { transform: `translate(${(x0 + x1) / 2}px, ${peak}px) scale(1.5)`, offset: 0.55, easing: 'ease-in' },
    { transform: `translate(${x1}px, ${y1}px) scale(.6)` },
  ], { duration: 650, easing: 'ease-out' }).finished.finally(() => seed.remove());
}
