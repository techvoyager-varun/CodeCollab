'use client';
import { createContext, useContext, useState, useEffect, useCallback } from 'react';
import { api } from '@/lib/api';

const AuthContext = createContext();
const tokenKey = 'codecollab-token';
const signedOut = { token: null, user: null, loading: false };

async function readSession() {
  const token = localStorage.getItem(tokenKey);
  if (!token) return signedOut;

  try {
    const { user } = await api.get('/api/auth/me', token);
    return { token, user, loading: false };
  } catch (error) {
    if (localStorage.getItem(tokenKey) !== token) return signedOut;
    if (error.status === 401 || error.status === 404) {
      localStorage.removeItem(tokenKey);
      return signedOut;
    }
    // A temporary API outage should not destroy a valid session.
    return { ...signedOut, sessionError: 'Could not restore your session. Check your connection and retry.' };
  }
}

export function AuthProvider({ children }) {
  const [session, setSession] = useState({ ...signedOut, loading: true });

  const logout = useCallback(() => {
    localStorage.removeItem(tokenKey);
    setSession(signedOut);
  }, []);

  useEffect(() => {
    let active = true;
    function restore() {
      readSession().then(next => {
        if (active && (next.sessionError || next.token === localStorage.getItem(tokenKey))) {
          setSession(next);
        }
      }).catch(() => {
        if (active) setSession({ ...signedOut, sessionError: 'Allow browser storage to sign in.' });
      });
    }
    function onStorage(event) {
      if (event.key !== tokenKey && event.key !== null) return;
      setSession({ ...signedOut, loading: true });
      restore();
    }
    restore();
    window.addEventListener('storage', onStorage);
    window.addEventListener('codecollab:unauthorized', logout);
    return () => {
      active = false;
      window.removeEventListener('storage', onStorage);
      window.removeEventListener('codecollab:unauthorized', logout);
    };
  }, [logout]);

  const authenticate = useCallback(async (path, credentials) => {
    const data = await api.post(path, credentials);
    localStorage.setItem(tokenKey, data.token);
    setSession({ token: data.token, user: data.user, loading: false });
    return data;
  }, []);

  const login = useCallback((email, password) =>
    authenticate('/api/auth/login', { email, password }), [authenticate]);
  const register = useCallback((username, email, password) =>
    authenticate('/api/auth/register', { username, email, password }), [authenticate]);

  return (
    <AuthContext.Provider value={{ ...session, login, register, logout }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}
