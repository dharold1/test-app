import { useState } from 'react';
import type { Session } from '../api';
import { login } from '../api';

interface Props {
  onConnect: (session: Session) => void;
}

export default function Login({ onConnect }: Props) {
  const [baseUrl, setBaseUrl]         = useState('http://localhost:5100');
  const [clientId, setClientId]       = useState('21377b86-6008-4946-a641-cbcacc380623');
  const [clientSecret, setClientSecret] = useState('55950504c91c4f78abc44b53f406e39e');
  const [username, setUsername]       = useState('');
  const [password, setPassword]       = useState('@Kaz12');
  const [role, setRole]               = useState<Session['role']>('scholar');
  const [loading, setLoading]         = useState(false);
  const [error, setError]             = useState('');

  const s = styles;

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const result = await login(
        baseUrl.replace(/\/$/, ''),
        username.trim(),
        password,
        clientId.trim(),
        clientSecret.trim()
      );
      onConnect({
        baseUrl: baseUrl.replace(/\/$/, ''),
        token: result.accessToken,
        role,
      });
    } catch (err: any) {
      setError(err.message ?? 'Login failed');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div style={s.page}>
      <div style={s.card}>
        <h1 style={s.title}>Messaging Test App</h1>
        <p style={s.sub}>SparkXplorer — socket.io end-to-end tester</p>

        <form onSubmit={submit} style={s.form}>
          <label style={s.label}>API Base URL</label>
          <input
            style={s.input}
            value={baseUrl}
            onChange={e => setBaseUrl(e.target.value)}
            placeholder="http://localhost:5100"
            required
          />

          <div style={s.row}>
            <div style={s.half}>
              <label style={s.label}>Client ID</label>
              <input
                style={s.input}
                value={clientId}
                onChange={e => setClientId(e.target.value)}
                placeholder="OAuth client UUID"
                required
              />
            </div>
            <div style={s.half}>
              <label style={s.label}>Client Secret</label>
              <input
                style={s.input}
                type="password"
                value={clientSecret}
                onChange={e => setClientSecret(e.target.value)}
                placeholder="OAuth client secret"
                required
              />
            </div>
          </div>

          <label style={s.label}>Username</label>
          <input
            style={s.input}
            value={username}
            onChange={e => setUsername(e.target.value)}
            placeholder="Enter your username"
            autoComplete="username"
            required
          />

          <label style={s.label}>Password</label>
          <input
            style={s.input}
            type="password"
            value={password}
            onChange={e => setPassword(e.target.value)}
            placeholder="Enter your password"
            autoComplete="current-password"
            required
          />

          <label style={s.label}>Role</label>
          <select
            style={{ ...s.input, cursor: 'pointer' }}
            value={role}
            onChange={e => setRole(e.target.value as Session['role'])}
          >
            <option value="scholar">Scholar</option>
            <option value="tutor">Tutor</option>
            <option value="admin">Admin</option>
          </select>

          {error && <p style={s.error}>{error}</p>}

          <button style={{ ...s.btn, opacity: loading ? 0.6 : 1 }} type="submit" disabled={loading}>
            {loading ? 'Signing in…' : 'Sign In'}
          </button>
        </form>
      </div>
    </div>
  );
}

const styles = {
  page: {
    minHeight: '100vh',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    background: '#0f1117',
  } as React.CSSProperties,
  card: {
    background: '#1a1d27',
    border: '1px solid #2d3148',
    borderRadius: 12,
    padding: '40px 48px',
    width: 460,
  } as React.CSSProperties,
  title: { margin: '0 0 4px', fontSize: 22, fontWeight: 700, color: '#e2e8f0' } as React.CSSProperties,
  sub: { margin: '0 0 32px', fontSize: 13, color: '#64748b' } as React.CSSProperties,
  form: { display: 'flex', flexDirection: 'column', gap: 12 } as React.CSSProperties,
  row: { display: 'flex', gap: 12 } as React.CSSProperties,
  half: { flex: 1, display: 'flex', flexDirection: 'column', gap: 6 } as React.CSSProperties,
  label: {
    fontSize: 12,
    fontWeight: 600,
    color: '#94a3b8',
    textTransform: 'uppercase',
    letterSpacing: '0.05em',
  } as React.CSSProperties,
  input: {
    background: '#0f1117',
    border: '1px solid #2d3148',
    borderRadius: 8,
    padding: '10px 14px',
    color: '#e2e8f0',
    fontSize: 14,
    outline: 'none',
    width: '100%',
    boxSizing: 'border-box',
  } as React.CSSProperties,
  error: {
    margin: 0,
    fontSize: 13,
    color: '#f87171',
    background: '#450a0a',
    border: '1px solid #7f1d1d',
    borderRadius: 6,
    padding: '8px 12px',
  } as React.CSSProperties,
  btn: {
    marginTop: 8,
    background: '#6366f1',
    border: 'none',
    borderRadius: 8,
    padding: '12px',
    color: '#fff',
    fontWeight: 600,
    fontSize: 15,
    cursor: 'pointer',
    transition: 'opacity 0.15s',
  } as React.CSSProperties,
};
