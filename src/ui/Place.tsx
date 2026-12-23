import { useState, type FormEvent } from 'react';
import { formatMinutes } from '../lib/schedule';
import { findPlaces, locate, setPlace, useSky, type Place } from '../lib/weather';

const REFUSED = 'Your browser didn’t share your location. Search for your town instead.';

/** On Today until a place is chosen or the offer is turned down. */
export function SkyOffer() {
  const { place, sky, failed } = useSky();
  const [hidden, setHidden] = useState(() => localStorage.getItem('life-planner-sky-offer') === 'no');
  const [state, setState] = useState<'idle' | 'asking' | 'refused'>('idle');
  if (place && failed && !sky) return <p>The weather couldn’t be loaded. It will try again in a few minutes.</p>;
  if (place || hidden) return null;
  const ask = () => { setState('asking'); locate().then(setPlace).catch(() => setState('refused')); };
  if (state === 'refused') return <p>Your browser didn’t share your location. <a className="back" href="#/about">Search for your town</a></p>;
  return (
    <div className="offer">
      <button type="button" className="primary" disabled={state === 'asking'} onClick={ask}>{state === 'asking' ? 'Finding you' : 'Use my real weather'}</button>
      <button type="button" onClick={() => { localStorage.setItem('life-planner-sky-offer', 'no'); setHidden(true); }}>Not now</button>
    </div>
  );
}

export function PlacePicker() {
  const { place, sky, failed } = useSky();
  const [text, setText] = useState('');
  const [found, setFound] = useState<Place[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState('');

  const pick = (p: Place) => { setFound(null); setText(''); setProblem(''); void setPlace(p); };
  const useMine = () => {
    setBusy(true); setProblem('');
    locate().then(pick).catch(() => setProblem(REFUSED)).finally(() => setBusy(false));
  };
  const search = (e: FormEvent) => {
    e.preventDefault();
    if (text.trim().length < 2) return;
    setBusy(true); setProblem('');
    findPlaces(text.trim()).then(setFound).catch(() => setProblem('The search didn’t work. Check your connection and try again.')).finally(() => setBusy(false));
  };

  return (
    <div className="place">
      <p>
        {!place ? 'Choose where you are, and the sky follows your real sunrise, sunset and weather.'
          : `The sky shows ${place.name}.${sky?.sun ? ` Today the sun rises at ${formatMinutes(sky.sun.rise)} and sets at ${formatMinutes(sky.sun.set)}.` : ''}`}
      </p>
      {place && failed && <p className="problem">The weather couldn’t be updated. It will try again in a few minutes.</p>}
      <button type="button" className={place ? '' : 'primary'} disabled={busy} onClick={useMine}>Use my location</button>
      <form onSubmit={search}>
        <label className="field"><span>Or search for a town or postcode</span><input value={text} maxLength={80} onChange={(e) => setText(e.target.value)} /></label>
        <button type="submit" disabled={busy}>Search</button>
      </form>
      {problem && <p className="problem" role="alert">{problem}</p>}
      {found && (found.length
        ? <ul>{found.map((p) => <li key={`${p.latitude},${p.longitude}`}><button type="button" onClick={() => pick(p)}>{p.name}</button></li>)}</ul>
        : <p>Nothing matched. Try the nearest town.</p>)}
      <small>
        Your place is kept on this device, to about a kilometre, and is sent only to the weather service.{' '}
        <a href="https://open-meteo.com/" target="_blank" rel="noreferrer">Weather data by Open-Meteo.com</a> (<a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noreferrer">CC BY 4.0</a>)
      </small>
      {place && <button type="button" className="quiet" onClick={() => void setPlace(null)}>Stop using my place</button>}
    </div>
  );
}
