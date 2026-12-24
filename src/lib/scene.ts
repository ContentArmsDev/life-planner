/** Draws the world behind every page: sky, hills, meadow and the things growing in it. All sizes are in art pixels. */

type RGB = [number, number, number];
type Ctx = CanvasRenderingContext2D;

const rgb = (hex: string): RGB => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as RGB;
const mix = (a: RGB, b: RGB, t: number): RGB => a.map((v, i) => v + (b[i]! - v) * t) as RGB;
const css = ([r, g, b]: RGB) => `rgb(${r | 0} ${g | 0} ${b | 0})`;

/** Minute of the day, top of the sky, sky at the horizon, and how much daylight there is. */
const SKY: [number, RGB, RGB, number][] = ([
  [0, '#0b1035', '#232a63', 0], [290, '#1b1a4f', '#3b2f73', 0], [370, '#523a7d', '#f58a6c', 0.35], [430, '#f9bfa6', '#ffe3ad', 0.75], [485, '#bfc6f7', '#ffeccb', 0.9],
  [540, '#8fd3ff', '#d9f3ff', 1], [720, '#79c6ff', '#cfeeff', 1], [980, '#93d0ff', '#ffefc6', 1], [1045, '#c6bdf0', '#ffc993', 0.9], [1100, '#ffb884', '#ff8a6e', 0.7],
  [1180, '#62397f', '#d95f7c', 0.3], [1270, '#1f1b52', '#3f327d', 0], [1440, '#0b1035', '#232a63', 0],
] as [number, string, string, number][]).map(([m, a, b, d]) => [m, rgb(a), rgb(b), d]);

/** When the sun comes up and goes down, in minutes of the day. */
export interface Sun { rise: number; set: number }

export interface Weather {
  /** From 0 to 1. */
  cloud: number; rain: number; snow: number; fog: number;
  thunder: boolean;
  /** The day's average, in km/h. */
  wind: number;
  temperature: number;
}

/** The colours above are for a sunrise near 6:25 and a sunset near 19:10. This finds the matching minute for the real ones. */
function matching(m: number, sun: Sun): number {
  const points = [
    [0, 0], [Math.max(sun.rise - 75, 1), 290], [sun.rise, 385], [sun.rise + 70, 540], [(sun.rise + sun.set) / 2, 720],
    [sun.set - 75, 980], [sun.set, 1150], [Math.min(sun.set + 65, 1439), 1270], [1440, 1440],
  ] as const;
  const i = Math.max(1, points.findIndex(([at]) => m <= at));
  const [a, from] = points[i - 1]!;
  const [b, to] = points[i]!;
  return from + ((to - from) * (m - a)) / (b - a);
}

const overcast = (cloud: number) => Math.min(1, Math.max(0, (cloud - 0.45) / 0.5));

export function skyAt(minutes: number, sun?: Sun, weather?: Weather): { top: RGB; low: RGB; light: number } {
  const real = ((minutes % 1440) + 1440) % 1440;
  const sky = clearSky(sun ? matching(real, sun) : real);
  if (!weather) return sky;
  const grey = overcast(weather.cloud) * 0.85;
  const wet = 1 - 0.14 * Math.max(weather.rain, weather.snow * 0.3);
  const dull = (c: RGB, night: string, day: string) => mix(c, mix(rgb(night), rgb(day), sky.light), grey).map((v) => v * wet) as RGB;
  return { top: dull(sky.top, '#191d36', '#93a4b8'), low: dull(sky.low, '#2a2f4c', '#ccd5dc'), light: sky.light };
}

function clearSky(m: number): { top: RGB; low: RGB; light: number } {
  const i = SKY.findIndex(([at], n) => n > 0 && m <= at);
  const [m0, top0, low0, l0] = SKY[i - 1]!;
  const [m1, top1, low1, l1] = SKY[i]!;
  const t = (m - m0) / (m1 - m0);
  return { top: mix(top0, top1, t), low: mix(low0, low1, t), light: l0 + (l1 - l0) * t };
}

const luminance = (c: RGB) => {
  const [r, g, b] = c.map((v) => (v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4)) as RGB;
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};

/** Whichever of navy and white reads better on the sky. */
export function inkOn(minutes: number, sun?: Sun, weather?: Weather): string {
  const { top, low } = skyAt(minutes, sun, weather);
  const l = luminance(mix(top, low, 0.3));
  return (l + 0.05) / 0.058 > 1.05 / (l + 0.05) ? '#10152e' : '#ffffff';
}

/** A strip of sky for a stretch of the day, used by the week. */
export function skyGradient(from: number, to: number, sun?: Sun): string {
  const stops = Array.from({ length: 49 }, (_, i) => css(skyAt(from + ((to - from) * i) / 48, sun).low));
  return `linear-gradient(90deg, ${stops.join(', ')})`;
}

/** A steady random number from 0 to 1 for a whole number or a piece of text. */
export function chance(seed: string | number, salt = 0): number {
  let h = 2166136261 ^ salt;
  for (const c of String(seed)) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  h = Math.imul(h ^ (h >>> 15), 2246822507);
  return ((h ^ (h >>> 13)) >>> 0) / 4294967296;
}

const PETALS = ['#ff86b8', '#ffd24a', '#ffffff', '#c79bff', '#ff8a5c', '#7fd8ff'];
const STEM = '#2f7d4b';
const HEADS = [
  ['.x.', 'xox', '.x.'],
  ['x.x', '.o.', 'x.x'],
  ['.xx.', 'xoox', '.xx.'],
  ['x.x', 'xxx', '.x.'],
];

const dot = (ctx: Ctx, x: number, y: number, w: number, h: number, color: string) => {
  ctx.fillStyle = color;
  ctx.fillRect(Math.round(x), Math.round(y), w, h);
};

/** One flower, with its foot at x, y. `grown` runs from 0 to 1. */
export function drawFlower(ctx: Ctx, seed: string, x: number, y: number, grown: number, sway = 0, size = 1) {
  if (grown <= 0) return;
  const tall = Math.round((5 + chance(seed, 1) * 5) * size * Math.min(1, grown * 1.4));
  for (let i = 0; i < tall; i++) dot(ctx, x + sway * (i / tall), y - i - 1, 1, 1, STEM);
  if (tall > 4) dot(ctx, x + 1, y - 3, 2, 1, STEM);
  if (grown < 0.6) return;
  const head = HEADS[Math.floor(chance(seed, 2) * HEADS.length)]!;
  const petal = PETALS[Math.floor(chance(seed, 3) * PETALS.length)]!;
  head.forEach((row, j) => [...row].forEach((c, i) => {
    if (c !== '.') dot(ctx, x + sway - 1 + i, y - tall - head.length + 1 + j, 1, 1, c === 'o' ? (petal === '#ffd24a' ? '#a8571c' : '#ffd24a') : petal);
  }));
}

/** Leaves and flowers, drawn pointing right. Letters are colours: a light, b middle, c dark, p petal, q petal in shade, y centre. */
const LEAVES = [
  ['.....aaa..', '..aaabbbb.', '.abbbbbcc.', 'bbbbccc...', 'c.........'],
  ['.......aab', '....aabbb.', '..abbbc...', 'bbbc......'],
  ['..aaaa.', '.abbbbb', '.bbbbbc', 'bbbbcc.', 'c.cc...'],
];
const FLOWERS = [
  ['....pp....', '.pp.pp.pp.', '.pppppppp.', '...pyyp...', 'ppppyypppp', 'ppppyypppp', '...pyyp...', '.pqqqqqqp.', '.qq.pp.qq.', '....qq....'],
  ['pp..pp..pp', 'ppp.pp.ppp', 'pppppppppp', 'ppppppppqq', 'pppppppqqq', '.ppppqqqq.', '..qqqqqq..', '...bbbb...'],
  ['...pppp...', '..pppppp..', '.ppqqqqpp.', 'ppqyyyyqpp', 'ppqyppyqpp', 'ppqyyyyqpp', '.ppqqqqpp.', '..pppppp..', '...qqqq...'],
];

/** A project's plant: a leaf for every step done, a bud for every step left, and a flower at the end. The id picks its kind. */
export function drawPlant(ctx: Ctx, seed: string, x: number, y: number, steps: number, done: number, finished: boolean, reveal: number, sway: number) {
  const nodes = Math.min(Math.max(steps, 1), 12);
  const lit = steps ? Math.round((done / steps) * nodes) : 0;
  const gap = nodes > 8 ? 4 : 5;
  const tall = Math.round((8 + nodes * gap) * reveal);
  const petal = PETALS[Math.floor(chance(seed, 3) * PETALS.length)]!;
  const colours: Record<string, string> = {
    a: '#b4f07f', b: '#58b368', c: STEM, p: petal, q: css(mix(rgb(petal), rgb('#5a2a5e'), 0.28)), y: petal === '#ffd24a' ? '#a8571c' : '#ffd24a',
  };
  const stamp = (rows: string[], left: number, top: number, flip = false) => rows.forEach((row, dy) => {
    [...row].forEach((letter, dx) => { if (letter !== '.') dot(ctx, left + (flip ? row.length - 1 - dx : dx), top + dy, 1, 1, colours[letter]!); });
  });
  const bend = (i: number) => Math.round(Math.sin(i / 11 + chance(seed, 4) * 6) * 1.6 + sway * (i / 40));
  for (let i = 0; i < tall; i++) {
    dot(ctx, x + bend(i), y - i - 1, 2, 1, STEM);
    if (i < 3) dot(ctx, x - 1, y - i - 1, 4, 1, STEM);
  }
  const leaf = LEAVES[Math.floor(chance(seed, 5) * LEAVES.length)]!;
  for (let n = 0; n < nodes; n++) {
    const h = 5 + n * gap;
    if (h > tall || !steps) continue;
    const left = n % 2 === 0;
    const at = x + bend(h);
    if (n < lit) stamp(leaf, left ? at - leaf[0]!.length : at + 2, y - h - leaf.length + 1, left);
    else {
      dot(ctx, left ? at - 2 : at + 2, y - h - 1, 2, 1, STEM);
      dot(ctx, left ? at - 3 : at + 3, y - h - 3, 2, 2, '#8fd673');
    }
  }
  if (tall < 8) return;
  const cx = x + bend(tall);
  if (finished) {
    const flower = FLOWERS[Math.floor(chance(seed, 6) * FLOWERS.length)]!;
    stamp(flower, cx - 4, y - tall - flower.length + 2);
  } else if (lit) stamp(['..pp..', '.pppq.', '.pppq.', 'bbppbb', '.bbbb.'], cx - 2, y - tall - 4);
  else stamp(['a..a', 'baab', '.bb.'], cx - 1, y - tall - 2);
}

export interface Plot { start: number; end: number; kind: 'routine' | 'event' | 'temporary' | 'task' }
export interface Bloom { id: string; at: number; since: number }

export interface Scene {
  /** What time the sky shows. */
  time: number;
  /** The real sunrise and sunset, once the place is known. */
  sun?: Sun;
  weather?: Weather;
  /** Whether this is the good morning sunrise. */
  dawn: boolean;
  /** Seconds, for things that move by themselves. */
  t: number;
  /** How far the world has been walked past the left edge. */
  camera: number;
  /** Where the ground starts, from the top. */
  ground: number;
  /** From minutes to art pixels on the ground, for pages that show the day. */
  place?: (minute: number) => number;
  plots: Plot[];
  blooms: Bloom[];
  now: number;
  /** How loud the person is talking, from 0 to 1. */
  voice: number;
}

export const PLOT = { routine: '#4f9fe8', event: '#f2689f', temporary: '#f0b429', task: '#7fd07a' };

export function drawScene(ctx: Ctx, w: number, h: number, s: Scene) {
  const { weather } = s;
  const { top, low, light: day } = skyAt(s.time, s.sun, weather);
  const grey = weather ? overcast(weather.cloud) : 0;
  const light = day * (1 - 0.2 * grey);
  const g = s.ground;
  const bands = 16;
  for (let i = 0; i < bands; i++) {
    const y = Math.floor((i * g) / bands);
    dot(ctx, 0, y, w, Math.ceil(g / bands) + 1, css(mix(top, low, (i / (bands - 1)) ** 1.5)));
  }

  const dark = 1 - light;
  if (dark > 0.35 && grey < 1 && day < 0.65) {
    for (let i = 0; i < w / 7; i++) {
      const x = (((chance(i, 1) * w * 1.3 - s.camera * 0.03) % w) + w) % w;
      const twinkle = 0.5 + 0.5 * Math.sin(s.t * (0.6 + chance(i, 4)) + i);
      ctx.globalAlpha = Math.max(0, (dark - 0.35) * 1.5) * (1 - grey) * (0.35 + 0.65 * twinkle);
      const big = chance(i, 3) > 0.93;
      dot(ctx, x, chance(i, 2) * g * 0.75, 1, 1, '#ffffff');
      if (big) { dot(ctx, x - 1, chance(i, 2) * g * 0.75, 3, 1, '#cfd8ff'); dot(ctx, x, chance(i, 2) * g * 0.75 - 1, 1, 3, '#cfd8ff'); }
    }
    ctx.globalAlpha = 1;
  }

  // The sun is up from sunrise to sunset, and the moon has the rest.
  const m = ((s.time % 1440) + 1440) % 1440;
  const { rise, set } = s.sun ?? { rise: 360, set: 1140 };
  const sun = (m - rise) / (set - rise);
  const moon = ((m - set + 1440) % 1440) / (1440 - set + rise);
  // The good morning page has its words on the left, so there the sun rises on the right.
  const arc = (p: number): [number, number] => [w * (s.dawn ? (p < 0.5 ? 0.82 : 0.2) : 0.12 + 0.76 * p), g * (0.86 - 0.42 * Math.sin(Math.PI * p))];
  if (sun > -0.06 && sun < 1.06) {
    const [x, y] = arc(sun);
    ctx.globalAlpha = 0.2 * (1 - grey);
    disc(ctx, x, y, 14, '#fff3b0');
    ctx.globalAlpha = 1 - grey;
    disc(ctx, x, y, 9, css(mix(rgb('#ff9a4a'), rgb('#ffe36b'), light)));
  }
  if (moon >= 0 && moon <= 1) {
    const [x, y] = arc(moon);
    ctx.globalAlpha = 1 - grey;
    disc(ctx, x, y, 7, '#f4f0d8');
    dot(ctx, x - 3, y - 2, 2, 2, '#d8d2b4');
    dot(ctx, x + 1, y + 2, 3, 2, '#d8d2b4');
    dot(ctx, x + 2, y - 4, 1, 1, '#d8d2b4');
    ctx.globalAlpha = 1;
  }
  ctx.globalAlpha = 1;

  const clouds = weather ? Math.round(weather.cloud * (6 + w / 22)) : 6;
  const gust = weather ? 0.5 + weather.wind / 12 : 1;
  for (let i = 0; i < clouds; i++) {
    const wide = (18 + chance(i, 21) * 24) * (1 + grey * 0.8);
    const span = w + 80;
    const x = ((((chance(i, 22) * span + s.t * (0.6 + chance(i, 23)) * gust - s.camera * 0.08) % span) + span) % span) - 50;
    const y = g * (0.12 + chance(i, 24) * 0.4);
    ctx.globalAlpha = 0.18 + 0.6 * light;
    const c = css(mix(mix(low, [255, 255, 255], 0.65), top, grey * (0.45 + 0.3 * (weather?.rain ?? 0))));
    dot(ctx, x, y, wide, 3, c);
    dot(ctx, x + wide * 0.2, y - 3, wide * 0.5, 3, c);
    dot(ctx, x + wide * 0.35, y - 5, wide * 0.2, 2, c);
  }
  ctx.globalAlpha = 1;

  const shade = (hex: string) => css(mix(mix(rgb(hex), top, 0.55 * dark + 0.05), [10, 12, 40], 0.35 * dark));
  const layers = [
    { speed: 0.15, high: 0.42, wave: 58, hex: '#9cc7d8', haze: 0.55 },
    { speed: 0.35, high: 0.27, wave: 41, hex: '#6fb39a', haze: 0.25 },
    { speed: 0.6, high: 0.13, wave: 29, hex: '#4d9d74', haze: 0 },
  ];
  if (weather?.thunder) drawBolt(ctx, w, g, s.t);
  const white = weather ? Math.min(1, weather.snow * 2) : 0;
  layers.forEach((l, n) => {
    ctx.fillStyle = css(mix(mix(mix(mix(rgb(l.hex), [238, 243, 250], white * 0.6), low, Math.min(0.9, l.haze + (weather?.fog ?? 0) * 0.4)), top, 0.5 * dark), [10, 12, 40], 0.3 * dark));
    for (let x = 0; x < w; x++) {
      const at = x + s.camera * l.speed + n * 300;
      const rise = Math.min(g * l.high, 70 * l.high * 1.6) * (0.62 + 0.24 * Math.sin(at / l.wave) + 0.14 * Math.sin(at / (l.wave * 0.37) + n));
      ctx.fillRect(x, Math.round(g - rise), 1, Math.ceil(rise));
    }
  });

  const grass = shade('#58b368');
  const blade = shade(white > 0.4 ? '#eef3fa' : '#7fd07a');
  const deep = shade('#3f8f58');
  const inPlot = (x: number) => s.place && s.plots.some((p) => x > s.place!(p.start) - 8 && x < s.place!(p.end) + 8);
  const chunk = 34;
  for (let c = Math.floor(s.camera / chunk) - 1; c < (s.camera + w) / chunk + 1; c++) {
    if (chance(c, 31) > 0.45) continue;
    const x = Math.round(c * chunk + chance(c, 32) * 20 - s.camera);
    if (inPlot(x)) continue;
    drawTree(ctx, x, g, chance(c, 33), deep, grass, shade('#6b4a3a'));
  }

  dot(ctx, 0, g, w, h - g, grass);
  dot(ctx, 0, g + 5, w, h - g - 5, deep);
  if (white > 0.1) dot(ctx, 0, g, w, white > 0.5 ? 3 : 2, shade('#eef3fa'));
  for (let x = 0; x < w; x++) {
    const at = Math.round(x + s.camera);
    const r = chance(at, 41);
    if (r > 0.4) {
      const wave = s.voice ? s.voice * 9 * Math.abs(Math.sin(x / 5 + s.t * 7) * Math.sin(x / 23 - s.t * 3)) : 0;
      const tall = Math.round(1 + r * 2 + (Math.sin(s.t * 1.4 + at / 11) > 0.7 ? 1 : 0) + wave);
      ctx.fillStyle = r > 0.75 ? blade : grass;
      ctx.fillRect(x, g - tall, 1, tall);
    }
  }

  if (s.place) {
    const place = s.place;
    // The path walked so far.
    for (let m2 = Math.ceil((s.now - 1440) / 10) * 10; m2 < s.now; m2 += 10) {
      const x = place(m2);
      if (x > -4 && x < w) dot(ctx, x, g + 2 + (chance(m2, 51) > 0.5 ? 1 : 0), 3, 1, shade('#e8d9a0'));
    }
    for (const p of s.plots) {
      const x0 = Math.round(place(p.start));
      const x1 = Math.round(place(p.end));
      if (x1 < 0 || x0 > w) continue;
      const color = css(mix(rgb(PLOT[p.kind]), [10, 12, 40], 0.35 * dark));
      dot(ctx, x0, g, x1 - x0, 5, color);
      for (let x = Math.max(x0, 0); x < Math.min(x1, w); x++) if ((x - x0) % 6 === 3) dot(ctx, x, g + 2, 2, 1, 'rgb(255 255 255 / .35)');
      dot(ctx, x0, g - 24, 1, 24, shade('#f3ead2'));
      const flap = Math.round(Math.sin(s.t * 3 + p.start));
      for (let i = 0; i < 6; i++) dot(ctx, x0 + 1 + i, g - 24 + (i > 2 ? flap : 0) + Math.floor(i / 2), 1, 7 - Math.floor(i / 2) * 2, color);
    }
    for (const b of s.blooms) {
      const x = place(b.at) + (chance(b.id, 61) - 0.5) * 26;
      if (x > -8 && x < w + 8) drawFlower(ctx, b.id, Math.round(x), g + 1, Math.min(1, Math.max(0, (s.t - b.since) / 1.1)), Math.sin(s.t * 1.3 + b.at) > 0.5 ? 1 : 0, 1.5);
    }
  }

  if (weather) drawWeather(ctx, w, g, s.t, weather, light);

  // Fireflies stay in when it is wet or cold.
  if (dark > 0.6 && (!weather || (weather.rain + weather.snow === 0 && weather.temperature > 9))) {
    for (let i = 0; i < 9; i++) {
      const glow = Math.sin(s.t * (0.8 + chance(i, 71)) + i * 2);
      if (glow < 0.1) continue;
      ctx.globalAlpha = glow;
      dot(ctx, (chance(i, 72) * w + Math.sin(s.t * 0.4 + i) * 9 - s.camera * 0.6 % w + w) % w, g - 5 - chance(i, 73) * 22 + Math.cos(s.t * 0.6 + i * 3) * 4, 1, 1, '#f6ff9a');
    }
    ctx.globalAlpha = 1;
  }
}

/** Rain, snow and fog, in front of the land. */
function drawWeather(ctx: Ctx, w: number, g: number, t: number, { rain, snow, fog, wind }: Weather, light: number) {
  const slant = Math.min(0.6, wind / 50);
  if (fog > 0) {
    for (let i = 0; i < 9; i++) {
      const y = g * (0.6 + 0.045 * i);
      ctx.globalAlpha = fog * (0.12 + 0.03 * i);
      const x = Math.sin(t * 0.12 + i * 2) * 16;
      dot(ctx, x - 20 + chance(i, 81) * w * 0.3, y, w * (0.6 + chance(i, 82) * 0.4), Math.ceil(g * 0.06), css(mix([90, 98, 128], [232, 238, 243], light)));
    }
  }
  if (rain > 0) {
    const drops = Math.round((w / 3) * rain);
    ctx.globalAlpha = 0.35 + 0.25 * rain;
    const color = css(mix([140, 165, 215], [88, 126, 176], light));
    for (let i = 0; i < drops; i++) {
      const y = (chance(i, 91) * g + t * (110 + chance(i, 92) * 50)) % (g + 6);
      const x = (((chance(i, 93) * (w + 60) + y * slant) % (w + 60)) + w + 60) % (w + 60) - 30;
      dot(ctx, x, y - 5, 1, 3, color);
      dot(ctx, x + (slant > 0.2 ? 1 : 0), y - 2, 1, 2, color);
      if (y > g - 5) { dot(ctx, x - 2, g - 1, 1, 1, color); dot(ctx, x + 2, g - 2, 1, 1, color); }
    }
  }
  if (snow > 0) {
    ctx.globalAlpha = 0.9;
    for (let i = 0; i < (w / 3) * snow; i++) {
      const y = (chance(i, 94) * g + t * (9 + chance(i, 95) * 9)) % g;
      const x = (((chance(i, 96) * w + y * slant * 1.5 + Math.sin(t * 0.8 + i) * 4) % w) + w) % w;
      dot(ctx, x, y, chance(i, 97) > 0.75 ? 2 : 1, chance(i, 97) > 0.75 ? 2 : 1, '#ffffff');
    }
  }
  ctx.globalAlpha = 1;
}

/** A bolt now and then, far away. The sky never flashes. */
function drawBolt(ctx: Ctx, w: number, g: number, t: number) {
  const turn = Math.floor(t / 5);
  if (chance(turn, 98) > 0.6 || t / 5 - turn > 0.09) return;
  let x = w * (0.15 + chance(turn, 99) * 0.7);
  for (let y = g * 0.3; y < g * 0.85; y += 4) {
    dot(ctx, x, y, 2, 4, '#fff3b0');
    x += chance(turn * 100 + Math.round(y), 100) > 0.5 ? 2 : -2;
  }
}

function disc(ctx: Ctx, cx: number, cy: number, r: number, color: string) {
  for (let y = -r; y <= r; y++) {
    const half = Math.round(Math.sqrt(r * r - y * y));
    dot(ctx, cx - half, cy + y, half * 2, 1, color);
  }
}

function drawTree(ctx: Ctx, x: number, ground: number, kind: number, dark: string, mid: string, bark: string) {
  const tall = 10 + Math.floor(kind * 9);
  dot(ctx, x - 1, ground - tall * 0.5, 2, tall * 0.5 + 1, bark);
  if (kind > 0.5) {
    for (let i = 0; i < tall; i++) dot(ctx, x - Math.ceil(i / 3), ground - tall - 3 + i, Math.ceil(i / 3) * 2, 1, i % 4 === 3 ? dark : mid);
  } else {
    const r = 5 + Math.floor(kind * 5);
    disc(ctx, x, ground - tall * 0.5 - r + 1, r, dark);
    disc(ctx, x - 1, ground - tall * 0.5 - r, r - 2, mid);
  }
}
