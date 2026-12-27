'use client';
import Image from 'next/image';
import Link from 'next/link';
import ThemeToggle from '@/components/ui/ThemeToggle';
import { useAuth } from '@/contexts/AuthContext';

export default function Header({ children, publicPage = false, showGuide = true }) {
  const { user } = useAuth();
  return (
    <header className="sticky top-0 z-40 border-b border-brand-border bg-brand-base">
      <div className="mx-auto flex min-h-16 max-w-6xl items-center justify-between gap-2 px-4 sm:px-6">
        <Link href="/" className="flex shrink-0 items-center gap-2 font-bold tracking-wide transition-opacity hover:opacity-90"
          style={{ color: 'var(--text-1)' }}>
          <span className="relative block h-8 w-9 overflow-hidden">
            <Image src="/faviconlogo.png" width={92} height={50} alt=""
              className="absolute -top-[9px] -left-7 max-w-none" />
          </span>
          CodeCollab
        </Link>
        <nav aria-label="Main navigation" className="flex min-w-0 items-center gap-3 text-sm sm:gap-5">
          {showGuide && <Link href="/docs" className="hidden sm:block" style={{ color: 'var(--text-2)' }}>Guide</Link>}
          <ThemeToggle />
          {publicPage && (user ? (
            <Link href="/dashboard" className="shrink-0">Dashboard</Link>
          ) : (
            <>
              <Link href="/login" className="shrink-0 py-2" style={{ color: 'var(--text-1)' }}>Log in</Link>
              <Link href="/register" className="hidden border border-brand-accent px-4 py-2 hover:bg-brand-accentMuted sm:block">
                Sign up
              </Link>
            </>
          ))}
          {children}
        </nav>
      </div>
    </header>
  );
}
