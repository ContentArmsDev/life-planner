/** Everyday commands that don't need the agent. They are quicker this way, and don't use up Groq's daily limit. */
export type Quick =
  | { do: 'web' | 'stop' | 'home' | 'time' | 'date' | 'timersLeft' | 'cancelTimers' | 'music' | 'settings' | 'hello' }
  | { do: 'volume'; to?: number; by?: number }
  | { do: 'timer'; seconds: number; label: string }
  | { do: 'alarm'; time: string }
  | { do: 'night'; on: boolean }
  | { do: 'brightness'; to?: number; by?: number }
  | { do: 'play'; action: 'pause' | 'resume' | 'next' | 'previous' }
  | { do: 'browser'; action: 'back' | 'up' | 'down' | 'close' | 'play' | 'pause' | 'fullscreen' };

const ONES = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen'];
const TENS = ['twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety'];

/** Turns number words into digits: "twenty five" is "25". */
export function digits(text: string): string {
  return text
    .replace(new RegExp(`\\b(${TENS.join('|')})(?:[ -](${ONES.slice(1, 10).join('|')}))?\\b`, 'g'), (_, t: string, o?: string) => String((TENS.indexOf(t) + 2) * 10 + (o ? ONES.indexOf(o) : 0)))
    .replace(new RegExp(`\\b(${ONES.join('|')})\\b`, 'g'), (w) => String(ONES.indexOf(w)));
}

const UNIT = { h: 3600, m: 60, s: 1 } as const;

/** Reads "1 hour and 30 minutes", "half an hour" or "2 and a half minutes" as seconds. Null if any of it isn't a length. */
export function seconds(text: string): number | null {
  let left = ` ${text} `
    .replace(/\b(?:a |an )?quarter of an hour\b/g, '15 minutes')
    .replace(/\b(\d+) and a half (hour|minute)s?\b/g, (_, n: string, u: string) => `${Number(n) + 0.5} ${u}s`)
    .replace(/\b(\d+|an?) (hour|minute)s? and a half\b/g, (_, n: string, u: string) => `${(Number(n) || 1) + 0.5} ${u}s`)
    .replace(/\bhalf an hour\b/g, '30 minutes').replace(/\bhalf a minute\b/g, '30 seconds')
    .replace(/\ban? (hour|minute)\b/g, '1 $1');
  let total = 0;
  left = left.replace(/(\d+(?:\.\d+)?)[ -]?(hour|hr|minute|min|second|sec)s?\b/g, (_, n: string, u: string) => {
    total += Number(n) * UNIT[u[0] as keyof typeof UNIT];
    return '';
  });
  return total > 0 && total <= 86_400 && !left.replace(/\band\b/g, '').trim() ? Math.round(total) : null;
}

export function clean(text: string): string {
  return digits(text.toLowerCase().replace(/[’']/g, '').replace(/\b([ap])\.m\b\.?/g, '$1m').replace(/(\d)[.:](\d\d)\b/g, '$1:$2').replace(/(\d)-(?=[a-z])/g, '$1 ').replace(/[^\w:. %-]|\.(?!\d)/g, ' '))
    .replace(/\s+/g, ' ').trim()
    .replace(/^(?:(?:hey|hi|okay|ok) (?:clawd|claude|cloud|clawed|claud)|clawd|claude) ?/, '')
    .replace(/^(?:can|could|would|will) you (?:please )?|^please /, '').replace(/ (?:please|thanks|thank you)$/, '')
    .trim();
}

export function quick(said: string, now: { ringing: boolean; browser: boolean }): Quick | null {
  const t = clean(said);
  const is = (r: RegExp) => new RegExp(`^(?:${r.source})$`).test(t);

  if (is(/stop|stop it|be quiet|quiet|shush|shut up|cancel|never ?mind|enough|thats all|thats it|no thanks|stop talking|turn it off|stop the alarm|stop the timer/) && (now.ringing || !/alarm|timer/.test(t))) return { do: 'stop' };

  // A plain hello needs no thinking. "Hey Clawd" on its own is only the wake words.
  if (/^(?:(?:hey|ok|okay) \w+ )?(?:hi|hello|hiya|hey)(?: there| again| clawd| claude| cloud| clawed)*$/.test(said.toLowerCase().replace(/[^a-z ]+/g, ' ').replace(/\s+/g, ' ').trim()) && !/^hey (?:clawd|claude|cloud|clawed)$/.test(said.toLowerCase().replace(/[^a-z ]+/g, '').trim())) return { do: 'hello' };

  if (now.browser) {
    if (is(/(?:scroll |go |page )?down(?: a bit)?|scroll|more|next page/)) return { do: 'browser', action: 'down' };
    if (is(/(?:scroll |go |page )?up(?: a bit)?/)) return { do: 'browser', action: 'up' };
    if (is(/(?:go )?back(?: a page)?/)) return { do: 'browser', action: 'back' };
    if (is(/(?:make it |go |play it )?full ?screen|make it bigger/)) return { do: 'browser', action: 'fullscreen' };
    if (is(/pause(?: it| the video| video| that)?/)) return { do: 'browser', action: 'pause' };
    if (is(/play|resume|(?:play|resume) (?:it|the video|video)|carry on|continue|unpause/)) return { do: 'browser', action: 'play' };
    if (is(/(?:close|exit|leave|shut)(?: it| that| this| the browser| browser| the page| the video| the website)?/)) return { do: 'browser', action: 'close' };
  }

  if (is(/(?:go )?home|go back|(?:show |go to |go back to )?(?:me )?the clock|close(?: that| it| this)?|clear the screen/)) return { do: 'home' };
  if (is(/(?:open |show |go to )?(?:me )?(?:the |your )?settings/)) return { do: 'settings' };
  if (is(/(?:open |show |go to |start )?(?:me )?(?:the |a |your )?(?:web ?)?(?:browser|internet)|go online/)) return { do: 'web' };

  const level = t.match(/^(?:set |turn |change |put )?(?:the |your )?volume (?:up |down )?(?:to |at |on )?(\d{1,3}) ?(%|percent|out of 10)?$/);
  if (level) {
    const n = Number(level[1]);
    // "Volume 5" means 5 out of 10, as on other speakers.
    return n > 100 ? null : { do: 'volume', to: n <= 10 && !/%|percent/.test(level[2] ?? '') ? n * 10 : n };
  }
  if (is(/(?:turn |put )?(?:the |your )?(?:volume|sound|music|it) up(?: a bit| a little)?|turn up (?:the |your )?(?:volume|sound|music)|(?:a bit |a little )?louder|speak up/)) return { do: 'volume', by: 10 };
  if (is(/(?:turn |put )?(?:the |your )?(?:volume|sound|music|it) down(?: a bit| a little)?|turn down (?:the |your )?(?:volume|sound|music)|(?:a bit |a little )?quieter/)) return { do: 'volume', by: -10 };
  if (is(/mute|(?:mute|turn off) the (?:sound|volume)/)) return { do: 'volume', to: 0 };

  if (is(/(?:turn on |switch on |start |go (?:in)?to )?night ?(?:mode|time)(?: on)?|turn night ?mode on/)) return { do: 'night', on: true };
  if (is(/(?:turn off |switch off |stop |leave |exit )night ?mode|(?:turn )?night ?mode off/)) return { do: 'night', on: false };
  const light = t.match(/^(?:set |turn |change |put )?(?:the |your )?(?:screen )?brightness (?:up |down )?(?:to |at )?(\d{1,3}) ?(?:%|percent)?$/);
  if (light && Number(light[1]) <= 100) return { do: 'brightness', to: Number(light[1]) };
  if (is(/(?:turn |put )?(?:the |your )?(?:screen |brightness )up|brighter|(?:make )?(?:the |your )?screen brighter/)) return { do: 'brightness', by: 20 };
  if (is(/(?:turn |put )?(?:the |your )?(?:screen |brightness )down|dimmer|(?:make |dim )(?:the |your )?screen(?: dimmer)?/)) return { do: 'brightness', by: -20 };

  if (is(/(?:pause|stop)(?: the| this)?(?: music| song| spotify)|pause/)) return { do: 'play', action: 'pause' };
  if (is(/(?:resume|continue|unpause)(?: the)?(?: music| song| spotify)?|play|carry on playing/)) return { do: 'play', action: 'resume' };
  if (is(/(?:skip|next)(?: this| the| to the)?(?: next)?(?: song| track| one)?/)) return { do: 'play', action: 'next' };
  if (is(/(?:previous|last|play the (?:previous|last))(?: song| track)|go back a (?:song|track)/)) return { do: 'play', action: 'previous' };
  if (is(/whats (?:this song|playing|this)|what song is (?:this|playing)|who (?:is this|sings this)/)) return { do: 'music' };

  if (is(/what time is it|whats the time|(?:tell me )?the time/)) return { do: 'time' };
  if (is(/what(?:s| is) (?:the date|todays date|the date today)|what day is it(?: today)?/)) return { do: 'date' };

  if (is(/how (?:long|much time) (?:is )?(?:left|do i have left|have i got left)(?: on (?:my|the) timers?)?|(?:show |check )(?:me )?(?:my|the) timers?|hows (?:my|the) timer(?: doing)?/)) return { do: 'timersLeft' };
  if (is(/(?:cancel|stop|delete|clear|turn off) (?:my |the |all |all my |all the )?timers?/)) return { do: 'cancelTimers' };
  const timer = t.match(/^(?:(?:set|start|create|make|give me|add) )?(?:me )?(?:an? |another )?(?:(?<label>[a-z]+(?: [a-z]+)?) )?timer (?:for |of )?(?<length>.+)$/)
    ?? t.match(/^(?:(?:set|start|create|make|give me|add) )?(?:me )?(?:an? |another )?(?<length>\d.*?|half an hour|quarter of an hour) (?:(?<label>(?!and|hour|minute|second)[a-z]+) )?timer$/);
  if (timer) {
    const named = timer.groups!.length!.match(/^(.+?) (?:called|named|for (?:the |my )?)\s*([a-z ]+)$/);
    const length = seconds(named?.[1] ?? timer.groups!.length!);
    if (length) return { do: 'timer', seconds: length, label: (named?.[2] ?? timer.groups!.label ?? '').trim() };
  }

  const alarm = t.match(/^(?:set (?:an |my |the )?alarm|wake me(?: up)?) (?:for|at) (\d{1,2})(?::(\d\d))? ?(am|pm|in the morning|in the evening|at night|oclock)?$/);
  if (alarm) {
    const late = /^p|evening|night/.test(alarm[3] ?? '');
    const early = /^a|morning/.test(alarm[3] ?? '');
    let h = Number(alarm[1]);
    if (h > 23 || Number(alarm[2] ?? 0) > 59) return null;
    // Without am or pm, an alarm is for the morning, but anything unusual is better asked about.
    if (!late && !early && (h < 5 || h === 12)) return null;
    if (late && h < 12) h += 12;
    if (early && h === 12) h = 0;
    return { do: 'alarm', time: `${String(h).padStart(2, '0')}:${alarm[2] ?? '00'}` };
  }
  return null;
}

/** Leaves out requests that failed because of Spotify. The agent would otherwise go on trying them, or repeat an old problem. */
export function withoutSpotifyTrouble<M extends { role: string; text: string }>(history: M[]): M[] {
  const trouble = (m?: M) => m?.role === 'assistant' && /nothing is ready to play on|spotify (?:isn.t linked|didn.t start|needs linking|app isn.t|couldn.t)/i.test(m.text);
  return history.filter((m, i) => !trouble(m) && !(m.role === 'user' && trouble(history[i + 1])));
}

/** Yes, no, or null when it is something else. */
export function yesOrNo(said: string): boolean | null {
  const t = clean(said);
  if (/^(?:no|nope|nah|dont|do not|cancel|stop|leave it|not now)\b/.test(t)) return false;
  if (/^(?:yes|yeah|yep|yup|sure|ok|okay|do it|go ahead|go on|of course|absolutely|thats (?:right|fine))\b/.test(t)) return true;
  return null;
}
