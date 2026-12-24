import { usePlanner } from '../lib/planner';
import { addDays, awakeWindow, blocksFor } from '../lib/schedule';
import { useSky, weatherWords } from '../lib/weather';
import { longDate, shortTime, timeOf, useDay, useNow } from './faces';
import { useSettings } from './settings';

/** The clock while you sleep: red on black, and nothing that moves. Touching it anywhere brings the ordinary screen back. */
export function NightFace({ wake }: { wake(): void }) {
  const now = useNow(1000);
  const { hours24 } = useSettings();
  const { data, profile } = usePlanner();
  const { sky } = useSky();
  const { today, minutes, next } = useDay();
  const tomorrow = addDays(today, 1);
  // Once today is over, the next thing is tomorrow's first.
  const later = next ?? blocksFor(tomorrow, awakeWindow(profile, tomorrow), data.routines, data.events, profile.changes, data.tasks).find((b) => b.start >= 0);
  const weather = weatherWords(sky, today, minutes);
  return (
    <button type="button" className="night" aria-label="Wake the screen" onClick={wake}>
      <time>{timeOf(now, hours24)}</time>
      <span>{longDate(now)}</span>
      {weather && <span>{weather}</span>}
      {later && <span><b>{later.title}</b> {next ? 'at' : 'tomorrow at'} {shortTime(later.start, hours24)}</span>}
    </button>
  );
}
