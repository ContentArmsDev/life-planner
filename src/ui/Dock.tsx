import { useEffect, useState } from 'react';
import type { Agent } from '../lib/useAgent';
import { moodOf } from '../pages/Talk';
import { Clawd } from './Clawd';
import { Approval, Changes, Say, SAYING } from './Conversation';
import { PixelIcon } from './PixelIcon';

const NAV = [['today', 'Today'], ['projects', 'Projects'], ['timetable', 'Week'], ['clawd', 'Clawd'], ['about', 'You']] as const;

/** Always at hand: the way around, and a quick word with Clawd from any page. */
export function Dock({ page, agent }: { page: string; agent: Agent }) {
  const [open, setOpen] = useState(false);
  const here = page === 'email' ? 'about' : page;
  const asked = agent.approval !== null;
  useEffect(() => { if (asked && page !== 'clawd') setOpen(true); }, [asked, page]);
  useEffect(() => { if (page === 'clawd') setOpen(false); }, [page]);
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
      const typing = (e.target as Element).closest?.('input, textarea, select, dialog');
      if (e.key === '/' && !typing && page !== 'clawd') { e.preventDefault(); setOpen(true); }
    };
    addEventListener('keydown', key);
    return () => removeEventListener('keydown', key);
  }, [page]);

  const last = agent.messages.at(-1);
  return (
    <div className="dock">
      {open && (
        <section className="panel" aria-label="A quick word with Clawd">
          <div className="panel-head">
            <Clawd mood={moodOf(agent)} alone />
            <p role="status">{agent.state !== 'ready' ? SAYING[agent.state] : last?.role === 'assistant' ? last.text : 'What should I add, move or look up?'}</p>
            <button type="button" className="quiet" onClick={() => setOpen(false)}>Close</button>
          </div>
          <Approval agent={agent} />
          <Changes agent={agent} />
          {agent.error && <p className="problem" role="alert">{agent.error}</p>}
          {agent.ready ? <Say agent={agent} autoFocus /> : <p>Clawd needs Supabase and a Groq key first. The README has the steps.</p>}
        </section>
      )}
      <nav aria-label="Main">
        {NAV.map(([key, label]) => (
          <a key={key} href={`#/${key}`} aria-current={here === key ? 'page' : undefined}><PixelIcon name={key} />{label}</a>
        ))}
        {page !== 'clawd' && <button type="button" className="ask" aria-expanded={open} onClick={() => setOpen(!open)}><span className="peek"><Clawd mood="idle-look" alone scale={0.75} /></span>Tell Clawd</button>}
      </nav>
    </div>
  );
}
