'use client';
import { useEffect, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import Link from 'next/link';
import Header from '@/components/layout/Header';
import Button from '@/components/ui/Button';
import { useAuth } from '@/contexts/AuthContext';

const roomPath = /^\/room\/[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const fieldClass = 'w-full border border-brand-border bg-brand-surface1 px-3 py-2.5 text-base sm:text-sm';
const labelClass = 'mb-1.5 block text-sm font-medium';

export default function AuthForm({ signUp = false }) {
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const { login, register, user, loading, sessionError } = useAuth();
  const router = useRouter();
  const next = useSearchParams().get('next');
  const room = roomPath.test(next) ? next : null;
  const switchPage = (signUp ? '/login' : '/register') + (room ? `?next=${encodeURIComponent(room)}` : '');
  const title = signUp ? 'Create account' : 'Log in';

  useEffect(() => {
    if (user) router.replace(room || '/dashboard');
  }, [room, router, user]);

  async function handleSubmit(event) {
    event.preventDefault();
    if (loading || submitting || user) return;
    const form = new FormData(event.currentTarget);
    const email = form.get('email').trim();
    const password = form.get('password');
    setError('');
    setSubmitting(true);
    try {
      if (signUp) await register(form.get('username').trim(), email, password);
      else await login(email, password);
    } catch (err) {
      setError(err.message);
      setSubmitting(false);
    }
  }

  return (
    <>
      <Header />
      <main className="flex flex-1 items-center justify-center px-5 py-12">
        <div className="w-full max-w-sm">
          <h1 className="mb-2 text-3xl font-bold">{title}</h1>
          <p className="mb-8 text-sm text-brand-text2">
            {room ? 'Continue to your shared coding room.' :
              signUp ? 'Create a workspace and invite your team.' : 'Pick up where you left off.'}
          </p>
          {sessionError && (
            <p className="mb-4 text-sm text-brand-error" role="alert">
              {sessionError}{' '}
              <button className="underline" onClick={() => window.location.reload()}>Retry</button>
            </p>
          )}
          <form onSubmit={handleSubmit} className="flex flex-col gap-5">
            {signUp && (
              <div>
                <label htmlFor="username" className={labelClass}>Username</label>
                <input id="username" name="username" autoComplete="username" autoCapitalize="none"
                  required minLength={3} maxLength={50} pattern="[A-Za-z0-9_]+"
                  aria-describedby="username-help" className={fieldClass} />
                <p className="mt-1.5 text-xs text-brand-text2" id="username-help">
                  Use 3–50 letters, numbers, or underscores.
                </p>
              </div>
            )}
            <div>
              <label htmlFor="email" className={labelClass}>Email</label>
              <input id="email" name="email" type="email" autoComplete={signUp ? 'email' : 'username'}
                required maxLength={255} className={fieldClass} placeholder="you@example.com" />
            </div>
            <div>
              <label htmlFor="password" className={labelClass}>Password</label>
              <div className="relative">
                <input id="password" name="password" type={showPassword ? 'text' : 'password'}
                  autoComplete={signUp ? 'new-password' : 'current-password'}
                  required minLength={6} maxLength={signUp ? 100 : undefined}
                  aria-describedby={signUp ? 'password-help' : undefined}
                  className={`${fieldClass} pr-16`} />
                <button type="button" onClick={() => setShowPassword(!showPassword)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  className="absolute inset-y-0 right-0 px-3 text-sm text-brand-accent">
                  {showPassword ? 'Hide' : 'Show'}
                </button>
              </div>
              {signUp && <p id="password-help" className="mt-1.5 text-xs text-brand-text2">Use at least 6 characters.</p>}
            </div>
            {error && <p role="alert" className="text-sm text-brand-error">{error}</p>}
            <Button type="submit" disabled={loading || submitting || !!user} className="py-3">
              {submitting ? (signUp ? 'Creating account…' : 'Logging in…') : title}
            </Button>
          </form>
          <p className="mt-6 text-center text-sm text-brand-text2">
            {signUp ? 'Already have an account?' : 'New to CodeCollab?'}{' '}
            <Link href={switchPage}>{signUp ? 'Log in' : 'Sign up'}</Link>
          </p>
        </div>
      </main>
    </>
  );
}
