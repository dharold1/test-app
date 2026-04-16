import { useState, useEffect, useRef, useCallback } from "react";
import { io, Socket } from "socket.io-client";
import type { Session, Thread, Message, ModerationStats } from "../api";
import * as api from "../api";

type ExpandedMessages = Record<string, Message[]>;

interface Props {
  session: Session;
}

interface Toast {
  id: number;
  text: string;
  color: string;
}

interface FlaggedAlert {
  id: number;
  message_id: string;
  thread_id: string;
  flag_reason: string;
  content_preview: string;
  flagged_at: string;
}

export default function AdminPanel({ session }: Props) {
  const [stats, setStats] = useState<ModerationStats | null>(null);
  const [queue, setQueue] = useState<Message[]>([]);
  const [threads, setThreads] = useState<Thread[]>([]);
  const [alerts, setAlerts] = useState<FlaggedAlert[]>([]);
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [socketStatus, setSocketStatus] = useState<
    "connecting" | "connected" | "disconnected"
  >("connecting");
  const [actionError, setActionError] = useState("");
  const [activeTab, setActiveTab] = useState<"queue" | "threads">("queue");
  const [expandedMessages, setExpandedMessages] = useState<ExpandedMessages>({});
  const [loadingMessages, setLoadingMessages] = useState<Record<string, boolean>>({});

  const socketRef = useRef<Socket | null>(null);
  const toastCounter = useRef(0);
  const alertCounter = useRef(0);

  // ── Toast helper ───────────────────────────────────────────────────────────
  const addToast = useCallback((text: string, color = "#6366f1") => {
    const id = ++toastCounter.current;
    setToasts((prev) => [...prev, { id, text, color }]);
    setTimeout(
      () => setToasts((prev) => prev.filter((t) => t.id !== id)),
      5000,
    );
  }, []);

  // ── Socket.io ──────────────────────────────────────────────────────────────
  useEffect(() => {
    const socket = io(session.baseUrl, {
      path: "/messaging/socket.io",
      auth: { token: `Bearer ${session.token}` },
      transports: ["websocket"],
    });
    socketRef.current = socket;

    socket.on("connect", () => setSocketStatus("connected"));
    socket.on("disconnect", () => setSocketStatus("disconnected"));
    socket.on("connect_error", () => setSocketStatus("disconnected"));

    socket.on("new_flagged_message", (data: FlaggedAlert) => {
      const id = ++alertCounter.current;
      setAlerts((prev) => [{ ...data, id }, ...prev]);
      addToast(
        `New flagged message in thread ${data.thread_id.slice(0, 8)}…`,
        "#ef4444",
      );
      // refresh queue
      api
        .adminGetQueue(session)
        .then((r) => setQueue(r.data ?? []))
        .catch(() => {});
    });

    socket.on(
      "message_status_update",
      ({ message_id, status }: { message_id: string; status: string }) => {
        setQueue((prev) => prev.filter((m) => m.id !== message_id));
        addToast(`Message ${message_id.slice(0, 8)}… → ${status}`, "#0ea5e9");
        refreshStats();
      },
    );

    socket.on("thread_locked", ({ thread_id }: { thread_id: string }) => {
      setThreads((prev) =>
        prev.map((t) => (t.id === thread_id ? { ...t, is_locked: true } : t)),
      );
      addToast(`Thread ${thread_id.slice(0, 8)}… locked`, "#f59e0b");
    });

    socket.on("thread_unlocked", ({ thread_id }: { thread_id: string }) => {
      setThreads((prev) =>
        prev.map((t) => (t.id === thread_id ? { ...t, is_locked: false } : t)),
      );
      addToast(`Thread ${thread_id.slice(0, 8)}… unlocked`, "#22c55e");
    });

    return () => {
      socket.disconnect();
    };
  }, [session.baseUrl, session.token, addToast]);

  // ── Initial data load ─────────────────────────────────────────────────────
  function refreshStats() {
    api
      .adminGetStats(session)
      .then((r) => setStats(r.data))
      .catch(() => {});
  }

  useEffect(() => {
    refreshStats();
    api
      .adminGetQueue(session)
      .then((r) => setQueue(r.data ?? []))
      .catch(() => {});
    api
      .adminGetAllThreads(session)
      .then((r) => setThreads(r.data ?? []))
      .catch(() => {});
  }, [session]);

  // ── Moderation actions ────────────────────────────────────────────────────
  async function approve(messageId: string) {
    setActionError("");
    try {
      await api.adminApprove(session, messageId);
      setQueue((prev) => prev.filter((m) => m.id !== messageId));
      setAlerts((prev) => prev.filter((a) => a.message_id !== messageId));
      addToast("Message approved and delivered", "#22c55e");
      refreshStats();
    } catch (err: any) {
      setActionError(err.message);
    }
  }

  async function reject(messageId: string) {
    setActionError("");
    try {
      await api.adminReject(session, messageId);
      setQueue((prev) => prev.filter((m) => m.id !== messageId));
      setAlerts((prev) => prev.filter((a) => a.message_id !== messageId));
      addToast("Message rejected", "#ef4444");
      refreshStats();
    } catch (err: any) {
      setActionError(err.message);
    }
  }

  async function suspend(threadId: string) {
    setActionError("");
    try {
      await api.adminSuspend(session, threadId);
      setThreads((prev) =>
        prev.map((t) => (t.id === threadId ? { ...t, is_locked: true } : t)),
      );
      addToast("Thread suspended", "#f59e0b");
    } catch (err: any) {
      setActionError(err.message);
    }
  }

  async function unlock(threadId: string) {
    setActionError("");
    try {
      await api.adminUnlock(session, threadId);
      setThreads((prev) =>
        prev.map((t) => (t.id === threadId ? { ...t, is_locked: false } : t)),
      );
      addToast("Thread unlocked", "#22c55e");
    } catch (err: any) {
      setActionError(err.message);
    }
  }

  async function toggleMessages(threadId: string) {
    if (expandedMessages[threadId]) {
      setExpandedMessages((prev) => {
        const next = { ...prev };
        delete next[threadId];
        return next;
      });
      return;
    }
    setLoadingMessages((prev) => ({ ...prev, [threadId]: true }));
    try {
      const r = await api.getMessages(session, threadId);
      setExpandedMessages((prev) => ({
        ...prev,
        [threadId]: r.data?.messages ?? [],
      }));
    } catch {
      addToast("Failed to load messages", "#ef4444");
    } finally {
      setLoadingMessages((prev) => ({ ...prev, [threadId]: false }));
    }
  }

  const s = styles;

  return (
    <div style={s.root}>
      {/* Toast stack */}
      <div style={s.toastStack}>
        {toasts.map((t) => (
          <div key={t.id} style={{ ...s.toast, borderColor: t.color }}>
            <span style={{ color: t.color, marginRight: 8 }}>◆</span>
            {t.text}
          </div>
        ))}
      </div>

      {/* ── Top bar ── */}
      <header style={s.topBar}>
        <div style={s.topLeft}>
          <span style={s.topTitle}>Admin — Moderation Panel</span>
          <span
            style={{
              ...s.dot,
              background: socketStatus === "connected" ? "#22c55e" : "#ef4444",
            }}
            title={`Socket ${socketStatus}`}
          />
          <span style={{ fontSize: 12, color: "#64748b" }}>
            socket: {socketStatus}
          </span>
        </div>

        {/* Stats */}
        {stats && (
          <div style={s.statsRow}>
            {[
              { label: "Total", value: stats.total, color: "#94a3b8" },
              { label: "Held", value: stats.held, color: "#ef4444" },
              { label: "Approved", value: stats.approved, color: "#22c55e" },
              { label: "Rejected", value: stats.rejected, color: "#f59e0b" },
            ].map((s) => (
              <div key={s.label} style={styles.stat}>
                <span style={{ color: s.color, fontWeight: 700, fontSize: 22 }}>
                  {s.value}
                </span>
                <span style={{ color: "#64748b", fontSize: 11, marginTop: 2 }}>
                  {s.label}
                </span>
              </div>
            ))}
          </div>
        )}
      </header>

      {/* ── Live alert strip ── */}
      {alerts.length > 0 && (
        <div style={s.alertStrip}>
          <span style={{ color: "#ef4444", fontWeight: 700, marginRight: 12 }}>
            🚨 {alerts.length} new flagged{" "}
            {alerts.length === 1 ? "message" : "messages"} (live)
          </span>
          {alerts.slice(0, 3).map((a) => (
            <span key={a.id} style={s.alertChip}>
              Thread {a.thread_id.slice(0, 8)}… — {a.flag_reason}
            </span>
          ))}
          {alerts.length > 3 && (
            <span style={{ color: "#94a3b8", fontSize: 12 }}>
              +{alerts.length - 3} more
            </span>
          )}
          <button style={s.clearBtn} onClick={() => setAlerts([])}>
            Clear
          </button>
        </div>
      )}

      {/* ── Tabs ── */}
      <div style={s.tabBar}>
        {(["queue", "threads"] as const).map((tab) => (
          <button
            key={tab}
            style={{ ...s.tab, ...(activeTab === tab ? s.tabActive : {}) }}
            onClick={() => setActiveTab(tab)}
          >
            {tab === "queue"
              ? `Moderation Queue ${queue.length > 0 ? `(${queue.length})` : ""}`
              : `All Threads (${threads.length})`}
          </button>
        ))}
      </div>

      {actionError && <div style={s.errorBar}>{actionError}</div>}

      {/* ── Content ── */}
      <div style={s.content}>
        {/* Moderation queue */}
        {activeTab === "queue" && (
          <div style={s.list}>
            {queue.length === 0 && (
              <p style={s.empty}>
                Queue is empty — no messages held for review.
              </p>
            )}
            {queue.map((m) => (
              <div key={m.id} style={s.card}>
                <div style={s.cardHeader}>
                  <div>
                    <span style={s.cardRole}>{m.sender_role}</span>
                    <span style={s.cardId}>msg {m.id.slice(0, 8)}…</span>
                    <span style={s.cardId}>
                      thread {m.thread_id?.slice(0, 8)}…
                    </span>
                  </div>
                  <span style={{ color: "#64748b", fontSize: 12 }}>
                    {new Date(m.created_at).toLocaleString()}
                  </span>
                </div>

                <div style={s.cardContent}>{m.content}</div>

                {m.flag_reason && (
                  <div style={s.flagReason}>⚑ {m.flag_reason}</div>
                )}

                <div style={s.cardActions}>
                  <button style={s.approveBtn} onClick={() => approve(m.id)}>
                    Approve
                  </button>
                  <button style={s.rejectBtn} onClick={() => reject(m.id)}>
                    Reject
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}

        {/* All threads */}
        {activeTab === "threads" && (
          <div style={s.list}>
            {threads.length === 0 && <p style={s.empty}>No threads found.</p>}
            {threads.map((t) => (
              <div key={t.id} style={s.card}>
                <div style={s.cardHeader}>
                  <div>
                    <span style={s.cardRole}>{t.subject ?? "Thread"}</span>
                    <span style={s.cardId}>{t.id.slice(0, 8)}…</span>
                    {(t.held_count ?? 0) > 0 && (
                      <span style={s.heldBadge}>{t.held_count} held</span>
                    )}
                  </div>
                  <div
                    style={{ display: "flex", alignItems: "center", gap: 10 }}
                  >
                    {t.is_locked ? (
                      <>
                        <span style={s.lockedTag}>🔒 Locked</span>
                        <button
                          style={s.unlockBtn}
                          onClick={() => unlock(t.id)}
                        >
                          Unlock
                        </button>
                      </>
                    ) : (
                      <>
                        <span style={s.activeTag}>Active</span>
                        <button
                          style={s.suspendBtn}
                          onClick={() => suspend(t.id)}
                        >
                          Suspend
                        </button>
                      </>
                    )}
                  </div>
                </div>

                <div style={{ fontSize: 13, color: "#64748b", marginBottom: 10 }}>
                  Tutor: {t.tutor?.user?.name ?? `ID ${t.tutor_id}`}
                  &nbsp;·&nbsp;
                  Scholar: {t.scholar?.user?.name ?? `ID ${t.scholar_id}`}
                  &nbsp;·&nbsp;
                  Created {new Date(t.created_at).toLocaleDateString()}
                </div>

                {t.last_message && (
                  <div style={s.lastMsg}>
                    <span style={{ color: "#64748b", marginRight: 6 }}>Last:</span>
                    {t.last_message.content.slice(0, 80)}
                    {t.last_message.content.length > 80 ? "…" : ""}
                  </div>
                )}

                <button
                  style={s.viewMsgsBtn}
                  onClick={() => toggleMessages(t.id)}
                >
                  {loadingMessages[t.id]
                    ? "Loading…"
                    : expandedMessages[t.id]
                      ? "Hide Messages"
                      : "View Messages"}
                </button>

                {expandedMessages[t.id] && (
                  <div style={s.msgList}>
                    {expandedMessages[t.id].length === 0 && (
                      <p style={{ color: "#475569", fontSize: 13 }}>No messages yet.</p>
                    )}
                    {expandedMessages[t.id].map((m) => (
                      <div key={m.id} style={s.msgItem}>
                        <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 4 }}>
                          <span style={s.cardRole}>{m.sender_role}</span>
                          <span style={{ color: "#475569", fontSize: 12 }}>
                            {new Date(m.created_at).toLocaleString()}
                            {m.status !== "delivered" && (
                              <span style={{ marginLeft: 8, color: "#f59e0b" }}>[{m.status}]</span>
                            )}
                          </span>
                        </div>
                        <div style={s.cardContent}>{m.content}</div>
                        {m.flag_reason && (
                          <div style={s.flagReason}>⚑ {m.flag_reason}</div>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

const styles = {
  root: {
    display: "flex",
    flexDirection: "column",
    height: "100vh",
    background: "#0f1117",
    color: "#e2e8f0",
    overflow: "hidden",
  } as React.CSSProperties,

  toastStack: {
    position: "fixed",
    top: 16,
    right: 16,
    display: "flex",
    flexDirection: "column",
    gap: 8,
    zIndex: 100,
  } as React.CSSProperties,
  toast: {
    background: "#1a1d27",
    border: "1px solid",
    borderRadius: 8,
    padding: "10px 16px",
    fontSize: 13,
    fontWeight: 500,
    color: "#e2e8f0",
    boxShadow: "0 4px 20px rgba(0,0,0,0.4)",
  } as React.CSSProperties,

  topBar: {
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    padding: "14px 24px",
    background: "#13151f",
    borderBottom: "1px solid #2d3148",
    flexWrap: "wrap",
    gap: 12,
  } as React.CSSProperties,
  topLeft: {
    display: "flex",
    alignItems: "center",
    gap: 10,
  } as React.CSSProperties,
  topTitle: { fontWeight: 700, fontSize: 16 } as React.CSSProperties,
  dot: {
    width: 8,
    height: 8,
    borderRadius: "50%",
    display: "inline-block",
  } as React.CSSProperties,

  statsRow: { display: "flex", gap: 24 } as React.CSSProperties,
  stat: {
    display: "flex",
    flexDirection: "column",
    alignItems: "center",
    minWidth: 60,
  } as React.CSSProperties,

  alertStrip: {
    background: "#1c0a0a",
    borderBottom: "1px solid #7f1d1d",
    padding: "10px 24px",
    display: "flex",
    alignItems: "center",
    gap: 10,
    flexWrap: "wrap",
    fontSize: 13,
  } as React.CSSProperties,
  alertChip: {
    background: "#450a0a",
    border: "1px solid #7f1d1d",
    borderRadius: 6,
    padding: "3px 10px",
    color: "#fca5a5",
    fontSize: 12,
  } as React.CSSProperties,
  clearBtn: {
    background: "transparent",
    border: "1px solid #475569",
    borderRadius: 6,
    color: "#94a3b8",
    fontSize: 12,
    padding: "3px 10px",
    cursor: "pointer",
    marginLeft: "auto",
  } as React.CSSProperties,

  tabBar: {
    display: "flex",
    borderBottom: "1px solid #2d3148",
    background: "#13151f",
    padding: "0 24px",
  } as React.CSSProperties,
  tab: {
    background: "transparent",
    border: "none",
    borderBottom: "2px solid transparent",
    color: "#64748b",
    padding: "12px 16px",
    fontSize: 14,
    fontWeight: 500,
    cursor: "pointer",
    transition: "color 0.15s",
  } as React.CSSProperties,
  tabActive: {
    color: "#6366f1",
    borderBottomColor: "#6366f1",
  } as React.CSSProperties,

  errorBar: {
    background: "#450a0a",
    color: "#fca5a5",
    padding: "8px 24px",
    fontSize: 13,
  } as React.CSSProperties,

  content: {
    flex: 1,
    overflowY: "auto",
    padding: "20px 24px",
  } as React.CSSProperties,
  list: {
    display: "flex",
    flexDirection: "column",
    gap: 12,
    maxWidth: 860,
  } as React.CSSProperties,
  empty: {
    color: "#475569",
    fontSize: 14,
    marginTop: 32,
    textAlign: "center",
  } as React.CSSProperties,

  card: {
    background: "#1a1d27",
    border: "1px solid #2d3148",
    borderRadius: 10,
    padding: "16px 20px",
  } as React.CSSProperties,
  cardHeader: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "flex-start",
    marginBottom: 10,
    gap: 12,
    flexWrap: "wrap",
  } as React.CSSProperties,
  cardRole: {
    background: "#2d3148",
    borderRadius: 4,
    padding: "2px 8px",
    fontSize: 12,
    fontWeight: 600,
    color: "#a5b4fc",
    marginRight: 8,
  } as React.CSSProperties,
  cardId: {
    color: "#475569",
    fontSize: 12,
    marginRight: 8,
  } as React.CSSProperties,
  cardContent: {
    fontSize: 14,
    lineHeight: 1.6,
    color: "#e2e8f0",
    background: "#0f1117",
    borderRadius: 6,
    padding: "10px 14px",
    marginBottom: 10,
    wordBreak: "break-word",
  } as React.CSSProperties,
  flagReason: {
    fontSize: 13,
    color: "#fca5a5",
    background: "#450a0a",
    border: "1px solid #7f1d1d",
    borderRadius: 6,
    padding: "6px 12px",
    marginBottom: 10,
  } as React.CSSProperties,
  cardActions: { display: "flex", gap: 10 } as React.CSSProperties,
  approveBtn: {
    background: "#14532d",
    border: "1px solid #166534",
    borderRadius: 6,
    color: "#86efac",
    padding: "7px 18px",
    fontSize: 13,
    fontWeight: 600,
    cursor: "pointer",
  } as React.CSSProperties,
  rejectBtn: {
    background: "#450a0a",
    border: "1px solid #7f1d1d",
    borderRadius: 6,
    color: "#fca5a5",
    padding: "7px 18px",
    fontSize: 13,
    fontWeight: 600,
    cursor: "pointer",
  } as React.CSSProperties,
  suspendBtn: {
    background: "#431407",
    border: "1px solid #7c2d12",
    borderRadius: 6,
    color: "#fdba74",
    padding: "5px 14px",
    fontSize: 12,
    fontWeight: 600,
    cursor: "pointer",
  } as React.CSSProperties,
  lockedTag: {
    background: "#450a0a",
    color: "#fca5a5",
    borderRadius: 6,
    padding: "3px 10px",
    fontSize: 12,
    fontWeight: 600,
  } as React.CSSProperties,
  activeTag: {
    background: "#052e16",
    color: "#86efac",
    borderRadius: 6,
    padding: "3px 10px",
    fontSize: 12,
    fontWeight: 600,
  } as React.CSSProperties,
  unlockBtn: {
    background: "#052e16",
    border: "1px solid #166534",
    borderRadius: 6,
    color: "#86efac",
    padding: "5px 14px",
    fontSize: 12,
    fontWeight: 600,
    cursor: "pointer",
  } as React.CSSProperties,
  heldBadge: {
    background: "#450a0a",
    color: "#fca5a5",
    borderRadius: 4,
    padding: "2px 7px",
    fontSize: 11,
    fontWeight: 600,
    marginLeft: 6,
  } as React.CSSProperties,
  lastMsg: {
    fontSize: 13,
    color: "#94a3b8",
    background: "#0f1117",
    borderRadius: 6,
    padding: "8px 12px",
    marginBottom: 10,
  } as React.CSSProperties,
  viewMsgsBtn: {
    background: "transparent",
    border: "1px solid #2d3148",
    borderRadius: 6,
    color: "#6366f1",
    padding: "5px 14px",
    fontSize: 12,
    fontWeight: 500,
    cursor: "pointer",
  } as React.CSSProperties,
  msgList: {
    marginTop: 12,
    display: "flex",
    flexDirection: "column",
    gap: 8,
    borderLeft: "2px solid #2d3148",
    paddingLeft: 14,
  } as React.CSSProperties,
  msgItem: {
    background: "#0f1117",
    borderRadius: 6,
    padding: "10px 12px",
  } as React.CSSProperties,
};
