const { verifyAccessToken } = require('../middleware/auth');
const { memberRoom } = require('../middleware/workspace');
const User = require('../models/User');
const Message = require('../models/Message');
const File = require('../models/File');
const { canExecute, DISABLED_MESSAGE, startExecution, startShell } = require('../services/executor');
const payloads = require('./payloads');

const MAX_DRAFT_BYTES = 8 * 1024 * 1024;
const MAX_BOARD_BYTES = 2 * 1024 * 1024;

function rememberDraft(room, edit) {
  const previous = room.drafts.get(edit.fileId);
  if (previous) {
    room.draftBytes -= Buffer.byteLength(previous.content);
    room.drafts.delete(edit.fileId);
  }
  room.drafts.set(edit.fileId, edit);
  room.draftBytes += Buffer.byteLength(edit.content);
  while (room.drafts.size > 100 || room.draftBytes > MAX_DRAFT_BYTES) {
    const oldest = room.drafts.values().next().value;
    room.drafts.delete(oldest.fileId);
    room.draftBytes -= Buffer.byteLength(oldest.content);
  }
}

function setupSocketHandlers(io) {
  const rooms = new Map();

  io.use(async (socket, next) => {
    try {
      const { id, exp } = verifyAccessToken(socket.handshake.auth?.token);
      const profile = await User.findById(id);
      if (!profile) throw new Error('Missing account');
      socket.data.user = {
        id: profile.id, username: profile.username,
        avatarColor: profile.avatar_color || '#d4a843', socketId: socket.id,
      };
      socket.data.expiresAt = exp * 1000;
      next();
    } catch {
      next(new Error('Authentication error'));
    }
  });

  io.on('connection', socket => {
    const user = socket.data.user;
    const identity = { userId: user.id, username: user.username, avatarColor: user.avatarColor };
    const expiry = setTimeout(() => socket.disconnect(true), socket.data.expiresAt - Date.now());
    const executionEnabled = canExecute(socket.request);
    let room;
    let joinAttempt = 0;
    let shellAttempt = 0;
    let runAttempt = 0;
    let shell, execution;

    function sendPresence() {
      const byUser = new Map();
      for (const peer of room.users.values()) byUser.set(peer.id, peer);
      io.to(room.id).emit('room-users', [...byUser.values()]);
    }

    function leaveVoice() {
      if (!room?.voice.delete(socket.id)) return;
      socket.leave(room.voiceChannel);
      socket.to(room.voiceChannel).emit('webrtc-peer-left', { socketId: socket.id });
    }

    function leave() {
      joinAttempt++;
      shellAttempt++;
      runAttempt++;
      if (!room) return;
      execution?.stop();
      shell?.stop();
      execution = shell = null;
      leaveVoice();
      socket.leave(room.id);
      socket.leave(room.projectChannel);
      socket.leave(room.projectChannel + ':user:' + user.id);
      room.users.delete(socket.id);
      sendPresence();

      if (![...room.users.values()].some(peer => peer.id === user.id)) {
        socket.to(room.id).emit('user-left', { username: user.username });
        socket.to(room.id).emit('cursor-remove', { userId: user.id });
        socket.to(room.id).emit('typing-stop', identity);
      }
      if (!room.users.size) {
        const idle = room;
        idle.drafts.clear();
        idle.draftBytes = 0;
        // Permit short reconnects without retaining inactive boards forever.
        if (idle.shapes.length) {
          idle.cleanup = setTimeout(() => rooms.delete(idle.id), 10 * 60 * 1000).unref();
        } else {
          rooms.delete(idle.id);
        }
      }
      room = null;
    }

    socket.on('join-room', async (data, ack) => {
      const attempt = ++joinAttempt;
      const reply = typeof ack === 'function' ? ack : () => {};
      let record;
      try {
        record = await memberRoom(data?.roomId, user.id);
      } catch {
        if (attempt !== joinAttempt) return;
        const error = 'Room unavailable or access denied.';
        socket.emit('room-error', { error });
        reply({ ok: false, error });
        return;
      }
      if (attempt !== joinAttempt || !socket.connected) return;
      if (room?.id !== record.id) {
        leave();
        if (!rooms.has(record.id)) {
          rooms.set(record.id, {
            id: record.id, projectId: record.project_id,
            projectChannel: 'project:' + record.project_id, voiceChannel: 'voice:' + record.id,
            users: new Map(), voice: new Map(), shapes: [], shapeBytes: 0,
            drafts: new Map(), draftBytes: 0,
          });
        }
        room = rooms.get(record.id);
        clearTimeout(room.cleanup);
        socket.join([room.id, room.projectChannel, room.projectChannel + ':user:' + user.id]);
        if (![...room.users.values()].some(peer => peer.id === user.id)) {
          socket.to(room.id).emit('user-joined', identity);
        }
        room.users.set(socket.id, user);
      }

      sendPresence();
      socket.emit('whiteboard-init', room.shapes);
      reply({ ok: true, executionEnabled });
    });

    socket.on('leave-room', leave);
    socket.on('disconnect', () => {
      clearTimeout(expiry);
      leave();
    });

    function receive(event, schema, handle) {
      socket.on(event, async (data, ack) => {
        const reply = typeof ack === 'function' ? ack : () => {};
        if (!room) return reply({ ok: false, error: 'Join a room first.' });
        const parsed = schema.safeParse(data);
        if (!parsed.success) return reply({ ok: false, error: 'Invalid message.' });
        try {
          const result = await handle(parsed.data, room);
          reply({ ok: true, ...result });
        } catch {
          reply({ ok: false, error: 'Could not process the message.' });
        }
      });
    }

    // File writes go through REST, where membership and revisions are checked.
    // Only the latest unsaved text for the requested revision can be replayed.
    receive('code-change', payloads.edit, edit => {
      const change = { ...edit, userId: user.id };
      rememberDraft(room, change);
      socket.to(room.id).emit('code-change', change);
    });
    receive('file-draft', payloads.draft, ({ fileId, baseUpdatedAt }) => {
      const draft = room.drafts.get(fileId);
      return { draft: draft?.baseUpdatedAt === baseUpdatedAt ? draft : null };
    });
    receive('cursor-move', payloads.cursor, cursor => {
      socket.to(room.id).emit('cursor-move', { ...identity, ...cursor });
    });

    receive('chat-message', payloads.chat, async ({ roomId, content, type, replyTo }, joined) => {
      if (roomId !== joined.id) return { ok: false, error: 'Wrong room.' };
      const saved = await Message.create(joined.id, user.id, user.username, content, type, replyTo);
      const message = { ...saved, avatar_color: user.avatarColor };
      io.to(joined.id).emit('chat-message', message);
      return { message };
    });

    for (const event of ['typing-start', 'typing-stop']) {
      socket.on(event, () => {
        if (room) socket.to(room.id).emit(event, identity);
      });
    }

    socket.on('whiteboard-load', () => {
      if (room) socket.emit('whiteboard-init', room.shapes);
    });
    receive('whiteboard-draw-add', payloads.shape, drawing => {
      const shape = { ...drawing, userId: user.id };
      room.shapes.push(shape);
      room.shapeBytes += Buffer.byteLength(JSON.stringify(shape));
      let trimmed = false;
      while (room.shapes.length > 1000 || room.shapeBytes > MAX_BOARD_BYTES) {
        room.shapeBytes -= Buffer.byteLength(JSON.stringify(room.shapes.shift()));
        trimmed = true;
      }
      if (trimmed) io.to(room.id).emit('whiteboard-init', room.shapes);
      else socket.to(room.id).emit('whiteboard-draw-add', shape);
    });
    socket.on('whiteboard-undo', () => {
      if (!room) return;
      const index = room.shapes.findLastIndex(shape => shape.userId === user.id);
      if (index < 0) return;
      const [removed] = room.shapes.splice(index, 1);
      room.shapeBytes -= Buffer.byteLength(JSON.stringify(removed));
      io.to(room.id).emit('whiteboard-init', room.shapes);
    });
    socket.on('whiteboard-clear', () => {
      if (!room) return;
      room.shapes = [];
      room.shapeBytes = 0;
      socket.to(room.id).emit('whiteboard-clear');
    });
    receive('whiteboard-draw-raw', payloads.shape, tempShape => {
      socket.to(room.id).emit('whiteboard-draw-raw', { ...identity, tempShape });
    });
    socket.on('whiteboard-draw-raw-end', () => {
      if (room) socket.to(room.id).emit('whiteboard-draw-raw-end', identity);
    });
    receive('whiteboard-cursor', payloads.point, pos => {
      socket.to(room.id).emit('whiteboard-cursor', { ...identity, pos });
    });

    socket.on('webrtc-join-voice', () => {
      if (!room || room.voice.has(socket.id)) return;
      const peer = { socketId: socket.id, ...identity };
      socket.join(room.voiceChannel);
      socket.emit('webrtc-voice-peers', [...room.voice.values()]);
      room.voice.set(socket.id, peer);
      socket.to(room.voiceChannel).emit('webrtc-peer-joined', peer);
    });
    socket.on('webrtc-leave-voice', leaveVoice);
    receive('webrtc-signal', payloads.signal, ({ targetSocketId, signal }) => {
      if (!room.voice.has(socket.id)) return { ok: false, error: 'Join voice first.' };
      if (targetSocketId === 'all' && signal.type) {
        socket.to(room.voiceChannel).emit('webrtc-signal', {
          senderSocketId: socket.id, signal: { ...signal, senderName: user.username },
        });
      } else if (room.voice.has(targetSocketId)) {
        socket.to(targetSocketId).emit('webrtc-signal', { senderSocketId: socket.id, signal });
      } else {
        return { ok: false, error: 'Voice peer unavailable.' };
      }
    });

    socket.on('execute-start', data => {
      const attempt = ++runAttempt;
      const emit = event => {
        if (attempt === runAttempt) socket.emit('execute-output', event);
      };
      if (!room || !executionEnabled) {
        emit({ type: 'stderr', data: !room ? 'Join a room first.' : DISABLED_MESSAGE });
        emit({ type: 'exit', exitCode: 1, executionTime: 0 });
        return;
      }
      execution?.stop();
      execution = startExecution(data?.language, data?.code, emit);
    });
    socket.on('execute-stdin', data => execution?.input(data?.text));
    socket.on('execute-eof', () => execution?.end());
    socket.on('execute-kill', () => execution?.stop());

    socket.on('terminal-init', async () => {
      const output = data => socket.emit('terminal-output', data);
      if (!room || !executionEnabled) return output(!room ? 'Join a room first.' : DISABLED_MESSAGE);
      const attempt = ++shellAttempt;
      shell?.stop();
      try {
        const files = await File.findByProject(room.projectId);
        if (attempt !== shellAttempt) return;
        shell = startShell(files, output, () => {
          if (attempt === shellAttempt) socket.emit('terminal-ready', false);
        });
        output('Loaded saved project files. Restart the shell to refresh.\r\n');
        socket.emit('terminal-ready', true);
      } catch {
        if (attempt === shellAttempt) output('Could not load the project shell.\r\n');
      }
    });
    socket.on('terminal-input', text => shell?.input(text));
    socket.on('terminal-close', () => {
      shellAttempt++;
      shell?.stop();
      shell = null;
    });
  });
}

module.exports = { setupSocketHandlers };
