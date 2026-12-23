import { useEffect, useRef, useState } from 'react';
import { dayBrief } from '../lib/brief';
import { usePlanner } from '../lib/planner';
import { formatLength, formatMinutes, fromDateKey } from '../lib/schedule';
import { sunOn, useSky, weatherWords } from '../lib/weather';
import { Clawd } from './Clawd';
import { calm, useWorld } from './World';

/** Whether to greet: the first time the app is opened each day, on whichever device comes first. */
export function useMorning(): boolean {
  const { data, profile, today, minutes } = usePlanner();
  const { awake } = dayBrief(profile, data, today, minutes);
  const started = data.tasks.length + data.routines.length + data.events.length + data.projects.length > 0;
  // On the day you set the app up, a greeting after your first task would only get in the way.
  const [setUpOn] = useState(started ? null : today);
  return started && today !== setUpOn && profile.greeted_on !== today && minutes >= Math.min(awake.start, 240) && minutes < awake.end;
}

/** The sun comes up over the meadow, then your day appears. */
export function Morning() {
  const { data, profile, today, minutes, save } = usePlanner();
  const view = useWorld();
  const [risen, setRisen] = useState(calm.matches);
  const { blocks, left, longest, allDay, due, idea, emails } = dayBrief(profile, data, today, minutes);
  const { sky } = useSky();
  const words = weatherWords(sky, today, minutes);
  const sun = sunOn(sky, today);
  const rise = useRef(360);
  rise.current = sun?.rise ?? 360;
  const hello = minutes < 720 ? 'Good morning' : minutes < 1080 ? 'Good afternoon' : 'Good evening';

  useEffect(() => {
    if (calm.matches) return;
    const started = performance.now();
    const world = view.current;
    let frame = requestAnimationFrame(function step(t) {
      const p = Math.min(1, Math.max(0, (t - started) / 3000));
      // On a dark winter morning the greeting still gets its sunrise. Today then shows the sky as it is.
      const from = rise.current - 75;
      const until = Math.max(minutes, rise.current + 50);
      world.time = from + (until - from) * (p * p * (3 - 2 * p));
      if (p > 0.55) setRisen(true);
      if (p < 1) frame = requestAnimationFrame(step);
    });
    return () => { cancelAnimationFrame(frame); world.time = null; };
    // Only the time it was opened matters.
  }, [view]);

  return (
    <section className={`morning ${risen ? 'risen' : ''}`} aria-labelledby="morning">
      <div className="morning-text">
        <h1 id="morning">{hello}{profile.name && `, ${profile.name}`}</h1>
        <p>It’s {fromDateKey(today).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' })}.{allDay.length > 0 && ` Today is ${allDay.map((e) => e.title).join(' and ')}.`}{words && ` Outside it’s ${words}.`}{sun && minutes < sun.rise && ` The sun comes up at ${formatMinutes(sun.rise)}.`}</p>
        <div className="morning-lists">
          <div>
            <h2>What’s on</h2>
            {left.length
              ? <ul>{left.slice(0, 5).map((b) => <li key={b.key}><time>{formatMinutes(b.start)}</time> {b.title}</li>)}{left.length > 5 && <li>and {left.length - 5} more</li>}</ul>
              : <p>{blocks.length ? 'Nothing else is planned today.' : 'Nothing is planned today.'}</p>}
          </div>
          <div>
            <h2>To get done</h2>
            {due.length
              ? <ul>{due.slice(0, 5).map((t) => <li key={t.id}>{t.title}{t.due_date! < today && ' (overdue)'}</li>)}{due.length > 5 && <li>and {due.length - 5} more</li>}</ul>
              : <p>No tasks are due.</p>}
          </div>
          {emails.length > 0 && (
            <div>
              <h2>From your inbox</h2>
              <ul>{emails.slice(0, 3).map((e) => <li key={e.id}>{e.sender}: {e.summary}</li>)}{emails.length > 3 && <li>and {emails.length - 3} more</li>}</ul>
            </div>
          )}
        </div>
        {longest > 0 && <p>Your longest free stretch is {formatLength(longest)}.{idea && ` You could use it for “${idea.task.title}” from ${idea.project.title}.`}</p>}
        <button type="button" className="primary" onClick={() => { scrollTo(0, 0); void save('profiles', { ...profile, greeted_on: today }); }}>Start my day</button>
      </div>
      <div className="stage"><Clawd mood="hello" scale={2} play /></div>
    </section>
  );
}
