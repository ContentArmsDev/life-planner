import { useState, type FormEvent } from 'react';
import { hashToken, newToken, readerManifest, readerScript, senderManifest, senderScript } from '../lib/gmailScripts';
import { usePlanner } from '../lib/planner';
import type { EmailSettings } from '../lib/types';
import { Field } from '../ui/Dialog';

const MAIL_URL = `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/mail`;

function ago(time: string | null | undefined): string {
  if (!time) return 'not yet';
  const minutes = Math.max(0, Math.round((Date.now() - Date.parse(time)) / 60_000));
  if (minutes < 2) return 'just now';
  if (minutes < 60) return `${minutes} minutes ago`;
  return new Date(time).toLocaleString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
}

function Copy({ label, text }: { label: string; text: string }) {
  const [state, setState] = useState<'ready' | 'copied' | 'failed'>('ready');
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setState('copied');
    } catch {
      setState('failed');
    }
  };
  return (
    <div className="copy">
      <button type="button" className="primary" onClick={() => void copy()}>{state === 'copied' ? `Copied ${label}` : `Copy ${label}`}</button>
      {state === 'failed' && <textarea readOnly rows={6} aria-label={label} value={text} onFocus={(e) => e.target.select()} />}
    </div>
  );
}

function Steps({ script, manifest, project }: { script: string; manifest: string; project: string }) {
  return (
    <ol className="steps">
      <li>Open <a href="https://script.google.com/home/projects/create" target="_blank" rel="noreferrer">a new Apps Script project</a>. Check the picture at the top right shows the right account.</li>
      <li>Click <b>Untitled project</b> and name it {project}.</li>
      <li>Replace everything in <b>Code.gs</b> with the script.<Copy label="script" text={script} /></li>
      <li>Open <b>Project Settings</b> (the cog) and tick <b>Show “appsscript.json” manifest file in editor</b>.</li>
      <li>Go back to the <b>Editor</b>, open <b>appsscript.json</b> and replace everything in it. This limits what the script may do.<Copy label="permissions" text={manifest} /></li>
      <li>Save both files. Open <b>Code.gs</b>, choose <b>setup</b> next to Run, and click <b>Run</b>.</li>
      <li>Google asks for permission, and warns that it hasn’t verified the app. That’s expected, because the app is your own script. Choose <b>Advanced</b>, then continue to {project}.</li>
    </ol>
  );
}

export function EmailSetup({ accountEmail }: { accountEmail: string | null }) {
  const { data, profile, save } = usePlanner();
  const settings = data.email_settings[0];
  const status = data.mail_status[0];
  const [address, setAddress] = useState(settings?.address ?? accountEmail ?? '');
  const [token, setToken] = useState('');
  const [replacing, setReplacing] = useState(false);
  const [problem, setProblem] = useState('');

  const head = <header className="sky-head"><div><a className="back" href="#/about">You</a><h1>Email</h1></div></header>;
  if (!accountEmail) {
    return <>{head}<section className="layer depth-0"><p className="layer-in empty">Email needs Supabase. The README in your Life Planner folder has the steps.</p></section></>;
  }

  const timezone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const change = (part: Partial<EmailSettings>) => settings && void save('email_settings', { ...settings, timezone, ...part });

  const make = async (e: FormEvent) => {
    e.preventDefault();
    const fresh = newToken();
    const saved = await save('email_settings', {
      id: profile.id, itinerary: true, reminder: true, reminder_time: '17:00', ...settings,
      address: address.trim(), timezone, token_hash: await hashToken(fresh),
    });
    setProblem(saved ? '' : 'The scripts were not made. Check that you’ve run 20261223150000_email.sql in Supabase, then try again.');
    if (!saved) return;
    setToken(fresh);
    setReplacing(false);
  };

  const fill = { url: MAIL_URL, token, address: settings?.address ?? address.trim() };
  return (
    <>
      {head}
      <section className="layer depth-0"><div className="layer-in narrow">
      {settings && (
        <section>
          <h2>What Clawd sends you</h2>
          <label className="check"><input type="checkbox" checked={settings.itinerary} onChange={(e) => change({ itinerary: e.target.checked })} />An itinerary when you wake up</label>
          <label className="check"><input type="checkbox" checked={settings.reminder} onChange={(e) => change({ reminder: e.target.checked })} />A reminder later on, if something important still needs doing</label>
          {settings.reminder && <Field label="Reminder time"><input type="time" value={settings.reminder_time.slice(0, 5)} onChange={(e) => e.target.value && change({ reminder_time: e.target.value })} /></Field>}
          <dl className="status">
            <dt>Clawd’s Gmail last checked in</dt><dd>{ago(status?.sender_seen_at)}</dd>
            <dt>Last email sent</dt><dd>{ago(status?.last_sent_at)}</dd>
            <dt>Your Gmail last checked in</dt><dd>{ago(status?.reader_seen_at)}</dd>
          </dl>
        </section>
      )}

      {(!settings || replacing) && (
        <section>
          <h2>{settings ? 'Make new scripts' : 'Connect Gmail'}</h2>
          <p>{settings
            ? 'The scripts you have now will stop working, so you’ll need to paste the new ones over them.'
            : 'Two small scripts do the work, one in each Gmail account. No password is shared, and you can delete a script at any time to stop it.'}</p>
          <form className="connect" onSubmit={make}>
            <Field label="Send Clawd’s emails to"><input type="email" required value={address} onChange={(e) => setAddress(e.target.value)} /></Field>
            <div className="actions">
              <button type="submit" className="primary">Make my scripts</button>
              {settings && <button type="button" onClick={() => setReplacing(false)}>Keep the old ones</button>}
            </div>
            {problem && <p className="problem" role="alert">{problem}</p>}
          </form>
        </section>
      )}

      {token && (
        <>
          <p className="notice">Copy both scripts before you leave this page. They hold a private code that isn’t shown again.</p>
          <section>
            <h2>In Clawd’s Gmail account</h2>
            <p>This script can only send email, and only to {fill.address}.</p>
            <Steps script={senderScript(fill)} manifest={senderManifest} project="Clawd sender" />
            <p>To check it, choose <b>sendTest</b> next to Run and click <b>Run</b>. An email should reach you within a minute.</p>
          </section>
          <section>
            <h2>In your own Gmail account</h2>
            <p>This script can read your email but can’t send, change or delete it. The sender, subject and first 800 characters of new inbox mail go to Groq to be summed up. Only the summary is kept, for 30 days.</p>
            <Steps script={readerScript(fill)} manifest={readerManifest} project="Clawd reader" />
          </section>
        </>
      )}
      {settings && !token && !replacing && <button type="button" onClick={() => setReplacing(true)}>Make new scripts</button>}
      </div></section>
    </>
  );
}
