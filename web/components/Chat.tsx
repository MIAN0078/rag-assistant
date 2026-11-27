'use client';
import { useEffect, useRef, useState } from 'react';
import { api, Conversation, Msg, streamAnswer } from '@/lib/api';

function MessageView({ m }: { m: Msg }) {
  const [open, setOpen] = useState<number | null>(null);
  const parts = m.content.split(/(\[\d+\])/g);

  return (
    <div className={`msg ${m.role}`}>
      <div className="bubble">
        {parts.map((p, i) => {
          const mt = p.match(/^\[(\d+)\]$/);
          if (mt && m.citations.some((c) => c.index === Number(mt[1]))) {
            const n = Number(mt[1]);
            return (
              <button key={i} className="cite" onClick={() => setOpen(open === n ? null : n)}>
                {n}
              </button>
            );
          }
          return <span key={i}>{p}</span>;
        })}
        {m.streaming && <span className="cursor">▍</span>}
      </div>

      {m.citations.length > 0 && (
        <div className="sources">
          <div className="muted tiny">Sources</div>
          {m.citations.map((c) => (
            <div
              key={c.chunk_id}
              className={`source ${open === c.index ? 'open' : ''}`}
              onClick={() => setOpen(open === c.index ? null : c.index)}
            >
              <b>[{c.index}] {c.document_name}</b>
              <span className="muted tiny">
                {' '}· page {c.page ?? '-'} · {Math.round(c.score * 100)}% match
              </span>
              {open === c.index && <p className="snippet">{c.snippet}</p>}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export default function Chat(props: {
  conversationId: string | null;
  selectedDocIds: string[];
  hasReadyDocs: boolean;
  onConversationChange: (id: string) => void;
}) {
  const { conversationId, selectedDocIds, hasReadyDocs, onConversationChange } = props;
  const [messages, setMessages] = useState<Msg[]>([]);
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const skipLoad = useRef<string | null>(null);
  const bottom = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setError('');
    if (!conversationId) {
      setMessages([]);
      return;
    }
    if (skipLoad.current === conversationId) {
      skipLoad.current = null;
      return;
    }
    api<Msg[]>(`/conversations/${conversationId}/messages`)
      .then(setMessages)
      .catch((e) => setError(e.message));
  }, [conversationId]);

  useEffect(() => {
    bottom.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  function updateLast(fn: (m: Msg) => Msg) {
    setMessages((ms) => ms.map((m, i) => (i === ms.length - 1 ? fn(m) : m)));
  }

  async function send() {
    const question = input.trim();
    if (!question || busy) return;
    setInput('');
    setError('');
    setBusy(true);
    try {
      let id = conversationId;
      if (!id) {
        const c = await api<Conversation>('/conversations', { method: 'POST', body: JSON.stringify({}) });
        id = c.id;
        skipLoad.current = id;
        onConversationChange(id);
      }
      const stamp = Date.now();
      setMessages((ms) => [
        ...ms,
        { id: `u${stamp}`, role: 'user', content: question, citations: [] },
        { id: `a${stamp}`, role: 'assistant', content: '', citations: [], streaming: true },
      ]);
      await streamAnswer(id, question, selectedDocIds, {
        onSources: (s) => updateLast((m) => ({ ...m, citations: s })),
        onToken: (t) => updateLast((m) => ({ ...m, content: m.content + t })),
        onDone: () => updateLast((m) => ({ ...m, streaming: false })),
        onError: (msg) => setError(msg),
      });
      updateLast((m) => ({ ...m, streaming: false }));
      setMessages((ms) => ms.filter((m) => !(m.role === 'assistant' && !m.content)));
      onConversationChange(id); // sidebar ka title refresh
    } catch (e: any) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="chat">
      <div className="messages">
        {messages.length === 0 && (
          <div className="empty">
            <h2>Ask anything about your documents</h2>
            <p className="muted">
              {hasReadyDocs
                ? 'Answers come only from your uploaded sources, with citations.'
                : 'Upload a document and wait until it shows "Ready".'}
            </p>
          </div>
        )}
        {messages.map((m) => <MessageView key={m.id} m={m} />)}
        <div ref={bottom} />
      </div>

      {error && <div className="error banner">{error}</div>}

      <div className="composer">
        <textarea
          rows={2}
          placeholder="Ask a question about your documents..."
          value={input}
          maxLength={2000}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault();
              send();
            }
          }}
        />
        <button className="primary" disabled={busy || !input.trim()} onClick={send}>
          {busy ? '...' : 'Send'}
        </button>
      </div>
    </div>
  );
}