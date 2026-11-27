'use client';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';
import Chat from '@/components/Chat';
import Documents from '@/components/Documents';
import { api, clearSession, Conversation, Doc, getToken, getUser, User } from '@/lib/api';

export default function Workspace() {
  const router = useRouter();
  const [ready, setReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [docs, setDocs] = useState<Doc[]>([]);
  const [convs, setConvs] = useState<Conversation[]>([]);
  const [active, setActive] = useState<string | null>(null);
  const [selected, setSelected] = useState<string[]>([]);

  const loadDocs = useCallback(() => api<Doc[]>('/documents').then(setDocs).catch(() => {}), []);
  const loadConvs = useCallback(() => api<Conversation[]>('/conversations').then(setConvs).catch(() => {}), []);

  useEffect(() => {
    if (!getToken()) {
      router.replace('/login');
      return;
    }
    setUser(getUser());
    setReady(true);
    loadDocs();
    loadConvs();
  }, [router, loadDocs, loadConvs]);

  // Jab tak koi document queued/processing hai, har 3 second mein status refresh.
  useEffect(() => {
    if (!docs.some((d) => d.status === 'queued' || d.status === 'processing')) return;
    const t = setInterval(loadDocs, 3000);
    return () => clearInterval(t);
  }, [docs, loadDocs]);

  function logout() {
    clearSession();
    router.replace('/login');
  }

  if (!ready) return null;

  return (
    <div className="layout">
      <aside className="sidebar">
        <div className="brand">
          <b>AI Knowledge Assistant</b>
          <div className="muted tiny">{user?.email}</div>
        </div>

        <Documents docs={docs} selected={selected} onSelect={setSelected} onChanged={loadDocs} />

        <section>
          <div className="section-head">
            <h2>Conversations</h2>
            <button className="small" onClick={() => setActive(null)}>+ New</button>
          </div>
          <ul className="conv-list">
            {convs.map((c) => (
              <li key={c.id} className={c.id === active ? 'active' : ''} onClick={() => setActive(c.id)}>
                {c.title}
              </li>
            ))}
            {convs.length === 0 && <p className="muted tiny">No conversations yet.</p>}
          </ul>
        </section>

        <button className="link logout" onClick={logout}>Log out</button>
      </aside>

      <main className="main">
        <Chat
          conversationId={active}
          selectedDocIds={selected}
          hasReadyDocs={docs.some((d) => d.status === 'completed')}
          onConversationChange={(id) => {
            setActive(id);
            loadConvs();
          }}
        />
      </main>
    </div>
  );
}