'use client';
import { useEffect, useState } from 'react';
import { useSocket } from '@/contexts/SocketContext';
import { useToast } from '@/contexts/ToastContext';

export default function useRoom(roomId) {
  const { socket } = useSocket();
  const toast = useToast();
  const [joined, setJoined] = useState(null);
  const [users, setUsers] = useState([]);
  const [cursors, setCursors] = useState({});
  const [output, setOutput] = useState(null);
  const [accessError, setAccessError] = useState('');

  useEffect(() => {
    if (!socket) return;
    let active = true;
    const listeners = {
      'room-users': setUsers,
      'user-joined': ({ username }) => toast.info(username + ' joined'),
      'user-left': ({ username }) => toast.info(username + ' left'),
      'cursor-move': cursor => setCursors(prev => ({ ...prev, [cursor.userId]: cursor })),
      'cursor-remove': ({ userId }) => setCursors(prev => {
        const next = { ...prev };
        delete next[userId];
        return next;
      }),
      'execute-output': payload => setOutput(prev => {
        if (payload.type === 'exit') return { ...prev, ...payload, running: false };
        return { ...prev, [payload.type]: (prev?.[payload.type] || '') + payload.data };
      }),
      disconnect: reason => {
        setJoined(null);
        setCursors({});
        setOutput(prev => prev?.running ? { ...prev, running: false, stderr: 'Disconnected' } : prev);
        if (reason === 'io server disconnect') setAccessError('Session ended. Check your project access or sign in again.');
      },
    };
    for (const [event, handler] of Object.entries(listeners)) socket.on(event, handler);
    socket.timeout(10000).emit('join-room', { roomId }, (err, result) => {
      if (!active) return;
      if (err || !result?.ok) return setAccessError(result?.error || 'Could not join. Try reloading this page.');
      setJoined({ socket, executionEnabled: result.executionEnabled });
    });
    return () => {
      active = false;
      for (const [event, handler] of Object.entries(listeners)) socket.off(event, handler);
      if (socket.connected) socket.emit('leave-room');
    };
  }, [socket, roomId, toast]);

  const ready = socket && joined?.socket === socket;
  return {
    socket: ready ? socket : null, users: ready ? users : [], cursors: ready ? cursors : {},
    executionEnabled: ready && joined.executionEnabled, output, setOutput, accessError,
  };
}
