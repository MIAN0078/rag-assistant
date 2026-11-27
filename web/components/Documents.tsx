'use client';
import { useRef, useState } from 'react';
import { api, Doc } from '@/lib/api';

const MAX = 10 * 1024 * 1024;

const LABEL: Record<Doc['status'], string> = {
  queued: 'Queued',
  processing: 'Processing',
  completed: 'Ready',
  failed: 'Failed',
};

function size(n: number | string) {
  const v = Number(n);
  return v > 1024 * 1024 ? `${(v / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(v / 1024))} KB`;
}

export default function Documents(props: {
  docs: Doc[];
  selected: string[];
  onSelect: (ids: string[]) => void;
  onChanged: () => void;
}) {
  const { docs, selected, onSelect, onChanged } = props;
  const input = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState('');

  async function upload(file: File) {
    setError('');
    if (!/\.(pdf|txt)$/i.test(file.name)) return setError('Only PDF and TXT files are allowed');
    if (file.size > MAX) return setError('File is larger than 10 MB');

    const fd = new FormData();
    fd.append('file', file);
    setUploading(true);
    try {
      await api('/documents', { method: 'POST', body: fd });
      onChanged();
    } catch (e: any) {
      setError(e.message);
    } finally {
      setUploading(false);
      if (input.current) input.current.value = '';
    }
  }

  async function remove(d: Doc) {
    if (!confirm(`Delete "${d.original_name}"?`)) return;
    try {
      await api(`/documents/${d.id}`, { method: 'DELETE' });
      onSelect(selected.filter((x) => x !== d.id));
      onChanged();
    } catch (e: any) {
      setError(e.message);
    }
  }

  function toggle(id: string) {
    onSelect(selected.includes(id) ? selected.filter((x) => x !== id) : [...selected, id]);
  }

  return (
    <section>
      <div className="section-head">
        <h2>Documents</h2>
        <button className="primary small" disabled={uploading} onClick={() => input.current?.click()}>
          {uploading ? 'Uploading...' : '+ Upload'}
        </button>
        <input
          ref={input}
          type="file"
          accept=".pdf,.txt,application/pdf,text/plain"
          hidden
          onChange={(e) => e.target.files?.[0] && upload(e.target.files[0])}
        />
      </div>
      {error && <div className="error">{error}</div>}
      {docs.length === 0 && <p className="muted">No documents yet. Upload a PDF or TXT file.</p>}
      <ul className="doc-list">
        {docs.map((d) => (
          <li key={d.id}>
            <input
              type="checkbox"
              title="Limit chat to this document"
              disabled={d.status !== 'completed'}
              checked={selected.includes(d.id)}
              onChange={() => toggle(d.id)}
            />
            <div className="doc-info">
              <div className="doc-name" title={d.original_name}>{d.original_name}</div>
              <div className="muted tiny">
                {size(d.size_bytes)}
                {d.status === 'completed' && ` · ${d.chunk_count} chunks`}
              </div>
              {d.status === 'failed' && <div className="tiny error-text">{d.error_message}</div>}
            </div>
            <span className={`badge ${d.status}`}>{LABEL[d.status]}</span>
            <button className="icon" title="Delete" onClick={() => remove(d)}>×</button>
          </li>
        ))}
      </ul>
      {docs.some((d) => d.status === 'completed') && (
        <p className="muted tiny">
          {selected.length ? `Chat limited to ${selected.length} selected document(s).` : 'Chat searches all ready documents.'}
        </p>
      )}
    </section>
  );
}