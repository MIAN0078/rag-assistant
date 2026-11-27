'use client';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { api, setSession, User } from '@/lib/api';

export default function LoginPage() {
  const router = useRouter();
  const [mode, setMode] = useState<'login' | 'signup'>('login');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const body = mode === 'signup' ? { email, password, name: name || undefined } : { email, password };
      const r = await api<{ access_token: string; user: User }>(`/auth/${mode}`, {
        method: 'POST',
        body: JSON.stringify(body),
      });
      setSession(r.access_token, r.user);
      router.replace('/workspace');
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="auth-wrap">
      <form className="auth-card" onSubmit={submit}>
        <h1>AI Knowledge Assistant</h1>
        <p className="muted">Upload documents and ask questions with cited answers.</p>

        {mode === 'signup' && (
          <input placeholder="Name (optional)" value={name} onChange={(e) => setName(e.target.value)} />
        )}
        <input type="email" placeholder="Email" required value={email} onChange={(e) => setEmail(e.target.value)} />
        <input
          type="password"
          placeholder="Password (min 8 characters)"
          required
          minLength={8}
          value={password}
          onChange={(e) => setPassword(e.target.value)}
        />
        {error && <div className="error">{error}</div>}
        <button className="primary" disabled={loading}>
          {loading ? 'Please wait...' : mode === 'login' ? 'Log in' : 'Create account'}
        </button>
        <button type="button" className="link" onClick={() => setMode(mode === 'login' ? 'signup' : 'login')}>
          {mode === 'login' ? "Don't have an account? Sign up" : 'Already have an account? Log in'}
        </button>
      </form>
    </main>
  );
}