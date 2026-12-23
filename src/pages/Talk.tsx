import { useEffect, useRef, useState } from 'react';
import { useClawdMood } from '../lib/clawd';
import { useVoice } from '../lib/natural';
import type { Agent } from '../lib/useAgent';
import { Clawd, type Mood } from '../ui/Clawd';
import { Approval, Changes, Say, SAYING } from '../ui/Conversation';
import { useWorld } from '../ui/World';

const EXAMPLES = ['Get to know me a bit', 'I’m off work next week', 'How does my week look to you?', 'Find an hour for the gym this week'];

export function moodOf(agent: Agent): Mood {
  const { state, error, ready, changes, messages } = agent;
  return error || !ready ? 'offline'
    : state === 'listening' || state === 'writing-down' ? 'voice-input'
    : state === 'thinking' ? 'thinking'
    : state === 'asking' ? 'ask'
    : changes.some((c) => c.status === 'made') ? 'done'
    : messages.length ? 'idle' : 'hello';
}

export function Talk({ agent }: { agent: Agent }) {
  const view = useWorld();
  const voice = useVoice();
  const [clearing, setClearing] = useState(false);
  const end = useRef<HTMLDivElement>(null);
  const { state, messages, changes, approval, error } = agent;
  const idle = state === 'ready';
  const usual = useClawdMood();
  const mood = moodOf(agent) === 'idle' ? usual : moodOf(agent);
  // With nothing beside it, Clawd stands in the middle. Its bed, kite and snowman take up more room.
  const place = ['my-bed', 'my-kite', 'my-snow'].includes(mood) ? 'wide' : mood.startsWith('idle') || mood.startsWith('my-') ? 'alone' : '';

  // Clawd sits beside the newest reply, or beside the dots while working on the next one.
  const busy = state === 'thinking' || state === 'writing-down';
  const reply = busy ? undefined : messages.findLast((m) => m.role === 'assistant');

  // While you talk, the grass moves with your voice.
  useEffect(() => {
    if (state !== 'listening') return;
    const timer = setInterval(() => { view.current.voice += (agent.level.current - view.current.voice) * 0.5; }, 40);
    return () => { clearInterval(timer); view.current.voice = 0; };
  }, [state, view, agent.level]);

  const arrived = useRef(false);
  useEffect(() => {
    // Opening the page starts at the top, where Clawd is. New messages are followed.
    if (arrived.current) end.current?.scrollIntoView({ block: 'center' });
    arrived.current = true;
  }, [messages.length, busy, changes.length, approval, error]);

  return (
    <>
      <header className="sky-head">
        <div>
          <h1>Clawd</h1>
          <p className="saying" role="status">{agent.speaking && idle ? 'Speaking' : SAYING[state]}</p>
        </div>
      </header>
      <div className={`stage ${place}`}><Clawd mood={mood} scale={2} play /></div>
      <section className="layer depth-0 talk">
        <div className="layer-in stack">
          {!agent.ready && <p className="empty">Clawd starts talking once Supabase and your Groq key are connected. The README in your Life Planner folder has the steps.</p>}
          <div className="chat" role="log" aria-label="Conversation">
            {agent.ready && !messages.length && idle && (
              <div className="examples">
                <p>Tell me how your day is going, what’s on your mind, or what’s changing. I’ll remember what matters and plan around it.</p>
                {EXAMPLES.map((x) => <button key={x} type="button" onClick={() => void agent.send(x)}>{x}</button>)}
              </div>
            )}
            {messages.map((m) => (
              <div key={m.id} className={`turn ${m.role}`}>
                {m === reply && <Clawd mood={agent.speaking ? 'idle-look' : 'idle'} alone scale={0.7} />}
                <p className="said"><span className="sr-only">{m.role === 'user' ? 'You: ' : 'Clawd: '}</span>{m.text}</p>
              </div>
            ))}
            {busy && (
              <div className="turn assistant" aria-hidden="true">
                <Clawd mood="idle-look" alone scale={0.7} />
                <p className="said dots"><i /><i /><i /></p>
              </div>
            )}
            <Approval agent={agent} />
            <Changes agent={agent} />
            {error && <p className="problem" role="alert">{error}</p>}
            <div ref={end} />
          </div>
          <Say agent={agent} />
          <div className="talk-options">
            <label className="check"><input type="checkbox" checked={agent.aloud} onChange={(e) => agent.setAloud(e.target.checked)} />Read every reply aloud</label>
            {voice.chosen === 'device' && <a href="#/about">Give Clawd a natural voice</a>}
            {messages.length > 0 && (clearing
              ? <span className="actions">Clear the whole conversation?
                  <button type="button" className="danger" onClick={() => { setClearing(false); void agent.clear(); }}>Clear</button>
                  <button type="button" onClick={() => setClearing(false)}>Keep it</button></span>
              : <button type="button" className="quiet" disabled={!idle} onClick={() => setClearing(true)}>Clear conversation</button>)}
          </div>
        </div>
      </section>
    </>
  );
}
