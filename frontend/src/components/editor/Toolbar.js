'use client';
import { Search, Save, Play, PanelLeft, PanelRight, Terminal, MessageSquare, Sparkles, MessagesSquare, History, FlaskConical, BookOpenText, Settings2 } from 'lucide-react';

export const panels = [
  ['chat', 'Chat', MessageSquare], ['search', 'Search', Search], ['ai', 'AI', Sparkles], ['review', 'Review', MessagesSquare],
  ['history', 'History', History], ['preview', 'Preview', BookOpenText], ['dsa', 'DSA', FlaskConical],
  ['settings', 'Settings', Settings2],
];

export default function Toolbar({ onRun, onSave, onFiles, onTerminal, panel, onPanel, active, executionEnabled, showFiles, unread }) {
  return <nav className={executionEnabled ? "tools with-runner" : "tools"} aria-label="Workspace tools">
    <button onClick={onFiles} aria-pressed={showFiles} title="Toggle files (Ctrl+B)"><PanelLeft />Files</button>
    <button onClick={onSave} disabled={!active || active.deleted || active.conflict || active.pending !== undefined}
      title="Save (Ctrl+S)"><Save />Save</button>
    {executionEnabled && <>
      <button onClick={onRun} disabled={!active}><Play />Run</button>
      <button onClick={onTerminal}><Terminal />Terminal</button>
    </>}
    <div className="tools-spacer flex-1" />
    {panels.map(([id, label, Icon]) => (
      <button key={id} onClick={() => onPanel(id)} aria-pressed={panel === id}>
        <Icon />{label}{id === 'chat' && unread > 0 && <span className="text-brand-accent">({unread})</span>}
      </button>
    ))}
    <button className="side-toggle" onClick={() => onPanel(panel ? null : 'chat')} title="Toggle side panel"><PanelRight /></button>
  </nav>;
}
