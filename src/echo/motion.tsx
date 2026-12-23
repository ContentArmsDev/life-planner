import { useEffect, useState, type CSSProperties } from 'react';

/** One character that rolls to the next when it changes. */
function Digit({ shown }: { shown: string }) {
  const [state, setState] = useState({ shown, before: '' });
  if (state.shown !== shown) setState({ shown, before: state.shown });
  return (
    <span className={`digit${/\d/.test(shown) ? '' : ' mark'}`}>
      {state.before && <span className="out" key={`${state.before}${shown}`}>{state.before}</span>}
      <span className={state.before ? 'in' : undefined} key={shown}>{shown}</span>
    </span>
  );
}

/** A time whose digits roll. Counted from the right, so 9:59 turns into 10:00 without every digit moving. */
export function Digits({ children, className }: { children: string; className?: string }) {
  const all = [...children];
  return <time className={className} aria-label={children}>{all.map((c, i) => <Digit key={all.length - i} shown={c} />)}</time>;
}

/** Keeps the last thing for a moment after it has gone, so that it can leave instead of vanishing. */
export function useLeaving<T>(value: T | null, ms: number): { shown: T | null; leaving: boolean } {
  const [kept, setKept] = useState(value);
  if (value !== null && value !== kept) setKept(value);
  useEffect(() => {
    if (value !== null) return;
    const t = setTimeout(() => setKept(null), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return { shown: value ?? kept, leaving: value === null && kept !== null };
}

/** Words that arrive one after another. */
export const Spoken = ({ children }: { children: string }) => (
  <>{children.split(/\s+/).map((w, i) => <span key={i} className="word" style={{ '--n': Math.min(i, 24) } as CSSProperties}>{w} </span>)}</>
);
