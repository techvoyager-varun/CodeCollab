import { describe, expect, it, vi } from 'vitest';
import { backend, useRoute } from './api';

const bcrypt = backend('bcryptjs');
const jwt = backend('jsonwebtoken');
const User = backend('./models/User');
const { verifyAccessToken } = backend('./middleware/auth');

describe('Account routes', () => {
  const { account, request } = useRoute('auth');
  const credentials = { email: 'alice@example.com', password: 'test-password' };

  it.each([
    ['/login', { email: credentials.email }],
    ['/login', { ...credentials, email: 'bad' }],
    ['/register', credentials],
    ['/register', { ...credentials, username: 'bad name' }],
    ['/register', { ...credentials, username: 'alice', password: 'tiny' }],
  ])('validates %s before accessing accounts', async (path, data) => {
    const lookup = vi.spyOn(User, 'findByEmail').mockResolvedValue(undefined);
    const { status, body } = await request('POST', path, data, null);
    expect(status).toBe(400);
    expect(body.error).toBeTruthy();
    expect(lookup).not.toHaveBeenCalled();
  });

  it('returns a conflict when an email is already registered', async () => {
    vi.spyOn(User, 'findByEmail').mockResolvedValue(account);
    const { status } = await request('POST', '/register', { ...credentials, username: 'alice' }, null);
    expect(status).toBe(409);
  });

  it('compares the password and returns only the public profile and a valid signed session', async () => {
    const password = await bcrypt.hash(credentials.password, 4);
    vi.spyOn(User, 'findByEmail').mockResolvedValue({ ...account, email: credentials.email, password });
    const invalid = await request('POST', '/login', { ...credentials, password: 'incorrect' }, null);
    expect(invalid.status).toBe(401);
    const { status, body } = await request('POST', '/login', credentials, null);
    expect(status).toBe(200);
    expect(body.user).not.toHaveProperty('password');
    expect(verifyAccessToken(body.token)).toMatchObject(account);
  });

  it('rejects missing, invalid, expired, and invitation tokens before looking up profiles', async () => {
    const profile = vi.spyOn(User, 'findById').mockResolvedValue(account);
    const expired = jwt.sign(account, process.env.JWT_SECRET, { expiresIn: -1 });
    const invite = jwt.sign(account, process.env.JWT_SECRET, { expiresIn: '1h', audience: 'codecollab-room-invite' });
    for (const token of [null, 'invalid', expired, invite]) {
      expect((await request('GET', '/me', undefined, token)).status).toBe(401);
    }
    expect(profile).not.toHaveBeenCalled();
    expect((await request('GET', '/me')).body.user).toEqual(account);
    expect(profile).toHaveBeenCalledWith(account.id);
  });
});
