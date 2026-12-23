import { useEffect, useId, useRef, useState, type FormEvent, type ReactNode } from 'react';

/** A form in a modal. `onSave` returns a message when something needs fixing. */
export function Dialog({ title, saveLabel, onSave, onClose, extra, remove, children }: {
  title: string;
  saveLabel: string;
  onSave(): string | void;
  onClose(): void;
  extra?: ReactNode;
  remove?: { label: string; confirm: string; run(): void };
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const [problem, setProblem] = useState('');
  const [confirming, setConfirming] = useState(false);
  const id = useId();

  useEffect(() => {
    const dialog = ref.current!;
    if (!dialog.open) dialog.showModal();
    return () => dialog.close();
  }, []);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const message = onSave();
    if (message) setProblem(message);
    else onClose();
  };

  return (
    <dialog ref={ref} aria-labelledby={id} onCancel={(e) => { e.preventDefault(); onClose(); }}>
      <form onSubmit={submit}>
        <h2 id={id}>{title}</h2>
        {children}
        {problem && <p className="problem" role="alert">{problem}</p>}
        {confirming && remove ? (
          <div className="confirm" role="alert">
            <p>{remove.confirm}</p>
            <div className="actions">
              <button type="button" className="danger" onClick={() => { remove.run(); onClose(); }}>{remove.label}</button>
              <button type="button" onClick={() => setConfirming(false)}>Keep it</button>
            </div>
          </div>
        ) : (
          <div className="actions">
            <button type="submit" className="primary">{saveLabel}</button>
            <button type="button" onClick={onClose}>Cancel</button>
            {extra}
            {remove && <button type="button" className="quiet push" onClick={() => setConfirming(true)}>{remove.label}</button>}
          </div>
        )}
      </form>
    </dialog>
  );
}

export function Field({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <label className="field">
      <span>{label}</span>
      {children}
      {hint && <small>{hint}</small>}
    </label>
  );
}
