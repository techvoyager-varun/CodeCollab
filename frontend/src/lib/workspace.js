// A content tag identifies the editor version an incoming replacement was based on.
// It's only a collaboration hint. The server checks updated_at atomically on save.
export function contentTag(text) {
  let tag = 0;
  for (let i = 0; i < text.length; i++) tag = (Math.imul(tag, 31) + text.charCodeAt(i)) >>> 0;
  return tag;
}

export function openDocument(file, draft) {
  const doc = { ...file, saved: file.content, local: false };
  if (!draft || typeof draft.content !== 'string' || draft.content === file.content) return doc;
  return {
    ...doc, content: draft.content, local: true,
    conflict: draft.updated_at !== file.updated_at ? { content: file.content, source: 'Saved file' } : null,
  };
}

export function changeDocument(doc, action) {
  switch (action.type) {
    case 'edit':
      return { ...doc, content: action.content, saveFailed: false, local: action.content !== doc.saved };
    case 'remote': {
      const { content, baseUpdatedAt, version } = action.edit;
      if (doc.deleted || baseUpdatedAt !== doc.updated_at || content === doc.content) return doc;
      if (doc.conflict || (doc.local && (action.replay || contentTag(doc.content) !== version))) {
        return { ...doc, conflict: { content, source: 'Teammate draft' } };
      }
      return { ...doc, content, local: false };
    }
    case 'resolve':
      return { ...doc, content: action.content, conflict: null, local: action.content !== doc.saved };
    case 'saving':
      return { ...doc, pending: doc.content, saveFailed: false };
    case 'failed':
      return { ...doc, pending: undefined, saveFailed: true };
    case 'saved': {
      const { content, updated_at } = action.file;
      if (updated_at < doc.updated_at) return doc;
      if (updated_at === doc.updated_at && content === doc.saved) return doc;
      const ownSave = doc.pending === content;
      // Edits made while a save was in flight must stay in the buffer.
      const keep = doc.content !== content && (doc.local || ownSave || doc.conflict);
      return {
        ...doc, saved: content, saveFailed: false, updated_at, content: keep ? doc.content : content,
        local: Boolean(keep && doc.local), pending: undefined,
        conflict: keep && !ownSave ? { content, source: 'Saved file' } : ownSave ? doc.conflict : null,
      };
    }
    default:
      return doc;
  }
}

export function workspaceReducer(state, action) {
  const { tabs, active } = state;
  switch (action.type) {
    case 'open':
      return {
        tabs: tabs.some(d => d.id === action.file.id) ? tabs : [...tabs, openDocument(action.file, action.draft)],
        active: action.focus ? action.file.id : active,
      };
    case 'select':
      return { ...state, active: action.id };
    case 'close': {
      const next = tabs.filter(d => d.id !== action.id);
      return { tabs: next, active: active === action.id ? next.at(-1)?.id : active };
    }
    case 'tree': {
      const files = new Map(action.files.map(f => [f.id, f]));
      const next = tabs.flatMap(doc => {
        const file = files.get(doc.id);
        if (!file) return doc.content === doc.saved ? [] : [{ ...doc, deleted: true }];
        return [{ ...doc, name: file.name, path: file.path, language: file.language }];
      });
      return { tabs: next, active: active && !next.some(d => d.id === active) ? next.at(-1)?.id : active };
    }
    default:
      return { ...state, tabs: tabs.map(doc => doc.id === action.id ? changeDocument(doc, action) : doc) };
  }
}

export function archivePath(file) {
  const path = file.path.replace(/^\/+/, '');
  if (path.split('/').some(part => !part || part === '.' || part === '..' || /[\\:\0]/.test(part))) {
    throw new Error('Rename invalid path before export: ' + file.path);
  }
  return file.type === 'folder' ? path + '/' : path;
}
