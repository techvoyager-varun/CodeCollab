'use client';
import { useState, useEffect } from 'react';
import { api } from '@/lib/api';

export default function ProjectSearch({ projectId, onOpen }) {
  const [query, setQuery] = useState('');
  const [response, setResponse] = useState({});
  const term = query.trim();
  useEffect(() => {
    if (!term) return;
    let active = true;
    const timer = setTimeout(async () => {
      try {
        const { results } = await api.get('/api/files/search/' + projectId + '?q=' + encodeURIComponent(term));
        if (active) setResponse({ term, results });
      } catch (e) {
        if (active) setResponse({ term, error: e.message });
      }
    }, 250);
    return () => { active = false; clearTimeout(timer); };
  }, [term, projectId]);

  return <section className="p-4 overflow-auto">
    <label htmlFor="code-search" className="font-bold">Search project</label>
    <input id="code-search" className="w-full p-2 my-3 bg-brand-surface1 border border-brand-borderActive"
      autoFocus type="search" placeholder="Search saved code…" value={query} maxLength={120} onChange={e => setQuery(e.target.value)} />
    <p className="mb-2 text-xs text-brand-text3" role="status">
      {!term ? 'Search up to 100 matching lines in saved files.' : term !== response.term ? 'Searching…' :
        response.error || (response.results.length === 100 ? 'First 100 matches' : response.results.length + ' matching lines')}
    </p>
    {term && response.term === term && response.results?.map(match =>
      <button key={match.id + ':' + match.line} onClick={() => onOpen(match.id, match.line)}
        className="block w-full text-left border-b border-brand-border py-3 text-xs hover:bg-brand-surface1">
        <span className="block text-brand-accent truncate">{match.path} · {match.line}</span>
        <code className="block mt-1 break-words">{match.excerpt}</code>
      </button>)}
  </section>;
}
