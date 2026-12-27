import { describe, expect, it, vi } from 'vitest';
import { randomUUID } from 'node:crypto';
import { backend, useRoute } from './api';

const { chunkText, relevantExcerpts } = backend('./services/rag');
const { PROMPTS } = backend('./services/gemini');
const Project = backend('./models/Project');

describe('Project AI context', () => {
  const { account, request } = useRoute('ai');

  it('keeps a short code block intact and preserves context across longer chunks', () => {
    const first = 'const answer = 42;';
    expect(chunkText(first)).toEqual([first]);
    const lines = Array.from({ length: 50 }, (_, i) => 'console.log(' + i + ');');
    const chunks = chunkText(lines.join('\n'), 200, 50);
    expect(chunks.length).toBeGreaterThan(1);
    expect(chunks[1].split('\n').slice(0, 2)).toEqual(chunks[0].split('\n').slice(-2));
    expect(chunks.at(-1)).toContain(lines.at(-1));
  });

  it('finds matching excerpts outside the first five files without forwarding the entire project', () => {
    const files = Array.from({ length: 7 }, (_, i) => ({ path: '/src/' + i, content: 'example' }));
    files.push({ path: '/src/login.js', content: 'x'.repeat(3000) + 'loginHandler()' });
    const result = relevantExcerpts(files, 'Where is loginHandler defined?');
    expect(result).toMatch(/^\/\/ File: \/src\/login.js/);
    expect(result).toContain('loginHandler()');
    expect(result.split('// File:')).toHaveLength(6);
    expect(result.length).toBeLessThan(2000);
  });

  it('includes source context and the user question in the real prompt', () => {
    const question = 'Why is login failing?';
    const context = '// File: auth.js\nconst login = () => {}';
    const prompt = PROMPTS.ragQuery(question, context);
    expect(prompt).toContain(question);
    expect(prompt).toContain(context);
  });

  it('requires membership before using project context', async () => {
    const projectId = randomUUID();
    vi.spyOn(Project, 'isMember').mockResolvedValue(false);
    const { status } = await request('POST', '/ask', { projectId, question: 'Explain login' });
    expect(status).toBe(403);
    expect(Project.isMember).toHaveBeenCalledWith(projectId, account.id);
  });

  it('validates request data and reports unconfigured AI without calling the provider', async () => {
    expect((await request('POST', '/ask', { question: ' ' })).status).toBe(400);
    expect((await request('POST', '/explain', { code: 1 })).status).toBe(400);
    const { status, body } = await request('POST', '/debug', { code: 'hello()' });
    expect(status).toBe(503);
    expect(body.error).toContain('GEMINI_API_KEY');
  });
});
