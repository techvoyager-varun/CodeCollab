const { spawn } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const pidusage = require('pidusage');

const DISABLED_MESSAGE = 'Host execution is disabled. Only enable it on a trusted local development machine.';
const MAX_OUTPUT = 64 * 1024;
const IS_WINDOWS = process.platform === 'win32';

// These processes have the privileges of the backend user. A temporary cwd
// and a minimal environment are hygiene measures, not a sandbox.
function localExecutionEnabled() {
  return process.env.ENABLE_LOCAL_EXECUTION === 'true' && process.env.NODE_ENV !== 'production';
}

function canExecute(request) {
  return localExecutionEnabled()
    && ['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(request.socket.remoteAddress)
    && !request.headers['x-forwarded-for'] && !request.headers.forwarded;
}

const LANGUAGE_CONFIG = {
  javascript: { ext: 'js', cmd: process.execPath },
  python: { ext: 'py', cmd: IS_WINDOWS ? 'python' : 'python3' },
  typescript: { ext: 'ts', cmd: process.execPath, args: ['--experimental-strip-types'] },
  ruby: { ext: 'rb', cmd: 'ruby' },
  php: { ext: 'php', cmd: 'php' },
  shell: { ext: 'sh', cmd: IS_WINDOWS ? 'bash' : 'sh' },
  go: { ext: 'go', cmd: 'go', args: ['run'] },
  c: { ext: 'c', compiler: 'gcc', args: ['-O2'] },
  cpp: { ext: 'cpp', compiler: 'g++', args: ['-O2', '-std=c++17'] },
  java: { ext: 'java', cmd: 'java' },
  rust: { ext: 'rs', compiler: 'rustc' },
  swift: { ext: 'swift', cmd: 'swift' },
  perl: { ext: 'pl', cmd: 'perl' },
  r: { ext: 'r', cmd: 'Rscript' },
  scala: { ext: 'scala', cmd: 'scala' },
  haskell: { ext: 'hs', cmd: 'runhaskell' },
  dart: { ext: 'dart', cmd: 'dart' },
};

function executionError({ code, language, stdin = '' } = {}) {
  if (typeof code !== 'string' || !code || Buffer.byteLength(code) > 1024 * 1024) {
    return 'Provide code up to 1 MiB.';
  }
  if (typeof language !== 'string' || !Object.hasOwn(LANGUAGE_CONFIG, language)) {
    return 'Unsupported execution language.';
  }
  if (typeof stdin !== 'string' || Buffer.byteLength(stdin) > 65536) {
    return 'Standard input must be at most 64 KiB.';
  }
}

// Only materialize server-side file records into a fresh, private directory.
// Database paths use a single leading slash, including on Windows.
function workspacePath(directory, filename) {
  const parts = filename.replace(/^\//, '').split('/');
  if (parts.some(part => !part || /[\\:\x00-\x1f]|[. ]$/.test(part)
      || /^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i.test(part))) {
    throw new Error('Invalid project file path.');
  }
  return path.join(directory, ...parts);
}

function workspace(files = []) {
  const cwd = fs.mkdtempSync(path.join(os.tmpdir(), 'codecollab-'));
  const cleanup = () => fs.rm(cwd, { recursive: true, force: true, maxRetries: 3 }, err => {
    if (err) console.warn('[EXECUTE] Temporary workspace cleanup failed:', err.code);
  });
  try {
    for (const file of files) {
      const target = workspacePath(cwd, file.path);
      fs.mkdirSync(path.dirname(target), { recursive: true });
      fs.writeFileSync(target, file.content ?? '', { flag: 'wx' });
    }
    const env = { HOME: cwd, USERPROFILE: cwd, TMPDIR: cwd, TEMP: cwd, TMP: cwd, TERM: 'xterm-256color' };
    for (const key of ['PATH', 'PATHEXT', 'SystemRoot', 'WINDIR', 'LANG']) {
      if (process.env[key]) env[key] = process.env[key];
    }
    return { options: { cwd, env, windowsHide: true }, cleanup };
  } catch (error) {
    cleanup();
    throw error;
  }
}

// REST ends stdin immediately. Socket clients can send input during compilation.
function startExecution(language, code, emit, stdin) {
  const started = Date.now();
  let child, timer, metrics, work;
  let peakMemory = 0;
  let finished = false;
  let compiling = false;
  let bytes = 0;
  let pending = stdin ?? '';
  let ended = stdin !== undefined;

  function finish(exitCode, error) {
    if (finished) return;
    finished = true;
    clearTimeout(timer);
    clearInterval(metrics);
    if (child?.pid && child.exitCode == null && !child.killed) child.kill('SIGKILL');
    work?.cleanup();
    if (error) emit({ type: 'stderr', data: error });
    emit({ type: 'exit', exitCode, executionTime: Date.now() - started, memoryUsage: peakMemory });
  }

  function launch(cmd, args, build) {
    compiling = build;
    child = spawn(cmd, args, work.options);
    const limit = build || stdin !== undefined ? 10 : 120;
    timer = setTimeout(() => finish(124, 'Execution timed out (' + limit + 's limit).'), limit * 1000);
    for (const type of ['stdout', 'stderr']) {
      child[type].setEncoding('utf8').on('data', data => {
        if (finished) return;
        bytes += Buffer.byteLength(data);
        if (bytes > MAX_OUTPUT) return finish(1, 'Output exceeded 64 KiB.');
        emit({ type, data });
      });
    }
    child.on('error', err => finish(1, err.code === 'ENOENT' ? 'Runtime unavailable: ' + cmd : err.message));
    // A process may stop reading input before its last write completes.
    child.stdin.on('error', () => {});
    child.on('close', exitCode => {
      if (finished) return;
      clearTimeout(timer);
      if (build && exitCode === 0) {
        try {
          launch(binary, [], false);
        } catch (error) {
          finish(1, error.message);
        }
      } else {
        finish(exitCode ?? 1);
      }
    });
    if (build) return child.stdin.end();

    if (ended) child.stdin.end(pending);
    else if (pending) child.stdin.write(pending);
    if (child.pid) {
      metrics = setInterval(async () => {
        try {
          peakMemory = Math.max(peakMemory, (await pidusage(child.pid)).memory);
        } catch {
          // Processes can exit between samples.
        }
      }, 250);
    }
  }

  let binary;
  try {
    const error = localExecutionEnabled() ? executionError({ language, code, stdin }) : DISABLED_MESSAGE;
    if (error) return finish(1, error);
    const { cmd, compiler, ext, args = [] } = LANGUAGE_CONFIG[language];
    const filename = 'main.' + ext;
    work = workspace([{ path: filename, content: code }]);
    if (compiler) {
      binary = path.join(work.options.cwd, IS_WINDOWS ? 'main.exe' : 'main.out');
      launch(compiler, [...args, filename, '-o', binary], true);
    } else {
      launch(cmd, [...args, filename], false);
    }
  } catch (error) {
    finish(1, error.message);
  }

  return {
    input(text) {
      if (finished || ended || typeof text !== 'string' || text.length > 65536) return;
      if (compiling) {
        if (pending.length + text.length <= 65536) pending += text + '\n';
      } else if (child.stdin.writable) {
        child.stdin.write(text + '\n');
      }
    },
    end() {
      if (finished || ended) return;
      ended = true;
      if (!compiling) child.stdin.end();
    },
    stop: () => finish(130),
  };
}

function executeCode(language, code, stdin = '') {
  return new Promise(resolve => {
    let stdout = '', stderr = '';
    startExecution(language, code, ({ type, data, ...stats }) => {
      if (type === 'stdout') stdout += data;
      if (type === 'stderr') stderr += data;
      if (type === 'exit') resolve({ stdout, stderr, ...stats });
    }, stdin);
  });
}

function startShell(files, output, onClose) {
  if (!localExecutionEnabled()) throw new Error(DISABLED_MESSAGE);
  const work = workspace(files);
  let child;
  try {
    child = IS_WINDOWS
      ? spawn('powershell.exe', ['-NoLogo', '-NoProfile'], work.options)
      : spawn('bash', ['--noprofile', '--norc'], work.options);
  } catch (error) {
    work.cleanup();
    throw error;
  }

  let stopped = false;
  let bytes = 0;
  const timer = setTimeout(() => stop('Shell session expired.'), 30 * 60 * 1000);
  function stop(message) {
    if (stopped) return;
    stopped = true;
    clearTimeout(timer);
    if (child.pid && child.exitCode == null) child.kill('SIGKILL');
    work.cleanup();
    if (message) output('\r\n' + message + '\r\n');
    onClose?.();
  }
  for (const stream of [child.stdout, child.stderr]) {
    stream.setEncoding('utf8').on('data', data => {
      if (stopped) return;
      bytes += Buffer.byteLength(data);
      if (bytes > 1024 * 1024) return stop('Shell output exceeded 1 MiB.');
      output(data);
    });
  }
  child.stdin.on('error', () => {});
  child.on('error', () => stop('Could not start the local shell.'));
  child.on('close', code => stop('Shell exited with code ' + code + '.'));
  return {
    stop,
    input(text) {
      if (!stopped && typeof text === 'string' && text.length <= 65536 && child.stdin.writable) {
        child.stdin.write(text);
      }
    },
  };
}

module.exports = {
  canExecute, localExecutionEnabled, DISABLED_MESSAGE,
  executionError, executeCode, startExecution, startShell, workspacePath,
};
