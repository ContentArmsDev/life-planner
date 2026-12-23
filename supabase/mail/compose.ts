import { dayBrief, stillToDo, type PlanRows } from '../../src/lib/brief';
import { DAY_NAMES, describeDateInline, formatLength, formatMinutes, fromDateKey, plannerNow, toMinutes, weekday } from '../../src/lib/schedule';
import type { EmailSettings, Profile, Task } from '../../src/lib/types';

export interface Mail {
  kind: 'itinerary' | 'reminder';
  day: string;
  subject: string;
  text: string;
  html: string;
}

/** A date whose clock reads the time in that zone, which is what the scheduling code expects. */
export function wallClock(now: Date, timezone: string): Date {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: timezone, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric',
  }).formatToParts(now);
  const get = (type: string) => Number(parts.find((p) => p.type === type)!.value);
  return new Date(get('year'), get('month') - 1, get('day'), get('hour'), get('minute'));
}

const escape = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const things = (n: number) => `${n} ${n === 1 ? 'thing' : 'things'}`;

type Section = { heading?: string; lines: string[]; list?: boolean };

function write(greeting: string, sections: Section[]): Pick<Mail, 'text' | 'html'> {
  const shown = sections.filter((s) => s.lines.length);
  return {
    text: [greeting, ...shown.map((s) => [s.heading, ...s.lines.map((l) => (s.list ? `- ${l}` : l))].filter(Boolean).join('\n'))].join('\n\n'),
    html: `<div style="max-width:560px;font:16px/1.5 Verdana,Arial,sans-serif;color:#14324a">
<p style="font-size:20px;font-weight:bold">${escape(greeting)}</p>
${shown.map((s) => `${s.heading ? `<h2 style="margin:24px 0 4px;font-size:16px">${escape(s.heading)}</h2>` : ''}${
    s.list ? `<ul style="margin:0;padding-left:20px">${s.lines.map((l) => `<li>${escape(l)}</li>`).join('')}</ul>`
      : s.lines.map((l) => `<p style="margin:16px 0 0">${escape(l)}</p>`).join('')}`).join('\n')}
</div>`,
  };
}

/** The emails that should go out now. Each is sent once a day, and skipped if it is more than five hours late. */
export function mailDue(settings: EmailSettings, profile: Profile, rows: PlanRows, sent: { kind: string; day: string }[], now: Date): Mail[] {
  const { date: today, minutes } = plannerNow(profile, wallClock(now, settings.timezone));
  const brief = dayBrief(profile, rows, today, minutes);
  const isDue = (kind: Mail['kind'], from: number) =>
    minutes >= from && minutes < from + 300 && !sent.some((s) => s.kind === kind && s.day === today);
  const task = (t: Task) => `${t.title}${t.due_date! < today ? ` (was due ${describeDateInline(t.due_date!, today)})` : t.due_date! > today ? ' (due tomorrow)' : ''}`;
  const emails: Section = {
    heading: 'From your inbox', list: true,
    lines: brief.emails.slice(0, 5).map((e) => `${e.sender}: ${e.summary}${e.action ? ` To do: ${e.action}` : ''}`),
  };
  const name = profile.name ? `, ${profile.name}` : '';
  const out: Mail[] = [];

  if (settings.itinerary && isDue('itinerary', brief.awake.start)) {
    const day = DAY_NAMES[weekday(today)]!;
    const plans = [
      ...brief.allDay.map((e) => `All day: ${e.title}`),
      ...brief.blocks.map((b) => `${formatMinutes(b.start)} to ${formatMinutes(b.end)}: ${b.title}`),
    ];
    out.push({
      kind: 'itinerary', day: today,
      subject: `Your ${day}: ${things(plans.length)} on, ${brief.due.length} to finish`,
      ...write(`Good morning${name}. It’s ${day} ${fromDateKey(today).toLocaleDateString('en-GB', { day: 'numeric', month: 'long' })}.`, [
        { heading: 'What’s on', list: true, lines: plans.length ? plans : ['Nothing is planned'] },
        { heading: 'To get done', list: true, lines: brief.due.length ? brief.due.map(task) : ['No tasks are due'] },
        emails,
        { lines: brief.longest ? [`Your longest free stretch is ${formatLength(brief.longest)}.${brief.idea ? ` You could use it for “${brief.idea.task.title}” from ${brief.idea.project.title}.` : ''}`] : [] },
      ]),
    });
  }

  const todo = stillToDo(rows, today);
  if (settings.reminder && (todo.length || emails.lines.length) && isDue('reminder', toMinutes(settings.reminder_time))) {
    out.push({
      kind: 'reminder', day: today,
      subject: todo.length === 1 ? `Reminder: ${todo[0]!.title}` : todo.length ? `Reminder: ${todo.length} things still to do` : 'Reminder: important email to look at',
      ...write(`Hello${name}. Here’s what still needs you.`, [{ heading: 'Tasks', list: true, lines: todo.map(task) }, emails]),
    });
  }
  return out;
}
