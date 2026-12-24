import { useSyncExternalStore } from 'react';
import { device, onEcho } from './device';
import { fit, isLiked, ownList, shortName, type Found, type Kind, type OwnList } from './find';
import { isStyle, pickPlayer, plain, type Device } from './players';
import { settings } from './settings';
import { returned } from './spotifyReturn';

/** Controls the Spotify app on this device through Spotify's Web API. The music itself plays in Spotify's own app. */

export interface Playing { title: string; artist: string; art: string; playing: boolean; progress: number; length: number; seen: number; on: string }
interface Tokens { access: string; refresh: string; until: number; scope?: string }

export class SpotifyError extends Error {}
/** Spotify knows the player, but it isn't ready yet, or it has gone. */
class NotReady extends SpotifyError {}

const TOKENS = 'life-planner-spotify';
const VERIFIER = 'life-planner-spotify-verifier';
const SCOPES = 'user-read-playback-state user-modify-playback-state user-read-currently-playing playlist-read-private playlist-read-collaborative user-library-read';
const RELINK = 'Spotify needs linking again before I can play your own playlists. You can do that in settings.';
const TOKEN_URL = 'https://accounts.spotify.com/api/token';
/** Must be listed exactly like this in the Spotify app's Redirect URIs. */
export const redirect = () => location.origin + location.pathname;

const load = (): Tokens | null => { try { return JSON.parse(globalThis.localStorage?.getItem(TOKENS) ?? 'null'); } catch { return null; } };
const canSeeLists = () => load()?.scope?.includes('playlist-read-private') ?? false;
/** `own` is whether you have let it see your own playlists and liked songs. */
let state: { linked: boolean; own: boolean; now: Playing | null; problem: string } = { linked: load() !== null, own: canSeeLists(), now: null, problem: '' };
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
  localStorage.removeItem(LISTS);
  lists = { at: 0, all: [] };
  set({ linked: false, own: false, now: null, problem: '' });
}

async function tokens(form: Record<string, string>): Promise<Tokens> {
  const res = await fetch(TOKEN_URL, { method: 'POST', body: new URLSearchParams({ client_id: settings().spotifyId, ...form }) });
  if (res.status === 400) { unlink(); throw new SpotifyError('Spotify needs linking again. You can do that in settings.'); }
  if (!res.ok) throw new SpotifyError('Spotify couldn’t be reached.');
  const t = await res.json() as { access_token: string; refresh_token?: string; expires_in: number; scope?: string };
  const next = { access: t.access_token, refresh: t.refresh_token ?? form.refresh_token!, until: Date.now() + (t.expires_in - 60) * 1000, scope: t.scope ?? load()?.scope };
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
    set({ linked: true, own: canSeeLists(), problem: '' });
    if (state.own) void ownLists(true).catch(() => {});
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

interface PlayBody { uris?: string[]; context_uri?: string; offset?: { uri: string } | { position: number }; position_ms?: number }
/** The last list of songs that was started without a playlist or album around it, which Spotify forgets. */
let songs: string[] = [];

/**
 * What to send to carry on with a song. On the Echo, Spotify's app pauses again within a second if it is only told
 * to go on with what it has, so it is given the song and the place in it as if they were new.
 */
function carryOn(c: Current | null, alone = false): PlayBody | undefined {
  const uri = c?.item?.uri;
  if (!uri) return undefined;
  const position_ms = c.progress_ms ?? 0;
  if (!alone && c.context && /:(?:album|playlist):/.test(c.context.uri)) return { context_uri: c.context.uri, offset: { uri }, position_ms };
  return songs.includes(uri) && !alone ? { uris: songs, offset: { uri }, position_ms } : { uris: [uri], position_ms };
}

/** How long to wait before each look, in ms. It has paused itself as late as 14 seconds in. */
const LOOKS = [1500, 1500, 1500, 1500, 2000, 2000, 3000, 4000, 4000, 5000];

/**
 * On the Echo a song sometimes pauses by itself soon after it starts. This starts it again, and once more in another way
 * if that stops at once, but no more than that, so that it never argues with someone who pauses it from their phone.
 */
async function lookAfter(id: string) {
  const mine = ++request;
  let played = false;
  let restarts = 0;
  let since = 0;
  for (const [i, wait] of LOOKS.entries()) {
    await sleep(wait);
    since += wait;
    if (mine !== request) return;
    const c = await api<Current>('me/player').catch(() => null);
    if (!c || mine !== request) continue;
    const here = !c.device?.id || c.device.id === id;
    console.warn(`Spotify check ${i + 1}: ${c.is_playing ? 'playing' : 'paused'} ${here ? 'here' : 'elsewhere'} at ${c.progress_ms ?? 0} ms`);
    absorb(c);
    if (!here) return;
    if (c.is_playing) played = true;
    else if (played || i > 1) {
      if (restarts === 2 || (restarts === 1 && since > 5000)) return;
      restarts++;
      since = 0;
      await api(`me/player/play?device_id=${id}`, 'PUT', carryOn(c, restarts === 2)).catch(() => null);
    }
  }
}

export type { Kind };

/** Your own and followed playlists. Kept for an hour, so that asking for one is quick. */
const LISTS = 'life-planner-spotify-lists';
let lists: { at: number; all: OwnList[] } = (() => { try { return JSON.parse(globalThis.localStorage?.getItem(LISTS) ?? '') ?? { at: 0, all: [] }; } catch { return { at: 0, all: [] }; } })();
export const knownLists = () => lists.all;

export async function ownLists(fresh = false): Promise<OwnList[]> {
  if (!state.own) throw new SpotifyError(RELINK);
  if (!fresh && Date.now() - lists.at < 3_600_000) return lists.all;
  const all: OwnList[] = [];
  for (let offset = 0; offset < 300; offset += 50) {
    const page = await api<{ items: (OwnList | null)[]; next: string | null }>(`me/playlists?limit=50&offset=${offset}`);
    for (const l of page?.items ?? []) if (l) all.push({ uri: l.uri, name: l.name });
    if (!page?.next) break;
  }
  lists = { at: Date.now(), all };
  localStorage.setItem(LISTS, JSON.stringify(lists));
  return all;
}

export interface Wanted { query: string; artist?: string; kind?: Kind; /** One of their own playlists or their liked songs. */ mine?: boolean; shuffle?: boolean; queue?: boolean }
interface Pick { body: PlayBody; uri?: string; name: string }

async function search({ query, artist, kind }: Wanted): Promise<Pick> {
  const kinds: Kind[] = kind ? [kind] : ['track', 'artist', 'album'];
  const look = async (q: string) => {
    const found = await api<Record<string, { items: (Found | null)[] } | undefined>>(`search?${new URLSearchParams({ q, type: kinds.join(','), limit: '10', best_match: 'true' })}`);
    const best = found?.best_match?.items[0]?.uri;
    return kinds.flatMap((k) => (found?.[`${k}s`]?.items ?? []).flatMap((item, i) => (item ? [{ item, k, score: fit(item, k, { query, artist }, i) + (item.uri === best ? 0.1 : 0) }] : [])));
  };
  let all = await look(artist ? `${query} ${artist}` : query);
  // The exact way of asking finds songs that the ordinary one buries, but nothing if a word was misheard.
  if (artist && kind !== 'artist' && kind !== 'playlist' && !all.some((x) => x.score > 0.8)) {
    all = all.concat(await look(`${kind === 'album' ? 'album' : 'track'}:"${query.replace(/"/g, '')}" artist:"${artist.replace(/"/g, '')}"`));
  }
  // Playlists are named by whoever made them, so Spotify's own order says more than the name does.
  const top = kind === 'playlist' ? all[0] : all.sort((a, b) => b.score - a.score)[0];
  if (!top) throw new SpotifyError(`I couldn’t find ${query} on Spotify.`);
  const { item, k } = top;
  const name = shortName(item.name);
  return {
    body: k === 'track' ? { uris: [item.uri] } : { context_uri: item.uri }, uri: k === 'track' ? item.uri : undefined,
    name: item.artists?.length ? `${name} by ${item.artists.map((a) => a.name).join(' and ')}` : name,
  };
}

async function choose(w: Wanted): Promise<Pick> {
  if (isLiked(w.query)) {
    if (!state.own) throw new SpotifyError(RELINK);
    const saved = await api<{ items: { track?: { uri: string }; item?: { uri: string } }[] }>('me/tracks?limit=50');
    const uris = (saved?.items ?? []).flatMap((x) => { const t = x.track ?? x.item; return t ? [t.uri] : []; });
    if (!uris.length) throw new SpotifyError('You have no liked songs on Spotify yet.');
    return { body: { uris }, name: 'your liked songs' };
  }
  if (w.mine && !state.own) throw new SpotifyError(RELINK);
  const list = w.mine || w.kind === 'playlist' || /\bplay ?list$/i.test(w.query);
  if (state.own && !w.artist && !w.queue && (list || !w.kind)) {
    // Anything that isn't clearly a playlist has to match nearly exactly, or a song would be taken for one.
    const sure = w.mine ? 0.5 : list ? 0.75 : 0.95;
    const from = async (fresh: boolean) => ownList(w.query, await ownLists(fresh).catch((e) => { if (w.mine) throw e; return []; }), sure);
    const own = (await from(false)) ?? (w.mine ? await from(true) : null);
    // Said aloud, so without any emoji.
    if (own) return { body: { context_uri: own.uri }, name: own.name.replace(/[^\p{L}\p{N}\p{P}\p{Zs}]+/gu, '').trim() || 'your playlist' };
  }
  if (w.mine) throw new SpotifyError(`I couldn’t find a playlist of yours called ${w.query}.`);
  const style = isStyle(w.query) && w.kind !== 'artist' && w.kind !== 'album' && !w.artist && !w.queue;
  return search({ ...w, kind: style || list ? 'playlist' : w.kind });
}

/** Finds something and plays it, or adds a song to the queue. Resolves with what it found, in words. */
export async function play(w: Wanted): Promise<string> {
  const { body, uri, name } = await choose(w.queue ? { ...w, kind: 'track' } : w);
  const id = await player();
  if (w.queue) {
    if (!uri) throw new SpotifyError('Only a song can go in the queue.');
    await api(`me/player/queue?${new URLSearchParams({ uri, device_id: id })}`, 'POST');
  } else {
    songs = body.uris ?? [];
    // Asking again for a playlist that is paused would only carry on where it was.
    const fresh = body.context_uri && /:(?:album|playlist):/.test(body.context_uri) && !w.shuffle ? { ...body, offset: { position: 0 }, position_ms: 0 } : body;
    await whenReady(() => api(`me/player/play?device_id=${id}`, 'PUT', fresh));
    if (w.shuffle !== undefined) await api(`me/player/shuffle?${new URLSearchParams({ state: String(w.shuffle), device_id: id })}`, 'PUT').catch(() => null);
    if (onEcho) void lookAfter(id);
  }
  setTimeout(() => void refresh(), 1200);
  return name;
}

export async function control(action: 'pause' | 'resume' | 'next' | 'previous') {
  request++;
  if (action === 'resume') {
    const id = await player();
    const body = onEcho ? carryOn(await api<Current>('me/player').catch(() => null)) : undefined;
    await whenReady(() => api(`me/player/play?device_id=${id}`, 'PUT', body));
    if (onEcho) void lookAfter(id);
  }
  else await api(`me/player/${action}`, action === 'pause' ? 'PUT' : 'POST');
  if (state.now) set({ now: { ...state.now, playing: action !== 'pause' } });
  setTimeout(() => void refresh(), 800);
}

interface Current { is_playing: boolean; progress_ms: number | null; device?: { id?: string | null; name: string }; context?: { uri: string } | null; item: { uri: string; name: string; duration_ms: number; artists?: { name: string }[]; album?: { images: { url: string }[] } } | null }
const absorb = (c: Current | null) => set({
  problem: '',
  now: c?.item ? {
    title: c.item.name, artist: c.item.artists?.map((a) => a.name).join(', ') ?? '', art: c.item.album?.images[0]?.url ?? '',
    playing: c.is_playing, progress: c.progress_ms ?? 0, length: c.item.duration_ms, seen: Date.now(), on: c.device?.name ?? '',
  } : null,
});
export async function refresh() {
  if (!state.linked) return;
  try {
    absorb(await api<Current>('me/player'));
  } catch (e) {
    // The next check may work, so only a real explanation is kept.
    if (e instanceof SpotifyError) set({ problem: e.message });
  }
}
