import { useSyncExternalStore } from 'react';

export const FACES = [
  ['plain', 'Time'], ['day', 'Your day'], ['flip', 'Flip board'], ['water', 'Rising water'], ['dial', 'Dial'], ['letters', 'Lit letters'],
  ['sky', 'Weather'], ['poster', 'Poster'], ['seven', 'LED alarm clock'], ['orbit', 'Orbit'], ['chalk', 'Chalk'], ['radio', 'Radio dial'],
  ['dots', 'Dots'], ['words', 'In words'], ['clawd', 'Clawd'],
] as const;
export type Face = (typeof FACES)[number][0];

/** The names are kept in people's settings, so they stay the same when what they look like changes. */
export const COLOURS = [
  ['ink', 'Midnight'], ['lagoon', 'Lagoon'], ['aurora', 'Aurora'], ['pine', 'Forest'], ['plum', 'Orchid'], ['dusk', 'Dusk'],
  ['brick', 'Ember'], ['graphite', 'Graphite'], ['black', 'Black'], ['mist', 'Morning'], ['blossom', 'Blossom'], ['citrus', 'Citrus'],
] as const;
export type Colour = (typeof COLOURS)[number][0];

/** The theme that follows the day: light in the morning, and darker as it goes on. */
export const colourAt = (hour: number): Colour => (hour < 6 ? 'black' : hour < 10 ? 'blossom' : hour < 16 ? 'lagoon' : hour < 21 ? 'dusk' : 'ink');

/** Extra lines a clock face can carry. */
export const EXTRAS = [['date', 'Date'], ['weather', 'Weather'], ['next', 'What’s next'], ['alarm', 'Next alarm']] as const;
export type Extra = (typeof EXTRAS)[number][0];

/** Kept on this device only, because another screen may want to look different. */
export interface Settings {
  face: Face;
  colour: Colour | 'auto';
  extras: Extra[];
  hours24: boolean;
  /** Night mode while you're asleep. The name is kept from when it only dimmed the screen. */
  dimAtNight: boolean;
  /** Night mode switched by hand, and when that stops counting. */
  nightNow: { on: boolean; until: number } | null;
  /** From 5 to 100. */
  brightness: number;
  /** Whether "Hey Clawd" wakes it at all. */
  listening: boolean;
  /** 1 hardly ever wakes by mistake, 5 hears you from further away. */
  sensitivity: number;
  /** The Client ID of your own Spotify app. It isn't a secret. */
  spotifyId: string;
}

const KEY = 'life-planner-echo';
const usual: Settings = {
  face: 'day', colour: 'ink', extras: ['date', 'weather', 'next', 'alarm'], hours24: true, dimAtNight: true, nightNow: null, brightness: 80, listening: true, sensitivity: 3, spotifyId: '',
};
const read = (): Settings => {
  try { return { ...usual, ...JSON.parse(globalThis.localStorage?.getItem(KEY) ?? '{}') }; } catch { return usual; }
};
let state = read();
const watchers = new Set<() => void>();
export const settings = () => state;
export function change(next: Partial<Settings>) {
  state = { ...state, ...next };
  localStorage.setItem(KEY, JSON.stringify(state));
  watchers.forEach((w) => w());
}
export const useSettings = () => useSyncExternalStore((w) => { watchers.add(w); return () => watchers.delete(w); }, settings);
