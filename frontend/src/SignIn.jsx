import { useState } from 'react';
import { LockKeyhole } from 'lucide-react';
import { Link, useLocation } from 'react-router-dom';
import { signIn, signUp } from './api.js';

export default function SignIn({ creating = false, onSignIn }) {
  const location = useLocation();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [pending, setPending] = useState(false);

  async function submit(event) {
    event.preventDefault();
    if (pending) return;
    setError('');
    setPending(true);
    try {
      const begin = creating ? signUp : signIn;
      const session = await begin(username, password);
      setPassword('');
      onSignIn(session);
    } catch (failure) {
      setError(failure.message);
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="shell py-12 sm:py-20">
      <section className="panel mx-auto max-w-md p-6 sm:p-8" aria-labelledby="signin-heading">
        <span className="grid size-10 place-items-center rounded-xl bg-blue-50 text-accent"><LockKeyhole size={20} aria-hidden="true" /></span>
        <h1 id="signin-heading" className="mt-4 text-3xl font-bold tracking-tight">
          {creating ? 'Create your account' : 'Sign in to BizIntel'}
        </h1>
        {creating && <p className="mt-2 text-sm leading-relaxed text-muted">Your account has its own dashboard and saved reports.</p>}
        <form onSubmit={submit} className="mt-6">
          <label htmlFor="username" className="block text-sm font-semibold">Username</label>
          <input id="username" name="username" autoComplete="username" autoCapitalize="none" spellCheck={false}
            required value={username} minLength={3} maxLength={32} disabled={pending}
            pattern={creating ? '[A-Za-z0-9][A-Za-z0-9._\\-]{2,31}' : undefined}
            aria-describedby={creating ? 'username-help' : undefined}
            onChange={(event) => setUsername(event.target.value)} className="mt-2 w-full rounded-lg border border-line px-3 py-2.5" />
          {creating && <p id="username-help" className="mt-1 text-sm text-muted">3–32 letters, numbers, dots, underscores, or hyphens.</p>}
          <label htmlFor="workspace-password" className="mt-4 block text-sm font-semibold">Password</label>
          <input id="workspace-password" name="password" type="password" autoComplete={creating ? 'new-password' : 'current-password'}
            required value={password} minLength={creating ? 15 : undefined} maxLength={128} disabled={pending}
            aria-describedby={creating ? 'password-help' : undefined}
            onChange={(event) => setPassword(event.target.value)} className="mt-2 w-full rounded-lg border border-line px-3 py-2.5" />
          {creating && <p id="password-help" className="mt-1 text-sm text-muted">Use at least 15 characters. Keep it somewhere safe.</p>}
          {error && <p role="alert" className="mt-3 text-sm text-red-800">{error}</p>}
          <button type="submit" disabled={pending} className="button mt-4 w-full bg-navy text-white hover:bg-blue-900 disabled:opacity-60">
            {pending ? (creating ? 'Creating account…' : 'Signing in…') : (creating ? 'Create account' : 'Sign in')}
          </button>
        </form>
        <p className="mt-5 text-sm text-muted">
          {creating ? 'Already have an account? ' : 'New to BizIntel? '}
          <Link to={creating ? '/signin' : '/signup'} state={location.state} className="rounded font-semibold text-accent underline underline-offset-4">
            {creating ? 'Sign in' : 'Create an account'}
          </Link>
        </p>
      </section>
    </div>
  );
}
