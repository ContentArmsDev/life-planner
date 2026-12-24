/** Talks to the Echo Show app around this page. In an ordinary browser there is none, and the page does what it can alone. */

interface Port { postMessage(message: string): void; onmessage: ((e: { data: string }) => void) | null }

export interface Speaker { address: string; name: string; paired: boolean; connected: boolean }

export interface WebPage { url: string; title: string; text: string }

/** Things the app tells the page without being asked. */
export interface DeviceEvents {
  /** "Hey Clawd" was heard. */
  wake: undefined;
  /** How loud you are, from 0 to 1. */
  level: number;
  /** Whether the microphones are switched off with the button on top. */
  muted: boolean;
  volume: { level: number; shown: boolean };
  ring: { id: string };
  /** A button on top has stopped the ringing. */
  quiet: undefined;
  /** `video` is whether one fills the screen. Older versions of the app leave it out. */
  browser: { open: boolean; url: string; title: string; video?: boolean };
  /** The button to talk, next to the browser's address. */
  talk: undefined;
  bluetooth: Speaker[];
}

const port = (globalThis as { EchoShow?: Port }).EchoShow ?? null;
/** True inside the Echo Show app. */
export const onEcho = port !== null;

const waiting = new Map<number, { resolve(v: unknown): void; reject(e: Error): void }>();
const listeners = new Map<string, Set<(v: never) => void>>();
let count = 0;

export function emit<K extends keyof DeviceEvents>(name: K, value: DeviceEvents[K]) {
  listeners.get(name)?.forEach((f) => f(value as never));
}

export function on<K extends keyof DeviceEvents>(name: K, f: (value: DeviceEvents[K]) => void): () => void {
  const set = listeners.get(name) ?? new Set();
  listeners.set(name, set);
  set.add(f as never);
  return () => { set.delete(f as never); };
}

if (port) {
  port.onmessage = ({ data }) => {
    const m = JSON.parse(data) as { id?: number; ok?: unknown; error?: string; event?: keyof DeviceEvents; value?: never };
    if (m.event) return emit(m.event, m.value as never);
    const call = waiting.get(m.id!);
    waiting.delete(m.id!);
    if (m.error) call?.reject(new Error(m.error)); else call?.resolve(m.ok);
  };
}

function call<T>(does: string, args: object = {}): Promise<T> {
  if (!port) return Promise.reject(new Error('This only works on the Echo Show.'));
  return new Promise<T>((resolve, reject) => {
    const id = ++count;
    waiting.set(id, { resolve: resolve as never, reject });
    port.postMessage(JSON.stringify({ id, does, args }));
  });
}

export const device = {
  /** Tells the app the page is ready, and gets how things stand. */
  hello: () => call<{ volume: number; muted: boolean; ringing: string | null; model: string; names?: string[] }>('hello'),
  /** One spoken message as a WAV file, or null if nothing was said. `now` includes what followed the wake words. */
  hear: async (now: boolean): Promise<Blob | null> => {
    const wav = await call<string | null>('hear', { now });
    return wav ? (await fetch(`data:audio/wav;base64,${wav}`)).blob() : null;
  },
  stopHearing: () => call<null>('stopHearing'),
  /** Quietens music, and makes room below the browser for what is said. */
  attention: (isOn: boolean) => call<null>('attention', { on: isOn }),
  apps: () => call<{ app: string; name: string }[]>('apps'),
  launch: (app: string) => call<null>('launch', { app }),
  sensitivity: (value: number) => call<null>('sensitivity', { value }),
  volume: (level: number) => call<null>('volume', { level }),
  brightness: (level: number) => call<null>('brightness', { level }),
  /** The app rings these itself, even if this page isn't running. */
  alarms: (list: { id: string; at: number; label: string }[]) => call<null>('alarms', { list }),
  stopRinging: () => call<null>('stopRinging'),
  /** Sends the `bluetooth` event with what is known already, without looking for more. */
  bluetoothList: () => call<null>('bluetoothList'),
  bluetoothScan: () => call<null>('bluetoothScan'),
  bluetoothConnect: (address: string) => call<null>('bluetoothConnect', { address }),
  /** Plays what a phone sends, instead of sending sound to headphones. */
  bluetoothReceive: () => call<null>('bluetoothReceive'),
  bluetoothForget: (address: string) => call<null>('bluetoothForget', { address }),
  bluetoothSettings: () => call<null>('bluetoothSettings'),
  wifiSettings: () => call<null>('wifiSettings'),
  /** Starts Spotify's own app, so that this device can be played on. An older version of the app always opens Spotify for a moment. */
  wakeSpotify: (how: 'hold' | 'press' | 'open') => call<{ installed: boolean }>('wakeSpotify', { how }),
  browse: (url: string) => call<WebPage>('browse', { url }),
  page: () => call<WebPage>('page'),
  browser: (action: 'back' | 'up' | 'down' | 'close' | 'play' | 'pause' | 'fullscreen') => call<null>('browser', { action }),
  click: (number: number) => call<WebPage>('click', { number }),
  type: (number: number, text: string) => call<WebPage>('type', { number, text }),
};
