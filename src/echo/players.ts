/** One of the places Spotify can play on, as its Web API lists them. */
export interface Device { id: string | null; name: string; is_active: boolean; type: string }

export const plain = (name: string) => name.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

/** Picks this device out of Spotify's list. `before` holds the players that were there before Spotify was started here. */
export function pickPlayer(list: Device[], called: string[], known: string | null, before?: Set<string>): Device | undefined {
  const same = (d: Device) => called.some((n) => plain(d.name).includes(n) || n.includes(plain(d.name) || '?'));
  return list.find((d) => d.id === known) ?? list.find(same) ?? (before && list.find((d) => !before.has(d.id!)));
}

const STYLES = /^(?:jazz|blues|classical|opera|pop|rock|soft rock|classic rock|indie|metal|heavy metal|punk|folk|country|soul|motown|funk|disco|r ?(?:and|n|&)? ?b|reggae|reggaeton|latin|salsa|hip ?hop|rap|grime|drill|garage|house|deep house|techno|trance|drum and bass|dance|edm|electronic|ambient|lo ?fi|piano|acoustic|swing|big band|gospel|christmas|carols|chill|[5-9]0s|(?:19|20)[0-9]0s)$/;

/** Whether someone asked for a style, such as "some jazz" or "study music", and not for a song called that. */
export function isStyle(query: string): boolean {
  const q = query.toLowerCase().replace(/[^a-z0-9& ]+/g, '').trim();
  const bare = q.replace(/^(?:some|any|a bit of|a little) /, '').replace(/ (?:music|songs|tunes|hits|playlist)$/, '');
  return STYLES.test(bare) || / (?:music|tunes|playlist)$/.test(q);
}
