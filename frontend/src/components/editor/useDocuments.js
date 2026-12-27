import { useCallback, useEffect, useEffectEvent, useReducer, useRef, useState } from 'react';
import { api } from '@/lib/api';
import { workspaceReducer, contentTag } from '@/lib/workspace';
import { useToast } from '@/contexts/ToastContext';

function requestDraft(socket, file, dispatch) {
  if (!socket || !file) return;
  socket.timeout(5000).emit('file-draft', { fileId: file.id, baseUpdatedAt: file.updated_at }, (error, response) => {
    if (!error && response?.draft) {
      dispatch({ type: 'remote', id: file.id, edit: response.draft, replay: true });
    }
  });
}

export default function useDocuments(room, user, socket) {
  const [{ tabs, active }, dispatch] = useReducer(workspaceReducer, { tabs: [], active: null });
  const [files, setFiles] = useState([]);
  const [initialized, setInitialized] = useState(false);
  const [autoSave, setAutoSave] = useState(() => localStorage.getItem('codecollab-autosave') === 'on');
  const pendingDraft = useRef(null);
  const [storageFull, setStorageFull] = useState(false);
  const toast = useToast();
  const requestId = useRef(0);
  const treeRequest = useRef(0);
  const key = 'codecollab-workspace:' + user.id + ':' + room.id;
  const current = tabs.find(doc => doc.id === active);

  const refresh = useCallback(async () => {
    const version = ++treeRequest.current;
    const { files } = await api.get(`/api/files/tree/${room.project_id}`);
    if (version === treeRequest.current) {
      setFiles(files);
      dispatch({ type: 'tree', files });
    }
    return files;
  }, [room.project_id]);

  const select = useCallback((id) => {
    ++requestId.current;
    dispatch({ type: 'select', id });
  }, []);

  async function open(id) {
    if (tabs.some(t => t.id === id)) return select(id);
    const ticket = ++requestId.current;
    try {
      const { file } = await api.get('/api/files/' + id + '/content');
      dispatch({ type: 'open', file, focus: ticket === requestId.current });
      requestDraft(socket, file, dispatch);
    } catch (e) {
      toast.error(e.message);
    }
  }

  // Fetch fresh copies on reload, then reapply only this user's unsaved buffers.
  const restoreDraft = useEffectEvent(file => requestDraft(socket, file, dispatch));
  useEffect(() => {
    let cancelled = false;
    refresh().then(async entries => {
      if (cancelled) return;
      let session;
      try { session = JSON.parse(sessionStorage.getItem(key)); } catch { /* Empty session */ }
      const previous = new Map((session?.tabs || []).map(t => [t.id, t]));
      const targets = entries.filter(e => previous.has(e.id) && e.type === 'file');
      const restored = await Promise.all(targets.map(async target => {
        const { file } = await api.get('/api/files/' + target.id + '/content');
        return file;
      }));
      if (cancelled) return;
      for (const file of restored) {
        dispatch({ type: 'open', file, focus: false, draft: previous.get(file.id) });
        restoreDraft(file);
      }
      if (requestId.current === 0) select(session?.active);
      setInitialized(true);
    }).catch(e => { if (!cancelled) toast.error(e.message); });
    return () => { cancelled = true; };
  }, [key, refresh, select, toast]);

  useEffect(() => {
    if (!initialized) return;
    const persist = () => {
      try {
        sessionStorage.setItem(key, JSON.stringify({
          active, tabs: tabs.map(({ id, content, saved, updated_at }) =>
            content === saved ? { id } : { id, content, updated_at }),
        }));
      } catch { setStorageFull(true); }
    };
    pendingDraft.current = persist;
    const timer = setTimeout(persist, 120);
    window.addEventListener('pagehide', persist);
    return () => {
      clearTimeout(timer);
      window.removeEventListener('pagehide', persist);
    };
  }, [tabs, active, initialized, key]);

  useEffect(() => () => pendingDraft.current?.(), []);

  useEffect(() => {
    if (!tabs.some(t => t.local)) return;
    function warn(event) {
      event.preventDefault();
      event.returnValue = true;
    }
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [tabs]);

  const sync = useEffectEvent(async () => {
    const latest = await refresh();
    for (const doc of tabs) {
      const entry = latest.find(f => f.id === doc.id);
      if (!entry) continue;
      if (entry.updated_at !== doc.updated_at) {
        const { file } = await api.get('/api/files/' + doc.id + '/content');
        dispatch({ type: 'saved', file, id: file.id });
      }
      requestDraft(socket, entry, dispatch);
    }
  });
  useEffect(() => {
    if (!socket) return;
    const onEdit = edit => dispatch({ type: 'remote', id: edit.fileId, edit });
    const onSave = file => dispatch({ type: 'saved', id: file.fileId, file });
    const onTree = () => refresh().catch(e => toast.error(e.message));
    socket.on('code-change', onEdit);
    socket.on('file-saved', onSave);
    socket.on('file-tree-change', onTree);
    sync().catch(e => toast.error(e.message));
    return () => {
      socket.off('code-change', onEdit);
      socket.off('file-saved', onSave);
      socket.off('file-tree-change', onTree);
    };
  }, [socket, refresh, toast]);

  function edit(content, resolve = false) {
    if (!current) return;
    dispatch({ id: current.id, type: resolve ? 'resolve' : 'edit', content });
    if (!current.deleted && (!current.conflict || resolve)) {
      socket?.emit('code-change', {
        fileId: current.id, content, baseUpdatedAt: current.updated_at, version: contentTag(current.content),
      });
    }
  }

  const save = useCallback(async doc => {
    if (!doc || doc.deleted || doc.conflict || doc.pending !== undefined) return;
    if (doc.content === doc.saved) return;
    const id = doc.id;
    dispatch({ type: 'saving', id });
    try {
      const { file } = await api.put('/api/files/' + id, { content: doc.content, expectedUpdatedAt: doc.updated_at });
      dispatch({ type: 'saved', id, file });
    } catch (e) {
      dispatch({ type: 'failed', id });
      if (e.status === 409 && e.data?.file) dispatch({ type: 'saved', id, file: e.data.file });
      toast.error(e.message);
    }
  }, [toast]);

  // Schedule per buffer so typing in another tab cannot strand the previous file.
  const timers = useRef(new Map());
  useEffect(() => {
    const tasks = timers.current;
    for (const [id, task] of tasks) {
      if (!autoSave || !socket || !tabs.includes(task.doc)) {
        clearTimeout(task.timer);
        tasks.delete(id);
      }
    }
    if (!autoSave || !socket) return;
    for (const doc of tabs) {
      if (!doc.local || doc.saveFailed || doc.conflict || doc.deleted || doc.pending !== undefined || tasks.has(doc.id)) continue;
      tasks.set(doc.id, { doc, timer: setTimeout(() => {
        tasks.delete(doc.id);
        save(doc);
      }, 1800) });
    }
  }, [tabs, autoSave, socket, save]);
  useEffect(() => {
    const tasks = timers.current;
    return () => { for (const task of tasks.values()) clearTimeout(task.timer); tasks.clear(); };
  }, []);

  function close(doc) {
    if (doc.content !== doc.saved && !confirm('Close ' + doc.name + ' and discard this tab’s unsaved edits?')) return;
    dispatch({ type: 'close', id: doc.id });
  }

  function toggleAutoSave() {
    localStorage.setItem('codecollab-autosave', autoSave ? 'off' : 'on');
    setAutoSave(!autoSave);
  }
  return { files, refresh, tabs, current, open, close, select, edit, save, autoSave, toggleAutoSave, storageFull,
    onRestore: file => dispatch({ type: 'saved', id: file.id, file }) };
}
