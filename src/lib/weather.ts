import { useSyncExternalStore } from 'react';
import { toDateKey } from './schedule';
import type { Sun, Weather } from './scene';

/** Real weather, sunrise and sunset from https://open-meteo.com/, which is free for personal use and needs no key. */

export interface Place { name: string; latitude: number; longitude: number }

interface Hours { cloud: number[]; rain: number[]; code: number[]; temperature: number[]; wind: number[] }

export interface Sky {
  /** The day the hours start on. */
  date: string;
  fetched: number;
  sun: Sun | undefined;
  hours: Hours;
}

const PLACE = 'life-planner-place';
const SKY = 'life-planner-sky';
const HOUR = 3_600_000;

const read = <T,>(key: string): T | null => {
  try { return JSON.parse(localStorage.getItem(key) ?? 'null') as T | null; } catch { return null; }
};

export interface SkyState { place: Place | null; sky: Sky | null; failed: boolean }
let state: SkyState = { place: read<Place>(PLACE), sky: read<Sky>(SKY), failed: false };
const listeners = new Set<() => void>();
const change = (next: Partial<SkyState>) => { state = { ...state, ...next }; listeners.forEach((f) => f()); };
const subscribe = (f: () => void) => { listeners.add(f); return () => { listeners.delete(f); }; };

export const useSky = () => useSyncExternalStore(subscribe, () => state);

const minuteOf = (iso: string) => Number(iso.slice(11, 13)) * 60 + Number(iso.slice(14, 16));

/** Turns Open-Meteo's answer into a sky. Close to the poles there may be no sunrise, so the usual colours are kept. */
export function toSky(json: any, fetched: number): Sky {
  const rise = json.daily.sunrise[0] as string | null;
  const set = json.daily.sunset[0] as string | null;
  const date = (json.hourly.time[0] as string).slice(0, 10);
  const real = rise?.startsWith(date) && set?.startsWith(date) && minuteOf(set) - minuteOf(rise) > 150;
  const h = json.hourly;
  return {
    date, fetched,
    sun: real ? { rise: minuteOf(rise!), set: minuteOf(set!) } : undefined,
    hours: { cloud: h.cloud_cover, rain: h.precipitation, code: h.weather_code, temperature: h.temperature_2m, wind: h.wind_speed_10m },
  };
}

const calendarDay = () => toDateKey(new Date());

/** Where a minute of the planner's day falls in the hours we have. A planner's day can run past midnight. */
function minuteIn(sky: Sky | null, today: string, minute: number): number | null {
  if (!sky) return null;
  const days = Math.round((Date.parse(today) - Date.parse(sky.date)) / 86_400_000);
  return Math.abs(days) > 1 ? null : Math.max(0, minute + days * 1440);
}

/** Today's sunrise and sunset, or nothing when they are not known. */
export const sunOn = (sky: Sky | null, today: string): Sun | undefined => (minuteIn(sky, today, 0) === null ? undefined : sky!.sun);

let asking = false;
let waitUntil = 0;
/** Gets the sky again when it is an hour old, or from another day. */
export async function refreshSky(force = false) {
  const { place, sky } = state;
  if (!place || asking) return;
  if (!force && sky?.date === calendarDay() && Date.now() - sky.fetched < HOUR) return;
  if (!force && Date.now() < waitUntil) return;
  asking = true;
  try {
    const query = new URLSearchParams({
      latitude: String(place.latitude), longitude: String(place.longitude), timezone: 'auto', forecast_days: '2',
      daily: 'sunrise,sunset', hourly: 'temperature_2m,precipitation,weather_code,cloud_cover,wind_speed_10m',
    });
    const answer = await fetch(`https://api.open-meteo.com/v1/forecast?${query}`);
    if (!answer.ok) throw new Error(String(answer.status));
    const next = toSky(await answer.json(), Date.now());
    if (state.place !== place) return;
    localStorage.setItem(SKY, JSON.stringify(next));
    change({ sky: next, failed: false });
  } catch {
    waitUntil = Date.now() + 5 * 60_000;
    change({ failed: true });
  } finally {
    asking = false;
  }
}

/** Remembers a place on this device only, rounded to about a kilometre. */
export function setPlace(place: Place | null) {
  const near = place && { ...place, latitude: Math.round(place.latitude * 100) / 100, longitude: Math.round(place.longitude * 100) / 100 };
  localStorage.removeItem(SKY);
  if (near) localStorage.setItem(PLACE, JSON.stringify(near)); else localStorage.removeItem(PLACE);
  change({ place: near, sky: null, failed: false });
  asking = false;
  return refreshSky(true);
}

export const locate = () => new Promise<Place>((resolve, reject) => {
  if (!navigator.geolocation) return reject(new Error('none'));
  navigator.geolocation.getCurrentPosition(
    ({ coords }) => resolve({ name: 'where you are', latitude: coords.latitude, longitude: coords.longitude }),
    reject, { timeout: 15_000, maximumAge: HOUR },
  );
});

/** Towns and postcodes that match what was typed. */
export async function findPlaces(text: string): Promise<Place[]> {
  // The service only knows the first half of a full UK postcode.
  const name = text.replace(/^([a-z]{1,2}\d[a-z\d]?)\s*\d[a-z]{2}$/i, '$1');
  const answer = await fetch(`https://geocoding-api.open-meteo.com/v1/search?${new URLSearchParams({ name, count: '5', language: 'en' })}`);
  if (!answer.ok) throw new Error(String(answer.status));
  const { results = [] } = await answer.json() as { results?: { name: string; admin1?: string; admin2?: string; country?: string; latitude: number; longitude: number }[] };
  return results.map((r) => ({ name: [...new Set([r.name, r.admin2 ?? r.admin1, r.country])].filter(Boolean).join(', '), latitude: r.latitude, longitude: r.longitude }));
}

const isSnow = (code: number) => (code >= 71 && code <= 77) || code === 85 || code === 86;
const isWet = (code: number) => (code >= 51 && code <= 67) || (code >= 80 && code <= 82) || code >= 95;

/** The weather at a minute of the day, easing from one hour to the next. */
export function weatherAt(sky: Sky | null, today: string, minute: number): Weather | undefined {
  const within = minuteIn(sky, today, minute);
  if (!sky || within === null) return undefined;
  const { hours } = sky;
  const at = Math.min(within / 60, hours.code.length - 1.001);
  const i = Math.floor(at);
  const ease = (f: (n: number) => number) => f(i) + (f(i + 1) - f(i)) * (at - i);
  const wet = (n: number) => Math.min(1, 0.3 + (hours.rain[n] ?? 0) / 4);
  return {
    cloud: ease((n) => (hours.cloud[n] ?? 0) / 100),
    rain: ease((n) => (isWet(hours.code[n]!) ? wet(n) : 0)),
    snow: ease((n) => (isSnow(hours.code[n]!) ? wet(n) : 0)),
    fog: ease((n) => (hours.code[n] === 45 || hours.code[n] === 48 ? 1 : 0)),
    thunder: hours.code[Math.round(at)]! >= 95,
    wind: hours.wind.slice(0, 24).reduce((a, b) => a + b, 0) / 24,
    temperature: ease((n) => hours.temperature[n] ?? 0),
  };
}

/** Such as "7°, light rain". */
export function weatherWords(sky: Sky | null, today: string, minute: number): string | null {
  const within = minuteIn(sky, today, minute);
  if (!sky || within === null) return null;
  const i = Math.min(Math.floor(within / 60), sky.hours.code.length - 1);
  const code = sky.hours.code[i]!;
  const words = code === 0 ? 'clear' : code === 1 ? 'mostly clear' : code === 2 ? 'some cloud' : code === 3 ? 'overcast'
    : code <= 48 ? 'fog' : code <= 57 ? 'drizzle' : code === 61 || code === 66 ? 'light rain' : code === 65 || code === 67 ? 'heavy rain' : code <= 67 ? 'rain'
    : code <= 77 ? 'snow' : code <= 82 ? 'showers' : code <= 86 ? 'snow showers' : 'thunderstorms';
  return `${Math.round(weatherAt(sky, today, minute)!.temperature)}°, ${words}`;
}
