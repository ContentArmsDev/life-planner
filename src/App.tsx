import { useEffect, useMemo, useState, type ReactNode } from 'react';
import type { Session } from '@supabase/supabase-js';
import { PlannerProvider, usePlanner } from './lib/planner';
import { cloudStore, localStore, supabase } from './lib/store';
import { useAgent } from './lib/useAgent';
import { useTheme } from './lib/theme';
import { TABLES, type Data } from './lib/types';
import { About } from './pages/About';
import { EmailSetup } from './pages/EmailSetup';
import { ProjectPage, Projects } from './pages/Projects';
import { SignIn } from './pages/SignIn';
import { Talk } from './pages/Talk';
import { Timetable } from './pages/Timetable';
import { Today } from './pages/Today';
import { Clawd } from './ui/Clawd';
import { Dock } from './ui/Dock';
import { Morning, useMorning } from './ui/Morning';
import { toDateKey } from './lib/schedule';
import { refreshSky } from './lib/weather';
import { World } from './ui/World';

const STOPS = ['today', 'projects', 'timetable', 'clawd', 'about'];

function useRoute() {
  const read = () => location.hash.replace(/^#\/?/, '').split('/');
  const [route, setRoute] = useState(read);
  useEffect(() => {
    const update = () => { setRoute(read()); window.scrollTo(0, 0); };
    window.addEventListener('hashchange', update);
    return () => window.removeEventListener('hashchange', update);
  }, []);
  return { page: route[0] || 'today', id: route[1] };
}

const minutesNow = () => new Date().getHours() * 60 + new Date().getMinutes();

/** The world on its own, for before there is a plan to show. */
function Gate({ children }: { children: ReactNode }) {
  const [theme] = useTheme();
  return <World page="gate" stop={0} sky={theme} minutes={minutesNow()} today={toDateKey(new Date())}>{children}</World>;
}

const Loading = () => <Gate><main><div className="stage"><Clawd mood="idle-look" alone scale={2} /></div><section className="layer depth-0"><p className="layer-in" role="status">Loading your plan</p></section></main></Gate>;

export function App() {
  const [session, setSession] = useState<Session | null | undefined>(supabase ? undefined : null);
  useEffect(() => {
    if (!supabase) return;
    // Also fires once at the start with the saved session.
    const { data } = supabase.auth.onAuthStateChange((_event, next) => setSession(next));
    return () => data.subscription.unsubscribe();
  }, []);

  const userId = session?.user.id;
  const store = useMemo(() => (supabase && userId ? cloudStore(supabase) : localStore), [userId]);

  if (session === undefined) return <Loading />;
  if (supabase && !userId) return <Gate><SignIn db={supabase} /></Gate>;
  return (
    <PlannerProvider key={userId ?? 'local'} store={store} userId={userId ?? crypto.randomUUID()} loading={<Loading />}>
      <Shell accountEmail={session?.user.email ?? null} account={supabase && session
        ? <section><h2>Account</h2><p>Signed in as {session.user.email}</p><button type="button" onClick={() => void supabase!.auth.signOut({ scope: 'local' })}>Sign out</button></section>
        : null}
      />
    </PlannerProvider>
  );
}

function Shell({ account, accountEmail }: { account: ReactNode; accountEmail: string | null }) {
  const { error, clearError, minutes, today } = usePlanner();
  // Asks at most once an hour. The minutes are only the clock that reminds it.
  useEffect(() => { void refreshSky(); }, [minutes]);
  const morning = useMorning();
  const { page, id } = useRoute();
  const [theme, setTheme] = useTheme();
  const agent = useAgent(supabase);
  const screens: Record<string, ReactNode> = {
    today: <Today />,
    clawd: <Talk agent={agent} />,
    projects: id ? <ProjectPage key={id} id={id} /> : <Projects />,
    timetable: <Timetable />,
    about: <About theme={theme} setTheme={setTheme} account={account} />,
    email: <EmailSetup accountEmail={accountEmail} />,
  };
  const shown = page in screens ? page : 'today';
  const stop = STOPS.indexOf(shown === 'email' ? 'about' : shown);
  const place = morning ? 'morning' : shown === 'projects' && id ? 'project' : shown;
  return (
    <World page={place} stop={stop} sky={theme} minutes={minutes} today={today}>
      <main key={place}>
        {morning ? <Morning /> : screens[shown]}
        {!morning && (
          <div className="notes-below">
            {!account && <p className="notice">Your plan is saved in this browser only. Sign-in starts working once Supabase is connected.</p>}
            {account && <BringIn />}
          </div>
        )}
      </main>
      {error && <p className="notice toast" role="alert">{error}<button type="button" className="quiet" onClick={clearError}>Dismiss</button></p>}
      {!morning && <Dock page={shown} agent={agent} />}
    </World>
  );
}

/** Offers to move a plan that was started in this browser before sign-in was set up. */
function BringIn() {
  const { data, profile, save } = usePlanner();
  const [local, setLocal] = useState<Data | null>(null);
  const isEmpty = (d: Data) => TABLES.every((t) => !d[t].length);
  useEffect(() => { void localStore.load().then(setLocal); }, []);
  if (!local || isEmpty(local) || !isEmpty(data)) return null;
  const move = async () => {
    for (const table of TABLES) {
      const rows = table === 'profiles' ? local.profiles.map((p) => ({ ...p, id: profile.id })) : local[table];
      if (rows.length && !(await save(table, ...(rows as never[])))) return;
    }
  };
  return <p className="notice">This browser has a plan from before you signed in.<button type="button" onClick={() => void move()}>Copy it to your account</button></p>;
}
