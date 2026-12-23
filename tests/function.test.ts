import { afterEach, beforeAll, expect, it, vi } from 'vitest';

const env: Record<string, string> = { SUPABASE_URL: 'https://db.test', GROQ_API_KEY: 'groq-secret' };
vi.stubGlobal('Deno', { env: { get: (k: string) => env[k] }, serve: () => {} });
let handle: (req: Request) => Promise<Response>;
beforeAll(async () => {
  // Kept out of the type check, because it runs on Deno.
  const path = '../supabase/functions/agent/index.ts';
  ({ handle } = await import(/* @vite-ignore */ path));
});
afterEach(() => { env.GROQ_API_KEY = 'groq-secret'; env.DEEPGRAM_API_KEY = 'voice-secret'; });

const calls: { url: string; init: RequestInit }[] = [];
function network(signedIn: boolean, groq: Response[]) {
  calls.length = 0;
  vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
    calls.push({ url, init });
    return url.startsWith('https://db.test') ? new Response('{}', { status: signedIn ? 200 : 401 }) : groq.shift()!;
  });
  vi.spyOn(console, 'error').mockImplementation(() => {});
}
const post = (body: BodyInit = JSON.stringify({ messages: [], tools: [] }), headers = { authorization: 'Bearer me', apikey: 'k' }) =>
  handle(new Request('https://f.test', { method: 'POST', body, headers }));
const busy = (after: string) => new Response('{}', { status: 429, headers: { 'retry-after': after } });

it('never calls Groq for someone who isn’t signed in', async () => {
  network(false, []);
  expect((await post()).status).toBe(401);
  expect((await post(undefined, {} as never)).status).toBe(401);
  expect(calls.filter((c) => c.url.includes('groq'))).toEqual([]);
});

it('moves to the next model when one is busy', async () => {
  network(true, [busy('300'), Response.json({ choices: [] })]);
  expect((await post()).status).toBe(200);
  const models = calls.slice(1).map((c) => JSON.parse(c.init.body as string).model);
  expect(models).toEqual(['openai/gpt-oss-120b', 'qwen/qwen3.8-27b']);
});

it('says how long to wait when every model is busy', async () => {
  network(true, [busy('300'), busy('12.4'), busy('90')]);
  const res = await post();
  expect([res.status, await res.json()]).toEqual([429, { error: 'busy', retry_after: 13 }]);
});

it('explains key problems without revealing the key', async () => {
  network(true, [new Response('bad groq-secret', { status: 401 })]);
  expect(await (await post()).text()).toBe('{"error":"bad_key"}');
  delete env.GROQ_API_KEY;
  network(true, []);
  expect(await (await post()).json()).toEqual({ error: 'no_key' });
});

it('sends speech to Whisper', async () => {
  network(true, [Response.json({ text: 'hello' })]);
  const form = new FormData();
  form.set('file', new Blob(['x'], { type: 'audio/webm' }), 'speech.webm');
  expect(await (await post(form)).json()).toEqual({ text: 'hello' });
  expect(calls[1]!.url).toBe('https://api.groq.com/openai/v1/audio/transcriptions');
  const sent = calls[1]!.init.body as FormData;
  expect([sent.get('model'), sent.get('language')]).toEqual(['whisper-large-v3', 'en']);
});

it('turns away malformed and oversized requests', async () => {
  network(true, []);
  expect((await post('null')).status).toBe(400);
  expect((await post('{')).status).toBe(400);
  expect((await post('x'.repeat(60_001))).status).toBe(413);
});

const say = (body: object) => post(JSON.stringify({ speak: 'Hello', voice: 'flux-florence-en', ...body }));

it('speaks with Deepgram, and only for someone who is signed in', async () => {
  env.DEEPGRAM_API_KEY = 'voice-secret';
  network(false, []);
  expect((await say({})).status).toBe(401);
  network(true, [new Response('mp3')]);
  const res = await say({});
  expect([res.headers.get('content-type'), await res.text()]).toEqual(['application/octet-stream', 'mp3']);
  expect(calls[1]!.url).toBe('https://api.deepgram.com/v2/speak?model=flux-florence-en&mip_opt_out=true');
  expect(calls[1]!.init.headers).toMatchObject({ authorization: 'Token voice-secret' });
  expect(calls[1]!.init.body).toBe('{"text":"Hello"}');
});

it('tries the older voice when the chosen one is refused', async () => {
  network(true, [new Response('gone', { status: 400 }), new Response('mp3')]);
  expect((await say({ voice: 'flux-jack-en' })).status).toBe(200);
  expect(calls[2]!.url).toContain('/v1/speak?model=aura-2-draco-en');
});

it('explains voice problems, and refuses odd voices and long text', async () => {
  for (const [status, error] of [[401, 'bad_voice_key'], [402, 'voice_credit'], [429, 'busy']] as const) {
    network(true, [new Response('voice-secret', { status })]);
    expect(await (await say({})).json()).toEqual({ error });
  }
  network(true, []);
  expect((await say({ voice: 'flux-x-en&callback=http://evil' })).status).toBe(400);
  expect((await say({ speak: 'x'.repeat(2001) })).status).toBe(400);
  delete env.DEEPGRAM_API_KEY;
  expect(await (await say({})).json()).toEqual({ error: 'no_voice_key' });
});
