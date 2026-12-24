import { useEffect, useRef, useState } from 'react';
import type { SupabaseClient } from '@supabase/supabase-js';
import { runAgent, type Change } from './agent';
import { clearChanges, isOver } from './honest';
import { AgentError, askGroq, transcribe } from './groq';
import { allowSound, useVoice } from './natural';
import { usePlanner } from './planner';
import type { Message } from './types';
import { listen, speak, stopSpeaking } from './voice';

export type AgentState = 'ready' | 'listening' | 'writing-down' | 'thinking' | 'asking';

export interface ShownChange extends Change {
  key: string;
  status: 'made' | 'undoing' | 'undone';
}

const inOrder = (messages: Message[]) => [...messages].sort((a, b) => a.created_at.localeCompare(b.created_at));

/** The conversation. It lives above the pages, so it carries on when you look at another one. */
export function useAgent(db: SupabaseClient | null) {
  const planner = usePlanner();
  const latest = useRef(planner);
  useEffect(() => { latest.current = planner; });

  const [state, setState] = useState<AgentState>('ready');
  const [error, setError] = useState('');
  const [changes, setChanges] = useState<ShownChange[]>([]);
  const [approval, setApproval] = useState<{ labels: string[]; answer(yes: boolean): void } | null>(null);
  const [speaking, setSpeaking] = useState(false);
  /** On while you talk out loud: Clawd listens again after each reply. */
  const [chatting, setChatting] = useState(false);
  const inChat = useRef(false);
  const { chosen } = useVoice();
  const voice = useRef(chosen);
  useEffect(() => { voice.current = chosen; });
  const [aloud, setAloud] = useState(() => localStorage.getItem('life-planner-aloud') === 'yes');
  /** How loud you are while Clawd listens. A ref, because the meadow reads it on every frame. */
  const level = useRef(0);
  const recording = useRef<AbortController | null>(null);
  const busy = useRef(false);

  useEffect(() => { localStorage.setItem('life-planner-aloud', aloud ? 'yes' : 'no'); }, [aloud]);
  useEffect(() => () => { recording.current?.abort(); stopSpeaking(); }, []);

  const messages = inOrder(planner.data.messages);
  // When a quiet conversation is wiped, what it changed goes from the screen too.
  const empty = !messages.length;
  useEffect(() => { if (empty && !busy.current) setChanges([]); }, [empty]);

  const add = (role: Message['role'], text: string) =>
    latest.current.save('messages', { id: crypto.randomUUID(), role, text, created_at: new Date().toISOString() });

  const respond = async (text: string, spoken: boolean) => {
    setState('thinking');
    setChanges([]);
    // From the newest render, because a spoken chat goes on from an older one.
    const before = latest.current.data.messages;
    const history = isOver(before) ? [] : inOrder(before);
    if (!history.length) { clearChanges(); void latest.current.forgetChat(); }
    // The plan as it is now, in case it was changed on another screen.
    const { data, profile, today, minutes } = await latest.current.latest();
    latest.current = { ...latest.current, data, profile };
    void add('user', text);
    const { save, remove } = latest.current;
    const reply = await runAgent({
      plan: { profile: () => latest.current.profile, today, minutes, data, save, remove }, history, text,
      ask: (m, tools) => askGroq(db!, m, tools),
      approve: (labels) => new Promise<boolean>((resolve) => {
        setState('asking');
        setApproval({ labels, answer: (yes) => { setApproval(null); setState('thinking'); resolve(yes); } });
      }),
      onChange: (change) => setChanges((all) => [...all, { ...change, key: crypto.randomUUID(), status: 'made' }]),
    });
    void add('assistant', reply);
    if (!spoken && !aloud) return;
    setSpeaking(true);
    speak(reply, voice.current, () => {
      setSpeaking(false);
      if (inChat.current) void hear(true);
    });
  };

  const chat = (on: boolean) => { inChat.current = on; setChatting(on); };

  /** Listens for one message and answers it. `again` means Clawd has just spoken, so silence simply ends the chat. */
  const hear = (again: boolean) => once(async () => {
    recording.current = new AbortController();
    setState('listening');
    const audio = await listen(recording.current.signal, (l) => { level.current = l; });
    // The chat was ended while listening.
    if (!inChat.current) return;
    if (!audio && again) return chat(false);
    if (!audio) throw new AgentError('I didn’t hear anything. Try again a little closer to the microphone.');
    setState('writing-down');
    const text = await transcribe(db!, audio);
    if (!text) throw new AgentError('I couldn’t make out any words. Try again.');
    await respond(text, true);
  });

  /** Only one message at a time, however it was sent. */
  const once = async (work: () => Promise<void>) => {
    if (busy.current) return;
    busy.current = true;
    setError('');
    stopSpeaking();
    setSpeaking(false);
    allowSound();
    try {
      await work();
    } catch (e) {
      chat(false);
      const blocked = e instanceof DOMException && e.name === 'NotAllowedError';
      const missing = e instanceof DOMException && e.name === 'NotFoundError';
      setError(e instanceof AgentError ? e.message
        : blocked ? 'The microphone is blocked. Allow it for this site in your browser, then try again.'
        : missing ? 'No microphone was found. You can type instead.'
        : 'Something went wrong. Try again.');
      if (!(e instanceof AgentError) && !blocked && !missing) console.error(e);
    } finally {
      busy.current = false;
      setState('ready');
    }
  };

  const undo = async (change: ShownChange) => {
    const mark = (status: ShownChange['status']) => setChanges((all) => all.map((c) => (c.key === change.key ? { ...c, status } : c)));
    mark('undoing');
    mark((await change.undo()) ? 'undone' : 'made');
  };

  return {
    ready: db !== null, level, state, error, messages, changes, approval, speaking, aloud, setAloud, undo,
    chatting,
    send: (text: string) => once(() => { chat(false); return respond(text, false); }),
    talk: () => { chat(true); return hear(false); },
    /** Sends what was said so far. */
    stopListening: () => recording.current?.abort(),
    /** Cuts the reply short and lets you speak. */
    interrupt: () => { stopSpeaking(); setSpeaking(false); if (inChat.current) void hear(true); },
    endChat: () => { chat(false); stopSpeaking(); setSpeaking(false); recording.current?.abort(); },
    clear: async () => {
      setChanges([]);
      clearChanges();
      await latest.current.forgetChat();
    },
  };
}

export type Agent = ReturnType<typeof useAgent>;
