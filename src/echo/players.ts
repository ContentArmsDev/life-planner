/** One of the places Spotify can play on, as its Web API lists them. */
export interface Device { id: string | null; name: string; is_active: boolean; type: string }

export const plain = (name: string) => name.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

/** Picks this device out of Spotify's list. `before` holds the players that were there before Spotify was started here. */
export function pickPlayer(list: Device[], called: string[], known: string | null, before?: Set<string>): Device | undefined {
  const same = (d: Device) => called.some((n) => plain(d.name).includes(n) || n.includes(plain(d.name) || '?'));
  return list.find((d) => d.id === known) ?? list.find(same) ?? (before && list.find((d) => !before.has(d.id!)));
}
