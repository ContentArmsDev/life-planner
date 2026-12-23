import { useState, type FormEvent } from 'react';
import type { Agent } from '../lib/useAgent';
import { PixelIcon } from './PixelIcon';

/** The parts of a conversation that the Clawd page and the quick panel share. */
export function Approval({ agent }: { agent: Agent }) {
  const { approval } = agent;
  if (!approval) return null;
  return (
    <div className="approval" role="alertdialog" aria-label="Clawd needs your OK">
      <p>Clawd wants to:</p>
      <ul>{approval.labels.map((l, i) => <li key={i}>{l}</li>)}</ul>
      <div className="actions">
        <button type="button" className="primary" autoFocus onClick={() => approval.answer(true)}>Allow</button>
        <button type="button" onClick={() => approval.answer(false)}>Don’t allow</button>
      </div>
    </div>
  );
}

export function Changes({ agent }: { agent: Agent }) {
  if (!agent.changes.length) return null;
  return (
    <ul className="changes" aria-label="Changes to your plan">
      {agent.changes.map((c) => (
        <li key={c.key} className={c.status === 'undone' ? 'undone' : ''}>
          <PixelIcon name="projects" size={18} />
          <span>{c.label}</span>
          {c.status === 'undone' ? <small>Undone</small>
            : <button type="button" className="quiet" disabled={agent.state !== 'ready' || c.status === 'undoing'} aria-label={`Undo: ${c.label}`} onClick={() => void agent.undo(c)}>Undo</button>}
        </li>
      ))}
    </ul>
  );
}

export function Say({ agent, autoFocus = false }: { agent: Agent; autoFocus?: boolean }) {
  const [text, setText] = useState('');
  const idle = agent.state === 'ready';
  const send = (e: FormEvent) => {
    e.preventDefault();
    if (!text.trim() || !idle) return;
    void agent.send(text.trim().slice(0, 2000));
    setText('');
  };
  return (
    <form className="say" onSubmit={send}>
      <input aria-label="Message to Clawd" placeholder="Type a message" autoFocus={autoFocus} value={text} maxLength={2000} disabled={!agent.ready} onChange={(e) => setText(e.target.value)} />
      {text.trim() ? <button type="submit" className="primary" disabled={!agent.ready || !idle}>Send</button>
        : agent.state === 'listening' ? <button type="button" className="danger listening" onClick={agent.stopListening}>Done</button>
        : agent.speaking ? <button type="button" onClick={agent.interrupt}>{agent.chatting ? 'My turn' : 'Stop speaking'}</button>
        : <button type="button" className="primary" disabled={!agent.ready || !idle} onClick={() => void agent.talk()}><PixelIcon name="talk" size={18} />Talk</button>}
      {agent.chatting && !text.trim() && <button type="button" onClick={agent.endChat}>End chat</button>}
    </form>
  );
}

export const SAYING = {
  ready: '', listening: 'I’m listening. Pause when you’re done.', 'writing-down': 'Writing down what you said', thinking: 'Thinking', asking: 'Is this OK?',
};
