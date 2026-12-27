'use client';
import { useState, useEffect, useRef } from 'react';
import { api } from '@/lib/api';
import Markdown from './Markdown';

const tools = {
  ask: 'Ask', explain: 'Explain', debug: 'Debug', 'generate-tests': 'Tests', optimize: 'Optimize',
  refactor: 'Refactor', review: 'Review', document: 'Docs', flowchart: 'Flowchart',
};

export default function AIPanel({ projectId, activeFile, selection, errorPrompt }) {
  const [mode, setMode] = useState('ask');
  const [input, setInput] = useState('');
  const [messages, setMessages] = useState([]);
  const [busy, setBusy] = useState(false);
  const [lastError, setLastError] = useState(null);
  const end = useRef(null);
  const code = selection || activeFile?.content;
  if (errorPrompt !== lastError) {
    setLastError(errorPrompt);
    setMode('debug');
    setInput(errorPrompt?.text || '');
  }

  useEffect(() => {
    end.current?.scrollIntoView({ block: 'nearest' });
  }, [messages, busy]);

  async function submit(e) {
    e.preventDefault();
    if (busy || (mode === 'ask' ? !input.trim() : !code?.trim())) return;
    const question = input.trim();
    const label = mode === 'ask' ? question : tools[mode] + ' · ' + (selection ? 'selection' : activeFile.name);
    setMessages(prev => [...prev, { label, question }]);
    setBusy(true);
    try {
      const body = mode === 'ask' ? { projectId, question } : { code, language: activeFile.language, error: question };
      const { answer } = await api.post('/api/ai/' + mode, body);
      const text = mode === 'flowchart' && !answer.includes('```') ? '```mermaid\n' + answer + '\n```' : answer;
      setMessages(prev => [...prev, { text }]);
      setInput('');
    } catch (err) { setMessages(prev => [...prev, { error: err.message }]); }
    finally { setBusy(false); }
  }

  return <div className="flex flex-col h-full min-h-0 text-sm">
    <div className="flex items-center justify-between p-3">
      <h2 className="font-bold">AI assistant</h2>
      <button onClick={() => setMessages([])} disabled={busy || !messages.length} className="text-xs text-brand-text2">Clear chat</button>
    </div>
    <div className="flex gap-1 flex-wrap border-b border-brand-border px-3 pb-3">
      {Object.entries(tools).map(([id, name]) =>
        <button key={id} aria-pressed={mode === id} disabled={busy} onClick={() => setMode(id)}
          className={'px-2 py-1 text-xs border ' + (mode === id ? 'border-brand-accent text-brand-accent' : 'border-brand-border')}>{name}</button>)}
    </div>
    <div className="overflow-auto min-h-0 flex-1 p-3 space-y-3" aria-live="polite">
      {!messages.length && <p className="text-brand-text2 leading-relaxed">Ask about your project, or choose a tool to work with the selected code or current file.</p>}
      {messages.map((m, i) => <div key={i} className="break-words text-sm">
        {m.label ? <p className="text-brand-accent">{m.label}</p> : m.error ? <p className="text-brand-error">{m.error}</p> : <Markdown text={m.text} />}
      </div>)}
      {busy && <p>Thinking…</p>}
      <div ref={end} />
    </div>
    <form className="p-3 space-y-2 border-t border-brand-border" onSubmit={submit}>
      <p className="text-xs text-brand-text2">{mode === 'ask' ? 'Sends your question and project excerpts to Gemini.' :
        !activeFile ? 'Open a file first.' : 'Sends ' + (selection ? 'selected code' : activeFile.name) + ' to Gemini.'}</p>
      {['ask', 'debug'].includes(mode) && <textarea aria-label="Assistant prompt" value={input} onChange={e => setInput(e.target.value)}
        className="w-full bg-brand-surface1 border border-brand-borderActive p-2" disabled={busy}
        placeholder={mode === 'ask' ? 'Ask about your project…' : 'Paste an error (optional)'}
        onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey) submit(e); }} />}
      <button className="primary-action w-full" disabled={busy || (mode === 'ask' ? !input.trim() : !code?.trim())}>{tools[mode]}</button>
    </form>
  </div>;
}
