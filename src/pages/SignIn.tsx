import { useState, type FormEvent } from 'react';
import type { SupabaseClient } from '@supabase/supabase-js';
import { Clawd } from '../ui/Clawd';
import { Field } from '../ui/Dialog';

export function SignIn({ db }: { db: SupabaseClient }) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);

  const signIn = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    const { error } = await db.auth.signInWithPassword({ email, password });
    setBusy(false);
    if (error) setMessage(error.code === 'invalid_credentials' ? 'That email and password don’t match.' : `Sign-in failed: ${error.message}`);
  };

  const sendLink = async () => {
    if (!email) return setMessage('Type your email address first.');
    setBusy(true);
    const { error } = await db.auth.signInWithOtp({
      email, options: { shouldCreateUser: false, emailRedirectTo: location.origin + location.pathname },
    });
    setBusy(false);
    setMessage(error ? `The link was not sent: ${error.message}` : 'Check your email and open the link in this browser.');
  };

  return (
    <main>
      <header className="sky-head"><h1>Life Planner</h1></header>
      <div className="stage"><Clawd mood="login" scale={2} play /></div>
      <section className="layer depth-0">
      <form className="layer-in sign-in" onSubmit={signIn}>
        <Field label="Email"><input type="email" required autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} /></Field>
        <Field label="Password"><input type="password" required autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} /></Field>
        {message && <p role="status">{message}</p>}
        <div className="actions">
          <button type="submit" className="primary" disabled={busy}>Sign in</button>
          <button type="button" disabled={busy} onClick={() => void sendLink()}>Email me a link instead</button>
        </div>
      </form>
      </section>
    </main>
  );
}
