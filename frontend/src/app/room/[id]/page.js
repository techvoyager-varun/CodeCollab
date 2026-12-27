'use client';
import { useState, useEffect, useCallback, useEffectEvent, useSyncExternalStore } from 'react';
import { useParams, useRouter } from 'next/navigation';
import Link from 'next/link';
import dynamic from 'next/dynamic';
import { ArrowLeft, Search, UserPlus, X, FilePlus2, Download, PenTool, Check, CloudOff } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { SocketProvider } from '@/contexts/SocketContext';
import { useToast } from '@/contexts/ToastContext';
import { api } from '@/lib/api';
import ProjectMembers from '@/components/dashboard/ProjectMembers';
import ThemeToggle from '@/components/ui/ThemeToggle';
import FileTree from '@/components/editor/FileTree';
import ChatPanel from '@/components/editor/ChatPanel';
import PresenceBar from '@/components/editor/PresenceBar';
import Terminal from '@/components/editor/Terminal';
import Toolbar, { panels } from '@/components/editor/Toolbar';
import TabBar from '@/components/editor/TabBar';
import VersionHistory from '@/components/editor/VersionHistory';
import VoiceManager from '@/components/editor/VoiceManager';
import ReviewPanel from '@/components/editor/ReviewPanel';
import DSAPanel from '@/components/editor/DSAPanel';
import SettingsPanel, { initialSettings } from '@/components/editor/SettingsPanel';
import ProjectSearch from '@/components/editor/ProjectSearch';
import QuickOpen from '@/components/editor/QuickOpen';
import useDocuments from '@/components/editor/useDocuments';
import useReviews from '@/components/editor/useReviews';
import useRoom from '@/components/editor/useRoom';
import { download, exportProject } from '@/components/editor/download';
import './workspace.css';

const EditorPanel = dynamic(() => import('@/components/editor/EditorPanel'), { ssr: false });
const Comparison = dynamic(() => import('@/components/editor/EditorPanel').then(m => m.Comparison), { ssr: false });
const Whiteboard = dynamic(() => import('@/components/editor/Whiteboard'), { ssr: false });
const AIPanel = dynamic(() => import('@/components/editor/AIPanel'));
const Markdown = dynamic(() => import('@/components/editor/Markdown'));

const narrow = () => window.matchMedia('(max-width: 900px)').matches;
function subscribeToWidth(listener) {
  const query = window.matchMedia('(max-width: 900px)');
  query.addEventListener('change', listener);
  return () => query.removeEventListener('change', listener);
}

function Workspace({ room, user }) {
  const { socket, users, cursors, executionEnabled, output, setOutput, accessError } = useRoom(room.id);
  const docs = useDocuments(room, user, socket);
  const [board, setBoard] = useState(false);
  const active = board ? null : docs.current;
  const reviews = useReviews(active?.deleted ? null : active?.id, socket);
  const [reviewLine, setReviewLine] = useState(null);
  const [focusLine, setFocusLine] = useState(null);
  const [selection, setSelection] = useState('');
  const [settings, setSettings] = useState(initialSettings);
  const [panel, setPanel] = useState(() => narrow() ? null : 'chat');
  const [showFiles, setFiles] = useState(() => !narrow());
  const [palette, setPalette] = useState(false);
  const [invite, setInvite] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [terminal, setTerminal] = useState(false);
  const [errorPrompt, setErrorPrompt] = useState(null);
  const [unread, setUnread] = useState(0);
  const small = useSyncExternalStore(subscribeToWidth, narrow, () => false);
  const toast = useToast();

  const [wasSmall, setWasSmall] = useState(small);
  if (wasSmall !== small) {
    setWasSmall(small);
    setFiles(!small);
    setPanel(small ? null : 'chat');
  }

  function choosePanel(id) {
    if (small) setFiles(false);
    if (id === 'chat') setUnread(0);
    setPanel(id);
  }
  function toggleFiles() {
    if (small) setPanel(null);
    setFiles(v => !v);
  }
  function open(id, lineNumber = null) {
    setBoard(false);
    setFocusLine(lineNumber ? { lineNumber, id } : null);
    if (small) setPanel(null);
    setSelection('');
    setReviewLine(null);
    if (small) setFiles(false);
    docs.open(id);
  }
  const commentAt = useCallback(lineNumber => {
    setPanel('review');
    setReviewLine({ lineNumber });
  }, []);
  async function exportZip() {
    if (exporting) return;
    setExporting(true);
    try { await exportProject(room.project_name, docs.files, docs.tabs); }
    catch (e) { toast.error(e.message); }
    finally { setExporting(false); }
  }
  function run(stdin) {
    if (!active || !socket || !executionEnabled || output?.running) return;
    setTerminal(true);
    setOutput({ stdout: '', stderr: '', running: true });
    socket.emit('execute-start', { code: active.content, language: active.language });
    if (typeof stdin === 'string' && stdin) socket.emit('execute-stdin', { text: stdin });
  }
  const saveAll = () => docs.tabs.forEach(doc => docs.save(doc));
  const commands = [
    { label: 'Save active file', shortcut: 'Ctrl S', run: () => docs.save(active), disabled: !active },
    { label: 'Save all files', shortcut: 'Ctrl ⇧ S', run: saveAll },
    { label: 'Download project ZIP', run: exportZip, disabled: exporting || !docs.files.length },
    { label: 'Download current file', run: () => download(active.name, active.content), disabled: !active },
    { label: 'Toggle files', shortcut: 'Ctrl B', run: toggleFiles },
    { label: 'Open whiteboard', run: () => showBoard() },
    { label: 'Project members', run: () => setInvite(true) },
    { label: docs.autoSave ? 'Disable auto save' : 'Enable auto save', run: docs.toggleAutoSave },
    ...panels.map(([id, label]) => ({ label: 'Open ' + label, run: () => choosePanel(id) })),
  ];
  const keyHandler = useEffectEvent(e => {
    if (e.key === 'Escape' && !document.querySelector('dialog[open]')) {
      if (small) { setFiles(false); setPanel(null); }
      return;
    }
    if (!(e.metaKey || e.ctrlKey) || e.altKey || document.querySelector('dialog[open]')) return;
    const key = e.key.toLowerCase();
    if (!['k', 'p', 'b', 's'].includes(key) && !(key === 'f' && e.shiftKey)) return;
    e.preventDefault();
    e.stopPropagation();
    if (key === 'k' || key === 'p') setPalette(true);
    if (key === 'b') toggleFiles();
    if (key === 'f') choosePanel('search');
    if (key === 's') {
      if (e.shiftKey) saveAll();
      else docs.save(active);
    }
  });
  useEffect(() => {
    const listener = e => keyHandler(e);
    window.addEventListener('keydown', listener, true);
    return () => window.removeEventListener('keydown', listener, true);
  }, []);

  useEffect(() => {
    if (!socket || panel === 'chat') return;
    const increment = message => { if (message.user_id !== user.id) setUnread(v => v + 1); };
    socket.on('chat-message', increment);
    return () => socket.off('chat-message', increment);
  }, [socket, panel, user.id]);

  const showBoard = () => { setSelection(''); setBoard(true); if (small) { setPanel(null); setFiles(false); } };
  const status = active?.deleted ? 'Deleted on server' : active?.conflict ? 'Conflict' :
    active?.saveFailed ? 'Save failed · retry' : active?.pending !== undefined ? 'Saving…' : active?.content !== active?.saved ? 'Unsaved' : 'Saved';

  return <main className="workspace">
    <header className="room-header">
      <div className="flex items-center min-w-0 gap-3">
        <Link href="/dashboard" aria-label="Back to dashboard"><ArrowLeft size={18} /></Link>
        <strong className="truncate text-brand-accent">{room.project_name}</strong>
        <span className="hidden lg:inline font-mono text-xs text-brand-text3 truncate">/ {room.name}</span>
      </div>
      <button className="find" onClick={() => setPalette(true)} aria-label="Find files and commands">
        <Search size={15} /><span>Find files and commands</span><kbd>Ctrl K</kbd>
      </button>
      <div className="flex gap-3 items-center justify-end">
        <div className="hidden sm:block"><PresenceBar users={users} /></div>
        <button className="invite" onClick={() => setInvite(true)}><UserPlus size={15} />{room.owner_id === user.id ? 'Invite' : 'Members'}</button>
        <ThemeToggle />
      </div>
    </header>
    {invite && <ProjectMembers projectId={room.project_id} roomId={room.id} onClose={() => setInvite(false)} />}
    {palette && <QuickOpen commands={commands} files={docs.files} open={open} close={() => setPalette(false)} />}
    <Toolbar onRun={run} onSave={() => docs.save(active)} onFiles={toggleFiles} onTerminal={() => setTerminal(v => !v)}
      panel={panel} onPanel={id => choosePanel(id === panel ? null : id)} active={active}
      executionEnabled={executionEnabled} showFiles={showFiles} unread={unread} />
    {accessError && <div role="alert" className="text-brand-error p-2">{accessError}</div>}
    <div className="relative flex flex-1 min-h-0 overflow-hidden">
      {small && (showFiles || panel) && <button className="absolute inset-0 bg-black/50 z-20" aria-label="Dismiss drawer" onClick={() => { setFiles(false); setPanel(null); }} />}
      <aside className="file-side" hidden={!showFiles} aria-label="Project files">
        <FileTree files={docs.files} activeFileId={active?.id} projectId={room.project_id}
          onOpenFile={open} refresh={docs.refresh} onExport={exportZip} exporting={exporting} />
        {socket && <VoiceManager socket={socket} roomId={room.id} currentUser={user} />}
      </aside>
      <div className="flex flex-1 min-w-0 flex-col">
        <TabBar files={docs.tabs} activeFileId={active?.id} onSelect={open} onClose={doc => { docs.close(doc); setSelection(''); setReviewLine(null); }}
          showWhiteboard={board} onSelectWhiteboard={showBoard} />
        {active?.conflict && <div className="conflict">
          <span>{active.conflict.source} differs. Compare with your draft below.</span>
          <button onClick={() => docs.edit(active.content, true)}>Keep mine</button>
          <button onClick={() => docs.edit(active.conflict.content, true)}>Use incoming</button>
        </div>}
        {active?.deleted && <div className="conflict">Deleted on server. Download your draft before closing.</div>}
        <div className="flex-1 min-h-0 relative overflow-hidden">
          {board ? <Whiteboard socket={socket} roomId={room.id} /> :
            active?.conflict ? <Comparison language={active.language} original={active.conflict.content} modified={active.content} /> :
            active ? <EditorPanel key={active.id + active.name} file={active} onChange={docs.edit} socket={socket}
              remoteCursors={cursors} comments={reviews.comments} onAddCommentClick={commentAt}
              focusLine={focusLine?.id === active.id ? focusLine : null} settings={settings} onSelection={setSelection} /> :
            <div className="start-coding">
              <div className="w-full max-w-xs">
                <h1 className="text-2xl font-bold mb-2 truncate">{room.project_name}</h1>
                <p className="text-brand-text2 mb-6">Open a file or start with the whiteboard.</p>
                <button onClick={() => setPalette(true)}><Search />Quick open <kbd>Ctrl K</kbd></button>
                <button onClick={() => { setFiles(true); if (small) setPanel(null); }}><FilePlus2 />Browse files <kbd>Ctrl B</kbd></button>
                <button onClick={showBoard}><PenTool />Whiteboard</button>
              </div>
            </div>}
        </div>
        {terminal && executionEnabled && <Terminal output={output} onClose={() => setTerminal(false)} onRunWithInput={run}
          onSendStdin={text => socket.emit('execute-stdin', { text })} onClear={() => setOutput(null)}
          onKill={() => socket.emit('execute-kill')} socket={socket}
          onDiagnoseError={text => { setErrorPrompt({ text }); choosePanel('ai'); }} />}
      </div>
      <aside className="room-side" hidden={!panel} aria-label="Collaboration">
        {small && <button className="flex justify-end p-2 gap-1 text-xs" onClick={() => setPanel(null)}><X size={16} />Close</button>}
        <div hidden={panel !== 'chat'} className="h-full min-h-0"><ChatPanel roomId={room.id} socket={socket} user={user} /></div>
        {panel === 'search' && <ProjectSearch projectId={room.project_id} onOpen={open} />}
        {panel === 'review' && <ReviewPanel key={active?.id} activeFile={active} comments={reviews.comments}
          onAddComment={reviews.add} onDeleteComment={reviews.remove} initialLine={reviewLine}
          userId={user.id} isOwner={room.owner_id === user.id}
          onSelectLine={lineNumber => { setFocusLine({ lineNumber, id: active.id }); if (small) setPanel(null); }} />}
        {panel === 'history' && <VersionHistory key={active?.id} file={active} onRollback={docs.onRestore} />}
        <div hidden={panel !== 'ai'} className="h-full min-h-0">
          <AIPanel projectId={room.project_id} activeFile={active} selection={selection} errorPrompt={errorPrompt} />
        </div>
        {panel === 'dsa' && <DSAPanel activeFile={active} executionEnabled={executionEnabled} />}
        {panel === 'settings' && <SettingsPanel settings={settings} setSettings={setSettings} autoSave={docs.autoSave}
          toggleAutoSave={docs.toggleAutoSave} executionEnabled={executionEnabled} />}
        {panel === 'preview' && (active?.language === 'markdown'
          ? <div className="p-4 overflow-auto"><Markdown text={active.content} /></div>
          : <p className="p-4 text-sm text-brand-text2">Open a Markdown file (.md) to see its live preview.</p>)}
      </aside>
    </div>
    <footer className="status">
      {socket ? <span className="text-brand-success"><Check />Connected</span> : <span className="text-brand-warning"><CloudOff />Offline</span>}
      {docs.storageFull && <span className="text-brand-warning">Draft storage full</span>}
      {active && <>
        <span className="ml-auto truncate">{active.language}</span>
        <span role="status">{status}</span>
        <button title="Download current file" onClick={() => download(active.name, active.content)}><Download /></button>
      </>}
    </footer>
  </main>;
}

function AuthorizedRoom({ id, user }) {
  const [room, setRoom] = useState(null);
  const [error, setError] = useState('');
  useEffect(() => {
    let active = true;
    const key = 'invite:' + id;
    const token = sessionStorage.getItem(key);
    const url = '/api/rooms/' + id;
    const request = token ? api.post(url + '/join', { token }) : api.get(url);
    request.then(data => {
      if (!active) return;
      sessionStorage.removeItem(key);
      setRoom(data.room);
    }).catch(err => {
      if (!active) return;
      if (err.status === 403) sessionStorage.removeItem(key);
      setError(err.message);
    });
    return () => { active = false; };
  }, [id]);
  if (error) return <main className="m-auto text-center p-6"><p role="alert">{error}</p><Link href="/dashboard">Back to dashboard</Link></main>;
  if (!room) return <main className="m-auto">Loading workspace…</main>;
  return <SocketProvider><Workspace room={room} user={user} /></SocketProvider>;
}

export default function RoomPage() {
  const { id } = useParams();
  const { user, loading } = useAuth();
  const router = useRouter();
  const [prepared, setPrepared] = useState(null);
  useEffect(() => {
    const invite = new URLSearchParams(location.hash.slice(1)).get('invite');
    if (invite) {
      sessionStorage.setItem('invite:' + id, invite);
      history.replaceState(history.state, '', location.pathname);
    }
    if (loading) return;
    if (!user) {
      const next = /^[a-f0-9-]{36}$/i.test(id) ? '?next=/room/' + id : '';
      router.replace('/login' + next);
      return;
    }
    queueMicrotask(() => setPrepared(id));
  }, [id, loading, router, user]);
  if (!user || prepared !== id) return <main className="m-auto">Loading workspace…</main>;
  return <AuthorizedRoom key={user.id + id} id={id} user={user} />;
}
