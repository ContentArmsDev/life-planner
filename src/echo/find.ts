import { plain } from './players';

/** Picks what you meant out of what Spotify found. Its first answer is often a cover, a karaoke version or another song. */

export type Kind = 'track' | 'artist' | 'album' | 'playlist';
export interface Found { uri: string; name: string; type?: string; artists?: { name: string }[]; album?: { name?: string } }

const letters = (s: string) => plain(s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/&/g, ' and ').replace(/['’]/g, ''));

const pairs = (s: string) => {
  const all = new Map<string, number>();
  for (const w of s.split(' ')) for (const p of w.length < 2 ? [w] : Array.from({ length: w.length - 1 }, (_, i) => w.slice(i, i + 2))) all.set(p, (all.get(p) ?? 0) + 1);
  return all;
};

/** How alike two names are, from 0 to 1. It counts pairs of letters, so words that were slightly misheard still match. */
export function alike(a: string, b: string): number {
  const [x, y] = [letters(a), letters(b)];
  if (!x || !y) return 0;
  // "Good for You" and "goodforyou" are the same.
  if (x.replace(/ /g, '') === y.replace(/ /g, '')) return 1;
  const [p, q] = [pairs(x), pairs(y)];
  let same = 0;
  let total = 0;
  p.forEach((n, k) => { same += Math.min(n, q.get(k) ?? 0); total += n; });
  q.forEach((n) => { total += n; });
  return (2 * same) / total;
}

/** "Dreams - 2004 Remaster" is said as "Dreams". */
export const shortName = (name: string) => name.replace(/ - [^-]*remaster.*$/i, '').replace(/ [([][^)\]]*remaster[^)\]]*[)\]]/i, '');
const bare = (name: string) => shortName(name).replace(/ [([](?:feat|ft|with)\b[^)\]]*[)\]]/i, '');

const VERSIONS = /\b(?:karaoke|tribute|cover|covers|instrumental|made famous|originally performed|in the style of|lullaby|lullabies|8 ?bit|sped up|slowed|nightcore|remix|live|acoustic|demo|commentary)\b/;

/** How well something fits the request. `place` is where Spotify put it in its list. */
export function fit(item: Found, kind: Kind, asked: { query: string; artist?: string }, place: number): number {
  const by = item.artists?.map((a) => a.name) ?? [];
  const name = bare(item.name);
  let score: number;
  if (asked.artist) score = 0.6 * alike(asked.query, name) + 0.4 * Math.max(0, ...[...by, by.join(' ')].map((a) => alike(asked.artist!, a)));
  else score = Math.max(alike(asked.query, name), ...by.map((a) => alike(asked.query, `${name} ${a}`)), ...by.map((a) => alike(asked.query, `${name} by ${a}`)));
  const said = letters(`${asked.query} ${asked.artist ?? ''}`);
  const odd = letters(`${item.name} ${by.join(' ')} ${item.album?.name ?? ''}`).match(VERSIONS)?.[0];
  if (odd && !said.includes(odd)) score -= 0.25;
  // The same name can be a song, an album and a band. A band's name alone means the band.
  if (kind === 'artist') score += 0.06; else if (kind === 'track') score += 0.03;
  return score - place * 0.015;
}

export interface OwnList { uri: string; name: string }

/** One of your own playlists, however you say it: "my gym playlist" finds "Gym 💪". */
export function ownList(asked: string, lists: OwnList[], sure = 0.6): OwnList | null {
  const strip = (s: string) => letters(s).replace(/\b(?:my|the|a|playlist|play list|on spotify)\b/g, ' ').replace(/ +/g, ' ').trim();
  const want = strip(asked);
  if (!want) return null;
  const scored = lists.map((list) => {
    const name = strip(list.name);
    const [short, long] = [want.split(' '), name.split(' ')];
    const within = short.every((w) => long.includes(w)) ? 0.8 : 0;
    return { list, score: Math.max(alike(want, name), within) };
  }).sort((a, b) => b.score - a.score);
  return scored[0] && scored[0].score >= sure ? scored[0].list : null;
}

/** Whether they mean the songs they have saved, which Spotify doesn't count as a playlist. */
export const isLiked = (asked: string) => /^(?:(?:all )?(?:of )?my )?(?:(?:liked|saved|favou?rite) (?:songs|music|tracks|playlist)|likes)$/.test(letters(asked));
