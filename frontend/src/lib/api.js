const BASE_URL = (process.env.NEXT_PUBLIC_API_URL || '').replace(/\/$/, '');

async function request(method, path, body, token) {
  const publicRoute = ['/api/auth/login', '/api/auth/register'].includes(path);
  const session = !publicRoute && (token || localStorage.getItem('codecollab-token'));
  const headers = {};
  if (session) headers.Authorization = `Bearer ${session}`;
  if (body != null) headers['Content-Type'] = 'application/json';

  const res = await fetch(BASE_URL + path, {
    method, headers, body: body == null ? undefined : JSON.stringify(body),
    cache: 'no-store',
  });
  const data = await res.json().catch(() => null);
  if (res.status === 401 && session && path !== '/api/auth/me' &&
      session === localStorage.getItem('codecollab-token')) {
    window.dispatchEvent(new Event('codecollab:unauthorized'));
  }
  if (!res.ok || (!data && res.status !== 204)) {
    const error = new Error(data?.error || `Request failed (${res.status}). Please retry.`);
    error.status = res.status;
    error.data = data;
    throw error;
  }
  return data;
}

export const api = {
  get: (path, token) => request('GET', path, null, token),
  post: (path, body, token) => request('POST', path, body, token),
  put: (path, body, token) => request('PUT', path, body, token),
  delete: (path, token) => request('DELETE', path, null, token),
};
