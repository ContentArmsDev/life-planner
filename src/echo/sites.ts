import { useSyncExternalStore } from 'react';

export const SITES = [['YouTube', 'https://m.youtube.com/'], ['BBC News', 'https://www.bbc.co.uk/news'], ['Wikipedia', 'https://en.m.wikipedia.org/']] as const;
const searchFor = (words: string) => `https://duckduckgo.com/?q=${encodeURIComponent(words)}`;

/** What someone typed is either an address or something to search for. The app's address bar follows the same rule. */
export function toUrl(typed: string): string | null {
  const t = typed.trim();
  if (!t) return null;
  if (/^https?:\/\/\S+$/i.test(t) && URL.canParse(t)) return t;
  return /^[\w-]+(?:\.[\w-]+)*\.[a-z]{2,}(?::\d+)?(?:[/?#]\S*)?$/i.test(t) ? `https://${t}` : searchFor(t);
}

const hostOf = (url: string) => { try { return new URL(url).hostname.replace(/^(?:www|m)\./, ''); } catch { return ''; } };
const VIDEO = /(?:^|\.)(?:youtube\.com|youtu\.be|youtube-nocookie\.com|netflix\.com|twitch\.tv|vimeo\.com|dailymotion\.com|disneyplus\.com|primevideo\.com|tiktok\.com|itv\.com|channel4\.com|channel5\.com|my5\.tv|nowtv\.com|paramountplus\.com|crunchyroll\.com|plex\.tv|tubitv\.com|pluto\.tv|rumble\.com|kick\.com|ted\.com)$/;
/** Sites you watch things on. Voices in a video could wake Clawd, so it doesn't listen for its name there. */
export const isVideoSite = (url: string) => VIDEO.test(hostOf(url)) || /(?:^|\.)bbc\.co\.uk$/.test(hostOf(url)) && /\/(?:iplayer|videos?|av)\b/.test(url);
const known = new Set(['duckduckgo.com', ...SITES.map(([, url]) => hostOf(url))]);

/** The last few other sites. Kept on this device only. */
const KEY = 'life-planner-echo-sites';
const read = (): string[] => { try { return JSON.parse(globalThis.localStorage?.getItem(KEY) ?? '[]'); } catch { return []; } };
let recent = read();
const watchers = new Set<() => void>();
export function visited(url: string) {
  const host = hostOf(url);
  if (!url.startsWith('https:') || !host || known.has(host) || recent[0] === host) return;
  recent = [host, ...recent.filter((h) => h !== host)].slice(0, 5);
  localStorage.setItem(KEY, JSON.stringify(recent));
  watchers.forEach((w) => w());
}
export const useRecent = () => useSyncExternalStore((w) => { watchers.add(w); return () => watchers.delete(w); }, () => recent);
