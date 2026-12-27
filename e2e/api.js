import { randomUUID } from 'node:crypto';
import { expect } from '@playwright/test';

const api = 'http://127.0.0.1:5210/api';

// Test accounts only exist in the isolated database configured in playwright.config.js.
export async function createAccount(request, name) {
  const username = name + '_' + randomUUID().slice(0, 6);
  const response = await request.post(api + '/auth/register', {
    data: { username, email: username + '@example.com', password: randomUUID() },
  });
  await expect(response).toBeOK();
  const { token, user } = await response.json();
  const headers = { Authorization: 'Bearer ' + token };

  async function call(method, path, data, status) {
    const result = await request.fetch(api + path, { method, data, headers });
    if (status) expect(result.status(), method + ' ' + path).toBe(status);
    else await expect(result).toBeOK();
    return result.json();
  }

  return {
    user, token,
    get: (path, status) => call('GET', path, undefined, status),
    post: (path, data, status) => call('POST', path, data, status),
    remove: path => call('DELETE', path),
    // Seed the same session a successful login would create, without sharing
    // cookies, local storage, or tabs with the other collaborator.
    async page(browser, baseURL) {
      return browser.newPage({
        baseURL, viewport: { width: 1440, height: 900 },
        storageState: {
          cookies: [], origins: [{
            origin: baseURL, localStorage: [{ name: 'codecollab-token', value: token }],
          }],
        },
      });
    },
  };
}

export async function createProject(account, name) {
  const { project } = await account.post('/projects', { name, language: 'javascript' }, 201);
  return project;
}

export async function mainRoom(account, project) {
  const { rooms } = await account.get('/rooms/project/' + project.id);
  expect(rooms).toHaveLength(1);
  expect(rooms[0].name).toBe('Main');
  return rooms[0];
}

export async function createFile(account, project, name, content) {
  const { file } = await account.post('/files', { projectId: project.id, name, content }, 201);
  return file;
}
