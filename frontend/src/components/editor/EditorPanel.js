'use client';
import { useEffect, useRef, useState } from 'react';
import Editor, { loader, useMonaco } from '@monaco-editor/react';
import { useTheme } from '@/contexts/ThemeContext';

loader.config({ paths: { vs: '/monaco/vs' } });

export function Comparison({ language, original, modified }) {
  const { theme } = useTheme();
  const monaco = useMonaco();
  const host = useRef(null);
  useEffect(() => {
    if (!monaco) return;
    const before = monaco.editor.createModel(original, language);
    const after = monaco.editor.createModel(modified, language);
    const diff = monaco.editor.createDiffEditor(host.current, {
      theme: theme === 'dark' ? 'vs-dark' : 'vs', readOnly: true, renderSideBySide: false,
      automaticLayout: true, minimap: { enabled: false },
    });
    const view = diff.createViewModel({ original: before, modified: after });
    diff.setModel(view);
    // Cancel pending worker requests before releasing the two text models.
    return () => {
      diff.setModel(null);
      view.dispose();
      diff.dispose();
      before.dispose();
      after.dispose();
    };
  }, [monaco, original, modified, language, theme]);
  return <div ref={host} className="h-full w-full" />;
}

export default function EditorPanel({ file, onChange, socket, remoteCursors, comments, onAddCommentClick,
  focusLine, settings, onSelection }) {
  const { theme } = useTheme();
  const [instance, setInstance] = useState(null);

  useEffect(() => {
    if (!instance) return;
    const { editor, monaco } = instance;
    const mouse = editor.onMouseDown(({ target }) => {
      const types = monaco.editor.MouseTargetType;
      if (target.position && [types.GUTTER_GLYPH_MARGIN, types.GUTTER_LINE_NUMBERS].includes(target.type)) {
        onAddCommentClick(target.position.lineNumber);
      }
    });
    const cursor = editor.onDidChangeCursorSelection(({ selection }) => {
      const model = editor.getModel();
      if (!model) return;
      onSelection(model.getValueInRange(selection));
      socket?.volatile.emit('cursor-move', { fileId: file.id, position: editor.getPosition(), selection });
    });
    return () => { mouse.dispose(); cursor.dispose(); };
  }, [instance, socket, file.id, onAddCommentClick, onSelection]);

  useEffect(() => {
    if (!instance || !focusLine) return;
    instance.editor.revealLineInCenter(focusLine.lineNumber);
    instance.editor.setPosition({ lineNumber: focusLine.lineNumber, column: 1 });
    instance.editor.focus();
  }, [focusLine, instance]);

  useEffect(() => {
    if (!instance) return;
    const { editor, monaco } = instance;
    const marks = comments.map(c => ({
      range: new monaco.Range(c.line_number, 1, c.line_number, 1),
      options: { glyphMarginClassName: 'comment-glyph', glyphMarginHoverMessage: { value: c.username + ': ' + c.comment } },
    }));
    for (const cursor of Object.values(remoteCursors)) {
      if (cursor.fileId !== file.id) continue;
      const { lineNumber, column } = cursor.position;
      marks.push({
        range: new monaco.Range(lineNumber, column, lineNumber, column),
        options: { beforeContentClassName: 'remote-cursor-line', hoverMessage: { value: cursor.username } },
      });
      if (cursor.selection) marks.push({ range: cursor.selection, options: { className: 'remote-selection' } });
    }
    const decorations = editor.createDecorationsCollection(marks);
    return () => decorations.clear();
  }, [instance, remoteCursors, comments, file.id]);

  return <Editor
    path={'file:///' + file.id + '/' + file.name}
    height="100%" language={file.language} value={file.content}
    theme={theme === 'dark' ? 'vs-dark' : 'vs'}
    onChange={text => onChange(text ?? '')}
    onMount={(editor, monaco) => setInstance({ editor, monaco })}
    options={{
      fontSize: settings.fontSize, fontFamily: "'JetBrains Mono Variable', monospace",
      minimap: { enabled: settings.minimap }, wordWrap: settings.wrap ? 'on' : 'off',
      tabSize: settings.tabSize, detectIndentation: false, insertSpaces: true, glyphMargin: true,
      automaticLayout: true, scrollBeyondLastLine: false, padding: { top: 12 },
      ariaLabel: 'Editing ' + file.name, fixedOverflowWidgets: true,
    }} />;
}
