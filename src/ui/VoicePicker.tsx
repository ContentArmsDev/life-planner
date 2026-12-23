import { useState } from 'react';
import { allowSound, chooseVoice, useVoice, VOICES, type VoiceName } from '../lib/natural';
import { speak } from '../lib/voice';

const SAMPLE = 'Hello, it’s Clawd. This is how I’ll sound when we talk about your day.';

/** Choosing how Clawd sounds. */
export function VoicePicker() {
  const { chosen, problem } = useVoice();
  const [playing, setPlaying] = useState(false);
  const hear = (voice: VoiceName) => {
    allowSound();
    setPlaying(true);
    speak(SAMPLE, voice, () => setPlaying(false));
  };
  return (
    <div className="place">
      <label className="field">
        <span>Voice</span>
        <select value={chosen} onChange={(e) => {
          const voice = e.target.value as VoiceName;
          chooseVoice(voice);
          hear(voice);
        }}>
          <option value="device">This device’s own voice</option>
          {['British', 'Irish', 'American'].map((accent) => (
            <optgroup key={accent} label={accent}>{VOICES.filter((v) => v[2] === accent).map(([v, name]) => <option key={v} value={v}>{name}</option>)}</optgroup>
          ))}
        </select>
      </label>
      {problem && chosen !== 'device'
        ? <p className="problem" role="alert">{problem} Clawd uses this device’s own voice until then.</p>
        : <p>{chosen === 'device' ? 'The natural voices need a free Deepgram key. The README has the steps.' : 'What Clawd says aloud is sent to Deepgram to be turned into speech.'}</p>}
      <button type="button" disabled={playing} onClick={() => hear(chosen)}>Hear it</button>
    </div>
  );
}
