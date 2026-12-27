'use client';
import { PenTool, X } from 'lucide-react';

export default function TabBar({ files, activeFileId, onSelect, onClose, showWhiteboard, onSelectWhiteboard }) {
  return <div className="file-tabs">
    <button aria-pressed={showWhiteboard} onClick={onSelectWhiteboard}><PenTool size={14} />Whiteboard</button>
    {files.map(file => (
      <div key={file.id} className="flex shrink-0" data-selected={!showWhiteboard && activeFileId === file.id}>
        <button onClick={() => onSelect(file.id)} title={file.path} aria-pressed={!showWhiteboard && activeFileId === file.id}>
          {file.name}
          {file.content !== file.saved && <span aria-label="Unsaved" className="text-brand-accent">●</span>}
        </button>
        <button onClick={() => onClose(file)} aria-label={'Close ' + file.name}><X size={14} /></button>
      </div>
    ))}
  </div>;
}
