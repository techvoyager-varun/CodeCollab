'use client';
import { useEffect, useState } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { api } from '@/lib/api';
import Button from '@/components/ui/Button';
import ProjectDialog from './ProjectDialog';

const inputClass = 'w-full min-w-0 border border-brand-borderActive bg-brand-base px-3 py-2 text-base sm:text-sm';

function InviteLink({ roomId }) {
  const [link, setLink] = useState('');
  const [message, setMessage] = useState('');
  const [loading, setLoading] = useState(false);

  async function copyInvite() {
    setLoading(true);
    setMessage('');
    let url = link;
    try {
      if (!url) {
        const { token } = await api.post(`/api/rooms/${roomId}/invite`, {});
        url = `${window.location.origin}/room/${roomId}#invite=${encodeURIComponent(token)}`;
        setLink(url);
      }
      await navigator.clipboard.writeText(url);
      setMessage('Link copied.');
    } catch (error) {
      setMessage(url ? 'Select the link and copy it manually.' : error.message);
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="mb-5 border-b border-brand-border pb-5">
      <p className="mb-3 text-brand-text2">
        Anyone who signs in with this link can join as an editor. The link expires after 24 hours.
      </p>
      <div className="flex flex-wrap gap-2">
        {link && <input aria-label="Invite link" readOnly value={link} onFocus={e => e.target.select()}
          className={`${inputClass} flex-1 basis-36`} />}
        <Button onClick={copyInvite} disabled={loading}>{loading ? 'Preparing…' : 'Copy invite link'}</Button>
      </div>
      {message && <p role="status" className="mt-2">{message}</p>}
    </div>
  );
}

function MemberSearch({ members, busy, onAdd }) {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState(null);
  const [error, setError] = useState('');
  const term = query.trim();

  useEffect(() => {
    if (term.length < 2) return;
    let active = true;
    const timer = setTimeout(async () => {
      try {
        const data = await api.get(`/api/auth/search?q=${encodeURIComponent(term)}`);
        if (active) setResults(data.users);
      } catch (err) {
        if (active) setError(err.message);
      }
    }, 300);
    return () => { active = false; clearTimeout(timer); };
  }, [term]);

  function search(value) {
    if (term !== value.trim()) {
      setResults(null);
      setError('');
    }
    setQuery(value);
  }

  return (
    <div className="mb-5">
      <label htmlFor="member-search" className="mb-2 block font-medium">Add an editor</label>
      <input id="member-search" type="search" autoComplete="off" placeholder="Find by username"
        value={query} maxLength={50} onChange={event => search(event.target.value)} className={inputClass} />
      {error && <p role="alert" className="mt-2 text-brand-error">{error}</p>}
      {term.length > 0 && !error && !results?.length && (
        <p role="status" className="mt-2 text-brand-text2">
          {term.length < 2 ? 'Enter at least two characters.' : results ? 'No users found.' : 'Searching…'}
        </p>
      )}
      <ul className="max-h-44 divide-y divide-brand-border overflow-auto">
        {results?.map(person => (
          <li key={person.id} className="flex items-center justify-between gap-2 py-2">
            <span className="break-all">{person.username}</span>
            {members.some(member => member.id === person.id)
              ? <span className="shrink-0 text-xs text-brand-text2">Already joined</span>
              : <Button disabled={busy} aria-label={`Add ${person.username}`} onClick={async () => {
                  if (await onAdd(person)) search('');
                }}>Add</Button>}
          </li>
        ))}
      </ul>
    </div>
  );
}

export default function ProjectMembers({ projectId, roomId, onClose, onChange }) {
  const { user } = useAuth();
  const [members, setMembers] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [removing, setRemoving] = useState(null);
  const [retry, setRetry] = useState(0);
  const path = `/api/projects/${projectId}/members`;
  const owner = members?.some(member => member.id === user.id && member.role === 'owner');

  useEffect(() => {
    let active = true;
    api.get(path)
      .then(data => { if (active) setMembers(data.members); })
      .catch(err => { if (active) setError(err.message); });
    return () => { active = false; };
  }, [path, retry]);

  async function update(person, remove = false) {
    setError('');
    setBusy(true);
    try {
      const data = remove
        ? await api.delete(`${path}/${person.id}`)
        : await api.post(path, { userId: person.id });
      setMembers(data.members);
      onChange?.(data.members);
      setRemoving(null);
      return true;
    } catch (err) {
      setError(err.message);
      return false;
    } finally {
      setBusy(false);
    }
  }

  return (
    <ProjectDialog title="Project members" onClose={onClose} busy={busy}>
      {!members && !error && <p role="status">Loading members…</p>}
      {owner && roomId && <InviteLink key={`${roomId}-${members.length}`} roomId={roomId} />}
      {owner && <MemberSearch members={members} busy={busy} onAdd={update} />}
      {error && <p role="alert" className="mb-2 text-brand-error">{error}</p>}
      {!members && error && (
        <Button onClick={() => { setError(''); setRetry(retry + 1); }}>Retry</Button>
      )}
      {members && (
        <>
          <h3 className="border-b border-brand-border pb-2 font-medium" aria-live="polite">Members ({members.length})</h3>
          <ul className="divide-y divide-brand-border">
            {members.map(person => (
              <li key={person.id} className="py-2">
                <div className="flex min-h-9 items-center gap-3">
                  <span className="flex-1 break-all">{person.username}{user.id === person.id && ' (you)'}</span>
                  <span className="text-xs capitalize text-brand-text2">{person.role}</span>
                  {owner && person.id !== user.id && removing !== person.id && (
                    <button disabled={busy} className="py-2 text-brand-error" aria-label={`Remove ${person.username}`}
                      onClick={() => setRemoving(person.id)}>Remove</button>
                  )}
                </div>
                {removing === person.id && (
                  <div className="border border-brand-border p-3">
                    <p className="mb-3">Remove this editor? This also disables all existing invite links.</p>
                    <div className="flex flex-wrap gap-2">
                      <Button disabled={busy} variant="secondary" onClick={() => setRemoving(null)}>Cancel</Button>
                      <Button disabled={busy} variant="danger" onClick={() => update(person, true)}>Remove editor</Button>
                    </div>
                  </div>
                )}
              </li>
            ))}
          </ul>
        </>
      )}
    </ProjectDialog>
  );
}
