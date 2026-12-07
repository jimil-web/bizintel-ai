import { lazy, StrictMode, Suspense, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, Link, Navigate, NavLink, Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import { ChartNoAxesColumnIncreasing } from 'lucide-react';
import { fetchSession, sessionExpiredEvent, signOut } from './api.js';
import Landing from './Landing.jsx';
import './styles.css';

const Dashboard = lazy(() => import('./Dashboard.jsx'));
const ImportData = lazy(() => import('./ImportData.jsx'));
const Operations = lazy(() => import('./Operations.jsx'));
const SavedReports = lazy(() => import('./SavedReports.jsx'));
const SignIn = lazy(() => import('./SignIn.jsx'));

const pageTitles = new Map([
  ['/', 'Business analytics'],
  ['/dashboard', 'Dashboard'],
  ['/import', 'Import data'],
  ['/operations', 'Operations'],
  ['/reports', 'Saved reports'],
  ['/signin', 'Sign in'],
  ['/signup', 'Create account'],
]);

function Brand() {
  return (
    <Link to="/" className="inline-flex items-center gap-2.5 font-bold tracking-tight text-ink">
      <span className="grid size-9 place-items-center rounded-[10px] bg-navy text-white">
        <ChartNoAxesColumnIncreasing size={19} aria-hidden="true" />
      </span>
      BizIntel AI
    </Link>
  );
}

function WorkspaceStatus({ unavailable, retry }) {
  if (!unavailable) return <p role="status" className="shell py-9 text-muted">Opening workspace…</p>;
  return (
    <div className="shell py-9">
      <p role="alert">Could not connect to your workspace.</p>
      <button type="button" onClick={retry} className="button mt-3 bg-navy text-white hover:bg-blue-900">Try again</button>
    </div>
  );
}

function App() {
  const location = useLocation();
  const { pathname, search } = location;
  const navigate = useNavigate();
  const [session, setSession] = useState(null);
  const [unavailable, setUnavailable] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [leaving, setLeaving] = useState(false);
  const [signOutError, setSignOutError] = useState('');

  useEffect(() => {
    const page = pageTitles.get(pathname) ?? (pathname.startsWith('/reports/') ? 'Saved report' : 'Page not found');
    document.title = `${page} | BizIntel AI`;
    window.scrollTo(0, 0);
    document.getElementById('main-content')?.focus({ preventScroll: true });
  }, [pathname]);

  useEffect(() => {
    const controller = new AbortController();
    fetchSession({ signal: controller.signal })
      .then((value) => {
        if (!controller.signal.aborted) setSession(value);
      })
      .catch(() => {
        if (!controller.signal.aborted) setUnavailable(true);
      });
    return () => controller.abort();
  }, [attempt]);

  useEffect(() => {
    function onExpiry() {
      setSession({ account: null });
    }
    window.addEventListener(sessionExpiredEvent, onExpiry);
    return () => window.removeEventListener(sessionExpiredEvent, onExpiry);
  }, []);

  const status = <WorkspaceStatus unavailable={unavailable} retry={() => {
    setUnavailable(false);
    setAttempt(attempt + 1);
  }} />;

  function workspace(page) {
    if (!session) return status;
    if (session.account) return page;
    return <Navigate to="/signin" replace state={{ returnTo: pathname + search }} />;
  }

  function onSignIn(value) {
    setSession(value);
    const next = location.state?.returnTo;
    navigate(/^\/(dashboard|import|operations|reports)([/?]|$)/.test(next ?? '') ? next : '/dashboard', { replace: true });
  }

  async function leave() {
    setLeaving(true);
    setSignOutError('');
    try {
      await signOut();
      setSession({ account: null });
      navigate('/', { replace: true });
    } catch (failure) {
      setSignOutError(failure.message);
    } finally {
      setLeaving(false);
    }
  }

  return (
    <div className="flex min-h-dvh flex-col">
      <a className="skip-link" href="#main-content">Skip to content</a>
      <header className="border-b border-line bg-white">
        <div className="shell flex min-h-[68px] flex-wrap items-center justify-between gap-x-5 gap-y-2 py-3">
          <Brand />
          <nav aria-label="Main navigation" className="flex flex-wrap items-center gap-1.5 sm:gap-4">
            <NavLink to="/" end className="nav-link">Home</NavLink>
            {session?.account && (
              <>
                <NavLink to="/dashboard" className="nav-link">Dashboard</NavLink>
                <NavLink to="/import" className="nav-link">Import</NavLink>
                <NavLink to="/operations" className="nav-link">Operations</NavLink>
                <NavLink to="/reports" className="nav-link">Saved reports</NavLink>
                <span className="max-w-40 truncate px-2 text-sm font-semibold text-muted" title={session.account.username}>
                  @{session.account.username}
                </span>
              </>
            )}
            {session && (session.account ? (
              <button type="button" className="nav-link cursor-pointer" disabled={leaving} onClick={leave}>
                {leaving ? 'Signing out…' : 'Sign out'}
              </button>
            ) : (
              <>
                <NavLink to="/signin" className="nav-link">Sign in</NavLink>
                <NavLink to="/signup" className="button bg-navy text-white hover:bg-blue-900">Create account</NavLink>
              </>
            ))}
          </nav>
        </div>
      </header>
      <main id="main-content" tabIndex={-1} className="flex-1">
        {signOutError && <p role="alert" className="shell pt-4 text-sm text-red-800">{signOutError}</p>}
        <Suspense fallback={<p role="status" className="shell py-9 text-muted">Loading page…</p>}>
          <Routes key={session?.account?.id ?? 'public'}>
            <Route path="/" element={<Landing signedIn={Boolean(session?.account)} />} />
            <Route path="/signin" element={!session ? status : session.account
              ? <Navigate to="/dashboard" replace /> : <SignIn key="signin" onSignIn={onSignIn} />} />
            <Route path="/signup" element={!session ? status : session.account
              ? <Navigate to="/dashboard" replace /> : <SignIn key="signup" creating onSignIn={onSignIn} />} />
            <Route path="/dashboard" element={workspace(<Dashboard key={session?.account?.id} account={session?.account} />)} />
            <Route path="/import" element={workspace(<ImportData />)} />
            <Route path="/operations" element={workspace(<Operations />)} />
            <Route path="/reports/:id?" element={workspace(<SavedReports />)} />
            <Route path="*" element={
              <section className="shell py-20">
                <h1 className="mb-5 text-4xl font-bold tracking-tight">Page not found</h1>
                <Link className="button bg-navy text-white hover:bg-blue-900" to="/">Back to home</Link>
              </section>
            } />
          </Routes>
        </Suspense>
      </main>
      <footer className="border-t border-line bg-white">
        <div className="shell flex flex-wrap justify-between gap-2 py-5 text-sm text-muted">
          <span className="font-semibold text-ink">BizIntel AI</span>
          <span>Sales · Inventory · Payments</span>
        </div>
      </footer>
    </div>
  );
}

createRoot(document.getElementById('root')).render(
  <StrictMode><BrowserRouter><App /></BrowserRouter></StrictMode>,
);
