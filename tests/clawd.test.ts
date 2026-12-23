import { existsSync, readFileSync } from 'node:fs';
import { expect, test, vi } from 'vitest';

vi.stubGlobal('localStorage', { getItem: () => null, setItem() {}, removeItem() {} });
vi.stubGlobal('window', { matchMedia: () => ({ matches: false }) });
const { moodFor } = await import('../src/lib/clawd');

const awake = { start: 420, end: 1380 };
const sun = { rise: 485, set: 953 };
const dull = { cloud: 0.9, rain: 0, snow: 0, fog: 0, thunder: false, wind: 12, temperature: 9 };
const at = (minutes: number, change = {}) => moodFor(minutes, awake, { ...dull, ...change }, sun);

test('Clawd sleeps in your sleep time, whatever the weather', () => {
  expect(at(1380)).toBe('my-bed');
  expect(at(419, { snow: 1 })).toBe('my-bed');
  expect(at(1379)).toBe('idle-yawn');
  expect(at(420)).toBe('idle-coffee');
});

test('Clawd dresses for the weather', () => {
  expect(at(720)).toBe('idle');
  expect(at(720, { rain: 0.4 })).toBe('my-rain');
  expect(at(430, { rain: 0.4 })).toBe('my-rain');
  expect(at(720, { snow: 0.6, rain: 0.2 })).toBe('my-snow');
  expect(at(720, { rain: 0.8, thunder: true })).toBe('my-thunder');
  expect(at(720, { fog: 1 })).toBe('my-fog');
  expect(at(720, { temperature: 1 })).toBe('my-cold');
  expect(at(720, { temperature: 26, cloud: 0.2 })).toBe('my-sunny');
  expect(at(1200, { temperature: 26, cloud: 0.2 })).toBe('idle');
  expect(at(720, { wind: 32 })).toBe('my-kite');
  expect(at(1200, { wind: 32 })).toBe('idle');
});

test('Clawd still has a day without a forecast', () => {
  expect(moodFor(720, awake)).toBe('idle');
  expect(moodFor(1400, awake)).toBe('my-bed');
});

test('every animation is there and runs as long as Clawd thinks it does', () => {
  const code = readFileSync('src/ui/Clawd.tsx', 'utf8');
  const listed: [string, number][] = [...code.matchAll(/\['([\w-]+\/[\w-]+)', (\d+)\]/g)].map((m) => [m[1]!, Number(m[2])]);
  for (const [, mood, clips] of code.matchAll(/^  '?([\w-]+)'?: (\[\['loop'.*),$/gm)) {
    listed.push(...[...clips!.matchAll(/\['([\w-]+)', (\d+)\]/g)].map((m): [string, number] => [`${mood}/${m[1]}`, Number(m[2])]));
    expect(existsSync(`public/clawd/${mood}/still.png`), `${mood}/still.png`).toBe(true);
  }
  expect(listed.length).toBeGreaterThan(50);
  for (const [file, ms] of listed) {
    const gif = readFileSync(`public/clawd/${file}.gif`);
    let length = 0;
    for (let i = gif.indexOf('21f904', 0, 'hex'); i !== -1; i = gif.indexOf('21f904', i + 8, 'hex')) if (gif[i + 7] === 0) length += gif.readUInt16LE(i + 4) * 10;
    expect(ms % length, `${file} runs ${length}`).toBe(0);
  }
});
