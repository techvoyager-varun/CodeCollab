import { test, expect } from '@playwright/test';

const owner = { id: 'owner-id', username: 'Ada', role: 'owner' };
const teammate = { id: 'teammate-id', username: 'Grace', role: 'editor' };

async function mockDashboard(page) {
  let members = [owner];
  let projects = [
    { id: 'demo', owner_id: owner.id, owner_name: owner.username, name: 'Zebra', language: 'python' },
    { id: 'shared', owner_id: teammate.id, owner_name: teammate.username, name: 'Alpha', language: 'cpp' },
  ];
  await page.route('**/api/**', async route => {
    const request = route.request();
    const url = new URL(request.url());
    const action = `${request.method()} ${url.pathname}`;
    const respond = (json, status = 200) => route.fulfill({
      json, status, headers: { 'access-control-allow-origin': '*' },
    });
    if (action === 'POST /api/auth/login') return respond({ token: 'test-session', user: owner });
    if (request.headers().authorization !== 'Bearer test-session') return respond({ error: 'Unauthorized' }, 401);
    switch (action) {
      case 'GET /api/auth/me':
        return respond({ user: owner });
      case 'GET /api/projects':
        return respond({ projects });
      case 'POST /api/projects': {
        const project = { ...request.postDataJSON(), id: 'new', owner_id: owner.id };
        projects.unshift(project);
        return respond({ project }, 201);
      }
      case 'PUT /api/projects/new': {
        const project = { ...projects[0], ...request.postDataJSON() };
        projects[0] = project;
        return respond({ project });
      }
      case 'DELETE /api/projects/new':
        projects = projects.filter(project => project.id !== 'new');
        return respond({ message: 'Deleted' });
      case 'GET /api/projects/demo/members':
        return respond({ members });
      case 'GET /api/auth/search':
        return respond({ users: url.searchParams.get('q') === 'gr' ? [teammate] : [] });
      case 'POST /api/projects/demo/members':
        if (request.postDataJSON().userId === teammate.id) members.push(teammate);
        return respond({ members });
      case 'DELETE /api/projects/demo/members/teammate-id':
        members = [owner];
        return respond({ members });
      default:
        return respond({ error: `Unexpected request ${action}` }, 404);
    }
  });
}

async function dashboard(page) {
  await mockDashboard(page);
  await page.addInitScript(() => localStorage.setItem('codecollab-token', 'test-session'));
  await page.goto('/dashboard');
  await expect(page.getByRole('button', { name: 'Open Zebra' })).toBeVisible();
}

test('login accepts room destinations only and preserves them through sign-up', async ({ page }) => {
  await mockDashboard(page);
  const room = '/room/ed930a2e-7e14-4fb1-b4ae-8fa865cb1608';
  await page.goto(`/login?next=${encodeURIComponent(room)}`);
  await page.getByRole('link', { name: 'Sign up' }).click();
  await expect(page.getByRole('link', { name: 'Log in' })).toHaveAttribute('href', `/login?next=${encodeURIComponent(room)}`);
  await page.goto('/login?next=https%3A%2F%2Fexample.com');
  await page.getByLabel('Email').fill('ada@example.com');
  await page.getByLabel('Password', { exact: true }).fill('test-password');
  await page.getByRole('button', { name: 'Log in' }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
  await page.getByRole('button', { name: 'Log out' }).click();
  await expect(page).toHaveURL(/\/login$/);
});

test('search, owner filters, sorting and stars work on mobile', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 760 });
  await dashboard(page);
  const cards = page.getByRole('article');
  await expect(cards.first()).toContainText('Zebra');
  await page.getByLabel('Sort projects').selectOption('name');
  await expect(cards.first()).toContainText('Alpha');
  await page.getByLabel('Search projects').fill('C++');
  await expect(cards).toHaveCount(1);
  await expect(page.getByRole('button', { name: 'Edit Alpha' })).toHaveCount(0);
  await page.getByLabel('Filter projects').selectOption('owned');
  await page.getByRole('button', { name: 'Clear filters' }).click();
  await page.getByRole('button', { name: 'Star Zebra' }).click();
  await page.reload();
  await page.getByLabel('Filter projects').selectOption('starred');
  await expect(cards).toHaveCount(1);
  await expect(cards.first()).toContainText('Zebra');
  expect(await page.evaluate(() => document.body.scrollWidth <= innerWidth)).toBe(true);
});

test('owner can create, rename and deliberately delete a project', async ({ page }) => {
  await dashboard(page);
  await page.getByRole('button', { name: 'New project' }).click();
  await page.getByLabel('Project name').fill('   ');
  await expect(page.getByRole('button', { name: 'Create', exact: true })).toBeDisabled();
  await page.getByLabel('Project name').fill('  Workshop  ');
  await page.getByRole('combobox', { name: 'Language' }).selectOption('go');
  await page.getByRole('button', { name: 'Create', exact: true }).click();
  await page.getByRole('button', { name: 'Edit Workshop' }).click();
  await page.getByLabel('Project name').fill('Conference');
  await page.getByRole('button', { name: 'Save changes' }).click();
  await page.getByRole('button', { name: 'Edit Conference' }).click();
  await page.getByRole('button', { name: 'Delete project' }).click();
  await page.getByRole('button', { name: 'Delete permanently' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.getByRole('article')).toHaveCount(2);
});

test('owner can add and remove collaborators by username', async ({ page }) => {
  await dashboard(page);
  await page.getByRole('button', { name: 'Members of Zebra' }).click();
  await page.getByLabel('Add an editor').fill('gr');
  await page.getByRole('button', { name: 'Add Grace' }).click();
  await expect(page.getByRole('heading', { name: 'Members (2)' })).toBeVisible();
  await page.getByRole('button', { name: 'Remove Grace' }).click();
  await page.getByRole('button', { name: 'Remove editor' }).click();
  await expect(page.getByRole('heading', { name: 'Members (1)' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Members of Zebra' })).toHaveText('1 member');
});
