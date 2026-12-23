// Passes the app's requests on to Groq, so the Groq key never reaches the browser.
// Needs the secret GROQ_API_KEY, and DEEPGRAM_API_KEY for the natural voices.
// JSON requests are chat, or text to say when they have "speak". Form requests are speech to turn into text.

const GROQ = 'https://api.groq.com/openai/v1';

// Groq's free plan limits each model separately, so a busy one hands over to the next.
const CHAT_MODELS = ['openai/gpt-oss-120b', 'qwen/qwen3.8-27b', 'openai/gpt-oss-20b'];
const SPEECH_MODELS = ['whisper-large-v3-turbo', 'whisper-large-v3'];

const DEEPGRAM = 'https://api.deepgram.com';
const MAX_SPEAK = 2_000;

const MAX_CHAT = 60_000;
const MAX_AUDIO = 10_000_000;

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-retry-count',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const reply = (status: number, body: unknown) => Response.json(body, { status, headers: cors });

/** Asks Supabase who the caller is. The apikey alone is public, so it is never enough. */
async function isSignedIn(req: Request): Promise<boolean> {
  const authorization = req.headers.get('authorization');
  const apikey = req.headers.get('apikey');
  if (!authorization || !apikey) return false;
  const res = await fetch(`${Deno.env.get('SUPABASE_URL')}/auth/v1/user`, { headers: { authorization, apikey } });
  return res.ok;
}

async function firstFree(models: string[], call: (model: string) => Promise<Response>): Promise<Response> {
  let wait = Infinity;
  for (const model of models) {
    const res = await call(model);
    if (res.ok) return reply(200, await res.json());
    const detail = await res.text();
    console.error(model, res.status, detail.slice(0, 500));
    if (res.status === 401) return reply(500, { error: 'bad_key' });
    if (res.status === 429) wait = Math.min(wait, Number(res.headers.get('retry-after')) || 60);
    // Anything else, such as a garbled tool call or a retired model, is also worth a try on the next model.
  }
  return wait < Infinity ? reply(429, { error: 'busy', retry_after: Math.ceil(wait) }) : reply(502, { error: 'groq_failed' });
}

/** Text to an MP3. The older kind of voice steps in if the chosen one is refused or gone. */
async function speak(text: unknown, voice: unknown): Promise<Response> {
  const key = Deno.env.get('DEEPGRAM_API_KEY');
  if (!key) return reply(500, { error: 'no_voice_key' });
  if (typeof text !== 'string' || !text.trim() || text.length > MAX_SPEAK || !/^flux-[a-z]+-en$/.test(String(voice))) return reply(400, { error: 'bad_text' });
  const spare = /warren|sean|jack|conor/.test(String(voice)) ? 'aura-2-draco-en' : 'aura-2-pandora-en';
  for (const path of [`v2/speak?model=${voice}`, `v1/speak?model=${spare}`]) {
    // Opting out keeps what Clawd says out of Deepgram's training.
    const res = await fetch(`${DEEPGRAM}/${path}&mip_opt_out=true`, {
      method: 'POST',
      headers: { authorization: `Token ${key}`, 'content-type': 'application/json' },
      body: JSON.stringify({ text }),
    });
    // Sent as plain bytes, because that is what the app's Supabase library hands over untouched.
    if (res.ok) return new Response(res.body, { headers: { ...cors, 'content-type': 'application/octet-stream' } });
    console.error(path, res.status, (await res.text()).slice(0, 500));
    if (res.status === 401 || res.status === 403) return reply(500, { error: 'bad_voice_key' });
    if (res.status === 402) return reply(500, { error: 'voice_credit' });
    if (res.status === 429) return reply(429, { error: 'busy' });
  }
  return reply(502, { error: 'voice_failed' });
}

export async function handle(req: Request): Promise<Response> {
  if (req.method === 'OPTIONS') return new Response(null, { headers: cors });
  if (req.method !== 'POST') return reply(405, { error: 'method' });
  if (!(await isSignedIn(req))) return reply(401, { error: 'signed_out' });
  const key = Deno.env.get('GROQ_API_KEY');
  const headers = { authorization: `Bearer ${key}` };

  if (req.headers.get('content-type')?.startsWith('multipart/form-data')) {
    if (!key) return reply(500, { error: 'no_key' });
    const file = (await req.formData()).get('file');
    if (!(file instanceof File) || file.size > MAX_AUDIO) return reply(400, { error: 'bad_audio' });
    return firstFree(SPEECH_MODELS, (model) => {
      const body = new FormData();
      body.set('file', file);
      body.set('model', model);
      return fetch(`${GROQ}/audio/transcriptions`, { method: 'POST', headers, body });
    });
  }

  const text = await req.text();
  if (text.length > MAX_CHAT) return reply(413, { error: 'too_long' });
  let body: { messages?: unknown; tools?: unknown; speak?: unknown; voice?: unknown };
  try {
    body = JSON.parse(text);
  } catch {
    return reply(400, { error: 'bad_request' });
  }
  if (body?.speak !== undefined) return speak(body.speak, body.voice);
  if (!key) return reply(500, { error: 'no_key' });
  if (!Array.isArray(body?.messages) || !Array.isArray(body.tools)) return reply(400, { error: 'bad_request' });
  return firstFree(CHAT_MODELS, (model) =>
    fetch(`${GROQ}/chat/completions`, {
      method: 'POST',
      headers: { ...headers, 'content-type': 'application/json' },
      body: JSON.stringify({ model, messages: body.messages, tools: body.tools, temperature: 0.3, max_completion_tokens: 2000 }),
    }));
}

Deno.serve(handle);
