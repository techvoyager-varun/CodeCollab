'use client';
import { useState, useRef, useEffect } from 'react';

export default function Terminal({ output, onClose, onRunWithInput, onSendStdin, onClear, onKill, socket, onDiagnoseError }) {
  const [height, setHeight] = useState(220);
  const [shell, setShell] = useState(false);
  const [stdin, setStdin] = useState('');
  const [command, setCommand] = useState('');
  const [transcript, setTranscript] = useState('');
  const [ready, setReady] = useState(false);
  const drag = useRef(null);
  const log = useRef(null);

  useEffect(() => {
    if (log.current) log.current.scrollTop = log.current.scrollHeight;
  }, [output, transcript, shell]);

  useEffect(() => {
    if (!socket || !shell) return;
    function append(data) {
      setTranscript(prev => (prev + data).slice(-1024 * 1024));
    }
    socket.on('terminal-output', append);
    socket.on('terminal-ready', setReady);
    socket.emit('terminal-init');
    return () => {
      socket.off('terminal-output', append);
      socket.off('terminal-ready', setReady);
      if (socket.connected) socket.emit('terminal-close');
    };
  }, [socket, shell]);

  function enterShell() {
    setTranscript('');
    setCommand('');
    setReady(false);
    if (shell) socket.emit('terminal-init');
    else setShell(true);
  }

  function submit(event) {
    event.preventDefault();
    if (shell) {
      if (!ready || !command.trim()) return;
      socket.emit('terminal-input', command + '\n');
      setTranscript(prev => prev + '$ ' + command + '\n');
      setCommand('');
    } else {
      if (output?.running) onSendStdin(stdin);
      else onRunWithInput(stdin);
      setStdin('');
    }
  }

  function resize(value) {
    setHeight(Math.min(650, Math.max(140, value)));
  }

  const button = 'px-2 py-1 rounded-sm hover:bg-brand-surface2 aria-pressed:text-brand-accent aria-pressed:bg-brand-accentMuted disabled:opacity-50';
  return (
    <section className="border-t border-brand-border flex flex-col min-w-0 shrink-0 bg-brand-base text-xs"
      style={{ height, maxHeight: '65%' }} aria-label="Terminal">
      <div
        role="separator" aria-label="Resize terminal" aria-orientation="horizontal" tabIndex={0}
        aria-valuenow={height} aria-valuemin={140} aria-valuemax={650}
        className="h-1.5 cursor-ns-resize hover:bg-brand-accent shrink-0 touch-none transition-colors"
        onPointerDown={e => {
          e.currentTarget.setPointerCapture(e.pointerId);
          drag.current = { height, y: e.clientY };
        }}
        onPointerMove={e => {
          if (drag.current) resize(drag.current.height + drag.current.y - e.clientY);
        }}
        onLostPointerCapture={() => { drag.current = null; }}
        onKeyDown={e => {
          if (e.key === 'ArrowUp') resize(height + 40);
          if (e.key === 'ArrowDown') resize(height - 40);
        }}
      />
      <div className="px-2 py-1 flex items-center justify-between border-b border-brand-border shrink-0 bg-brand-surface1 flex-wrap gap-1">
        <div className="flex gap-1">
          <button onClick={() => setShell(false)} className={button} aria-pressed={!shell}>Runner</button>
          <button onClick={() => { if (!shell) enterShell(); }} className={button} aria-pressed={shell}>Shell</button>
        </div>
        <div className="flex gap-1">
          {shell ? (
            <button onClick={enterShell} className={button} title="Reload saved project files">Restart</button>
          ) : (
            <>
              <button onClick={onKill} disabled={!output?.running} className={button + ' text-brand-error'}>Stop</button>
              <button onClick={onClear} disabled={output?.running} className={button}>Clear</button>
            </>
          )}
          <button onClick={onClose} className={button} aria-label="Close terminal">✕</button>
        </div>
      </div>

      <div ref={log} className="flex-1 min-h-0 p-3 overflow-auto font-mono" role="log">
        {shell ? (
          <pre className="whitespace-pre-wrap break-all">{transcript || 'Loading saved files…'}</pre>
        ) : (
          <>
            {!output && <p className="text-brand-text3">Run the open file on this computer.</p>}
            {output?.running && <p className="text-brand-text3">Running…</p>}
            {output?.stdout && <pre className="whitespace-pre-wrap break-all">{output.stdout}</pre>}
            {output?.stderr && <pre className="whitespace-pre-wrap break-all text-brand-error">{output.stderr}</pre>}
            {output && !output.running && (
              <div className="mt-2 pt-2 border-t border-brand-border text-brand-text3 flex items-center justify-between flex-wrap gap-2">
                <span>Exit {output.exitCode ?? 'unknown'} · {output.executionTime ?? 0} ms
                  {output.memoryUsage > 0 && ' · ' + (output.memoryUsage / 1024 / 1024).toFixed(1) + ' MB'}
                </span>
                {output.exitCode !== 0 && output.stderr && onDiagnoseError && (
                  <button onClick={() => onDiagnoseError(output.stderr)} className={button}>Explain error</button>
                )}
              </div>
            )}
          </>
        )}
      </div>

      <form onSubmit={submit} className="shrink-0 p-2 border-t border-brand-border flex items-center gap-2 bg-brand-surface1">
        {shell ? (
          <input className="flex-1 min-w-0 px-2 py-1 font-mono border border-brand-border bg-brand-base"
            aria-label="Shell command" placeholder="Enter a command" value={command} disabled={!ready}
            maxLength={65535} onChange={e => setCommand(e.target.value)} />
        ) : (
          <textarea className="flex-1 min-w-0 px-2 py-1 font-mono border border-brand-border bg-brand-base resize-none"
            aria-label="Standard input" value={stdin} rows={Math.min(3, stdin.split('\n').length)} maxLength={65535}
            onChange={e => setStdin(e.target.value)}
            onKeyDown={e => {
              if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) submit(e);
            }}
            placeholder={output?.running ? 'Type input, then press Enter' : 'Optional standard input'} />
        )}
        {!shell && output?.running && (
          <button type="button" title="End standard input" onClick={() => socket.emit('execute-eof')} className={button}>EOF</button>
        )}
        <button type="submit" disabled={shell && !ready} className="px-3 py-1 rounded-sm bg-brand-accent text-brand-base disabled:opacity-50">
          {!shell && output?.running ? 'Send' : 'Run'}
        </button>
      </form>
    </section>
  );
}
