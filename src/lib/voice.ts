import { hushNatural, sayNaturally, type VoiceName } from './natural';
import { forSpeaking } from './spoken';

/** Records until you stop talking, `stop` is called, or a minute has passed. Resolves with null if nothing was said. */
export async function listen(signal: AbortSignal, onLevel: (level: number) => void): Promise<Blob | null> {
  const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
  const audio = new AudioContext();
  try {
    const meter = audio.createAnalyser();
    audio.createMediaStreamSource(stream).connect(meter);
    const samples = new Float32Array(meter.fftSize);
    const recorder = new MediaRecorder(stream);
    const parts: Blob[] = [];
    recorder.ondataavailable = (e) => parts.push(e.data);
    const finished = new Promise<void>((resolve) => { recorder.onstop = () => resolve(); });
    recorder.start();

    const started = performance.now();
    let heard = false;
    let lastSound = started;
    let floor = 0.01;
    const timer = setInterval(() => {
      meter.getFloatTimeDomainData(samples);
      const level = Math.sqrt(samples.reduce((sum, x) => sum + x * x, 0) / samples.length);
      const now = performance.now();
      onLevel(Math.min(1, level * 9));
      // The quietest moments show how loud the room is.
      floor = Math.min(floor * 1.01, Math.max(level, 0.002));
      if (level > Math.max(floor * 4, 0.012)) {
        heard = true;
        lastSound = now;
      }
      const quiet = now - lastSound;
      if (signal.aborted || (heard && quiet > 1800) || (!heard && quiet > 8000) || now - started > 60_000) {
        if (recorder.state !== 'inactive') recorder.stop();
      }
    }, 100);
    await finished;
    clearInterval(timer);
    return heard ? new Blob(parts, { type: recorder.mimeType }) : null;
  } finally {
    onLevel(0);
    stream.getTracks().forEach((t) => t.stop());
    void audio.close();
  }
}

/** The most natural voice the device has. Edge's "Natural" ones come first, then a British one. */
function bestVoice(): SpeechSynthesisVoice | undefined {
  const rank = (v: SpeechSynthesisVoice) =>
    (/natural/i.test(v.name) ? 4 : 0) + (v.lang.replace('_', '-') === 'en-GB' ? 2 : 0) + (/google/i.test(v.name) ? 1 : 0);
  return speechSynthesis.getVoices().filter((v) => /^en/i.test(v.lang)).sort((a, b) => rank(b) - rank(a))[0];
}

let turn = 0;

function speakWithDevice(text: string, onEnd: () => void) {
  if (!('speechSynthesis' in window)) { onEnd(); return; }
  const mine = turn;
  const words = new SpeechSynthesisUtterance(forSpeaking(text));
  const voice = bestVoice();
  if (voice) words.voice = voice;
  words.lang = voice?.lang ?? 'en-GB';
  // Browsers also report the end when speech is cut short.
  words.onend = words.onerror = () => { if (mine === turn) onEnd(); };
  speechSynthesis.speak(words);
}

/** Reads text aloud in Clawd's chosen voice, or the device's own if that one isn't ready. `onEnd` isn't called after `stopSpeaking`. */
export function speak(text: string, chosen: VoiceName, onEnd: () => void) {
  stopSpeaking();
  if (chosen === 'device') speakWithDevice(text, onEnd);
  else void sayNaturally(text, (left) => (left ? speakWithDevice(left, onEnd) : onEnd()));
}

export function stopSpeaking() {
  turn++;
  window.speechSynthesis?.cancel();
  hushNatural();
}
