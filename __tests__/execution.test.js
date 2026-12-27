import { afterEach, describe, expect, it, vi } from 'vitest';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { canExecute, executeCode, executionError, startExecution, workspacePath } = require('../backend/services/executor');

afterEach(() => vi.unstubAllEnvs());

describe('local execution', () => {
  it('requires explicit opt-in and an unproxied loopback connection outside production', async () => {
    const request = { socket: { remoteAddress: '127.0.0.1' }, headers: {} };
    vi.stubEnv('ENABLE_LOCAL_EXECUTION', undefined);
    expect(canExecute(request)).toBe(false);
    expect((await executeCode('javascript', 'console.log(42)')).stderr).toMatch(/disabled/);
    vi.stubEnv('ENABLE_LOCAL_EXECUTION', 'true');
    expect(canExecute(request)).toBe(true);
    expect(canExecute({ ...request, headers: { 'x-forwarded-for': 'proxy' } })).toBe(false);
    expect(canExecute({ ...request, socket: { remoteAddress: '192.0.2.1' } })).toBe(false);
    vi.stubEnv('NODE_ENV', 'production');
    expect(canExecute(request)).toBe(false);
  });

  it('accepts project-relative names and rejects invalid path components on all platforms', () => {
    expect(workspacePath('root', '/lib/index.js')).toBe(path.join('root', 'lib', 'index.js'));
    for (const name of ['..', '/a/../b', '//root', 'a\\b', 'C:/file', '/nul.txt', 'a/', 'a/.']) {
      expect(() => workspacePath('root', name)).toThrow();
    }
  });

  it('checks the language and input bounds before creating a process', () => {
    expect(executionError({ language: 'constructor', code: 'example' })).toMatch(/Unsupported/);
    expect(executionError({ language: 'javascript', code: 'x', stdin: 'é'.repeat(40000) })).toMatch(/64 KiB/);
  });

  it('preserves UTF-8 input and returns the process exit code', async () => {
    vi.stubEnv('ENABLE_LOCAL_EXECUTION', 'true');
    const result = await executeCode('javascript', 'process.stdin.pipe(process.stdout); process.exitCode = 2;', 'hello ☀');
    expect(result).toMatchObject({ stdout: 'hello ☀', stderr: '', exitCode: 2 });
  }, 15000);

  it('supports interactive input followed by EOF without timing out', async () => {
    vi.stubEnv('ENABLE_LOCAL_EXECUTION', 'true');
    let stdout = '';
    const exit = await new Promise(resolve => {
      const job = startExecution('javascript', 'process.stdin.pipe(process.stdout)', event => {
        if (event.type === 'stdout') stdout += event.data;
        if (event.type === 'exit') resolve(event);
      });
      job.input('line one');
      job.end();
      job.input('ignored');
    });
    expect(exit.exitCode).toBe(0);
    expect(stdout).toBe('line one\n');
  }, 15000);
});
