import { useEffect, useState, type CSSProperties, type FormEvent, type ReactNode } from 'react';
import { chooseVoice, hasOwnVoice, useVoice, VOICES, type VoiceName } from '../lib/natural';
import { supabase } from '../lib/store';
import { speak } from '../lib/voice';
import { findPlaces, setPlace, useSky, type Place } from '../lib/weather';
import { device, on, onEcho, type Speaker } from './device';
import { ClockFace } from './faces';
import { change, colourAt, COLOURS, EXTRAS, FACES, useSettings } from './settings';
import { link, redirect, unlink, useSpotify } from './spotify';
import type { Assistant } from './useAssistant';

const TABS = [['clock', 'Clock'], ['colour', 'Colour'], ['sound', 'Sound'], ['bluetooth', 'Bluetooth'], ['spotify', 'Spotify'], ['general', 'General']] as const;
type Tab = (typeof TABS)[number][0];

const Row = ({ label, note, children }: { label: string; note?: string; children: ReactNode }) => <div className="row"><p><b>{label}</b>{note && <span>{note}</span>}</p><div>{children}</div></div>;
const Switch = ({ on: value, label, set }: { on: boolean; label: string; set(v: boolean): void }) => <button type="button" role="switch" aria-checked={value} aria-label={label} className="switch" data-own onClick={() => set(!value)} />;

function Clock() {
  const s = useSettings();
  return (
    <>
      <ul className="faces">{FACES.map(([face, name]) => (
        <li key={face}><button type="button" aria-pressed={s.face === face} onClick={() => change({ face })}><span className="mini lit"><span><ClockFace face={face} /></span></span>{name}</button></li>
      ))}</ul>
      <Row label="Show with the time" note="Time and Weather keep to their own"><ul className="chips">{EXTRAS.map(([e, name]) => (
        <li key={e}><button type="button" aria-pressed={s.extras.includes(e)} onClick={() => change({ extras: s.extras.includes(e) ? s.extras.filter((x) => x !== e) : [...s.extras, e] })}>{name}</button></li>
      ))}</ul></Row>
      <Row label="24-hour clock"><Switch on={s.hours24} label="24-hour clock" set={(hours24) => change({ hours24 })} /></Row>
      <Row label="Night mode while you’re asleep" note="A red clock on black, at the sleep times in Life Planner"><Switch on={s.dimAtNight} label="Night mode while you’re asleep" set={(dimAtNight) => change({ dimAtNight })} /></Row>
    </>
  );
}

function Colours() {
  const { colour } = useSettings();
  const tile = (value: typeof colour, name: string, looks: string) => (
    <li key={value}><button type="button" data-colour={looks} className="lit" aria-pressed={colour === value} onClick={() => change({ colour: value })}><b>{name}</b><i /><i /><i /></button></li>
  );
  return <ul className="colours">{tile('auto', 'Through the day', colourAt(new Date().getHours()))}{COLOURS.map(([c, name]) => tile(c, name, c))}</ul>;
}

function Sound({ assistant }: { assistant: Assistant }) {
  const s = useSettings();
  const { chosen, problem } = useVoice();
  return (
    <>
      <Row label="Volume"><input type="range" min="0" max="100" step="5" aria-label="Volume" value={assistant.volume.level} onChange={(e) => assistant.setLoudness(Number(e.target.value))} /></Row>
      <Row label="Clawd’s voice" note={problem || undefined}>
        <select aria-label="Clawd’s voice" value={chosen} onChange={(e) => { const v = e.target.value as VoiceName; chooseVoice(v); speak('Hello, it’s Clawd.', v, () => {}); }}>
          {hasOwnVoice && <option value="device">This device’s own</option>}
          {VOICES.map(([v, name, accent]) => <option key={v} value={v}>{name}, {accent}</option>)}
        </select>
      </Row>
      <Row label="Hearing “Hey Clawd”" note={['Hardly ever wakes by mistake', 'Rarely wakes by mistake', 'Balanced', 'Hears you more easily', 'Hears you from furthest away'][s.sensitivity - 1]}>
        <input type="range" min="1" max="5" aria-label="How easily it hears Hey Clawd" value={s.sensitivity} onChange={(e) => assistant.setSensitivity(Number(e.target.value))} />
      </Row>
      <p className="note">The button on top turns the microphones off. “Hey Clawd” is recognised on this device, and nothing is sent anywhere until it hears that.</p>
    </>
  );
}

function Bluetooth() {
  const [found, setFound] = useState<Speaker[]>([]);
  const [busy, setBusy] = useState('');
  const [problem, setProblem] = useState('');
  useEffect(() => {
    if (!onEcho) return;
    const stop = on('bluetooth', setFound);
    void device.bluetoothScan().catch((e: Error) => setProblem(e.message));
    return stop;
  }, []);
  if (!onEcho) return <p className="note">Bluetooth works on the Echo Show itself.</p>;
  const connect = async (s: Speaker) => {
    setBusy(s.address);
    setProblem('');
    try { await device.bluetoothConnect(s.address); } catch (e) { setProblem((e as Error).message); }
    setBusy('');
  };
  return (
    <>
      <p className="note">Put your speaker or headphones in pairing mode, then tap them here. The first time can take a minute or two.</p>
      {problem && <p className="note" role="alert">{problem}</p>}
      <ul className="speakers">{found.map((s) => (
        <li key={s.address}><b>{s.name}</b><span>{busy === s.address ? 'Connecting' : s.connected ? 'Connected' : s.paired ? 'Paired' : ''}</span>
          {!s.connected && <button type="button" disabled={busy !== ''} onClick={() => void connect(s)}>Connect</button>}
          {s.paired && <button type="button" disabled={busy !== ''} onClick={() => void device.bluetoothForget(s.address)}>Forget</button>}
        </li>
      ))}</ul>
      <div className="buttons"><button type="button" onClick={() => void device.bluetoothScan()}>Look again</button><button type="button" onClick={() => void device.bluetoothSettings()}>Android’s Bluetooth settings</button><button type="button" onClick={() => { setProblem(''); device.bluetoothReceive().then(() => setProblem('Phones can find this Echo for the next five minutes. Choose it in your phone’s Bluetooth settings.'), (e: Error) => setProblem(e.message)); }}>Play from a phone</button></div>
    </>
  );
}

function Spotify() {
  const s = useSettings();
  const { linked, own, problem } = useSpotify();
  const [id, setId] = useState(s.spotifyId);
  if (linked) return <><Row label="Spotify is linked" note="Ask for a song, an artist, an album or a playlist"><button type="button" onClick={unlink}>Unlink</button></Row>{!own && <Row label="Your own playlists" note="Link once more so that Clawd can find them, and your liked songs"><button type="button" className="main" onClick={() => void link()}>Link again</button></Row>}{problem && <p className="note" role="alert">{problem}</p>}</>;
  const start = (e: FormEvent) => { e.preventDefault(); change({ spotifyId: id.trim() }); void link(); };
  return (
    <form onSubmit={start}>
      <p className="note">You need Spotify Premium and a free app of your own at developer.spotify.com. Give it this Redirect URI:</p>
      <p className="address">{redirect()}</p>
      {problem && <p className="note" role="alert">{problem}</p>}
      <Row label="Client ID"><input value={id} onChange={(e) => setId(e.target.value)} aria-label="Client ID" autoComplete="off" spellCheck={false} /></Row>
      <button type="submit" disabled={!/^[0-9a-f]{32}$/i.test(id.trim())}>Link Spotify</button>
    </form>
  );
}

function General({ account }: { account: string | null }) {
  const { place } = useSky();
  const [text, setText] = useState('');
  const [places, setPlaces] = useState<Place[] | null>(null);
  const [apps, setApps] = useState<{ app: string; name: string }[]>([]);
  // An older version of the app doesn't know this yet.
  useEffect(() => { if (onEcho) void device.apps().then(setApps, () => {}); }, []);
  const search = (e: FormEvent) => { e.preventDefault(); if (text.trim().length > 1) void findPlaces(text.trim()).then(setPlaces, () => setPlaces([])); };
  return (
    <>
      <form onSubmit={search}><Row label="Where you are" note={place?.name ?? 'Needed for the weather'}><input value={text} onChange={(e) => setText(e.target.value)} placeholder="Town or postcode" aria-label="Town or postcode" /><button type="submit">Search</button></Row></form>
      {places && (places.length ? <ul className="chips">{places.map((p) => <li key={`${p.latitude},${p.longitude}`}><button type="button" onClick={() => { void setPlace(p); setPlaces(null); setText(''); }}>{p.name}</button></li>)}</ul> : <p className="note">Nothing was found. Try the nearest town.</p>)}
      {onEcho && <Row label="Wi-Fi"><button type="button" onClick={() => void device.wifiSettings()}>Open</button></Row>}
      {apps.length > 0 && <Row label="Other apps" note="Say “Hey Clawd” to come back"><ul className="chips">{apps.map((a) => <li key={a.app}><button type="button" onClick={() => void device.launch(a.app)}>{a.name}</button></li>)}</ul></Row>}
      {account && <Row label="Signed in" note={account}><button type="button" onClick={() => void supabase?.auth.signOut({ scope: 'local' })}>Sign out</button></Row>}
      <p className="note">Weather from Open-Meteo. Pictures from Wikipedia and Wikimedia Commons.</p>
    </>
  );
}

export function SettingsPanel({ assistant, account, first = 'clock' }: { assistant: Assistant; account: string | null; first?: Tab }) {
  const [tab, setTab] = useState<Tab>(first);
  return (
    <section className="view settings">
      <nav style={{ '--at': TABS.findIndex(([t]) => t === tab) } as CSSProperties}>{TABS.map(([t, name]) => <button key={t} type="button" aria-current={tab === t ? 'page' : undefined} onClick={() => setTab(t)}>{name}</button>)}</nav>
      <div className="pane" key={tab}>
        {tab === 'clock' ? <Clock /> : tab === 'colour' ? <Colours /> : tab === 'sound' ? <Sound assistant={assistant} /> : tab === 'bluetooth' ? <Bluetooth /> : tab === 'spotify' ? <Spotify /> : <General account={account} />}
      </div>
    </section>
  );
}
