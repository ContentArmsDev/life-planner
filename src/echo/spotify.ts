import { useSyncExternalStore } from 'react';
import { device, onEcho } from './device';
import { pickPlayer, plain, type Device } from './players';
import { settings } from './settings';
import { returned } from './spotifyReturn';

/** Controls the Spotify app on this device through Spotify's Web API. The music itself plays in Spotify's own app. */

export interface Playing { title: string; artist: string; art: string; playing: boolean; progress: number; length: number; seen: number; on: string }
interface Tokens { access: string; refresh: string; until: number }

export class SpotifyError extends Error {}
/** Spotify knows the player, but it isn't ready yet, or it has gone. */
class NotReady extends SpotifyError {}

const TOKENS = 'life-planner-spotify';
const VERIFIER = 'life-planner-spotify-verifier';
const SCOPES = 'user-read-playback-state user-modify-playback-state user-read-currently-playing';
const TOKEN_URL = 'https://accounts.spotify.com/api/token';
/** Must be listed exactly like this in the Spotify app's Redirect URIs. */
export const redirect = () => location.origin + location.pathname;

const load = (): Tokens | null => { try { return JSON.parse(globalThis.localStorage?.getItem(TOKENS) ?? 'null'); } catch { return null; } };
let state: { linked: boolean; now: Playing | null; problem: string } = { linked: load() !== null, now: null, problem: '' };
const watchers = new Set<() => void>();
const set = (next: Partial<typeof state>) => { state = { ...state, ...next }; watchers.forEach((w) => w()); };
export const useSpotify = () => useSyncExternalStore((w) => { watchers.add(w); return () => watchers.delete(w); }, () => state);
export const spotifyNow = () => state;

const random = () => btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(48)))).replace(/[+/=]/g, 'x');

export async function link() {
  const verifier = random();
  const check = random();
  localStorage.setItem(VERIFIER, verifier);
  localStorage.setItem('life-planner-spotify-state', check);
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier));
  const challenge = btoa(String.fromCharCode(...new Uint8Array(hash))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=/g, '');
  location.href = `https://accounts.spotify.com/authorize?${new URLSearchParams({
    response_type: 'code', client_id: settings().spotifyId, scope: SCOPES, redirect_uri: redirect(), state: check,
    code_challenge_method: 'S256', code_challenge: challenge,
  })}`;
}

export function unlink() {
  localStorage.removeItem(TOKENS);
  set({ linked: false, now: null, problem: '' });
}

async function tokens(form: Record<string, string>): Promise<Tokens> {
  const res = await fetch(TOKEN_URL, { method: 'POST', body: new URLSearchParams({ client_id: settings().spotifyId, ...form }) });
  if (res.status === 400) { unlink(); throw new SpotifyError('Spotify needs linking again. You can do that in settings.'); }
  if (!res.ok) throw new SpotifyError('Spotify couldn’t be reached.');
  const t = await res.json() as { access_token: string; refresh_token?: string; expires_in: number };
  const next = { access: t.access_token, refresh: t.refresh_token ?? form.refresh_token!, until: Date.now() + (t.expires_in - 60) * 1000 };
  localStorage.setItem(TOKENS, JSON.stringify(next));
  return next;
}

/** Finishes linking after Spotify sends you back here. */
export async function finishLinking() {
  if (!returned) return;
  if (!returned.code) return set({ problem: 'Spotify wasn’t linked, because access was turned down.' });
  try {
    await tokens({ grant_type: 'authorization_code', code: returned.code, redirect_uri: redirect(), code_verifier: localStorage.getItem(VERIFIER) ?? '' });
    localStorage.removeItem(VERIFIER);
    set({ linked: true, problem: '' });
  } catch (e) {
    set({ problem: e instanceof SpotifyError ? e.message : 'Spotify couldn’t be reached.' });
  }
}

let renewing: Promise<Tokens> | null = null;
async function access(): Promise<string> {
  const t = load();
  if (!t) throw new SpotifyError('Spotify isn’t linked yet. You can link it in settings.');
  if (t.until > Date.now()) return t.access;
  // A refresh token works once, so two requests must share one renewal.
  renewing ??= tokens({ grant_type: 'refresh_token', refresh_token: t.refresh }).finally(() => { renewing = null; });
  return (await renewing).access;
}

async function api<T>(path: string, method = 'GET', body?: object): Promise<T | null> {
  const res = await fetch(`https://api.spotify.com/v1/${path}`, {
    method, headers: { authorization: `Bearer ${await access()}`, ...(body && { 'content-type': 'application/json' }) }, body: body && JSON.stringify(body),
  });
  // Only what was asked and how it went, to follow in the Echo's log.
  if (onEcho && method !== 'GET') console.warn(`Spotify ${method} ${path.split('?')[0]}: ${res.status}`);
  if (res.status === 403) throw new SpotifyError('Spotify wouldn’t allow that. Playing music this way needs Spotify Premium.');
  if (res.status === 404) throw new NotReady('Nothing is ready to play on. Open Spotify on this device once, then try again.');
  if (res.status === 429) throw new SpotifyError('Spotify is asking us to slow down. Try again in a minute.');
  if (!res.ok) throw new SpotifyError('Spotify couldn’t do that.');
  const text = await res.text();
  // Some player commands answer with text that isn't JSON.
  try { return text ? JSON.parse(text) as T : null; } catch { return null; }
}

/** What this device may be called on Spotify. */
let names: string[] = [];
export const setNames = (all: string[]) => { names = all.map(plain).filter(Boolean); };
/** The player that turned out to be this device last time. */
const PLAYER = 'life-planner-spotify-player';

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const players = async () => (await api<{ devices: Device[] }>('me/player/devices'))!.devices.filter((d) => d.id);

/** This device if Spotify is running on it. In a browser, whatever is already playing. */
async function player(): Promise<string> {
  let list = await players();
  if (!onEcho) {
    const d = list.find((x) => x.is_active) ?? list[0];
    if (!d) throw new SpotifyError('Nothing is ready to play on. Open Spotify on this device once, then try again.');
    return d.id!;
  }
  const known = localStorage.getItem(PLAYER);
  let here = pickPlayer(list, names, known);
  if (!here) {
    const before = new Set(list.map((d) => d.id!));
    // The first two ways keep Spotify out of sight. It starts slowly on a small device, so each gets a while.
    for (const [how, tries] of [['hold', 3], ['press', 8], ['open', 10]] as const) {
      if (!(await device.wakeSpotify(how)).installed) throw new SpotifyError('The Spotify app isn’t on this device yet.');
      for (let i = 0; !here && i < tries; i++) {
        await sleep(1500);
        list = await players();
        here = pickPlayer(list, names, known, before);
      }
      if (here) break;
    }
  }
  if (!here) {
    console.warn('Spotify players:', list.map((d) => `${d.type} ${d.name}`).join(', ') || 'none');
    throw new SpotifyError('Spotify didn’t start in time. Try once more, or open Spotify from settings and check that you’re signed in.');
  }
  localStorage.setItem(PLAYER, here.id!);
  return here.id!;
}

/** A player that has only just started may be listed before it can be used. */
async function whenReady(start: () => Promise<unknown>) {
  for (let i = 0; ; i++) {
    try { return void await start(); } catch (e) {
      if (!(e instanceof NotReady) || !onEcho || i >= 10) throw e;
      await sleep(1500);
    }
  }
}

/** Goes up with every request, so that an older one stops looking after its song. */
let request = 0;

/**
 * On the Echo a song sometimes pauses by itself in its first seconds. This starts it again,
 * once only, so that it never argues with someone who pauses it from their phone.
 */
async function lookAfter(id: string) {
  const mine = ++request;
  let played = false;
  let restarted = false;
  for (let i = 0; i < 7; i++) {
    await sleep(1500);
    if (mine !== request) return;
    const c = await api<Current>('me/player').catch(() => null);
    if (!c || mine !== request) continue;
    const here = !c.device?.id || c.device.id === id;
    console.warn(`Spotify check ${i + 1}: ${c.is_playing ? 'playing' : 'paused'} ${here ? 'here' : 'elsewhere'} at ${c.progress_ms ?? 0} ms`);
    if (!here) return;
    if (c.is_playing) played = true;
    else if (played || i > 1) {
      if (restarted) return;
      restarted = true;
      await api(`me/player/play?device_id=${id}`, 'PUT').catch(() => null);
    }
  }
}

export type Kind = 'track' | 'artist' | 'album' | 'playlist';
interface Found { uri: string; name: string; artists?: { name: string }[] }

/** Finds something and plays it, or adds a song to the queue. Resolves with what it found, in words. */
export async function play(query: string, kind: Kind, queue = false): Promise<string> {
  const found = await api<Record<string, { items: (Found | null)[] }>>(`search?${new URLSearchParams({ q: query, type: kind, limit: '5' })}`);
  const item = found?.[`${kind}s`]?.items.find(Boolean);
  if (!item) throw new SpotifyError(`I couldn’t find ${query} on Spotify.`);
  const id = await player();
  if (queue && kind === 'track') await api(`me/player/queue?${new URLSearchParams({ uri: item.uri, device_id: id })}`, 'POST');
  else {
    await whenReady(() => api(`me/player/play?device_id=${id}`, 'PUT', kind === 'track' ? { uris: [item.uri] } : { context_uri: item.uri }));
    if (onEcho) void lookAfter(id);
  }
  setTimeout(() => void refresh(), 1200);
  // "Dreams - 2004 Remaster" is said as "Dreams".
  const name = item.name.replace(/ - [^-]*remaster.*$/i, '');
  return item.artists?.length ? `${name} by ${item.artists.map((a) => a.name).join(' and ')}` : name;
}

export async function control(action: 'pause' | 'resume' | 'next' | 'previous') {
  request++;
  if (action === 'resume') {
    const id = await player();
    await whenReady(() => api(`me/player/play?device_id=${id}`, 'PUT'));
    if (onEcho) void lookAfter(id);
  }
  else await api(`me/player/${action}`, action === 'pause' ? 'PUT' : 'POST');
  if (state.now) set({ now: { ...state.now, playing: action !== 'pause' } });
  setTimeout(() => void refresh(), 800);
}

interface Current { is_playing: boolean; progress_ms: number | null; device?: { id?: string | null; name: string }; item: { name: string; duration_ms: number; artists?: { name: string }[]; album?: { images: { url: string }[] } } | null }
export async function refresh() {
  if (!state.linked) return;
  try {
    const c = await api<Current>('me/player');
    set({
      problem: '',
      now: c?.item ? {
        title: c.item.name, artist: c.item.artists?.map((a) => a.name).join(', ') ?? '', art: c.item.album?.images[0]?.url ?? '',
        playing: c.is_playing, progress: c.progress_ms ?? 0, length: c.item.duration_ms, seen: Date.now(), on: c.device?.name ?? '',
      } : null,
    });
  } catch (e) {
    // The next check may work, so only a real explanation is kept.
    if (e instanceof SpotifyError) set({ problem: e.message });
  }
}
