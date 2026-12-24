import { addDays, DAY_NAMES, weekday } from './schedule';

/** Keeps what Clawd says in step with what was really done. */

const DID = 'added|moved|put|scheduled|rescheduled|booked|set|planned|created|changed|updated|deleted|removed|cancell?ed|marked|ticked|swapped|switched|blocked|saved|cleared|arranged|rearranged|reorganised|reorganized|slotted|shifted|noted|reserved|remembered|made|pencilled|penciled|logged|fitted|squeezed|colou?red|turned';
const DO = 'add|move|put|schedule|reschedule|book|set|plan|create|change|update|delete|remove|cancel|mark|tick|swap|switch|block|save|clear|arrange|rearrange|reorganise|reorganize|slot|shift|note|reserve|remember|pencil|log|fit|squeeze|colou?r|turn|make (?:it|that|them|your|all)';
const DONE = new RegExp(`\\bI(?:['’]ve| have)?(?: just| now| already| also| gone ahead and)* (?:${DID})\\b|\\b(?:is|are|has been|have been) now (?:${DID})\\b|\\b(?:has|have) been (?:${DID})\\b|^(?:Done|All done|All set|Sorted|Added|Moved|Scheduled|Booked|Updated|Deleted|Cancelled|Removed)\\b`, 'i');
const WILL = new RegExp(`\\bI(?:['’]ll| will|['’]m going to| am going to)(?: just| now| also| go ahead and)* (?:${DO})\\b|\\bI(?:['’]m| am)(?: just| now)* (?:adding|moving|scheduling|booking|planning|updating|deleting|cancelling|removing|swapping)\\b|\\blet me (?:${DO})\\b`, 'i');
/** "Tell me when and I'll add it" is an offer, not a promise. */
const OFFER = /\b(?:if|once|when|tell me|let me know|say so|want me|would you|shall|should)\b|\?\s*$/i;

const sentences = (text: string) => text.split(/(?<=[.!?…]["”’)]?)\s+(?=\S)/).filter(Boolean);
const claims = (s: string) => DONE.test(s);
const promises = (s: string) => WILL.test(s) && !OFFER.test(s);

/** Whether a reply says that something was done or is being done. Only for replies where nothing was. */
export const pretends = (reply: string, kind: 'any' | 'promise' = 'any') =>
  sentences(reply).some((s) => promises(s) || (kind === 'any' && claims(s)));

/** Leaves out sentences about changes, because the app has already said what was changed. */
export const honest = (say: string) => sentences(say.trim()).filter((s) => !claims(s) && !promises(s)).join(' ');

const PAST: Record<string, string> = {
  Add: 'added', Update: 'updated', Move: 'moved', Plan: 'planned', Mark: 'marked', Finish: 'finished', Skip: 'skipped', Delete: 'deleted', Change: 'changed', Colour: 'coloured',
};
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

/** "Thu 24 Dec" the way you would say it, such as "tomorrow" or "Thursday". */
function sayDays(text: string, today: string): string {
  const near = new Map(Array.from({ length: 7 }, (_, i) => addDays(today, i)).map((d, i) => [`${Number(d.slice(8))} ${MONTHS[Number(d.slice(5, 7)) - 1]}`, i === 0 ? 'today' : i === 1 ? 'tomorrow' : DAY_NAMES[weekday(d)]!]));
  // Names of things are in quotes, and stay as they are.
  return text.split(/(“[^”]*”)/).map((part) => (part.startsWith('“') ? part : part
    .replace(/\b(Sun|Mon|Tue|Wed|Thu|Fri|Sat),? (\d{1,2}) (Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sept?|Oct|Nov|Dec)\b/g, (_, day: string, n: string, month: string) => {
      const date = `${n} ${MONTHS.find((m) => m.startsWith(month.slice(0, 3)))}`;
      return near.get(date) ?? `${DAY_NAMES.find((d) => d.startsWith(day))} ${date}`;
    })
    .replace(/\b(Sun|Mon|Tue|Wed|Thu|Fri|Sat)\b/g, (d) => DAY_NAMES.find((x) => x.startsWith(d))!))).join('');
}

/** Says what was done, from the changes that were saved. What Clawd remembers goes without saying. */
export function tellAll(labels: string[], today: string): string {
  const news = labels.filter((l) => !/^(?:Remember|Update what I remember) /.test(l));
  const shown = news.length > 4 ? news.slice(0, 3) : news;
  const told = shown.map((label) => {
    const [verb = '', ...rest] = label.split(' ');
    const text = PAST[verb] ? `${PAST[verb]} ${rest.join(' ')}` : `changed your ${label[0]!.toLowerCase()}${label.slice(1)}`;
    return `I’ve ${sayDays(text, today).replace(/^(added|updated|deleted|finished) (task|project|event|weekly activity|fact) /, (_, v: string, k: string) => `${v} ${v === 'added' || k === 'event' || k === 'task' ? '' : `the ${k} `}`)}.`;
  });
  if (news.length > shown.length) told.push(`That’s ${news.length} changes in all.`);
  return told.join(' ');
}

/** What was really changed in this conversation, so that Clawd can refer to it. */
let log: { at: number; label: string }[] = [];
export const QUIET = 10 * 60_000;
export const note = (label: string) => { log.push({ at: Date.now(), label }); };
export const forget = (label: string) => { const i = log.map((x) => x.label).lastIndexOf(label); if (i >= 0) log.splice(i, 1); };
export const recentChanges = (now = Date.now()) => {
  log = log.filter((x) => now - x.at < QUIET * 3).slice(-8);
  return log.map((x) => x.label);
};
export const clearChanges = () => { log = []; };

/** Whether the conversation ended long enough ago to be wiped. */
export function isOver(messages: { created_at: string }[], now = Date.now()): boolean {
  const last = Math.max(...messages.map((m) => Date.parse(m.created_at)));
  return messages.length > 0 && now - last >= QUIET;
}
