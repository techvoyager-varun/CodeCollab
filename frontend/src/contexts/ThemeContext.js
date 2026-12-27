'use client';
import { createContext, useContext, useEffect, useSyncExternalStore } from 'react';

const ThemeContext = createContext();
const key = 'codecollab-theme';
function readTheme() {
  return localStorage.getItem(key) === 'light' ? 'light' : 'dark';
}
function subscribe(callback) {
  window.addEventListener('storage', callback);
  window.addEventListener(key, callback);
  return () => {
    window.removeEventListener('storage', callback);
    window.removeEventListener(key, callback);
  };
}

export function ThemeProvider({ children }) {
  const theme = useSyncExternalStore(subscribe, readTheme, () => 'dark');
  useEffect(() => {
    document.documentElement.classList.toggle('dark', theme === 'dark');
  }, [theme]);
  function toggleTheme() {
    localStorage.setItem(key, theme === 'dark' ? 'light' : 'dark');
    window.dispatchEvent(new Event(key));
  }
  return <ThemeContext.Provider value={{ theme, toggleTheme }}>{children}</ThemeContext.Provider>;
}

export function useTheme() {
  const ctx = useContext(ThemeContext);
  if (!ctx) throw new Error('useTheme must be used within ThemeProvider');
  return ctx;
}
