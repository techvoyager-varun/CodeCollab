'use client';
import { useEffect, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import { api } from '@/lib/api';
import { useToast } from '@/contexts/ToastContext';

const Comparison = dynamic(() => import('./EditorPanel').then(m => m.Comparison), { ssr: false });

function CompareDialog({ version, file, onClose }) {
  const ref = useRef(null);
  useEffect(() => {
    const dialog = ref.current;
    dialog.showModal();
    return () => dialog.close();
  }, []);
  return <dialog className="compare" ref={ref} onCancel={onClose} aria-label="Compare snapshot">
    <div className="flex items-center gap-3 h-12 px-4">
      <strong className="truncate flex-1">{version.label || 'Snapshot'} → {file.name}</strong>
      <button onClick={onClose}>Close</button>
    </div>
    <div className="h-[calc(100%-3rem)]">
      <Comparison original={version.content} modified={file.content} language={file.language} />
    </div>
  </dialog>;
}

export default function VersionHistory({ file, onRollback }) {
  const [versions, setVersions] = useState(null);
  const [selected, setSelected] = useState(null);
  const [label, setLabel] = useState('');
  const [busy, setBusy] = useState(false);
  const [revision, reload] = useState(0);
  const toast = useToast();
  const id = file?.id;
  const path = '/api/history/' + id;
  const dirty = file && (file.saved !== file.content || file.deleted || !!file.conflict);

  useEffect(() => {
    if (!id) return;
    let active = true;
    api.get(path).then(data => { if (active) setVersions(data.versions); })
      .catch(e => { if (active) { toast.error(e.message); setVersions([]); } });
    return () => { active = false; };
  }, [path, id, revision, toast]);

  async function update(version) {
    if (version && !confirm('Restore this snapshot? The current saved file will be backed up first.')) return;
    setBusy(true);
    try {
      if (version) {
        const data = await api.post(path + '/rollback/' + version.id, { expectedUpdatedAt: file.updated_at });
        onRollback(data.file);
        toast.success('Snapshot restored');
      } else {
        await api.post(path + '/snapshot', { label: label.trim() || 'Snapshot', expectedUpdatedAt: file.updated_at });
        setLabel('');
        toast.success('Snapshot created');
      }
      reload(v => v + 1);
    } catch (err) { toast.error(err.message); }
    finally { setBusy(false); }
  }

  if (!id) return <p className="p-4 text-sm">Open a file to see history.</p>;
  return <div className="p-4 space-y-4 overflow-auto">
    <h2 className="font-bold">Version history</h2>
    <form className="space-y-2" onSubmit={e => { e.preventDefault(); update(); }}>
      <input className="border border-brand-borderActive w-full text-xs p-2" placeholder="Snapshot name (optional)"
        aria-label="Snapshot name" value={label} maxLength={100} onChange={e => setLabel(e.target.value)} />
      <button disabled={dirty || busy} className="primary-action w-full">+ Snapshot</button>
    </form>
    {dirty && <p className="text-xs text-brand-warning">Save changes before creating or restoring a snapshot.</p>}
    {!versions ? 'Loading…' : !versions.length ? <p className="text-brand-text3 text-sm">No snapshots yet.</p> :
      versions.map(v => <div key={v.id} className="pt-3 border-t border-brand-border space-y-1">
        <p className="break-words">{v.label || 'Snapshot'}</p>
        <p className="text-xs text-brand-text2">{v.creator_name} · {new Date(v.created_at).toLocaleString()}</p>
        <div className="flex gap-4 py-1 text-brand-accent text-xs">
          <button onClick={() => setSelected(v)}>Compare</button>
          <button disabled={dirty || busy} onClick={() => update(v)}>Restore</button>
        </div>
      </div>)}
    {selected && <CompareDialog version={selected} file={file} onClose={() => setSelected(null)} />}
  </div>;
}
