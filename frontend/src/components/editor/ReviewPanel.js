'use client';
import { useState } from 'react';

export default function ReviewPanel({ comments, onAddComment, onDeleteComment, activeFile, onSelectLine,
  initialLine, userId, isOwner }) {
  const [text, setText] = useState('');
  const [line, setLine] = useState(initialLine?.lineNumber || '');
  const [previous, setPrevious] = useState(initialLine);
  const [busy, setBusy] = useState(false);
  const [adding, setAdding] = useState(!!initialLine);
  if (previous !== initialLine) {
    setPrevious(initialLine);
    setLine(initialLine?.lineNumber || '');
    setAdding(!!initialLine);
  }
  if (!activeFile || activeFile.deleted) return <p className="p-4">Open a file to review it.</p>;

  async function submit(e) {
    e.preventDefault();
    if (!text.trim() || !line || busy) return;
    setBusy(true);
    if (await onAddComment(Number(line), text)) {
      setText('');
      setLine('');
      setAdding(false);
    }
    setBusy(false);
  }

  return <section className="p-4 overflow-auto space-y-4">
    <div className="flex justify-between items-center">
      <h2 className="font-bold">Code review</h2>
      <button className="text-brand-accent" onClick={() => setAdding(!adding)}>{adding ? 'Cancel' : '+ Comment'}</button>
    </div>
    {adding && <form onSubmit={submit} className="space-y-2">
      <label className="flex gap-3 items-center">Line
        <input type="number" min="1" max={activeFile.content.split('\n').length} required value={line}
          onChange={e => setLine(e.target.value)} className="border border-brand-borderActive w-24 px-2 py-1" />
      </label>
      <textarea aria-label="Comment" autoFocus className="w-full border border-brand-borderActive p-2" rows="4"
        value={text} onChange={e => setText(e.target.value)} maxLength={4000} placeholder="Leave feedback…" required />
      <button disabled={busy || !text.trim()} className="primary-action w-full">Save comment</button>
    </form>}
    {!comments.length && <p className="text-sm text-brand-text2">Click a line number to start a review.</p>}
    {comments.map(c => <div className="p-3 bg-brand-surface1 space-y-2" key={c.id}>
      <div className="flex items-center gap-2 text-xs">
        <button className="text-brand-accent" onClick={() => onSelectLine(c.line_number)}>Line {c.line_number}</button>
        <span className="text-brand-text3 truncate">{c.username}</span>
        {(isOwner || c.user_id === userId) && <button className="ml-auto" onClick={() => onDeleteComment(c.id)}>Resolve</button>}
      </div>
      <p className="whitespace-pre-wrap break-words">{c.comment}</p>
    </div>)}
  </section>;
}
