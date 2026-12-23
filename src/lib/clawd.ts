import type { Mood } from '../ui/Clawd';
import { usePlanner } from './planner';
import type { Sun, Weather } from './scene';
import { awakeWindow, type Gap } from './schedule';
import { sunOn, useSky, weatherAt } from './weather';

/** What Clawd is up to when nothing else is going on: asleep in your sleep time, or dressed for the weather outside. */
export function moodFor(minutes: number, awake: Gap, weather?: Weather, sun?: Sun): Mood {
  if (minutes < awake.start || minutes >= awake.end) return 'my-bed';
  const light = minutes >= (sun?.rise ?? 420) && minutes < (sun?.set ?? 1080);
  if (weather) {
    if (weather.thunder) return 'my-thunder';
    if (weather.snow > 0.15 && weather.snow >= weather.rain) return 'my-snow';
    if (weather.rain > 0.15) return 'my-rain';
    if (weather.fog > 0.5) return 'my-fog';
    if (weather.wind >= 25 && light) return 'my-kite';
  }
  if (minutes - awake.start < 60) return 'idle-coffee';
  if (awake.end - minutes < 60) return 'idle-yawn';
  if (weather && weather.temperature <= 3) return 'my-cold';
  if (weather && weather.temperature >= 22 && weather.cloud < 0.6 && light) return 'my-sunny';
  return 'idle';
}

export function useClawdMood(): Mood {
  const { profile, today, minutes } = usePlanner();
  const { sky } = useSky();
  return moodFor(minutes, awakeWindow(profile, today), weatherAt(sky, today, minutes), sunOn(sky, today));
}
