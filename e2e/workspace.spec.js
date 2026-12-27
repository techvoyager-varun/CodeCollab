import { test as base, expect } from '@playwright/test';
import { io } from 'socket.io-client';
import { createRequire } from 'node:module';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { createAccount, createProject, mainRoom, createFile } from './api';

const test = base.extend({
  workspace: async ({ request, browser, baseURL }, use) => {
    const owner = await createAccount(request, 'Maya');
    const project = await createProject(owner, 'Pair programming');
    const pages = [];
    let room;
    async function open(account, invitation = '') {
      const page = await account.page(browser, baseURL);
      pages.push(page);
      page.setDefaultTimeout(20000);
      await page.goto('/room/' + room.id + invitation);
      await expect(page.getByRole('heading', { name: 'Files' })).toBeVisible({ timeout: 45000 });
      await expect(page.getByText('Connected', { exact: true })).toBeVisible();
      return page;
    }
    try {
      room = await mainRoom(owner, project);
      await use({ owner, project, room, open });
    } finally {
      await Promise.all(pages.map(page => page.close()));
      await owner.remove('/projects/' + project.id);
    }
  },
});

test.skip(!process.env.TEST_DATABASE_URL, 'Requires the API and an isolated TEST_DATABASE_URL.');
test.describe.configure({ timeout: 120000 });

test('Next proxy preserves both Engine.IO transports without redirects', async ({ request, baseURL }) => {
  const { token } = await createAccount(request, 'Transport');
  for (const transport of ['polling', 'websocket']) {
    const socket = io(baseURL, {
      transports: [transport], auth: { token }, extraHeaders: { Origin: baseURL },
      forceNew: true, reconnection: false, timeout: 10000, autoConnect: false,
    });
    try {
      await new Promise((resolve, reject) => {
        socket.once('connect', resolve);
        socket.once('connect_error', reject);
        socket.connect();
      });
      expect(socket.io.engine.transport.name).toBe(transport);
    } finally {
      socket.disconnect();
    }
  }
});

const button = (page, name) => page.getByRole('button', { name, exact: true });
const entry = (page, name) => page.locator('.tree-row').getByTitle(name, { exact: true });
const editor = page => page.locator('.monaco-editor .view-lines').first();

async function openFile(page, file) {
  await entry(page, file.path).click();
  await expect(page.getByLabel('Editing ' + file.name)).toBeAttached({ timeout: 30000 });
  await expect(editor(page)).toContainText(file.content);
}

async function replaceText(page, text) {
  await editor(page).click({ position: { x: 20, y: 10 } });
  await page.keyboard.press('ControlOrMeta+a');
  // Use the keyboard so Monaco receives real newline commands on EditContext
  // and textarea-based browsers. Do not depend on a system clipboard.
  const lines = text.split('\n');
  for (let i = 0; i < lines.length; i++) {
    if (i) await page.keyboard.press('Enter');
    if (lines[i]) await page.keyboard.insertText(lines[i]);
  }
  await expect(page.getByLabel('Unsaved')).toBeVisible();
}

async function save(page) {
  const written = page.waitForResponse(response =>
    response.request().method() === 'PUT' && /\/api\/files\/[\da-f-]+$/.test(response.url()));
  await button(page, 'Save').click();
  expect((await written).status()).toBe(200);
  await expect(page.getByLabel('Unsaved')).toHaveCount(0);
}

test('invited collaborators edit live, chat, persist a save and lose access on removal', async ({ workspace, request }, testInfo) => {
  const { owner, project, room, open } = workspace;
  const guest = await createAccount(request, 'Ravi');
  const file = await createFile(owner, project, 'counter.js', 'const count = 0;');
  const roomPath = '/rooms/' + room.id;
  const filePath = '/files/' + file.id + '/content';
  await guest.get(roomPath, 403);
  await guest.get(filePath, 403);
  const { token } = await owner.post(roomPath + '/invite', {});
  const first = await open(owner);
  const second = await open(guest, '#invite=' + encodeURIComponent(token));
  await expect(second).toHaveURL(new RegExp('/room/' + room.id + '$'));
  const { members } = await owner.get('/projects/' + project.id + '/members');
  expect(members).toContainEqual(expect.objectContaining({ id: guest.user.id, role: 'editor' }));

  await Promise.all([openFile(first, file), openFile(second, file)]);
  const message = 'Can we make this counter reusable?';
  const input = second.getByPlaceholder(/message/i);
  await input.fill(message);
  await input.press('Enter');
  await expect(first.getByText(message, { exact: true })).toBeVisible();

  const revised = [
    'export const createCounter = start => start + 1;',
    '',
    'const next = createCounter(10);',
    'console.log(next);',
  ].join('\n');
  await replaceText(first, revised);
  // A visible remote draft must not itself write to storage.
  await expect(editor(second)).toContainText('createCounter');
  await expect(second.getByLabel('Unsaved')).toBeVisible();
  expect((await guest.get(filePath)).file.content).toBe(file.content);
  await save(first);
  await expect(second.getByLabel('Unsaved')).toHaveCount(0);
  expect((await guest.get(filePath)).file.content.replaceAll('\r\n', '\n')).toBe(revised);

  await second.reload();
  await expect(editor(second)).toContainText('createCounter', { timeout: 30000 });
  await expect(second.getByText(message, { exact: true })).toHaveCount(1);
  await expect(first.getByText(guest.user.username + ' joined')).toHaveCount(0);
  await first.screenshot({ path: testInfo.outputPath('workspace-desktop.png'), animations: 'disabled' });
  await second.setViewportSize({ width: 390, height: 844 });
  await second.reload();
  await expect(editor(second)).toContainText('createCounter', { timeout: 30000 });
  await expect(second.getByText('Connected', { exact: true })).toBeVisible();
  await expect(editor(second)).toBeVisible();
  await expect.poll(() => second.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await expect.poll(() => second.getByRole('navigation', { name: 'Workspace tools' }).evaluate(node => node.scrollWidth <= node.clientWidth)).toBe(true);
  await second.screenshot({ path: testInfo.outputPath('workspace-mobile.png'), animations: 'disabled' });

  await owner.remove('/projects/' + project.id + '/members/' + guest.user.id);
  await expect(second.getByText('Offline', { exact: true })).toBeVisible();
  await guest.get(filePath, 403);
  await guest.post(roomPath + '/join', { token }, 403);
});

test('create nested files, rename the folder, take a snapshot and export the updated tree', async ({ workspace }) => {
  const { owner, project, open } = workspace;
  const page = await open(owner);
  await page.getByTitle('New folder', { exact: true }).click();
  await page.getByLabel('New folder', { exact: true }).fill('src');
  await page.getByTitle('Confirm', { exact: true }).click();
  await entry(page, '/src').hover();
  await page.getByTitle('New file in src').click();
  await page.getByLabel('New file in src').fill('index.js');
  await page.getByTitle('Confirm', { exact: true }).click();
  await expect(page.getByLabel('Editing index.js')).toBeAttached({ timeout: 30000 });
  const source = 'export const greeting = "Welcome";';
  await replaceText(page, source);
  await save(page);

  await entry(page, '/src').hover();
  await page.getByTitle('Rename src').click();
  await page.getByLabel('Rename folder').fill('lib');
  await page.getByTitle('Confirm', { exact: true }).click();
  await expect(entry(page, '/lib/index.js')).toBeVisible();
  const { files } = await owner.get('/files/tree/' + project.id);
  const file = files.find(item => item.path === '/lib/index.js');
  expect(file).toBeTruthy();

  await button(page, 'History').click();
  await page.getByRole('button', { name: /snapshot/i }).click();
  await expect.poll(async () => {
    const { versions } = await owner.get('/history/' + file.id);
    return versions.map(v => v.content);
  }).toEqual([source]);

  const ready = page.waitForEvent('download');
  await page.getByTitle('Download project ZIP').click();
  const archive = await ready;
  expect(archive.suggestedFilename()).toMatch(/\.zip$/);
  const frontend = createRequire(path.join(__dirname, '../frontend/package.json'));
  const { unzipSync, strFromU8 } = frontend('fflate');
  const entries = unzipSync(await readFile(await archive.path()));
  expect(strFromU8(entries['lib/index.js'])).toBe(source);
  expect(entries['src/index.js']).toBeUndefined();
});

test('two collaborators draw, undo, export and join a voice call with synthetic media', async ({ workspace, request }) => {
  const { owner, project, open } = workspace;
  const guest = await createAccount(request, 'Sam');
  await owner.post('/projects/' + project.id + '/members', { userId: guest.user.id });
  const first = await open(owner);
  const second = await open(guest);
  const board = page => page.getByLabel('Shared whiteboard');
  for (const page of [first, second]) {
    await button(page.locator('.file-tabs'), 'Whiteboard').click();
    await expect(board(page)).toBeVisible();
  }
  const box = await board(first).boundingBox();
  await first.mouse.move(box.x + box.width * 0.25, box.y + box.height * 0.25);
  await first.mouse.down();
  await first.mouse.move(box.x + box.width * 0.75, box.y + box.height * 0.75, { steps: 5 });
  await first.mouse.up();
  const lines = board(second).locator(':scope > polyline');
  await expect(lines).toHaveCount(1);
  const download = second.waitForEvent('download');
  await button(second, 'Save SVG').click();
  const svg = await readFile(await (await download).path(), 'utf8');
  expect(svg).toContain('<polyline');
  expect(svg).not.toContain('data-previews');
  await button(first, 'Undo').click();
  await expect(lines).toHaveCount(0);

  for (const page of [first, second]) {
    await page.evaluate(() => {
      // Never request a real microphone, screen, or public STUN server.
      const context = new AudioContext();
      const microphone = context.createMediaStreamDestination().stream;
      const display = document.createElement('canvas').captureStream();
      window.callTest = { context, microphone, display };
      Object.defineProperty(navigator, 'mediaDevices', { value: {
        getUserMedia: async () => microphone,
        getDisplayMedia: async () => display,
      } });
      window.RTCPeerConnection = class extends RTCPeerConnection {
        constructor() {
          super({ iceServers: [] });
          window.callTest.pc = this;
        }
      };
    });
    await button(page, 'Join voice call').click();
    await expect(button(page, 'Leave call')).toBeVisible();
  }
  for (const page of [first, second]) {
    await expect(page.getByText('In call · 2')).toBeVisible();
    await expect.poll(() => page.evaluate(() => {
      const { pc } = window.callTest;
      return !!pc?.remoteDescription && pc.signalingState === 'stable';
    })).toBe(true);
  }
  await button(first, 'Mute').click();
  expect(await first.evaluate(() => window.callTest.microphone.getAudioTracks()[0].enabled)).toBe(false);
  await button(first, 'Share screen').click();
  await expect(second.getByText(owner.user.username + ' is sharing')).toBeVisible();
  await button(first, 'Leave call').click();
  await expect(second.getByText('In call · 1')).toBeVisible();
  await expect(second.locator('video')).toHaveCount(0);
  expect(await first.evaluate(() => {
    const { microphone, display } = window.callTest;
    return [...microphone.getTracks(), ...display.getTracks()].every(track => track.readyState === 'ended');
  })).toBe(true);
});

test('quick open, draft recovery, Markdown, search, reviews and snapshot comparison', async ({ workspace }) => {
  const { owner, project, open } = workspace;
  const file = await createFile(owner, project, 'notes.md', '# Notes');
  await createFile(owner, project, 'main.js', 'const total = 0;');
  const page = await open(owner);
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.keyboard.press('ControlOrMeta+k');
  const find = page.getByRole('combobox', { name: 'Find files and commands' });
  await find.fill('notes');
  await find.press('Enter');
  await expect(editor(page)).toContainText('Notes');
  await replaceText(page, '# Draft title');
  await entry(page, '/main.js').click();
  await expect(editor(page)).toContainText('total');
  await button(page, 'notes.md').last().click();
  await expect(editor(page)).toContainText('Draft title');
  page.once('dialog', dialog => dialog.accept());
  await page.reload();
  await expect(editor(page)).toContainText('Draft title', { timeout: 30000 });
  expect((await owner.get('/files/' + file.id + '/content')).file.content).toBe('# Notes');
  await button(page, 'Preview').click();
  await expect(page.getByRole('heading', { name: 'Draft title' })).toBeVisible();
  await save(page);
  await button(page, 'History').click();
  await page.getByLabel('Snapshot name').fill('Before edits');
  await button(page, '+ Snapshot').click();
  await expect(button(page, 'Compare')).toBeVisible();
  await replaceText(page, '# Updated title');
  await save(page);
  await button(page, 'Compare').click();
  await expect(page.locator('.compare .monaco-diff-editor')).toBeVisible();
  await page.getByRole('dialog').getByRole('button', { name: 'Close' }).click();
  page.once('dialog', dialog => dialog.accept());
  await button(page, 'Restore').click();
  await expect(editor(page)).toContainText('Draft title');
  await page.keyboard.press('ControlOrMeta+Shift+f');
  await page.getByLabel('Search project').fill('total');
  await page.getByRole('button', { name: /main.js · 1/ }).click();
  await expect(editor(page)).toContainText('total');
  await button(page, 'Review').click();
  await button(page, '+ Comment').click();
  await page.getByRole('spinbutton').fill('1');
  await page.getByPlaceholder('Leave feedback…').fill('Check initial value');
  await button(page, 'Save comment').click();
  await expect(page.getByRole('paragraph').filter({ hasText: 'Check initial value' })).toBeVisible();
  await button(page, 'Resolve').click();
  await expect(page.getByRole('paragraph').filter({ hasText: 'Check initial value' })).toHaveCount(0);
  await button(page, 'Settings').click();
  await page.getByLabel('Auto save', { exact: true }).check();
  await replaceText(page, 'const total = 1;');
  await expect(page.getByLabel('Unsaved')).toHaveCount(0);
  expect(errors).toEqual([]);
});
