import { useState } from 'react';
import { colorOf } from '../lib/colors';
import { usePlanner } from '../lib/planner';
import { skyGradient } from '../lib/scene';
import {
  addDays, allDayOn, awakeWindow, blocksFor, DAY, DAY_NAMES, describeDate, describeDateInline, formatLength, formatMinutes, freeGaps, fromDateKey, inLanes, weekday, weekStart, type Block,
} from '../lib/schedule';
import { useSky } from '../lib/weather';
import type { OneOff, RoutineChange } from '../lib/types';
import { ChangeEditor } from '../ui/ChangeEditor';
import { EventEditor, RoutineEditor } from '../ui/editors';
import { OpenBlock } from './Today';

/** The week as seven strips of land, each running from its own night to the next. */
export function Timetable() {
  const { data, profile, today, minutes } = usePlanner();
  const [day, setDay] = useState(today);
  const [open, setOpen] = useState<Block | null>(null);
  const [event, setEvent] = useState<Partial<OneOff> | null>(null);
  const [adding, setAdding] = useState(false);
  const [change, setChange] = useState<RoutineChange | 'new' | null>(null);

  const monday = weekStart(day);
  const shown = Array.from({ length: 7 }, (_, i) => addDays(monday, i)).map((date) => {
    const blocks = blocksFor(date, { start: 0, end: DAY }, data.routines, data.events, profile.changes, data.tasks);
    return {
      date, blocks, awake: awakeWindow(profile, date), allDay: allDayOn(date, data.events),
      strips: inLanes(blocks.map((b) => ({ ...b, start: Math.max(b.start, 0), end: Math.min(b.end, DAY) }))),
    };
  });
  // Every strip covers the same hours, from the earliest thing in the week to the latest.
  const from = Math.max(0, Math.floor(Math.min(...shown.flatMap((d) => [d.awake.start - 30, ...d.strips.map((b) => b.start)])) / 60) * 60);
  const to = Math.min(DAY, Math.ceil(Math.max(...shown.flatMap((d) => [Math.min(d.awake.end + 30, DAY), ...d.strips.map((b) => b.end)])) / 60) * 60);
  const pct = (m: number) => `${((Math.min(Math.max(m, from), to) - from) / (to - from)) * 100}%`;
  const hours = Array.from({ length: Math.floor((to - from) / 180) + 1 }, (_, i) => from + i * 180).filter((h) => h < to - 60);
  const label = (d: string) => fromDateKey(d).toLocaleDateString('en-GB', { day: 'numeric', month: 'long' });
  const sunday = addDays(monday, 6);
  const spells = (profile.changes ?? []).filter((c) => c.from <= sunday && (!c.to || c.to >= monday));
  const sky = skyGradient(from, to, useSky().sky?.sun);

  return (
    <>
      <header className="sky-head">
        <div>
          <h1>Week</h1>
          <p>{label(monday)} to {label(addDays(monday, 6))}</p>
        </div>
        <div className="actions">
          <button type="button" className="primary" onClick={() => setAdding(true)}>Add weekly activity</button>
          <button type="button" onClick={() => setEvent({ date: day })}>Add one-off event</button>
          <button type="button" onClick={() => setChange('new')}>My routine is changing</button>
        </div>
      </header>
      <section className="layer depth-0">
        <div className="layer-in stack">
          <div className="actions">
            <button type="button" onClick={() => setDay(addDays(day, -7))}>Previous week</button>
            <button type="button" onClick={() => setDay(addDays(day, 7))}>Next week</button>
            {monday !== weekStart(today) && <button type="button" onClick={() => setDay(today)}>This week</button>}
          </div>
          {spells.map((c) => (
            <button key={c.id} type="button" className="spell temporary" onClick={() => setChange(c)}>
              {c.title}<small>{c.to ? `${describeDate(c.from, today)} to ${describeDateInline(c.to, today)}` : `From ${describeDateInline(c.from, today)}, no end yet`}</small>
            </button>
          ))}
          <div className="week">
            <div className="week-hours" aria-hidden="true">{hours.map((h) => <span key={h} style={{ left: pct(h) }}>{formatMinutes(h)}</span>)}</div>
            {shown.map(({ date, awake, allDay, blocks, strips }) => {
              const picked = date === day;
              const items = [
                ...blocks.map((b) => ({ at: b.start, node: <button key={b.key} type="button" className={`item ${b.kind} c-${b.color}`} onClick={() => setOpen(b)}>{b.title}<small>{formatMinutes(b.start)} to {formatMinutes(b.end)}</small></button> })),
                ...freeGaps(awake, blocks).map((g) => ({ at: g.start, node: <span key={g.start} className="item gap">{formatLength(g.end - g.start)} free<small>from {formatMinutes(g.start)}</small></span> })),
              ].sort((a, b) => a.at - b.at);
              return (
                <section key={date} className={`day ${picked ? 'picked' : ''} ${date === today ? 'today' : ''}`}>
                  <button type="button" className="day-name" aria-expanded={picked} onClick={() => setDay(date)}>
                    <b>{DAY_NAMES[weekday(date)]!.slice(0, 3)}</b> {fromDateKey(date).getDate()}
                  </button>
                  <div className={`strip ${allDay.length ? 'has-banner' : ''}`} style={{ backgroundImage: sky }} onClick={() => setDay(date)}>
                    <div className="sleep" style={{ left: 0, width: pct(awake.start) }} />
                    {awake.end < to && <div className="sleep" style={{ left: pct(awake.end), right: 0 }} />}
                    <div className="plans">
                      {strips.map((b) => (
                        <button
                          key={b.key} type="button" className={`slot ${b.kind} c-${b.color} ${b.lanes > 1 ? 'shared' : ''}`} title={`${b.title}, ${formatMinutes(b.start)} to ${formatMinutes(b.end)}`}
                          onClick={(e) => { e.stopPropagation(); setOpen(b); }}
                          style={{ left: pct(b.start), width: `calc(${pct(b.end)} - ${pct(b.start)})`, top: `${8 + (b.lane / b.lanes) * 80}%`, height: `calc(${80 / b.lanes}% - ${b.lanes > 1 ? 4 : 0}px)` }}
                        ><span>{b.title}</span></button>
                      ))}
                    </div>
                    {allDay.length > 0 && <span className="banner">{allDay.map((e) => e.title).join(', ')}</span>}
                    {date === today && minutes >= from && minutes <= to && <div className="now" style={{ left: pct(minutes) }} />}
                  </div>
                  {picked && (
                    <div className="day-items">
                      {allDay.map((e) => <button key={e.id} type="button" className={`item event c-${colorOf(e)}`} onClick={() => setEvent(e)}>{e.title}<small>All day</small></button>)}
                      {items.map((i) => i.node)}
                    </div>
                  )}
                </section>
              );
            })}
          </div>
        </div>
      </section>
      <OpenBlock block={open} onClose={() => setOpen(null)} />
      {adding && <RoutineEditor routine={{ days: [weekday(day)] }} onClose={() => setAdding(false)} />}
      {change && <ChangeEditor change={change === 'new' ? undefined : change} onClose={() => setChange(null)} />}
      {event && <EventEditor event={event} onClose={() => setEvent(null)} />}
    </>
  );
}
