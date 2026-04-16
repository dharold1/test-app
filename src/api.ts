export interface Session {
  baseUrl: string; // e.g. http://localhost:5100
  token: string; // raw bearer token (without "Bearer " prefix)
  role: "tutor" | "scholar" | "admin";
}

// ── Auth ──────────────────────────────────────────────────────────────────────

export interface LoginResult {
  accessToken: string;
  user: { id: number; current_view?: string };
}

export async function login(
  baseUrl: string,
  username: string,
  password: string,
  clientId: string,
  clientSecret: string,
): Promise<LoginResult> {
  const res = await fetch(`${baseUrl}/xplorer/api/v1/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      grant_type: "password",
      username,
      password,
      client_id: clientId,
      client_secret: clientSecret,
    }),
  });

  const json = await res.json().catch(() => ({}));
  if (!res.ok) {
    const msg = json?.message ?? json?.error ?? `HTTP ${res.status}`;
    throw new Error(msg);
  }
  return json.data as LoginResult;
}

async function request<T>(
  session: Session,
  method: string,
  path: string,
  body?: object,
): Promise<T> {
  const res = await fetch(`${session.baseUrl}/xplorer/api/v1${path}`, {
    method,
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${session.token}`,
    },
    body: body ? JSON.stringify(body) : undefined,
  });

  const json = await res.json().catch(() => ({}));
  if (!res.ok) {
    const msg = json?.message ?? json?.error ?? `HTTP ${res.status}`;
    throw new Error(msg);
  }
  return json as T;
}

// ── Threads ──────────────────────────────────────────────────────────────────

export function getThreads(session: Session) {
  return request<{ data: Thread[] }>(session, "GET", "/messaging/threads");
}

export function getOrCreateThread(
  session: Session,
  body: {
    tutor_id?: number;
    scholar_id?: number;
    subject?: string;
    booking_id?: number;
  },
) {
  return request<{ data: Thread }>(session, "POST", "/messaging/threads", body);
}

// ── Messages ─────────────────────────────────────────────────────────────────

export function getMessages(session: Session, threadId: string, page = 1) {
  return request<{ data: { messages: Message[]; total: number } }>(
    session,
    "GET",
    `/messaging/threads/${threadId}/messages?page=${page}&per_page=50`,
  );
}

export function sendMessage(
  session: Session,
  threadId: string,
  content: string,
) {
  return request<{ data: Message }>(
    session,
    "POST",
    `/messaging/threads/${threadId}/messages`,
    {
      thread_id: threadId,
      content,
    },
  );
}

// ── Admin ─────────────────────────────────────────────────────────────────────

export function adminGetQueue(session: Session) {
  return request<{ data: Message[] }>(session, "GET", "/messaging/admin/queue");
}

export function adminGetStats(session: Session) {
  return request<{ data: ModerationStats }>(
    session,
    "GET",
    "/messaging/admin/stats",
  );
}

export function adminGetAllThreads(session: Session) {
  return request<{ data: Thread[] }>(
    session,
    "GET",
    "/messaging/admin/threads",
  );
}

export function adminApprove(session: Session, messageId: string) {
  return request(
    session,
    "PATCH",
    `/messaging/admin/messages/${messageId}/approve`,
    {},
  );
}

export function adminReject(session: Session, messageId: string) {
  return request(
    session,
    "PATCH",
    `/messaging/admin/messages/${messageId}/reject`,
    {},
  );
}

export function adminSuspend(session: Session, threadId: string) {
  return request(
    session,
    "PATCH",
    `/messaging/admin/threads/${threadId}/suspend`,
    {},
  );
}

export function adminUnlock(session: Session, threadId: string) {
  return request(
    session,
    "PATCH",
    `/messaging/admin/threads/${threadId}/unlock`,
    {},
  );
}

// ── Types ─────────────────────────────────────────────────────────────────────

export interface Thread {
  id: string;
  tutor_id: number;
  scholar_id: number;
  subject: string | null;
  is_locked: boolean;
  created_at: string;
  updated_at?: string;
  held_count?: number;
  last_message?: { content: string; created_at: string; sender_role: string } | null;
  tutor?: { id: number; user?: { name?: string; email?: string } };
  scholar?: { id: number; user?: { name?: string; email?: string } };
}

export interface Message {
  id: string;
  thread_id: string;
  thread?: Thread;
  sender_id: number;
  sender_role: "tutor" | "scholar";
  content: string;
  status: "delivered" | "pending_moderation" | "held" | "approved" | "rejected";
  flag_reason?: string;
  created_at: string;
}

export interface ModerationStats {
  total: number;
  held: number;
  approved: number;
  rejected: number;
}
