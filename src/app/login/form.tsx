'use client';
import { useActionState } from 'react';
import { login } from '../actions';

export default function LoginForm({ next }: { next: string }) {
  const [error, run, pending] = useActionState(login, null);
  return (
    <form action={run} style={{ display: 'grid', gap: 14 }}>
      <input type="hidden" name="next" value={next} />
      <label>Username<input name="username" autoComplete="username" required autoFocus /></label>
      <label>Password<input name="password" type="password" autoComplete="current-password" required /></label>
      {error && <div className="error-box" role="alert">{error}</div>}
      <button className="btn pri" disabled={pending}>{pending ? 'Signing in…' : 'Sign in'}</button>
    </form>
  );
}
