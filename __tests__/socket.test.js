import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createRequire } from 'node:module';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { io as connect } from 'socket.io-client';
import jwt from 'jsonwebtoken';

const require = createRequire(import.meta.url);
const User = require('../backend/models/User');
const File = require('../backend/models/File');
const Room = require('../backend/models/Room');
const Project = require('../backend/models/Project');
const Message = require('../backend/models/Message');
const { io, server } = require('../backend/server');

const users = [randomUUID(), randomUUID(), randomUUID()];
const rooms = [randomUUID(), randomUUID()];
const clients = [];
let url;

function token(index, other = {}) {
  return jwt.sign({ id: users[index], username: 'member' + index, role: 'developer', ...other },
    process.env.JWT_SECRET, { expiresIn: '1h' });
}

async function client(index, auth = { token: token(index) }) {
  const socket = connect(url, { auth, transports: ['websocket'], reconnection: false });
  clients.push(socket);
  return Promise.race([
    once(socket, 'connect').then(() => socket),
    once(socket, 'connect_error').then(([error]) => { throw error; }),
  ]);
}

function send(socket, event, data) {
  return socket.timeout(2000).emitWithAck(event, data);
}

async function join(index, room = 0) {
  const socket = await client(index);
  const result = await send(socket, 'join-room', {
    roomId: rooms[room], user: { id: 'ignored', username: 'ignored' },
  });
  expect(result).toEqual({ ok: true, executionEnabled: false });
  return socket;
}

beforeAll(async () => {
  vi.stubEnv('JWT_SECRET', randomUUID());
  vi.stubEnv('ENABLE_LOCAL_EXECUTION', 'false');
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  url = 'http://127.0.0.1:' + server.address().port;
});

beforeEach(() => {
  vi.spyOn(User, 'findById').mockImplementation(async id => ({ id, username: 'member' + users.indexOf(id) }));
  vi.spyOn(Room, 'findById').mockImplementation(async id => ({ id, project_id: id }));
  vi.spyOn(Project, 'isMember').mockImplementation(async (project, user) =>
    project === rooms[0] ? users.slice(0, 2).includes(user) : user === users[2]);
  vi.spyOn(File, 'findByProject').mockResolvedValue([]);
  vi.spyOn(File, 'updateContent').mockResolvedValue({});
  vi.spyOn(Message, 'create').mockImplementation(async (room_id, user_id, username, content) =>
    ({ room_id, user_id, username, content }));
});

afterEach(() => {
  for (const socket of clients.splice(0)) socket.disconnect();
  vi.restoreAllMocks();
});

afterAll(async () => {
  await new Promise(resolve => io.close(resolve));
  vi.unstubAllEnvs();
});

describe('Socket.IO collaboration', () => {
  it('requires an access token and project membership, including after leave', async () => {
    await expect(client(0, {})).rejects.toThrow('Authentication error');
    await expect(client(0, { token: token(0, { aud: 'invite' }) })).rejects.toThrow('Authentication error');
    const socket = await client(2);
    expect((await send(socket, 'join-room', { roomId: rooms[0] })).ok).toBe(false);
    expect((await send(socket, 'join-room', { roomId: rooms[1] })).ok).toBe(true);
    socket.emit('leave-room');
    expect((await send(socket, 'chat-message', { roomId: rooms[1], content: 'Hi' })).ok).toBe(false);
    expect(Message.create).not.toHaveBeenCalled();
  });

  it('derives presence and author from verified users, and limits chat to the active room', async () => {
    const alice = await join(0);
    const presence = once(alice, 'room-users');
    const bob = await join(1);
    expect((await presence)[0].map(peer => peer.username)).toEqual(['member0', 'member1']);
    expect((await send(alice, 'chat-message', { roomId: rooms[1], content: 'Invalid' })).ok).toBe(false);
    expect((await send(alice, 'chat-message', null)).ok).toBe(false);
    const received = once(bob, 'chat-message');
    const result = await send(alice, 'chat-message', { roomId: rooms[0], content: ' Hello ' });
    expect(result.message).toMatchObject({ user_id: users[0], username: 'member0', content: 'Hello' });
    expect((await received)[0]).toEqual(result.message);
    expect(Message.create).toHaveBeenCalledTimes(1);
    const left = once(alice, 'user-left');
    io.in('project:' + rooms[0] + ':user:' + users[1]).disconnectSockets();
    expect((await left)[0]).toEqual({ username: 'member1' });
  });

  it('replays room drafts for matching revisions only and disallows direct socket writes', async () => {
    const alice = await join(0);
    const fileId = randomUUID();
    const draft = { fileId, content: 'let a = 1', baseUpdatedAt: new Date(0).toISOString() };
    alice.emit('file-save', draft);
    expect((await send(alice, 'code-change', draft)).ok).toBe(true);
    expect(File.updateContent).not.toHaveBeenCalled();
    const bob = await join(1);
    expect((await send(bob, 'file-draft', draft)).draft).toEqual({ ...draft, userId: users[0] });
    const received = once(alice, 'code-change');
    const change = { ...draft, content: 'let a = 2' };
    await send(bob, 'code-change', change);
    expect((await received)[0]).toMatchObject(change);
    expect((await send(bob, 'file-draft', { ...draft, baseUpdatedAt: new Date(1).toISOString() })).draft).toBeNull();
    expect((await send(await join(2, 1), 'file-draft', draft)).draft).toBeNull();
  });

  it('forwards signals only between voice participants in one room', async () => {
    const alice = await join(0);
    const bob = await join(1);
    const other = await join(2, 1);
    const signal = { sdp: { type: 'offer', sdp: 'test' } };
    alice.emit('webrtc-join-voice');
    other.emit('webrtc-join-voice');
    expect((await send(alice, 'webrtc-signal', { targetSocketId: other.id, signal })).ok).toBe(false);
    expect((await send(alice, 'webrtc-signal', { targetSocketId: bob.id, signal })).ok).toBe(false);
    const peers = once(bob, 'webrtc-voice-peers');
    bob.emit('webrtc-join-voice');
    expect((await peers)[0]).toMatchObject([{ userId: users[0] }]);
    const received = once(bob, 'webrtc-signal');
    expect((await send(alice, 'webrtc-signal', { targetSocketId: bob.id, signal })).ok).toBe(true);
    expect((await received)[0]).toEqual({ senderSocketId: alice.id, signal });
  });

  it('validates whiteboard shapes and replays drawings on reconnect', async () => {
    const alice = await join(0);
    const shape = { id: 'shape1', type: 'pencil', color: 'var(--accent)', strokeWidth: 4, points: [{ x: 2, y: 4 }] };
    expect((await send(alice, 'whiteboard-draw-add', { ...shape, points: 'invalid' })).ok).toBe(false);
    expect((await send(alice, 'whiteboard-draw-add', shape)).ok).toBe(true);
    const bob = await join(1);
    const received = once(bob, 'whiteboard-init');
    bob.emit('whiteboard-load');
    expect((await received)[0]).toEqual([{ ...shape, userId: users[0] }]);
    await send(bob, 'whiteboard-draw-add', { ...shape, id: 'shape2' });
    const undone = once(bob, 'whiteboard-init');
    alice.emit('whiteboard-undo');
    expect((await undone)[0]).toEqual([{ ...shape, id: 'shape2', userId: users[1] }]);
    bob.emit('whiteboard-clear');
  });

  it('rejects host execution over sockets and REST by default, without reading project files', async () => {
    const alice = await join(0);
    const shell = once(alice, 'terminal-output');
    alice.emit('terminal-init');
    expect((await shell)[0]).toMatch(/disabled/);
    expect(File.findByProject).not.toHaveBeenCalled();
    const events = [];
    alice.on('execute-output', event => events.push(event));
    alice.emit('execute-start', { language: 'javascript', code: 'console.log(1)' });
    await send(alice, 'file-draft', null);
    expect(events).toMatchObject([{ type: 'stderr' }, { type: 'exit', exitCode: 1 }]);
    const response = await fetch(url + '/api/execute', {
      method: 'POST', headers: { authorization: 'Bearer ' + token(0) },
    });
    expect(response.status).toBe(403);
  });
});
