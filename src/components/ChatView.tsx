import { useState, useEffect, useRef, useCallback } from 'react';
import { io, Socket } from 'socket.io-client';
import type { Session, Thread, Message } from '../api';
import * as api from '../api';

interface Props {
  session: Session;
}

interface Toast {
  id: number;
  text: string;
  color: string;
}

export default function ChatView({ session }: Props) {
  const [threads, setThreads] = useState<Thread[]>([]);
  const [activeThread, setActiveThread] = useState<Thread | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [draft, setDraft] = useState('');
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [socketStatus, setSocketStatus] = useState<'connecting' | 'connected' | 'disconnected'>('connecting');
  const [isLocked, setIsLocked] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');

  // Tutor-only: create-thread form
  const [scholarId, setScholarId] = useState('');
  const [subject, setSubject] = useState('General');
  const [showThreadForm, setShowThreadForm] = useState(false);

  const socketRef = useRef<Socket | null>(null);
  const bottomRef = useRef<HTMLDivElement>(null);
  const toastCounter = useRef(0);

  // ── Toast helper ───────────────────────────────────────────────────────────
  const addToast = useCallback((text: string, color = '#6366f1') => {
    const id = ++toastCounter.current;
    setToasts(prev => [...prev, { id, text, color }]);
    setTimeout(() => setToasts(prev => prev.filter(t => t.id !== id)), 4000);
  }, []);

  // ── Socket.io setup ────────────────────────────────────────────────────────
  useEffect(() => {
    const socket = io(session.baseUrl, {
      path: '/messaging/socket.io',
      auth: { token: `Bearer ${session.token}` },
      transports: ['websocket'],
    });

    socketRef.current = socket;

    socket.on('connect', () => setSocketStatus('connected'));
    socket.on('disconnect', () => setSocketStatus('disconnected'));
    socket.on('connect_error', () => setSocketStatus('disconnected'));

    socket.on('new_message', (data: Message) => {
      console.log(data, "data")
      setMessages(prev => {
        if (prev.some(m => m.id === data.id)) return prev;
        return [...prev, data];
      });
    });

    socket.on('message_status_update', ({ message_id, status }: { message_id: string; status: string }) => {
      setMessages(prev =>
        prev.map(m => (m.id === message_id ? { ...m, status: status as Message['status'] } : m))
      );
      addToast(`Message status → ${status}`, '#0ea5e9');
    });

    socket.on('message_removed', ({ message_id }: { message_id: string }) => {
      setMessages(prev => prev.filter(m => m.id !== message_id));
      addToast('A message was removed from this thread', '#ef4444');
    });

    socket.on('thread_locked', ({ reason }: { reason: string }) => {
      setIsLocked(true);
      addToast(`Thread locked: ${reason}`, '#ef4444');
    });

    socket.on('thread_unlocked', () => {
      setIsLocked(false);
      addToast('Thread unlocked', '#22c55e');
    });

    return () => { socket.disconnect(); };
  }, [session.baseUrl, session.token, addToast]);

  // ── Fetch thread list on mount ─────────────────────────────────────────────
  useEffect(() => {
    api.getThreads(session)
      .then(res => setThreads(res.data ?? []))
      .catch(err => setError(err.message));
  }, [session]);

  // ── Load messages when thread changes ─────────────────────────────────────
  useEffect(() => {
    if (!activeThread) return;
    setMessages([]);
    setIsLocked(activeThread.is_locked);

    api.getMessages(session, activeThread.id)
      .then(res => setMessages(res.data.messages ?? []))
      .catch(err => setError(err.message));

    socketRef.current?.emit('join_thread', { thread_id: activeThread.id });
  }, [activeThread, session]);

  // ── Scroll to bottom when new messages arrive ──────────────────────────────
  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  // ── Select thread ──────────────────────────────────────────────────────────
  function selectThread(t: Thread) {
    if (activeThread?.id === t.id) return;
    if (activeThread) {
      socketRef.current?.emit('leave_thread', { thread_id: activeThread.id });
    }
    setActiveThread(t);
  }

  // ── Create / get thread (tutor only) ──────────────────────────────────────
  async function handleCreateThread(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    try {
      const res = await api.getOrCreateThread(session, {
        scholar_id: Number(scholarId),
        subject: subject || 'General',
      });
      const t = res.data;
      setThreads(prev => prev.some(x => x.id === t.id) ? prev : [t, ...prev]);
      setActiveThread(t);
      setShowThreadForm(false);
      setScholarId('');
    } catch (err: any) {
      setError(err.message);
    }
  }

  // ── Send message ───────────────────────────────────────────────────────────
  async function handleSend(e: React.FormEvent) {
    e.preventDefault();
    if (!draft.trim() || !activeThread) return;
    setSending(true);
    setError('');
    try {
      await api.sendMessage(session, activeThread.id, draft.trim());
      setDraft('');
    } catch (err: any) {
      setError(err.message);
    } finally {
      setSending(false);
    }
  }

  const s = styles;

  // ── Render ─────────────────────────────────────────────────────────────────
  return (
    <div style={s.root}>

      {/* Toast stack */}
      <div style={s.toastStack}>
        {toasts.map(t => (
          <div key={t.id} style={{ ...s.toast, borderColor: t.color }}>
            <span style={{ color: t.color, marginRight: 8 }}>◆</span>{t.text}
          </div>
        ))}
      </div>

      {/* ── Sidebar ── */}
      <aside style={s.sidebar}>
        <div style={s.sidebarHeader}>
          <span style={s.sidebarTitle}>Threads</span>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <span style={{ ...s.dot, background: socketStatus === 'connected' ? '#22c55e' : '#ef4444' }} title={socketStatus} />
            {session.role === 'tutor' && (
              <button style={s.iconBtn} onClick={() => setShowThreadForm(v => !v)} title="New thread">＋</button>
            )}
          </div>
        </div>

        {/* Tutor: create thread form */}
        {showThreadForm && (
          <form onSubmit={handleCreateThread} style={s.createForm}>
            <input
              style={s.sideInput}
              placeholder="Scholar ID (number)"
              value={scholarId}
              onChange={e => setScholarId(e.target.value)}
              required
            />
            <input
              style={s.sideInput}
              placeholder="Subject"
              value={subject}
              onChange={e => setSubject(e.target.value)}
            />
            <button style={s.createBtn} type="submit">Get / Create</button>
          </form>
        )}

        {/* Thread list */}
        <div style={s.threadList}>
          {threads.length === 0 && (
            <p style={s.empty}>No threads yet.</p>
          )}
          {threads.map(t => (
            <div
              key={t.id}
              style={{
                ...s.threadItem,
                background: activeThread?.id === t.id ? '#2d3148' : 'transparent',
              }}
              onClick={() => selectThread(t)}
            >
              <div style={s.threadName}>
                {t.subject ?? 'Thread'}
                {t.is_locked && <span style={s.lockBadge}>🔒</span>}
              </div>
              <div style={s.threadMeta}>
                Tutor {t.tutor_id} · Scholar {t.scholar_id}
              </div>
            </div>
          ))}
        </div>
      </aside>

      {/* ── Main chat area ── */}
      <main style={s.main}>
        {!activeThread ? (
          <div style={s.placeholder}>
            <p style={{ color: '#64748b', fontSize: 15 }}>
              {threads.length === 0
                ? session.role === 'tutor'
                  ? 'Click ＋ to start a thread with a scholar.'
                  : 'No threads found for your account.'
                : 'Select a thread to start chatting.'}
            </p>
          </div>
        ) : (
          <>
            {/* Header */}
            <div style={s.chatHeader}>
              <div>
                <span style={s.chatTitle}>{activeThread.subject ?? 'Thread'}</span>
                <span style={s.chatMeta}>
                  &nbsp;·&nbsp;Tutor {activeThread.tutor_id} ↔ Scholar {activeThread.scholar_id}
                </span>
              </div>
              {isLocked && (
                <span style={s.lockedBanner}>🔒 Thread locked</span>
              )}
            </div>

            {/* Messages */}
            <div style={s.messageList}>
              {messages.map(m => {
                const mine = m.sender_role === session.role;
                return (
                  <div key={m.id} style={{ display: 'flex', justifyContent: mine ? 'flex-end' : 'flex-start', marginBottom: 10 }}>
                    <div style={{ maxWidth: '65%' }}>
                      <div style={{
                        ...s.bubble,
                        background: mine ? '#6366f1' : '#1e2130',
                        borderRadius: mine ? '16px 16px 4px 16px' : '16px 16px 16px 4px',
                      }}>
                        {m.content}
                      </div>
                      <div style={{ ...s.bubbleMeta, textAlign: mine ? 'right' : 'left' }}>
                        {m.sender_role} · <StatusBadge status={m.status} />
                        <span style={{ marginLeft: 6, color: '#475569' }}>
                          {new Date(m.created_at).toLocaleTimeString()}
                        </span>
                      </div>
                    </div>
                  </div>
                );
              })}
              <div ref={bottomRef} />
            </div>

            {/* Error */}
            {error && <div style={s.errorBar}>{error}</div>}

            {/* Send form */}
            <form onSubmit={handleSend} style={s.sendForm}>
              <input
                style={s.sendInput}
                value={draft}
                onChange={e => setDraft(e.target.value)}
                placeholder={isLocked ? 'Thread is locked…' : 'Type a message…'}
                disabled={isLocked}
              />
              <button
                style={{
                  ...s.sendBtn,
                  opacity: (!draft.trim() || sending || isLocked) ? 0.4 : 1,
                }}
                type="submit"
                disabled={!draft.trim() || sending || isLocked}
              >
                {sending ? '…' : 'Send'}
              </button>
            </form>
          </>
        )}
      </main>
    </div>
  );
}

// ── Status badge ───────────────────────────────────────────────────────────────
function StatusBadge({ status }: { status: string }) {
  const map: Record<string, { label: string; color: string }> = {
    delivered:          { label: 'delivered',  color: '#22c55e' },
    approved:           { label: 'approved',   color: '#22c55e' },
    pending_moderation: { label: 'pending',    color: '#f59e0b' },
    held:               { label: 'held',       color: '#ef4444' },
    rejected:           { label: 'rejected',   color: '#ef4444' },
  };
  const { label, color } = map[status] ?? { label: status, color: '#94a3b8' };
  return <span style={{ color, fontWeight: 600, fontSize: 11 }}>{label}</span>;
}

// ── Styles ─────────────────────────────────────────────────────────────────────
const styles = {
  root: {
    display: 'flex',
    height: '100vh',
    overflow: 'hidden',
    background: '#0f1117',
    color: '#e2e8f0',
    position: 'relative',
  } as React.CSSProperties,

  toastStack: {
    position: 'fixed',
    top: 16,
    right: 16,
    display: 'flex',
    flexDirection: 'column',
    gap: 8,
    zIndex: 100,
  } as React.CSSProperties,
  toast: {
    background: '#1a1d27',
    border: '1px solid',
    borderRadius: 8,
    padding: '10px 16px',
    fontSize: 13,
    fontWeight: 500,
    color: '#e2e8f0',
    boxShadow: '0 4px 20px rgba(0,0,0,0.4)',
    animation: 'fadein 0.2s ease',
  } as React.CSSProperties,

  sidebar: {
    width: 260,
    minWidth: 260,
    background: '#13151f',
    borderRight: '1px solid #2d3148',
    display: 'flex',
    flexDirection: 'column',
    overflow: 'hidden',
  } as React.CSSProperties,
  sidebarHeader: {
    padding: '16px',
    borderBottom: '1px solid #2d3148',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
  } as React.CSSProperties,
  sidebarTitle: { fontWeight: 700, fontSize: 15 } as React.CSSProperties,
  dot: {
    width: 8,
    height: 8,
    borderRadius: '50%',
    display: 'inline-block',
  } as React.CSSProperties,
  iconBtn: {
    background: '#2d3148',
    border: 'none',
    borderRadius: 6,
    color: '#e2e8f0',
    width: 28,
    height: 28,
    cursor: 'pointer',
    fontSize: 18,
    lineHeight: '28px',
    textAlign: 'center',
    padding: 0,
  } as React.CSSProperties,

  createForm: {
    padding: '12px 16px',
    borderBottom: '1px solid #2d3148',
    display: 'flex',
    flexDirection: 'column',
    gap: 8,
  } as React.CSSProperties,
  sideInput: {
    background: '#0f1117',
    border: '1px solid #2d3148',
    borderRadius: 6,
    padding: '8px 10px',
    color: '#e2e8f0',
    fontSize: 13,
    outline: 'none',
  } as React.CSSProperties,
  createBtn: {
    background: '#6366f1',
    border: 'none',
    borderRadius: 6,
    padding: '8px',
    color: '#fff',
    fontWeight: 600,
    fontSize: 13,
    cursor: 'pointer',
  } as React.CSSProperties,

  threadList: {
    flex: 1,
    overflowY: 'auto',
    padding: '8px 0',
  } as React.CSSProperties,
  threadItem: {
    padding: '12px 16px',
    cursor: 'pointer',
    borderRadius: 6,
    margin: '2px 8px',
    transition: 'background 0.15s',
  } as React.CSSProperties,
  threadName: {
    fontWeight: 600,
    fontSize: 14,
    display: 'flex',
    alignItems: 'center',
    gap: 6,
  } as React.CSSProperties,
  threadMeta: {
    fontSize: 12,
    color: '#64748b',
    marginTop: 2,
  } as React.CSSProperties,
  lockBadge: { fontSize: 12 } as React.CSSProperties,
  empty: { color: '#475569', fontSize: 13, textAlign: 'center', padding: '24px 16px' } as React.CSSProperties,

  main: {
    flex: 1,
    display: 'flex',
    flexDirection: 'column',
    overflow: 'hidden',
  } as React.CSSProperties,
  placeholder: {
    flex: 1,
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
  } as React.CSSProperties,

  chatHeader: {
    padding: '14px 20px',
    borderBottom: '1px solid #2d3148',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    background: '#13151f',
  } as React.CSSProperties,
  chatTitle: { fontWeight: 700, fontSize: 16 } as React.CSSProperties,
  chatMeta: { color: '#64748b', fontSize: 13 } as React.CSSProperties,
  lockedBanner: {
    background: '#450a0a',
    color: '#fca5a5',
    border: '1px solid #7f1d1d',
    borderRadius: 6,
    padding: '4px 12px',
    fontSize: 13,
    fontWeight: 600,
  } as React.CSSProperties,

  messageList: {
    flex: 1,
    overflowY: 'auto',
    padding: '20px',
  } as React.CSSProperties,
  bubble: {
    padding: '10px 14px',
    fontSize: 14,
    lineHeight: 1.5,
    color: '#e2e8f0',
    wordBreak: 'break-word',
  } as React.CSSProperties,
  bubbleMeta: {
    fontSize: 11,
    color: '#64748b',
    marginTop: 4,
    paddingLeft: 2,
    paddingRight: 2,
  } as React.CSSProperties,

  errorBar: {
    background: '#450a0a',
    color: '#fca5a5',
    padding: '8px 20px',
    fontSize: 13,
  } as React.CSSProperties,

  sendForm: {
    display: 'flex',
    gap: 10,
    padding: '14px 20px',
    borderTop: '1px solid #2d3148',
    background: '#13151f',
  } as React.CSSProperties,
  sendInput: {
    flex: 1,
    background: '#0f1117',
    border: '1px solid #2d3148',
    borderRadius: 8,
    padding: '10px 14px',
    color: '#e2e8f0',
    fontSize: 14,
    outline: 'none',
  } as React.CSSProperties,
  sendBtn: {
    background: '#6366f1',
    border: 'none',
    borderRadius: 8,
    padding: '10px 20px',
    color: '#fff',
    fontWeight: 600,
    fontSize: 14,
    cursor: 'pointer',
    transition: 'opacity 0.15s',
  } as React.CSSProperties,
};
