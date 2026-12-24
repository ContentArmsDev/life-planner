import type { Gap } from '../lib/schedule';
import type { Settings } from './settings';

const DAY = 1440;

/** Whether it is night on this screen: while you sleep, unless you switched it by hand since you last got up. */
export function isNight({ dimAtNight, nightNow }: Pick<Settings, 'dimAtNight' | 'nightNow'>, minutes: number, awake: Gap, now: number): boolean {
  if (nightNow && now < nightNow.until) return nightNow.on;
  return dimAtNight && (minutes < awake.start || minutes >= awake.end);
}

/** Switching it by hand lasts until you next get up. `minutes` may run past midnight, as the planner's day does. */
export function switchNight(on: boolean, minutes: number, awake: Gap, now: number): Settings['nightNow'] {
  const wait = (((awake.start - minutes) % DAY) + DAY) % DAY || DAY;
  return { on, until: now + wait * 60_000 };
}

/** How long the ordinary screen stays after you've finished with it at night. */
export const SETTLE = 30_000;
