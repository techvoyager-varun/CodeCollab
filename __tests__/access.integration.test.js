import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { createRequire } from 'node:module';

const backend = createRequire(new URL('../backend/server.js', import.meta.url));

// Explicit opt-in only. Never fall back to the application's DATABASE_URL.
describe.skipIf(!process.env.TEST_DATABASE_URL)('Workspace HTTP API with PostgreSQL', () => {
  const schema = 'test_' + randomUUID().replaceAll('-', '');
  let pool, server, io, base, owner, guest, projectId, roomId;

  async function request(user, method, path, data, status = 200) {
    const response = await fetch(base + path, {
      method,
      headers: {
        'Content-Type': 'application/json',
        ...(user && { Authorization: 'Bearer ' + user.token }),
      },
      body: JSON.stringify(data),
    });
    const body = await response.json();
    expect(response.status, `${method} ${path}: ${body.error || 'unexpected result'}`).toBe(status);
    return body;
  }

  function register(username) {
    return request(null, 'POST', '/auth/register', {
      username, email: username + '@example.com', password: randomUUID(),
    }, 201);
  }

  async function createFile(name, fields = {}) {
    const { file } = await request(owner, 'POST', '/files', { projectId, name, ...fields }, 201);
    return file;
  }

  beforeAll(async () => {
    const url = new URL(process.env.TEST_DATABASE_URL);
    // Each run owns a new schema, even if other suites use the same server.
    url.searchParams.set('options', '-csearch_path=' + schema);
    vi.stubEnv('DATABASE_URL', url.toString());
    vi.stubEnv('JWT_SECRET', randomUUID());
    vi.stubEnv('GEMINI_API_KEY', '');
    const db = backend('./config/database');
    pool = db.pool;
    await pool.query('CREATE SCHEMA ' + schema);
    await db.initTables();
    ({ server, io } = backend('./server'));
    server.listen(0, '127.0.0.1');
    await once(server, 'listening');
    base = `http://127.0.0.1:${server.address().port}/api`;
    owner = await register('owner');
    guest = await register('guest');
  }, 30000);

  beforeEach(async () => {
    const { project } = await request(owner, 'POST', '/projects', { name: 'Workspace' }, 201);
    projectId = project.id;
    const { rooms } = await request(owner, 'GET', '/rooms/project/' + projectId);
    expect(rooms).toHaveLength(1);
    roomId = rooms[0].id;
  });

  afterAll(async () => {
    if (io) await new Promise(resolve => io.close(resolve));
    if (pool) {
      try {
        await pool.query('DROP SCHEMA IF EXISTS ' + schema + ' CASCADE');
      } finally {
        await pool.end();
      }
    }
    vi.unstubAllEnvs();
  });

  it('checks membership for private metadata, AI context, chat, files, reviews and history', async () => {
    const file = await createFile('index.js');
    const { review } = await request(owner, 'POST', '/reviews', {
      fileId: file.id, lineNumber: 1, comment: 'Check this',
    }, 201);
    await request(null, 'GET', '/projects', undefined, 401);
    for (const [method, path, data] of [
      ['GET', '/projects/' + projectId + '/members'],
      ['GET', '/rooms/project/' + projectId],
      ['GET', '/rooms/' + roomId],
      ['GET', '/chat/' + roomId],
      ['POST', '/chat/' + roomId, { content: 'hello' }],
      ['POST', '/ai/ask', { projectId, question: 'What is this?' }],
      ['GET', '/files/' + file.id + '/content'],
      ['PUT', '/files/' + file.id, { content: 'updated' }],
      ['PUT', '/files/' + file.id + '/rename', { name: 'other.js' }],
      ['DELETE', '/files/' + file.id],
      ['POST', '/reviews', { fileId: file.id, comment: 'test', lineNumber: 1 }],
      ['GET', '/reviews/' + file.id],
      ['DELETE', '/reviews/' + review.id],
      ['GET', '/history/' + file.id],
      ['POST', '/history/' + file.id + '/snapshot'],
    ]) await request(guest, method, path, data, 403);
    await request(owner, 'POST', '/ai/ask', { projectId, question: 'What is this?' }, 503);
  });

  it('requires deliberate owner edits and protects membership identity', async () => {
    const path = '/projects/' + projectId;
    await request(owner, 'PUT', path, { owner_id: guest.user.id }, 400);
    await request(owner, 'PUT', path, { name: '   ' }, 400);
    const { project } = await request(owner, 'PUT', path, { name: 'Renamed' });
    expect(project).toMatchObject({ name: 'Renamed', owner_id: owner.user.id });
    const userId = guest.user.id;
    await request(owner, 'POST', path + '/members', { userId, role: 'owner' }, 400);
    const { members } = await request(owner, 'POST', path + '/members', { userId });
    expect(members.find(m => m.id === userId).role).toBe('editor');
    expect(members[0]).not.toHaveProperty('email');
    await request(guest, 'POST', '/rooms/' + roomId + '/invite', {}, 403);
    await request(guest, 'DELETE', path + '/members/' + owner.user.id, undefined, 403);
    await request(owner, 'DELETE', path + '/members/' + owner.user.id, undefined, 400);
  });

  it('scopes invitation credentials to a room, preserves owner role and revokes outstanding links', async () => {
    const { token, expiresIn } = await request(owner, 'POST', '/rooms/' + roomId + '/invite');
    expect(expiresIn).toBe(86400);
    await request({ token }, 'GET', '/projects', undefined, 401);
    await request(guest, 'POST', '/rooms/' + randomUUID() + '/join', { token }, 403);
    await request(owner, 'POST', '/rooms/' + roomId + '/join', { token });
    await request(guest, 'POST', '/rooms/' + roomId + '/join', { token });
    const { room } = await request(guest, 'GET', '/rooms/' + roomId);
    expect(room.owner_id).toEqual(owner.user.id);
    const { members } = await request(owner, 'DELETE', '/projects/' + projectId + '/members/' + guest.user.id);
    expect(members.map(m => m.role)).toEqual(['owner']);
    await request(guest, 'GET', '/rooms/' + roomId, undefined, 403);
    await request(guest, 'POST', '/rooms/' + roomId + '/join', { token }, 403);
  });

  it('resolves nested paths server-side and enforces valid parents, names and extensions', async () => {
    const folder = await createFile('src', { type: 'folder' });
    const file = await createFile('app.js', { parentId: folder.id, path: '/ignored.js' });
    expect(file.path).toBe('/src/app.js');
    await request(owner, 'POST', '/files', { name: 'test', projectId, parentId: file.id }, 400);
    await request(owner, 'POST', '/files', { name: '../test', projectId }, 400);
    await request(owner, 'POST', '/files', { name: 'APP.js', parentId: folder.id, projectId }, 409);
    const other = await request(owner, 'POST', '/projects', { name: 'Other' }, 201);
    await request(owner, 'POST', '/files', { name: 'bad', projectId: other.project.id, parentId: folder.id }, 400);
    await request(owner, 'PUT', '/files/' + folder.id + '/rename', { name: 'lib' });
    const { files } = await request(owner, 'GET', '/files/tree/' + projectId);
    expect(files.find(f => f.id === file.id).path).toBe('/lib/app.js');
    const renamed = await request(owner, 'PUT', '/files/' + file.id + '/rename', { name: 'app.py' });
    expect(renamed.file).toMatchObject({ language: 'python', path: '/lib/app.py' });
  });

  it('searches saved code literally, with line numbers and project access checks', async () => {
    const file = await createFile('test.js', { content: 'first\nconst test = "100%";\nlast' });
    const path = '/files/search/' + projectId + '?q=TEST';
    await request(guest, 'GET', path, undefined, 403);
    expect((await request(owner, 'GET', path)).results).toEqual([
      { id: file.id, path: '/test.js', line: 2, excerpt: 'const test = "100%";' },
    ]);
    expect((await request(owner, 'GET', path.replace('TEST', '%25'))).results).toHaveLength(1);
  });

  it('accepts only one simultaneous save per revision and returns the latest contents on conflict', async () => {
    const file = await createFile('test.js');
    const url = '/files/' + file.id;
    const saves = await Promise.all(['first', 'second'].map(content => fetch(base + url, {
      method: 'PUT',
      headers: { Authorization: 'Bearer ' + owner.token, 'Content-Type': 'application/json' },
      body: JSON.stringify({ content, expectedUpdatedAt: file.updated_at }),
    })));
    expect(saves.map(s => s.status).sort()).toEqual([200, 409]);
    const [one, two] = await Promise.all(saves.map(s => s.json()));
    expect(one.file).toEqual(two.file);
    expect(Date.parse(one.file.updated_at)).toBeGreaterThan(Date.parse(file.updated_at));
    await request(owner, 'PUT', url, { content: '', expectedUpdatedAt: one.file.updated_at });
  });

  it('keeps rollbacks file-specific and saves the overwritten revision atomically', async () => {
    const a = await createFile('a.txt', { content: 'original' });
    const b = await createFile('b.txt');
    const { version } = await request(owner, 'POST', '/history/' + a.id + '/snapshot', {}, 201);
    await request(owner, 'PUT', '/files/' + a.id, { content: 'changed' });
    const stale = { expectedUpdatedAt: a.updated_at };
    await request(owner, 'POST', '/history/' + a.id + '/snapshot', stale, 409);
    await request(owner, 'POST', '/history/' + a.id + '/rollback/' + version.id, stale, 409);
    expect((await request(owner, 'GET', '/history/' + a.id)).versions).toHaveLength(1);
    await request(owner, 'POST', '/history/' + b.id + '/rollback/' + version.id, {}, 404);
    const { file } = await request(owner, 'POST', '/history/' + a.id + '/rollback/' + version.id);
    expect(file.content).toBe('original');
    const { versions } = await request(owner, 'GET', '/history/' + a.id);
    expect(versions[0]).toMatchObject({ label: 'Before rollback', content: 'changed' });
  });

  it('paginates newest messages in display order and scopes replies to the same room', async () => {
    const path = '/chat/' + roomId;
    const { message } = await request(owner, 'POST', path, { content: 'one' }, 201);
    await request(owner, 'POST', path, { content: 'two', replyTo: message.id }, 201);
    await request(owner, 'POST', path, { content: 'three' }, 201);
    const { messages } = await request(owner, 'GET', path + '?limit=2');
    expect(messages.map(m => m.content)).toEqual(['two', 'three']);
    await request(owner, 'GET', path + '?limit=0', undefined, 400);
    const { room } = await request(owner, 'POST', '/rooms', { name: 'Other', projectId }, 201);
    await request(owner, 'POST', '/chat/' + room.id, { content: 'hello', replyTo: message.id }, 400);
  });
});
