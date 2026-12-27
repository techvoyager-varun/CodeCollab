'use client';
import { useState } from 'react';
import Button from '@/components/ui/Button';
import { api } from '@/lib/api';
import { languages } from './languages';
import ProjectDialog from './ProjectDialog';

const fieldClass = 'mt-1.5 w-full border border-brand-borderActive bg-brand-base px-3 py-2 text-base sm:text-sm';

export default function CreateProjectModal({ project, onClose, onSave, onDelete }) {
  const [name, setName] = useState(project?.name ?? '');
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const path = project ? `/api/projects/${project.id}` : '/api/projects';

  async function submit(event) {
    event.preventDefault();
    if (busy || !name.trim()) return;
    setBusy(true);
    setError('');
    try {
      const values = Object.fromEntries(new FormData(event.currentTarget));
      values.name = name.trim();
      const data = project ? await api.put(path, values) : await api.post(path, values);
      onSave(data.project);
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  }

  async function remove() {
    setBusy(true);
    setError('');
    try {
      await api.delete(path);
      onDelete(project.id);
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  }

  return (
    <ProjectDialog title={project ? 'Edit project' : 'New project'} onClose={onClose} busy={busy}>
      <form onSubmit={submit} className="flex flex-col gap-4">
        <label>
          Project name
          <input name="name" required maxLength={100} value={name}
            onChange={e => setName(e.target.value)} className={fieldClass} />
        </label>
        <label>
          Description <span className="text-brand-text2">(optional)</span>
          <textarea name="description" maxLength={2000} rows={3} defaultValue={project?.description}
            className={fieldClass} />
        </label>
        <label>
          Language
          <select name="language" defaultValue={project?.language || 'javascript'} className={fieldClass}>
            {project?.language && !Object.hasOwn(languages, project.language) && (
              <option value={project.language}>{project.language}</option>
            )}
            {Object.entries(languages).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
        </label>
        {error && <p role="alert" className="text-brand-error">{error}</p>}
        {!confirmDelete && (
          <div className="flex flex-wrap justify-end gap-2">
            {project && (
              <button type="button" disabled={busy} onClick={() => setConfirmDelete(true)}
                className="mr-auto py-2 text-brand-error hover:underline">Delete project</button>
            )}
            <Button type="button" variant="secondary" disabled={busy} onClick={onClose}>Cancel</Button>
            <Button type="submit" disabled={busy || !name.trim()}>
              {busy ? 'Saving…' : project ? 'Save changes' : 'Create'}
            </Button>
          </div>
        )}
      </form>
      {confirmDelete && (
        <div className="mt-5 border border-brand-error p-4">
          <p className="mb-4 wrap-anywhere">
            Delete <strong>{project.name}</strong> and all its files, rooms and history? This cannot be undone.
          </p>
          <div className="flex flex-wrap gap-2">
            <Button variant="secondary" disabled={busy} onClick={() => setConfirmDelete(false)}>Cancel</Button>
            <Button variant="danger" disabled={busy} onClick={remove}>Delete permanently</Button>
          </div>
        </div>
      )}
    </ProjectDialog>
  );
}
