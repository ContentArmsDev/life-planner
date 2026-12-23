import { useSyncExternalStore } from 'react';
import { fetchSpeech, VoiceError } from './groq';
import { piecesOf } from './spoken';
import { supabase } from './store';

/** Deepgram's voices. The British and Irish ones and the featured American ones. */
export const VOICES = [
  ['flux-florence-en', 'Florence', 'British'], ['flux-gemma-en', 'Gemma', 'British'], ['flux-claire-en', 'Claire', 'British'],
  ['flux-warren-en', 'Warren', 'British'], ['flux-sean-en', 'Sean', 'British'], ['flux-jack-en', 'Jack', 'British'],
  ['flux-maeve-en', 'Maeve', 'Irish'], ['flux-conor-en', 'Conor', 'Irish'],
  ['flux-sienna-en', 'Sienna', 'American'], ['flux-jess-en', 'Jess', 'American'], ['flux-heather-en', 'Heather', 'American'], ['flux-hannah-en', 'Hannah', 'American'],
  ['flux-jordan-en', 'Jordan', 'American'], ['flux-cole-en', 'Cole', 'American'], ['flux-cliff-en', 'Cliff', 'American'],
] as const;
export type VoiceName = 'device' | (typeof VOICES)[number][0];

const KEY = 'life-planner-voice';

interface State {
  chosen: VoiceName;
  /** Why the chosen voice couldn't be used last time, or empty. */
  problem: string;
}

/** The Echo Show's web engine has no voice of its own. */
export const hasOwnVoice = !globalThis.window || 'speechSynthesis' in window;
const USUAL: VoiceName = hasOwnVoice ? 'device' : 'flux-florence-en';

const saved = globalThis.localStorage?.getItem(KEY);
let state: State = { chosen: VOICES.find(([v]) => v === saved)?.[0] ?? USUAL, problem: '' };
const watchers = new Set<() => void>();
const set = (change: Partial<State>) => {
  state = { ...state, ...change };
  watchers.forEach((w) => w());
};
const watch = (w: () => void) => { watchers.add(w); return () => watchers.delete(w); };
export const useVoice = () => useSyncExternalStore(watch, () => state);

export function chooseVoice(chosen: VoiceName) {
  localStorage.setItem(KEY, chosen);
  set({ chosen, problem: '' });
}

let audio: AudioContext | null = null;
let meter: AnalyserNode | null = null;
const samples = new Uint8Array(256);

/** Browsers only allow sound that follows a click or key press, so this is called from one. */
export function allowSound() {
  if (state.chosen === 'device') return;
  audio ??= new AudioContext();
  void audio.resume();
}

let current: { stopped: boolean; source?: AudioBufferSourceNode } | null = null;

/** Reads text with the chosen voice. `onEnd` gets whatever could not be said, which is empty when all went well. */
export async function sayNaturally(text: string, onEnd: (left: string) => void): Promise<void> {
  hushNatural();
  const mine: NonNullable<typeof current> = { stopped: false };
  current = mine;
  const pieces = piecesOf(text);
  let said = 0;
  try {
    if (!audio) allowSound();
    if (!supabase || !audio) throw new VoiceError('The natural voices need Supabase to be connected.');
    const db = supabase;
    const player = audio;
    const fetchPiece = (i: number) => fetchSpeech(db, pieces[i]!, state.chosen).then((data) => player.decodeAudioData(data));
    let next = pieces.length ? fetchPiece(0) : null;
    for (; next; said++) {
      const buffer: AudioBuffer = await next;
      if (mine.stopped) return;
      // The piece after this one is made while this one is heard.
      next = said + 1 < pieces.length ? fetchPiece(said + 1) : null;
      next?.catch(() => {});
      const source = player.createBufferSource();
      source.buffer = buffer;
      if (!meter) {
        meter = player.createAnalyser();
        meter.fftSize = samples.length;
        meter.connect(player.destination);
      }
      source.connect(meter);
      mine.source = source;
      await new Promise<void>((resolve) => { source.onended = () => resolve(); source.start(); });
      if (mine.stopped) return;
    }
    set({ problem: '' });
  } catch (e) {
    if (mine.stopped) return;
    set({ problem: e instanceof VoiceError ? e.message : 'The natural voice couldn’t be reached.' });
    if (!(e instanceof VoiceError)) console.error(e);
  }
  current = null;
  onEnd(pieces.slice(said).join(' '));
}

/** How loud the natural voice is at this moment, from 0 to 1, or null when it isn't the one talking. */
export function voiceLevel(): number | null {
  if (!meter || !current?.source) return null;
  meter.getByteTimeDomainData(samples);
  let sum = 0;
  for (const s of samples) sum += ((s - 128) / 128) ** 2;
  return Math.min(1, Math.sqrt(sum / samples.length) * 5);
}

/** Stops at once, without calling `onEnd`. */
export function hushNatural() {
  if (!current) return;
  current.stopped = true;
  current.source?.stop();
  current = null;
}
