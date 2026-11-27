export const API = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000';

export type User = { id: string; email: string; name: string | null };
export type Doc = {
  id: string;
  original_name: string;
  mime_type: string;
  size_bytes: number | string;
  status: 'queued' | 'processing' | 'completed' | 'failed';
  error_message: string | null;
  page_count: number | null;
  chunk_count: number;
  created_at: string;
};
export type Source = {
  index: number;
  chunk_id: string;
  document_id: string;
  document_name: string;
  page: number | null;
  snippet: string;
  score: number;
};
export type Msg = {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  citations: Source[];
  streaming?: boolean;
};
export type Conversation = { id: string; title: string; updated_at: string };

export class ApiError extends Error {
  constructor(message: string, public status: number) {
    super(message);
  }
}

export function getToken(): string | null {
  return typeof window === 'undefined' ? null : localStorage.getItem('token');
}
export function getUser(): User | null {
  if (typeof window === 'undefined') return null;
  try {
    return JSON.parse(localStorage.getItem('user') || 'null');
  } catch {
    return null;
  }
}
export function setSession(token: string, user: User) {
  localStorage.setItem('token', token);
  localStorage.setItem('user', JSON.stringify(user));
}
export function clearSession() {
  localStorage.removeItem('token');
  localStorage.removeItem('user');
}

async function errorMessage(res: Response): Promise<string> {
  try {
    const j = await res.json();
    return Array.isArray(j.message) ? j.message.join(', ') : j.message || `Request failed (${res.status})`;
  } catch {
    return `Request failed (${res.status})`;
  }
}

export async function api<T = unknown>(path: string, init: RequestInit = {}): Promise<T> {
  const headers: Record<string, string> = { ...(init.headers as Record<string, string>) };
  const token = getToken();
  if (token) headers.Authorization = `Bearer ${token}`;
  if (init.body && !(init.body instanceof FormData)) headers['Content-Type'] = 'application/json';

  const res = await fetch(API + path, { ...init, headers });
  if (res.status === 401 && !path.startsWith('/auth')) {
    clearSession();
    window.location.href = '/login';
    throw new ApiError('Session expired', 401);
  }
  if (!res.ok) throw new ApiError(await errorMessage(res), res.status);
  if (res.status === 204) return undefined as T;
  return res.json();
}

type Handlers = {
  onSources: (s: Source[]) => void;
  onToken: (t: string) => void;
  onDone: () => void;
  onError: (msg: string) => void;
};

/** POST karke SSE stream parse karta hai (EventSource POST support nahi karta). */
export async function streamAnswer(
  conversationId: string,
  question: string,
  documentIds: string[],
  h: Handlers,
) {
  const res = await fetch(`${API}/conversations/${conversationId}/messages`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${getToken()}` },
    body: JSON.stringify({ question, documentIds: documentIds.length ? documentIds : undefined }),
  });
  if (!res.ok || !res.body) {
    h.onError(res.status === 429 ? 'Too many requests. Please wait a moment.' : await errorMessage(res));
    return;
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    let idx: number;
    while ((idx = buffer.indexOf('\n\n')) >= 0) {
      const block = buffer.slice(0, idx);
      buffer = buffer.slice(idx + 2);
      let event = 'message';
      let data = '';
      for (const line of block.split('\n')) {
        if (line.startsWith('event:')) event = line.slice(6).trim();
        else if (line.startsWith('data:')) data += line.slice(5).trim();
      }
      if (!data) continue;
      const payload = JSON.parse(data);
      if (event === 'sources') h.onSources(payload);
      else if (event === 'token') h.onToken(payload.t);
      else if (event === 'done') h.onDone();
      else if (event === 'error') h.onError(payload.message);
    }
  }
}