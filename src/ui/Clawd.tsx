import { useCallback, useEffect, useRef, useState } from 'react';

type Clip = readonly [file: string, ms: number];

/**
 * How long each clip runs. Most animations are from https://codechrisb.github.io/MyClawd/. The ones that begin with "my-" are
 * drawn by scripts/draw-clawd.py, on a canvas with more room above Clawd.
 */
const CLIPS = {
  ask: [['loop', 2400], ['loop-2', 3000], ['loop-3', 3200], ['loop-4', 3400]],
  done: [['loop', 3600], ['loop-2', 3900]],
  hello: [['loop', 2500], ['loop-2', 2200]],
  offline: [['loop', 4400], ['loop-2', 4400]],
  thinking: [['loop', 5500], ['loop-2', 4000], ['loop-3', 3700], ['loop-4', 5000], ['loop-5', 5000], ['loop-6', 5000]],
  'voice-input': [['loop', 4400], ['loop-2', 5200]],
  idle: [['loop', 5000], ['loop-2', 5000], ['loop-3', 5000], ['loop-4', 5000]],
  'idle-coffee': [['loop', 3200], ['loop-2', 2900], ['loop-3', 3400]],
  'idle-look': [['loop', 2600]],
  'idle-yawn': [['loop', 1200]],
  login: [['loop', 3200], ['loop-2', 3200]],
  disco: [['loop', 5600], ['loop-2', 5600]],
  radio: [['loop', 5600], ['loop-2', 5600]],
  'my-rain': [['loop', 3200], ['loop', 3200], ['loop-2', 4200]],
  'my-thunder': [['loop', 4000]],
  'my-snow': [['loop', 4000], ['loop-2', 4000]],
  'my-cold': [['loop', 4000]],
  'my-kite': [['loop', 4000]],
  'my-sunny': [['loop', 4000]],
  'my-fog': [['loop', 4000]],
  'my-bed': [['loop', 4800]],
} satisfies Record<string, Clip[]>;

export type Mood = keyof typeof CLIPS;

/** Played once when a mood starts, such as putting up the umbrella. */
const ENTER: Partial<Record<Mood, Clip>> = { 'my-rain': ['my-rain/enter', 600], 'my-snow': ['my-snow/enter', 10100], 'my-bed': ['my-bed/enter', 2600] };

const POKE: Clip = ['my-click/poke', 2400];
const DIZZY: Clip = ['my-click/dizzy', 3600];
const TRICKS: Clip[] = [
  ['my-click/somersault', 2200], ['idle-juggle/loop', 2400], ['idle-juggle/loop-3', 4800], ['idle-heart/loop', 3200], ['idle-swag/loop', 3200], ['disco/loop', 5600], ['radio/loop', 5600],
  ['celebrate/loop', 3700], ['idle-doze/loop', 3600],
];

/** What a click does. The first one comes first, and the others follow in any order. */
const CLICKS: Partial<Record<Mood, Clip[]>> = {
  'my-rain': [['my-rain/click', 2200], ['my-rain/loop-2', 4200]],
  'my-thunder': [['my-rain/click', 2200], ['my-rain/loop-2', 4200]],
  'my-snow': [['my-snow/click', 3000], ['my-snow/loop-2', 4000]],
  'my-bed': [['my-bed/click', 2700]],
  'my-kite': [['my-kite/click', 2800], ...TRICKS],
  'my-cold': [['my-cold/click', 2400], ...TRICKS],
  'my-sunny': [['my-sunny/click', 3200], ...TRICKS],
  'my-fog': [['my-fog/click', 2800], ...TRICKS],
};
const clicksFor = (mood: Mood) => CLICKS[mood] ?? [POKE, ...TRICKS];

const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
const srcOf = (file: string) => `./clawd/${file}`;

/** Resolves once a picture can be shown, or can't be loaded, so that a clip's time only starts when it is there. */
async function ready(src: string) {
  const img = new Image();
  img.src = src;
  await img.decode().catch(() => {});
}

/** When each mood last played its start, so that coming back to a page doesn't build the snowman all over again. */
const entered = new Map<Mood, number>();
const AGAIN = 10 * 60_000;

/** `alone` crops away the prop panel beside Clawd. `play` lets you click Clawd. `lively` has it do a trick by itself now and then. */
export function Clawd({ mood, alone = false, scale = 1, play = false, lively = false }: { mood: Mood; alone?: boolean; scale?: number; play?: boolean; lively?: boolean }) {
  const [file, setFile] = useState<string | null>(null);
  const [still, setStill] = useState(reduced.matches);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const turn = useRef(0);
  const clicks = useRef<number[]>([]);
  const last = useRef<string | null>(null);
  const busy = useRef(false);

  useEffect(() => {
    const update = () => setStill(reduced.matches);
    reduced.addEventListener('change', update);
    return () => reduced.removeEventListener('change', update);
  }, []);

  /** Shows a clip, then does what comes next. A newer one takes over, even from one that is still loading. */
  const show = useCallback(async (name: string, ms: number, then: () => void) => {
    const mine = ++turn.current;
    clearTimeout(timer.current);
    await ready(srcOf(name));
    if (mine !== turn.current) return;
    setFile(name);
    timer.current = setTimeout(then, ms);
  }, []);

  const rest = useCallback(() => {
    busy.current = false;
    if (still) { void show(`${mood}/still.png`, 0, () => {}); return; }
    const clips: Clip[] = CLIPS[mood];
    const any = (from: Clip[]) => from[Math.floor(Math.random() * from.length)]!;
    const next = ([name, ms]: Clip) => void show(`${mood}/${name}.gif`, ms, () => {
      const [trick, long] = any(TRICKS);
      if (lively && mood === 'idle' && Math.random() < 0.1) void show(`${trick}.gif`, long, () => next(any(clips)));
      else next(any(clips));
    });
    next(clips[0]!);
  }, [mood, still, show, lively]);

  useEffect(() => {
    const enter = ENTER[mood];
    last.current = null;
    if (enter && !still && Date.now() - (entered.get(mood) ?? 0) > AGAIN) {
      void show(`${enter[0]}.gif`, enter[1], () => { entered.set(mood, Date.now()); rest(); });
    } else rest();
    return () => { turn.current++; clearTimeout(timer.current); };
  }, [mood, still, show, rest]);

  useEffect(() => {
    if (play) for (const [name] of clicksFor(mood)) new Image().src = srcOf(still ? `${name}.png` : `${name}.gif`);
  }, [play, mood, still]);

  const poke = () => {
    const now = Date.now();
    const all = clicksFor(mood);
    if (still) { void show(`${all[0]![0]}.png`, 2000, rest); return; }
    clicks.current = [...clicks.current.filter((t) => now - t < 3000), now];
    const others = all.filter(([name]) => name !== last.current);
    const [name, ms] = clicks.current.length > 5 && all.includes(TRICKS[0]!) ? DIZZY
      : last.current === null || !others.length ? all[0]! : others[Math.floor(Math.random() * others.length)]!;
    if (busy.current && name === last.current) return;
    last.current = name;
    busy.current = true;
    void show(`${name}.gif`, ms, rest);
  };

  // Clawd's own scenes reach past the crop, and so do most tricks.
  const own = file?.startsWith('my-');
  const open = own || TRICKS.some(([name]) => file === `${name}.gif`);
  const picture = (
    <span className={`clawd ${alone ? '' : 'whole'} ${open ? 'open' : ''}`} style={{ width: (alone ? 80 : 192) * scale, height: alone ? 64 * scale : undefined }} aria-hidden="true">
      {file && <img src={srcOf(file)} alt="" draggable={false} width={192 * scale} height={(own ? 96 : 64) * scale} />}
    </span>
  );
  return play ? <button type="button" className="poke" aria-label="Play with Clawd" onClick={poke}>{picture}</button> : picture;
}
