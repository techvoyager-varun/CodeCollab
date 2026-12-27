import { afterAll, afterEach, beforeAll, vi } from 'vitest';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { createRequire } from 'node:module';

export const backend = createRequire(new URL('../backend/server.js', import.meta.url));
const express = backend('express');
const jwt = backend('jsonwebtoken');

// Exercise the real Express router, request parsing, and auth middleware on loopback.
// Tests stub database models, never a reimplementation of the handler under test.
export function useRoute(name) {
  const account = { id: randomUUID(), username: 'alice', role: 'developer' };
  let server, url, session;

  beforeAll(async () => {
    vi.stubEnv('JWT_SECRET', randomUUID());
    vi.stubEnv('GEMINI_API_KEY', '');
    session = jwt.sign(account, process.env.JWT_SECRET, { expiresIn: '1h' });
    const app = express();
    app.use(express.json({ limit: '8mb' }));
    app.use(backend('./routes/' + name));
    server = app.listen(0, '127.0.0.1');
    await once(server, 'listening');
    url = 'http://127.0.0.1:' + server.address().port;
  }, 20000);

  afterEach(() => vi.restoreAllMocks());
  afterAll(async () => {
    if (server) await new Promise(resolve => server.close(resolve));
    vi.unstubAllEnvs();
  });

  async function request(method, path, data, token = session) {
    const response = await fetch(url + path, {
      method,
      headers: {
        'Content-Type': 'application/json',
        ...(token && { Authorization: 'Bearer ' + token }),
      },
      body: JSON.stringify(data),
    });
    return { status: response.status, body: await response.json() };
  }

  return { account, request };
}
