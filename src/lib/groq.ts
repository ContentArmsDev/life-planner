import type { SupabaseClient } from '@supabase/supabase-js';
import type { ChatMessage } from './agent';

/** An error whose message can be shown as it is. */
export class AgentError extends Error {}

const wait = (seconds: number) => {
  if (seconds < 90) return `${Math.max(1, seconds)} seconds`;
  const minutes = Math.ceil(seconds / 60);
  return minutes < 90 ? `${minutes} minutes` : `about ${Math.round(minutes / 60)} hours`;
};

async function call(db: SupabaseClient, body: FormData | object): Promise<any> {
  const { data, error } = await db.functions.invoke('agent', { body: body as FormData });
  if (!error) return data;
  const res = (error as { context?: unknown }).context;
  const status = res instanceof Response ? res.status : 0;
  const detail = res instanceof Response ? await res.json().catch(() => ({})) : {};
  if (detail.error === 'busy') throw new AgentError(`Groq’s free limit is used up for now. Try again in ${wait(detail.retry_after)}.`);
  if (detail.error === 'no_key') throw new AgentError('The Groq key isn’t set yet. Add GROQ_API_KEY to your Supabase Edge Function secrets.');
  if (detail.error === 'bad_key') throw new AgentError('Groq didn’t accept the key. Check GROQ_API_KEY in your Supabase Edge Function secrets.');
  // The version from before the Echo Show doesn't know searches or pictures.
  if (detail.error === 'bad_request' && ('search' in body || 'look' in body)) throw new AgentError('The “agent” function in Supabase needs updating before I can do that.');
  if (status === 401) throw new AgentError('You’ve been signed out. Sign in again to talk to Clawd.');
  if (status === 404) throw new AgentError('The agent isn’t set up yet. Deploy the “agent” Edge Function in Supabase.');
  throw new AgentError('Clawd couldn’t be reached. Check your connection and try again.');
}

export async function askGroq(db: SupabaseClient, messages: ChatMessage[], tools: unknown[]): Promise<ChatMessage> {
  const message = (await call(db, { messages, tools })).choices?.[0]?.message;
  if (!message) throw new AgentError('Clawd’s answer came back empty. Try again.');
  return message;
}

export async function transcribe(db: SupabaseClient, audio: Blob): Promise<string> {
  const form = new FormData();
  form.set('file', audio, audio.type.includes('wav') ? 'speech.wav' : audio.type.includes('mp4') ? 'speech.mp4' : audio.type.includes('ogg') ? 'speech.ogg' : 'speech.webm');
  return String((await call(db, form)).text ?? '').trim();
}

/** Looks something up on the web. The answer comes back ready to be read aloud. */
export async function searchWeb(db: SupabaseClient, query: string): Promise<string> {
  return String((await call(db, { search: query })).choices?.[0]?.message?.content ?? '').trim();
}

/** Answers a question about a picture, given as a data: address. */
export async function lookAt(db: SupabaseClient, picture: string, question: string): Promise<string> {
  return String((await call(db, { look: picture, question })).choices?.[0]?.message?.content ?? '').trim();
}

export class VoiceError extends Error {}

/** Turns text into an MP3 with a Deepgram voice. */
export async function fetchSpeech(db: SupabaseClient, text: string, voice: string): Promise<ArrayBuffer> {
  const { data, error } = await db.functions.invoke('agent', { body: { speak: text, voice } });
  if (!error && data instanceof Blob) return data.arrayBuffer();
  const res = (error as { context?: unknown } | null)?.context;
  const problem = res instanceof Response ? (await res.json().catch(() => ({}))).error : '';
  throw new VoiceError(
    problem === 'no_voice_key' ? 'The Deepgram key isn’t set yet. Add DEEPGRAM_API_KEY to your Supabase Edge Function secrets.'
    : problem === 'bad_voice_key' ? 'Deepgram didn’t accept the key. Check DEEPGRAM_API_KEY in your Supabase Edge Function secrets.'
    : problem === 'voice_credit' ? 'Deepgram’s free credit is used up.'
    : problem === 'busy' ? 'Deepgram is busy right now.'
    // The version from before voices were added doesn't know this kind of request.
    : problem === 'bad_request' ? 'The “agent” function in Supabase is an older version. Deploy the newest one.'
    : 'The natural voice couldn’t be reached.',
  );
}
