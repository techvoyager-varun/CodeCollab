'use client';
import { useState, useEffect, useRef } from 'react';
import { Code2, Reply, Send, X } from 'lucide-react';
import { api } from '@/lib/api';
import { useToast } from '@/contexts/ToastContext';

function merge(list, incoming) {
  return [...new Map([...list, ...incoming].map(m => [m.id, m])).values()]
    .sort((a, b) => a.created_at.localeCompare(b.created_at));
}

export default function ChatPanel({ roomId, socket, user }) {
  const [messages, setMessages] = useState([]);
  const [input, setInput] = useState('');
  const [typing, setTyping] = useState([]);
  const [code, setCode] = useState(false);
  const [reply, setReply] = useState(null);
  const [sending, setSending] = useState(false);
  const [more, setMore] = useState(false);
  const list = useRef(null);
  const typingTimeout = useRef(null);
  const toast = useToast();
  const path = '/api/chat/' + roomId;

  useEffect(() => {
    let active = true;
    api.get(path).then(data => {
      if (!active) return;
      setMessages(prev => merge(prev, data.messages));
      setMore(data.messages.length === 50);
    }).catch(err => { if (active) toast.error(err.message); });
    const add = msg => setMessages(prev => merge(prev, [msg]));
    const start = ({ username }) => setTyping(prev => prev.includes(username) ? prev : [...prev, username]);
    const stop = ({ username }) => setTyping(prev => prev.filter(u => u !== username));
    socket?.on('chat-message', add);
    socket?.on('typing-start', start);
    socket?.on('typing-stop', stop);
    return () => {
      active = false;
      clearTimeout(typingTimeout.current);
      socket?.off('chat-message', add);
      socket?.off('typing-start', start);
      socket?.off('typing-stop', stop);
    };
  }, [socket, path, toast]);

  const newest = messages.at(-1)?.id;
  useEffect(() => { list.current.scrollTop = list.current.scrollHeight; }, [newest]);

  async function older() {
    try {
      const { messages: batch } = await api.get(path + '?offset=' + messages.length);
      setMessages(prev => merge(batch, prev));
      setMore(batch.length === 50);
    } catch (e) { toast.error(e.message); }
  }
  function send(e) {
    e.preventDefault();
    if (!input.trim() || !socket || sending) return;
    setSending(true);
    socket.timeout(8000).emit('chat-message', {
      roomId, content: input, type: code ? 'code' : 'text', replyTo: reply?.id,
    }, (error, result) => {
      setSending(false);
      if (error || !result?.ok) return toast.error(result?.error || 'Message not confirmed. Check the chat before retrying.');
      setInput('');
      setReply(null);
      setCode(false);
    });
    socket.emit('typing-stop');
  }
  function type(value) {
    setInput(value);
    if (!socket) return;
    socket.volatile.emit('typing-start');
    clearTimeout(typingTimeout.current);
    typingTimeout.current = setTimeout(() => socket.volatile.emit('typing-stop'), 1200);
  }

  const lookup = new Map(messages.map(m => [m.id, m]));
  return <section className="flex flex-col h-full">
    <h2 className="h-10 border-b border-brand-border flex items-center px-4 uppercase tracking-widest font-mono text-[11px] text-brand-text2">Room chat</h2>
    <div ref={list} role="log" className="flex-1 overflow-auto p-4 space-y-4">
      {more && <button className="text-xs text-brand-accent" onClick={older}>Earlier messages</button>}
      {!messages.length && <p className="text-sm text-brand-text3">Start a conversation with your team.</p>}
      {messages.map(m => <article key={m.id} className="group">
        <div className="flex gap-2 items-center text-xs mb-1">
          <span style={{ backgroundColor: m.avatar_color || 'var(--accent)' }} className="h-2 w-2 rounded-full" />
          <strong className="truncate">{m.user_id === user.id ? 'You' : m.username}</strong>
          <span className="text-brand-text3">{new Date(m.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>
          <button className="ml-auto text-brand-text3 hover:text-brand-accent" title="Reply" onClick={() => setReply(m)}><Reply size={15} /></button>
        </div>
        {m.reply_to && <p className="border-l border-brand-accent text-xs pl-2 text-brand-text2 truncate">{lookup.get(m.reply_to)?.content || 'Earlier message'}</p>}
        <p className={'text-sm whitespace-pre-wrap break-words ' + (m.type === 'code' ? 'font-mono p-2 bg-brand-surface2' : '')}>{m.content}</p>
      </article>)}
    </div>
    {socket && typing.length > 0 && <p className="text-xs text-brand-text3 px-3">{typing.join(', ')} typing…</p>}
    <form className="p-3 border-t border-brand-border bg-brand-surface1" onSubmit={send}>
      {reply && <div className="flex text-xs mb-2"><span className="truncate">Reply to {reply.username} · {reply.content}</span>
        <button type="button" className="ml-auto" aria-label="Cancel reply" onClick={() => setReply(null)}><X size={14} /></button>
      </div>}
      <textarea value={input} onChange={e => type(e.target.value)} disabled={sending} maxLength={4000} rows={code ? 5 : 2}
        aria-label="Message" placeholder="Send a message..." onKeyDown={e => {
          if (e.key === 'Enter' && !e.shiftKey && !code && !e.nativeEvent.isComposing) send(e);
        }} className={'block resize-none w-full text-sm border border-brand-borderActive bg-brand-base p-2 ' + (code ? 'font-mono' : '')} />
      <div className="flex justify-between mt-2 text-xs">
        <button className={'flex items-center gap-1 ' + (code ? 'text-brand-accent' : 'text-brand-text2')} type="button"
          aria-pressed={code} onClick={() => setCode(v => !v)}><Code2 size={15} />Code snippet</button>
        <button aria-label="Send message" className="primary-action" disabled={!socket || sending || !input.trim()}><Send size={14} /></button>
      </div>
    </form>
  </section>;
}
