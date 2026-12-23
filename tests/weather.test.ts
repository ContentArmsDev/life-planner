import { expect, test, vi } from 'vitest';
vi.stubGlobal('localStorage', { getItem: () => null, setItem() {}, removeItem() {} });
const { toSky, weatherAt, weatherWords, sunOn } = await import('../src/lib/weather');
const { skyAt } = await import('../src/lib/scene');

const fill = (v: number, change: Record<number, number> = {}) => Array.from({ length: 48 }, (_, i) => change[i] ?? v);
const answer = (rise: string | null, set: string | null) => ({
  daily: { sunrise: [rise, rise], sunset: [set, set] },
  hourly: {
    time: Array.from({ length: 48 }, (_, i) => `2026-12-${23 + Math.floor(i / 24)}T${String(i % 24).padStart(2, '0')}:00`),
    temperature_2m: fill(6, { 25: -2 }), precipitation: fill(0, { 13: 2, 25: 1 }), weather_code: fill(3, { 13: 63, 25: 73 }), cloud_cover: fill(100), wind_speed_10m: fill(12),
  },
});
const sky = toSky(answer('2026-12-23T08:05', '2026-12-23T15:53'), 0);

test('reads sunrise, sunset and hours', () => {
  expect(sky.sun).toEqual({ rise: 485, set: 953 });
  expect(weatherWords(sky, '2026-12-23', 13 * 60 + 5)).toBe('6°, rain');
  expect(weatherAt(sky, '2026-12-23', 12 * 60)!.rain).toBe(0);
  expect(weatherAt(sky, '2026-12-23', 13 * 60)!.rain).toBeCloseTo(0.8);
});

test('follows a day that runs past midnight, and ignores old weather', () => {
  expect(weatherWords(sky, '2026-12-23', 25 * 60)).toBe('-2°, snow');
  expect(weatherWords({ ...sky, date: '2026-12-24' }, '2026-12-23', 25 * 60)).toBe('6°, overcast');
  expect(weatherWords(sky, '2026-12-28', 600)).toBeNull();
  expect(sunOn(sky, '2026-12-28')).toBeUndefined();
});

test('the sky is dark before a winter sunrise and after sunset, and light in between', () => {
  const light = (m: number) => skyAt(m, sky.sun).light;
  expect(light(7 * 60)).toBeLessThan(0.1);
  expect(light(12 * 60)).toBe(1);
  expect(light(17 * 60)).toBeLessThan(0.1);
  expect(light(21 * 60)).toBe(0);
  const summer = { rise: 283, set: 1281 };
  expect(skyAt(21 * 60, summer).light).toBeGreaterThan(0.4);
  for (let m = 0; m < 1440; m++) for (const v of [...skyAt(m, summer).top, ...skyAt(m, sky.sun).low]) expect(Number.isFinite(v)).toBe(true);
});

test('places without a sunrise keep the usual colours', () => {
  expect(toSky(answer(null, null), 0).sun).toBeUndefined();
  expect(toSky(answer('1970-01-01T00:00', '1970-01-01T00:00'), 0).sun).toBeUndefined();
});
