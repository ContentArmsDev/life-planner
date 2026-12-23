import { useState } from 'react';
import { usePlanner } from '../lib/planner';
import { DAY_NAMES } from '../lib/schedule';
import type { Permission, Permissions, SleepDay } from '../lib/types';
import { PlacePicker } from '../ui/Place';
import { VoicePicker } from '../ui/VoicePicker';
import { THEMES, type Theme } from '../lib/theme';

const PERMISSIONS: [keyof Permissions, string][] = [
  ['add', 'Add things to your plan'],
  ['change', 'Change, move or finish things'],
  ['delete', 'Delete things'],
];

export function About({ theme, setTheme, account }: { theme: Theme; setTheme(t: Theme): void; account: React.ReactNode }) {
  const { data, profile, save, remove } = usePlanner();
  const [name, setName] = useState(profile.name);
  const [fact, setFact] = useState('');
  const setDay = (day: number, change: Partial<SleepDay>) => {
    if (Object.values(change).some((v) => !v)) return;
    void save('profiles', { ...profile, sleep_week: profile.sleep_week.map((d, i) => (i === day ? { ...d, ...change } : d)) });
  };
  const copyMonday = () => void save('profiles', { ...profile, sleep_week: profile.sleep_week.map(() => ({ ...profile.sleep_week[1]! })) });

  return (
    <>
      <header className="sky-head"><h1>You</h1></header>
      <section className="layer depth-0"><div className="layer-in narrow">
      <label className="field name">
        <span>What should Clawd call you?</span>
        <input value={name} maxLength={60} onChange={(e) => setName(e.target.value)}
          onBlur={() => name.trim() !== profile.name && void save('profiles', { ...profile, name: name.trim() })} />
      </label>

      <section>
        <h2>Sleep</h2>
        <p>Nothing gets planned while you’re asleep. Changes save as you make them.</p>
        <table className="sleep-table">
          <thead><tr><th scope="col">Day</th><th scope="col">Wake up</th><th scope="col">Go to sleep</th></tr></thead>
          <tbody>
            {[1, 2, 3, 4, 5, 6, 0].map((d) => (
              <tr key={d}>
                <th scope="row">{DAY_NAMES[d]}</th>
                <td><input type="time" aria-label={`${DAY_NAMES[d]} wake up`} value={profile.sleep_week[d]!.wake} onChange={(e) => setDay(d, { wake: e.target.value })} /></td>
                <td><input type="time" aria-label={`${DAY_NAMES[d]} go to sleep`} value={profile.sleep_week[d]!.sleep} onChange={(e) => setDay(d, { sleep: e.target.value })} /></td>
              </tr>
            ))}
          </tbody>
        </table>
        <button type="button" onClick={copyMonday}>Use Monday’s times every day</button>
      </section>

      <section>
        <h2>Things to know about you</h2>
        <p>Clawd adds to this as you talk, and uses it to understand you. Add or remove whatever you like.</p>
        <form className="quick-add" onSubmit={(e) => {
          e.preventDefault();
          if (!fact.trim()) return;
          void save('facts', { id: crypto.randomUUID(), text: fact.trim(), created_at: new Date().toISOString() });
          setFact('');
        }}>
          <input aria-label="Something about you" placeholder="I focus best in the morning" value={fact} maxLength={500} onChange={(e) => setFact(e.target.value)} />
          <button type="submit" className="primary">Add</button>
        </form>
        <ul className="facts">
          {[...data.facts].sort((a, b) => a.created_at.localeCompare(b.created_at)).map((f) => (
            <li key={f.id}><span>{f.text}</span><button type="button" className="quiet" aria-label={`Remove: ${f.text}`} onClick={() => void remove('facts', f.id)}>Remove</button></li>
          ))}
        </ul>
      </section>

      <section>
        <h2>Clawd’s voice</h2>
        <VoicePicker />
      </section>

      <section>
        <h2>Email</h2>
        <p>Get a daily itinerary from Clawd, and let it tell you about important email.</p>
        <a href="#/email">{data.email_settings.length ? 'Email settings' : 'Set up email'}</a>
      </section>

      <section>
        <h2>What Clawd may do</h2>
        <p>Whichever you choose, you can undo a change right after Clawd makes it. When Clawd has just read your email, it always asks first.</p>
        {PERMISSIONS.map(([key, label]) => (
          <label key={key} className="field permission">
            <span>{label}</span>
            <select value={profile.permissions[key]} onChange={(e) => void save('profiles', { ...profile, permissions: { ...profile.permissions, [key]: e.target.value as Permission } })}>
              <option value="do">Go ahead</option>
              <option value="ask">Ask me first</option>
            </select>
          </label>
        ))}
      </section>

      <section>
        <h2>Sky and weather</h2>
        <PlacePicker />
        <fieldset className="days">
          <legend>Time of day in the sky</legend>
          {THEMES.map(([value, label]) => (
            <label key={value}><input type="radio" name="theme" checked={theme === value} onChange={() => setTheme(value)} /><span>{label}</span></label>
          ))}
        </fieldset>
      </section>
      {account}
      </div></section>
    </>
  );
}
