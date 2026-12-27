'use client';
import { useEffect, useRef, useState } from 'react';
import { Command, FileText, Search } from 'lucide-react';

export default function QuickOpen({ commands, files, open, close }) {
  const [query, setQuery] = useState('');
  const [index, setIndex] = useState(0);
  const ref = useRef(null);
  const entries = [
    ...files.filter(f => f.type === 'file').map(f => ({ label: f.path, run: () => open(f.id), file: true })),
    ...commands,
  ].filter(item => !item.disabled && item.label.toLowerCase().includes(query.trim().toLowerCase()));

  useEffect(() => {
    const dialog = ref.current;
    dialog.showModal();
    return () => dialog.close();
  }, []);
  useEffect(() => {
    ref.current.querySelector('[aria-selected=true]')?.scrollIntoView({ block: 'nearest' });
  }, [index, query]);
  function choose(entry) {
    if (!entry) return;
    close();
    entry.run();
  }
  function handleKey(e) {
    if (!entries.length) return;
    if (e.key === 'Enter') {
      e.preventDefault();
      choose(entries[index]);
    }
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      setIndex((index + (e.key === 'ArrowDown' ? 1 : -1) + entries.length) % entries.length);
    }
  }

  return <dialog ref={ref} className="palette" onCancel={close} aria-label="Quick open">
    <div className="flex items-center gap-3 px-4 py-3 border-b border-brand-border">
      <Search size={17} />
      <input autoFocus role="combobox" aria-expanded="true" aria-controls="results" aria-autocomplete="list"
        aria-activedescendant={entries.length ? 'result-' + index : undefined}
        aria-label="Find files and commands" placeholder="Find files and commands…" value={query}
        onChange={e => { setQuery(e.target.value); setIndex(0); }} onKeyDown={handleKey}
        className="min-w-0 grow outline-none text-base" />
      <button onClick={close}>Esc</button>
    </div>
    <div id="results" role="listbox" className="max-h-[55dvh] overflow-auto p-2">
      {!entries.length && <p className="p-4 text-brand-text2">No matching files or commands.</p>}
      {entries.map((entry, i) => <button id={'result-' + i} role="option" aria-selected={i === index}
        className="flex items-center gap-3 w-full text-left px-3 py-2" tabIndex={-1}
        key={entry.label} onClick={() => choose(entry)}>
        {entry.file ? <FileText size={15} /> : <Command size={15} />}
        <span className="grow truncate">{entry.label}</span>
        <kbd className="text-brand-text3">{entry.shortcut}</kbd>
      </button>)}
    </div>
  </dialog>;
}
