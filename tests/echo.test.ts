import { beforeAll, describe, expect, it, vi } from 'vitest';
import { clean, digits, quick, seconds, withoutSpotifyTrouble, yesOrNo } from '../src/echo/quick';
import { alike, fit, isLiked, ownList, type Found, type Kind } from '../src/echo/find';
import { isStyle, pickPlayer } from '../src/echo/players';
import { isVideoSite, toUrl } from '../src/echo/sites';
import { isNight, switchNight } from '../src/echo/nightTime';
import { timeInWords } from '../src/echo/words';
import { LETTERS, litLetters } from '../src/echo/shapes';
import { countdown, lengthInWords, nextAlarm, nextRings, onceAt } from '../src/echo/clockwork';

const plain = { ringing: false, browser: false };

it('finds this device among Spotify’s players', () => {
  const d = (id: string, name: string) => ({ id, name, is_active: false, type: 'Smartphone' });
  const names = ['echo show 5 2nd gen ks', 'echo show 5 ks 3ju', 'echo show 5'];
  const phone = d('p', 'My phone');
  expect(pickPlayer([phone, d('e', 'Echo Show 5')], names, null)?.id).toBe('e');
  expect(pickPlayer([phone, d('e', 'echo-show-5-ks-3ju')], names, null)?.id).toBe('e');
  expect(pickPlayer([phone, d('e', 'cronos')], names, 'e')?.id).toBe('e');
  expect(pickPlayer([phone, d('e', 'cronos')], names, null, new Set(['p']))?.id).toBe('e');
  // Never another device by mistake.
  expect(pickPlayer([phone], names, 'e', new Set(['p']))).toBeUndefined();
  expect(pickPlayer([d('x', '…')], names, null)).toBeUndefined();
});

it('tells a style of music from a song', () => {
  for (const q of ['jazz', 'some jazz', 'Christmas songs', '80s', 'relaxing piano music', 'R&B', 'hip hop']) expect(isStyle(q), q).toBe(true);
  for (const q of ['Dreams Fleetwood Mac', 'Sleigh Ride', 'Rock DJ', 'Last Christmas', 'The Music of the Night']) expect(isStyle(q), q).toBe(false);
});

describe('Spotify search', () => {
  const song = (name: string, by: string, album = '') => ({ uri: `${name}|${by}`, name, artists: [{ name: by }], album: { name: album } });
  const best = (query: string, artist: string | undefined, list: [Kind, Found][]) => list.map(([k, f], i) => ({ f, s: fit(f, k, { query, artist }, i) })).sort((a, b) => b.s - a.s)[0]!.f.uri;

  it('passes over karaoke, covers and other songs', () => {
    expect(best('Dreams', 'Fleetwood Mac', [['track', song('Dreams (Karaoke Version) [Originally Performed by Fleetwood Mac]', 'Sing King')], ['track', song('Dreams', 'The Cranberries')], ['track', song('Dreams - 2004 Remaster', 'Fleetwood Mac', 'Rumours')]])).toBe('Dreams - 2004 Remaster|Fleetwood Mac');
    expect(best('Dreams by Fleetwood Mac', undefined, [['track', song('Dreams', 'The Cranberries')], ['track', song('Dreams - 2004 Remaster', 'Fleetwood Mac')]])).toBe('Dreams - 2004 Remaster|Fleetwood Mac');
    expect(best('Hello', 'Adele', [['track', song('Hello (Live)', 'Adele')], ['track', song('Hello', 'Adele')]])).toBe('Hello|Adele');
  });
  it('plays a remix or a live version when asked', () => {
    expect(best('Hello live', 'Adele', [['track', song('Hello', 'Adele')], ['track', song('Hello (Live)', 'Adele')]])).toBe('Hello (Live)|Adele');
  });
  it('takes a band’s name to mean the band', () => {
    expect(best('Queen', undefined, [['track', song('Queen', 'Perfume Genius')], ['artist', { uri: 'band', name: 'Queen' }], ['album', song('Queen', 'Queen')]])).toBe('band');
    expect(best('Mr Blue Sky', undefined, [['artist', { uri: 'band', name: 'Mr. Blue' }], ['track', song('Mr. Blue Sky', 'Electric Light Orchestra')]])).toBe('Mr. Blue Sky|Electric Light Orchestra');
  });
  it('finds your own playlists', () => {
    const lists = ['Gym 💪', 'Car Bangers', 'Chill evenings', 'Christmas 2025', 'My Dreams'].map((name) => ({ name, uri: name }));
    for (const [said, name] of [['my gym playlist', 'Gym 💪'], ['car bangers', 'Car Bangers'], ['Chill evening', 'Chill evenings'], ['Christmas playlist', 'Christmas 2025'], ['kar banger', 'Car Bangers']]) expect(ownList(said!, lists)?.name, said).toBe(name);
    expect(ownList('Bohemian Rhapsody', lists)).toBeNull();
    // A song isn't taken for a playlist with a similar name.
    expect(ownList('Chill', lists, 0.95)).toBeNull();
    expect(ownList('running', [], 0.5)).toBeNull();
  });
  it('knows your liked songs', () => {
    for (const q of ['liked songs', 'my liked songs', 'my favourite songs', 'my likes', 'my saved music']) expect(isLiked(q), q).toBe(true);
    for (const q of ['songs', 'my playlist', 'Love Songs']) expect(isLiked(q), q).toBe(false);
  });
  it('allows for words that were misheard', () => {
    expect(alike('Beyoncé', 'beyonce')).toBe(1);
    expect(alike('Fleetwood Mack', 'Fleetwood Mac')).toBeGreaterThan(0.9);
    expect(alike('Oasis', 'Blur')).toBeLessThan(0.2);
  });
});

describe('night mode', () => {
  const awake = { start: 420, end: 1380 };
  const auto = { dimAtNight: true, nightNow: null };
  it('follows when you sleep', () => {
    expect([1379, 1380, 1500, 419, 420].map((m) => isNight(auto, m, awake, 0))).toEqual([false, true, true, true, false]);
    expect(isNight({ dimAtNight: false, nightNow: null }, 1400, awake, 0)).toBe(false);
  });
  it('stays how you switch it until you next get up', () => {
    const H = 3_600_000;
    expect(switchNight(true, 1260, awake, 0)).toEqual({ on: true, until: 10 * H });
    // Half past midnight, which may still count as yesterday.
    expect(switchNight(false, 30, awake, 0)!.until).toBe(6.5 * H);
    expect(switchNight(false, 1470, awake, 0)!.until).toBe(6.5 * H);
    const off = { dimAtNight: true, nightNow: { on: false, until: 100 } };
    expect(isNight(off, 60, awake, 99)).toBe(false);
    expect(isNight(off, 60, awake, 100)).toBe(true);
  });
});

it('knows sites for watching videos', () => {
  for (const u of ['https://m.youtube.com/watch?v=1', 'https://www.netflix.com/gb/', 'https://www.bbc.co.uk/iplayer/live/bbcone']) expect(isVideoSite(u), u).toBe(true);
  for (const u of ['https://www.bbc.co.uk/news', 'https://notyoutube.com/', 'https://en.m.wikipedia.org/wiki/YouTube', '']) expect(isVideoSite(u), u).toBe(false);
});

it('forgets requests that Spotify couldn’t do', () => {
  const m = (role: string, text: string) => ({ role, text });
  const kept = [m('user', 'What’s on today?'), m('assistant', 'Two things.')];
  expect(withoutSpotifyTrouble([m('user', 'Play some music'), m('assistant', 'Nothing is ready to play on. Open Spotify on this device once, then try again.'), ...kept, m('user', 'Play Dreams'), m('assistant', 'Spotify isn’t linked yet. You can link it in settings.')])).toEqual(kept);
});

describe('quick commands', () => {
  it.each(['Hi', 'Hello.', 'Hi, Claude!', 'Hey Clawd, hello', 'Hello there'])('greets back for “%s”', (said) => expect(quick(said, plain)).toEqual({ do: 'hello' }));
  it.each(['Hey Clawd.', 'Hello, what’s the weather?', 'Say hello to my mum'])('doesn’t take “%s” for a greeting', (said) => expect(quick(said, plain)).toBeNull());

  it.each([
    ['Set a timer for ten minutes.', { do: 'timer', seconds: 600, label: '' }],
    ['Hey Claude, set a 25 minute timer, please.', { do: 'timer', seconds: 1500, label: '' }],
    ['set a twenty-five minute timer', { do: 'timer', seconds: 1500, label: '' }],
    ['Set a 10-minute pasta timer', { do: 'timer', seconds: 600, label: 'pasta' }],
    ['Set a pasta timer for 9 minutes', { do: 'timer', seconds: 540, label: 'pasta' }],
    ['Timer for an hour and a half', { do: 'timer', seconds: 5400, label: '' }],
    ['Set a timer for 5 minutes called eggs', { do: 'timer', seconds: 300, label: 'eggs' }],
    ['Set a timer for 1 minute and 30 seconds', { do: 'timer', seconds: 90, label: '' }],
    ['Wake me up at 7:30', { do: 'alarm', time: '07:30' }],
    ['Set an alarm for 6.45 p.m.', { do: 'alarm', time: '18:45' }],
    ['Set an alarm for 12 am', { do: 'alarm', time: '00:00' }],
    ['Turn on night mode', { do: 'night', on: true }],
    ['Night mode off', { do: 'night', on: false }],
    ['Set the brightness to 30%', { do: 'brightness', to: 30 }],
    ['Turn the brightness down', { do: 'brightness', by: -20 }],
    ['Volume 5', { do: 'volume', to: 50 }],
    ['Set the volume to 35 percent', { do: 'volume', to: 35 }],
    ['Turn it down a bit', { do: 'volume', by: -10 }],
    ['Stop.', { do: 'stop' }],
    ['Never mind', { do: 'stop' }],
    ['Pause the music', { do: 'play', action: 'pause' }],
    ['Next song', { do: 'play', action: 'next' }],
    ['What time is it?', { do: 'time' }],
    ["What's the time?", { do: 'time' }],
    ['How long is left on my timer?', { do: 'timersLeft' }],
    ['Cancel the timer', { do: 'cancelTimers' }],
  ])('%s', (said, wanted) => expect(quick(said, plain)).toEqual(wanted));

  it.each([
    'Set an alarm for 7 on weekdays', 'Set an alarm for 3', 'Cancel my dentist appointment', 'Play Dreams by Fleetwood Mac', 'Set a timer', 'What time is it in Tokyo?',
    'Set a timer for when dinner is ready', 'Stop the project about guitars', 'What have I got on today?', 'Show me a picture of a giraffe', 'Set a timer for ten minutes and add milk to my list',
  ])('leaves “%s” to the agent', (said) => expect(quick(said, plain)).toBeNull());

  it('only drives the browser while it is open', () => {
    expect(quick('scroll down', { ringing: false, browser: true })).toEqual({ do: 'browser', action: 'down' });
    expect(quick('press sign in', { ringing: false, browser: true })).toBeNull();
    expect(quick('pause', { ringing: false, browser: true })).toEqual({ do: 'browser', action: 'pause' });
    expect(quick('scroll down', plain)).toBeNull();
  });
  it('reads numbers and lengths', () => {
    expect(digits('forty five and seven')).toBe('45 and 7');
    expect(seconds('2 and a half minutes')).toBe(150);
    expect(seconds('half an hour')).toBe(1800);
    expect(seconds('soon')).toBeNull();
    expect(clean('Hey Clawd!')).toBe('');
  });
  it('knows a yes from a no', () => {
    expect([yesOrNo('Yes please'), yesOrNo('No, don’t'), yesOrNo('What was that?')]).toEqual([true, false, null]);
  });
});

describe('alarms', () => {
  const at = (s: string) => new Date(s).getTime();
  it('rings on the right days, at the right time after the clocks change', () => {
    const alarm = { id: 'a', label: '', time: '07:00', days: [1, 2, 3, 4, 5], at: null };
    const next = nextRings(alarm, at('2026-12-25T08:00'), 2).map((t) => new Date(t).toString().slice(0, 21));
    expect(next).toEqual(['Mon Dec 28 2026 07:00', 'Tue Dec 29 2026 07:00']);
    expect(nextAlarm([alarm, { ...alarm, id: 'b', days: [], at: at('2026-12-26T09:00') }], at('2026-12-25T08:00'))!.alarm.id).toBe('b');
  });
  it('covers a fortnight for a weekly alarm', () => {
    expect(nextRings({ id: 'a', label: '', time: '07:00', days: [3], at: null }, at('2026-12-23T08:00'), 2)).toHaveLength(2);
  });
  it('puts a time that has passed on the next day', () => {
    expect(new Date(onceAt('07:00', null, at('2026-12-23T08:00'))).getDate()).toBe(24);
    expect(new Date(onceAt('07:00', '2026-12-30', at('2026-12-23T08:00'))).getDate()).toBe(30);
  });
  it('writes lengths the way people say them', () => {
    expect([lengthInWords(5400), lengthInWords(60), countdown(65_000, 0), countdown(3_665_000, 0)]).toEqual(['1 hour and 30 minutes', '1 minute', '1:05', '1:01:05']);
  });
});

it('tells addresses from searches', () => {
  expect(['bbc.co.uk', 'https://example.com/a?b=c', 'example.com/news', ' how to tie a tie ', 'what is 3.5', 'e.g. cats', ''].map(toUrl)).toEqual([
    'https://bbc.co.uk', 'https://example.com/a?b=c', 'https://example.com/news', 'https://duckduckgo.com/?q=how%20to%20tie%20a%20tie',
    'https://duckduckgo.com/?q=what%20is%203.5', 'https://duckduckgo.com/?q=e.g.%20cats', null,
  ]);
  expect(['open the browser', 'go online', 'open the browser and find cats'].map((t) => quick(t, { ringing: false, browser: false }))).toEqual([{ do: 'web' }, { do: 'web' }, null]);
});

it('tells the time in words', () => {
  const say = (t: string) => Object.values(timeInWords(new Date(`2026-12-23T${t}`))).join(' ');
  expect([say('14:37'), say('14:58'), say('09:15'), say('23:59'), say('12:01'), say('00:31')])
    .toEqual(['twenty-five to three', 'it’s three o’clock', 'a quarter past nine', 'it’s midnight', 'it’s midday', 'half past twelve']);
});

describe('the agent function', () => {
  let handle: (req: Request) => Promise<Response>;
  const bodies: any[] = [];
  beforeAll(async () => {
    vi.stubGlobal('Deno', { env: { get: () => 'secret' }, serve: () => {} });
    vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
      if (url.includes('/auth/')) return new Response('{}');
      bodies.push(JSON.parse(init.body as string));
      return Response.json({ choices: [{ message: { content: 'Yes.' } }] });
    });
    const path = '../supabase/functions/agent/index.ts';
    ({ handle } = await import(/* @vite-ignore */ path));
  });
  const post = (body: object) => handle(new Request('https://f.test', { method: 'POST', body: JSON.stringify(body), headers: { authorization: 'a', apikey: 'k' } }));
  it('searches the web and looks at pictures', async () => {
    expect((await post({ search: 'Who won the league?' })).status).toBe(200);
    expect(bodies.at(-1)).toMatchObject({ model: 'openai/gpt-oss-20b', tools: [{ type: 'browser_search' }] });
    expect((await post({ look: `data:image/jpeg;base64,${'A'.repeat(100_000)}`, question: 'What is this?' })).status).toBe(200);
    expect(bodies.at(-1).messages[1].content[1].type).toBe('image_url');
  });
  it('turns down pictures from the web, and long text that isn’t a picture', async () => {
    const sent = bodies.length;
    expect((await post({ look: 'https://example.com/a.jpg', question: 'What is this?' })).status).toBe(400);
    expect((await post({ search: 'x'.repeat(600) })).status).toBe(400);
    expect((await post({ messages: ['x'.repeat(70_000)], tools: [] })).status).toBe(413);
    expect(bodies.length).toBe(sent);
  });
});

describe('the square of letters', () => {
  const read = (h: number, m: number) => {
    const all = LETTERS.join('');
    let out = '';
    [...litLetters(h, m)].forEach((at, i, lit) => { out += (i && lit[i - 1] !== at - 1 ? ' ' : '') + all[at]; });
    return out;
  };
  it('has rows of the same length', () => expect(new Set(LETTERS.map((l) => l.length))).toEqual(new Set([11])));
  it.each([
    [0, 0, 'IT IS OCLOCK TWELVE'], [14, 37, 'IT IS TWENTYFIVE TO THREE'], [9, 15, 'IT IS A QUARTER PAST NINE'], [23, 58, 'IT IS FIVE TO TWELVE'], [6, 30, 'IT IS HALF PAST SIX'], [12, 10, 'IT IS TEN PAST TWELVE'],
  ])('spells %i:%i', (h, m, words) => expect(read(h, m)).toBe(words));
  it('knows every hour', () => {
    const names = ['TWELVE', 'ONE', 'TWO', 'THREE', 'FOUR', 'FIVE', 'SIX', 'SEVEN', 'EIGHT', 'NINE', 'TEN', 'ELEVEN'];
    names.forEach((n, h) => expect(read(h, 20)).toBe(`IT IS TWENTY PAST ${n}`));
  });
});
