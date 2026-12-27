import { beforeEach, describe, expect, it, vi } from 'vitest';
import { randomUUID } from 'node:crypto';
import { backend, useRoute } from './api';

const File = backend('./models/File');
const Project = backend('./models/Project');

describe('Workspace files', () => {
  const { account, request } = useRoute('files');
  const projectId = randomUUID();
  const file = { id: randomUUID(), project_id: projectId, name: 'app.js', content: 'hello', type: 'file' };

  beforeEach(() => {
    vi.spyOn(Project, 'isMember').mockResolvedValue(true);
    vi.spyOn(File, 'findById').mockResolvedValue(file);
    vi.spyOn(File, 'create').mockResolvedValue(file);
    vi.spyOn(File, 'updateContent').mockResolvedValue(file);
  });

  it.each([
    ['index.js', 'javascript'], ['APP.TSX', 'typescript'], ['main.py', 'python'],
    ['test.unknown', 'plaintext'], ['constructor', 'plaintext'],
  ])('detects the language of %s', (name, language) => {
    expect(File.detectLanguage(name)).toBe(language);
  });

  it.each(['', '..', 'src/app.ts', 'bad\\file', 'CON.txt', 'nul', 'bad\0name'])(
    'rejects invalid path component %j', async name => {
      expect((await request('POST', '/', { projectId, name })).status).toBe(400);
      expect(File.create).not.toHaveBeenCalled();
    }
  );

  it('discards client paths, checks membership and uses normalized metadata', async () => {
    const { status } = await request('POST', '/', { projectId, name: ' app.js ', path: 'ignored' });
    expect(status).toBe(201);
    expect(Project.isMember).toHaveBeenCalledWith(projectId, account.id);
    expect(File.create).toHaveBeenCalledWith({ projectId, name: 'app.js', type: 'file', content: '' });
  });

  it('rejects unauthorized writers and malformed revision data before reaching storage', async () => {
    Project.isMember.mockResolvedValue(false);
    expect((await request('PUT', '/' + file.id, { content: 'edit' })).status).toBe(403);
    Project.isMember.mockResolvedValue(true);
    for (const body of [{}, { content: null }, { content: 'x', expectedUpdatedAt: 'invalid' }]) {
      expect((await request('PUT', '/' + file.id, body)).status).toBe(400);
    }
    expect(File.updateContent).not.toHaveBeenCalled();
  });

  it('keeps intentional empty writes and returns the current file for stale edits', async () => {
    const expectedUpdatedAt = new Date().toISOString();
    File.updateContent.mockResolvedValue(undefined);
    const { status, body } = await request('PUT', '/' + file.id, { content: '', expectedUpdatedAt });
    expect(File.updateContent).toHaveBeenCalledWith(file.id, '', new Date(expectedUpdatedAt));
    expect(status).toBe(409);
    expect(body.file).toEqual(file);
  });
});
