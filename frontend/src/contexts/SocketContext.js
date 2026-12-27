'use client';
import { createContext, useContext, useEffect, useState } from 'react';
import { io } from 'socket.io-client';
import { useAuth } from './AuthContext';

const SocketContext = createContext();

export function SocketProvider({ children }) {
  const { token } = useAuth();
  const [connection, setConnection] = useState(null);

  useEffect(() => {
    if (!token) return;
    const socket = io(process.env.NEXT_PUBLIC_SOCKET_URL || window.location.origin, {
      auth: { token }, autoConnect: false,
    });
    socket.on('connect', () => setConnection({ socket, token }));
    socket.on('disconnect', () => setConnection(null));
    socket.on('connect_error', (err) => {
      if (err.message === 'Authentication error' && token === localStorage.getItem('codecollab-token')) {
        window.dispatchEvent(new Event('codecollab:unauthorized'));
      }
    });
    socket.connect();
    return () => {
      socket.off();
      socket.disconnect();
    };
  }, [token]);

  const socket = connection?.token === token ? connection?.socket : null;
  return <SocketContext.Provider value={{ socket, connected: Boolean(socket) }}>{children}</SocketContext.Provider>;
}

export function useSocket() {
  const ctx = useContext(SocketContext);
  if (!ctx) throw new Error('useSocket must be used within SocketProvider');
  return ctx;
}
