import { describe, it, expect } from 'vitest';
import { archivePath, changeDocument, contentTag, openDocument, workspaceReducer } from '../frontend/src/lib/workspace';

const file = { id: 'a', updated_at: '2026-03-01', content: 'first', name: 'index.js' };
const doc = openDocument(file);
const edit = changeDocument(doc, { type: 'edit', content: 'mine' });
const newer = { ...file, content: 'theirs', updated_at: '2026-03-02' };

describe('editor buffers', () => {
  it('keeps a draft when switching tabs and closing the other one', () => {
    const state = workspaceReducer({ tabs: [edit], active: 'a' }, { type: 'open', file: { ...file, id: 'b' }, focus: true });
    expect(workspaceReducer(state, { type: 'close', id: 'b' })).toEqual({ active: 'a', tabs: [edit] });
  });
  it('preserves edits typed during an in-flight save', () => {
    const pending = changeDocument(edit, { type: 'saving' });
    const next = changeDocument(pending, { type: 'edit', content: 'mine again' });
    const result = changeDocument(next, { type: 'saved', file: { ...newer, content: 'mine' } });
    expect(result).toMatchObject({ content: 'mine again', saved: 'mine', local: true });
    expect(result.conflict).toBeFalsy();
    const duplicate = changeDocument(result, { type: 'saved', file: { ...newer, content: 'mine' } });
    expect(duplicate).toBe(result);
  });
  it('keeps both sides of simultaneous edits and stale recovered drafts', () => {
    for (const result of [changeDocument(edit, { type: 'saved', file: newer }), openDocument(newer, edit)]) {
      expect(result.content).toBe('mine');
      expect(result.conflict.content).toBe('theirs');
      expect(changeDocument(result, { type: 'resolve', content: 'theirs' }).local).toBe(false);
    }
  });
  it('distinguishes a follow-up edit from a simultaneous edit', () => {
    const remote = { content: 'both', baseUpdatedAt: file.updated_at };
    const apply = version => changeDocument(edit, { type: 'remote', edit: { ...remote, version } });
    expect(apply(contentTag('mine')).content).toBe('both');
    expect(apply(contentTag('first')).conflict.content).toBe('both');
    expect(changeDocument(doc, { type: 'remote', edit: { ...remote, baseUpdatedAt: 'stale' } })).toBe(doc);
  });
  it('keeps modified files available for download when their folder is deleted', () => {
    const state = workspaceReducer({ tabs: [edit], active: edit.id }, { type: 'tree', files: [] });
    expect(state.tabs[0]).toMatchObject({ deleted: true, content: 'mine' });
  });
  it('only exports relative paths under the project root', () => {
    expect(archivePath({ path: '/src/app.js' })).toBe('src/app.js');
    expect(archivePath({ path: '/docs', type: 'folder' })).toBe('docs/');
    for (const path of ['../x', '/src/../x', '/C:/x', 'src\\x']) expect(() => archivePath({ path })).toThrow();
  });
});
