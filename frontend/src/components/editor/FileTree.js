'use client';
import { useState } from 'react';
import { ChevronDown, ChevronRight, FileCode2, FilePlus2, Folder, FolderPlus, Pencil, Trash2, Upload, Download, Check, X } from 'lucide-react';
import { api } from '@/lib/api';
import { useToast } from '@/contexts/ToastContext';

export default function FileTree({ files, activeFileId, projectId, onOpenFile, refresh, onExport, exporting }) {
  const [expanded, setExpanded] = useState({});
  const [form, setForm] = useState(null);
  const [busy, setBusy] = useState(false);
  const toast = useToast();

  function start(parent, type, target) {
    if (parent) setExpanded(prev => ({ ...prev, [parent.id]: true }));
    setForm({ parent, type, target, name: target?.name || '' });
  }
  async function submit(e) {
    e.preventDefault();
    if (busy || !form.name.trim()) return;
    const { target, type, name, parent } = form;
    setBusy(true);
    try {
      const { file } = target
        ? await api.put('/api/files/' + target.id + '/rename', { name })
        : await api.post('/api/files', { projectId, name, type, parentId: parent?.id });
      setForm(null);
      await refresh();
      if (type === 'file' && !target) onOpenFile(file.id);
    } catch (err) { toast.error(err.message); }
    finally { setBusy(false); }
  }
  async function upload(e) {
    const selection = Array.from(e.target.files);
    e.target.value = '';
    setBusy(true);
    try {
      for (const file of selection) {
        if (file.size > 1048576) throw new Error(file.name + ' exceeds 1 MiB.');
        const content = new TextDecoder('utf-8', { fatal: true }).decode(await file.arrayBuffer());
        await api.post('/api/files', { name: file.name, projectId, content });
      }
      toast.success('Import complete');
    } catch (err) { toast.error(err.message); }
    finally { setBusy(false); refresh().catch(e => toast.error(e.message)); }
  }
  async function remove(item) {
    if (!confirm('Permanently delete ' + item.name + (item.type === 'folder' ? ' and all its contents?' : '?'))) return;
    try {
      await api.delete('/api/files/' + item.id);
      await refresh();
    } catch (err) { toast.error(err.message); }
  }
  function controls(parent) {
    const suffix = parent ? ' in ' + parent.name : '';
    return <>
      <button title={'New file' + suffix} onClick={() => start(parent, 'file')}><FilePlus2 /></button>
      <button title={'New folder' + suffix} onClick={() => start(parent, 'folder')}><FolderPlus /></button>
    </>;
  }
  function items(parent = null, depth = 0) {
    return files.filter(f => f.parent_id === (parent?.id ?? null))
      .sort((a, b) => b.type.localeCompare(a.type) || a.name.localeCompare(b.name))
      .map(file => {
        const folder = file.type === 'folder';
        const Arrow = expanded[file.id] ? ChevronDown : ChevronRight;
        return <div key={file.id}>
          <div className={'tree-row group ' + (activeFileId === file.id ? 'selected' : '')}
            style={{ paddingLeft: 6 + Math.min(depth, 6) * 12 }}>
            <button className="grow min-w-0 text-left" title={file.path}
              aria-expanded={folder ? !!expanded[file.id] : undefined}
              onClick={() => folder ? setExpanded(p => ({ ...p, [file.id]: !p[file.id] })) : onOpenFile(file.id)}>
              {folder ? <><Arrow /><Folder className="text-brand-accent" /></> : <FileCode2 className="text-brand-cyan ml-4" />}
              <span className="truncate">{file.name}</span>
            </button>
            <div className="tree-actions">
              {folder && controls(file)}
              <button title={'Rename ' + file.name} onClick={() => start(parent, file.type, file)}><Pencil /></button>
              <button title={'Delete ' + file.name} onClick={() => remove(file)}><Trash2 /></button>
            </div>
          </div>
          {folder && expanded[file.id] && items(file, depth + 1)}
        </div>;
      });
  }
  return <div className="explorer flex-1 min-h-0 flex flex-col">
    <div className="flex items-center gap-1 border-b border-brand-border h-10 px-2">
      <h2 className="uppercase tracking-widest text-[11px] grow pl-1">Files</h2>
      {controls(null)}
      <label title="Import text files" className="relative cursor-pointer focus-within:outline">
        <Upload /><input className="sr-only" aria-label="Import text files" type="file" multiple disabled={busy} onChange={upload} />
      </label>
      <button disabled={exporting || !files.length} title="Download project ZIP" onClick={onExport}><Download /></button>
    </div>
    {form && <form className="p-2 border-b border-brand-border" onSubmit={submit}>
      <label className="block mb-1 text-xs text-brand-text2" htmlFor="entry-name">
        {form.target ? 'Rename' : 'New'} {form.type} {form.parent && 'in ' + form.parent.name}
      </label>
      <div className="flex gap-1">
        <input id="entry-name" key={form.target?.id || form.type} autoFocus required maxLength={255}
          className="px-2 py-1 text-xs min-w-0 flex-1 font-mono bg-brand-base border border-brand-borderActive"
          placeholder={form.type === 'file' ? 'filename.js' : 'Folder name'}
          onKeyDown={e => { if (e.key === 'Escape') setForm(null); }}
          value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} />
        <button disabled={busy} title="Confirm"><Check /></button>
        <button type="button" title="Cancel" onClick={() => setForm(null)}><X /></button>
      </div>
    </form>}
    <div className="overflow-auto py-1 flex-1">
      {files.length ? items() : <p className="p-4 text-xs text-brand-text2">Create a file or import text files to get started.</p>}
    </div>
  </div>;
}
