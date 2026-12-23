import { importantEmails } from '../lib/brief';
import { usePlanner } from '../lib/planner';
import type { Email } from '../lib/types';

/** Email that needs attention. Each one goes away once it is dealt with. */
export function Inbox() {
  const { data, save } = usePlanner();
  const emails = importantEmails(data.emails);
  if (!emails.length) return null;
  const dismiss = (e: Email) => save('emails', { ...e, dismissed: true });
  const makeTask = async (e: Email) => {
    const added = await save('tasks', {
      id: crypto.randomUUID(), project_id: null, title: (e.action || e.subject).slice(0, 200), notes: `From an email by ${e.sender}: ${e.subject}`,
      priority: 'high', due_date: e.due_date, minutes: null, done_at: null, created_at: new Date().toISOString(),
    });
    if (added) await dismiss(e);
  };
  return (
    <div className="inbox">
      <h3>From your inbox</h3>
      <ul>
        {emails.slice(0, 5).map((e) => (
          <li key={e.id}>
            <p><b>{e.sender}</b> {e.summary}</p>
            {e.action && <p>To do: {e.action}</p>}
            <div className="actions">
              <button type="button" onClick={() => void makeTask(e)}>Add as a task</button>
              <a href={`https://mail.google.com/mail/u/0/#all/${encodeURIComponent(e.gmail_id)}`} target="_blank" rel="noreferrer">Open in Gmail</a>
              <button type="button" className="quiet" aria-label={`Dismiss the email from ${e.sender}`} onClick={() => void dismiss(e)}>Dismiss</button>
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}
