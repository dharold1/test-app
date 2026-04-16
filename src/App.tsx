import { useState } from 'react';
import type { Session } from './api';
import Login from './components/Login';
import ChatView from './components/ChatView';
import AdminPanel from './components/AdminPanel';

export default function App() {
  const [session, setSession] = useState<Session | null>(null);

  if (!session) {
    return <Login onConnect={setSession} />;
  }

  return (
    <div style={{ height: '100vh', display: 'flex', flexDirection: 'column' }}>
      {/* Nav bar */}
      <div style={navStyle}>
        <span style={{ fontWeight: 700, fontSize: 14, color: '#e2e8f0' }}>
          Messaging Test
        </span>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <span style={roleBadge(session.role)}>{session.role}</span>
          <span style={{ color: '#475569', fontSize: 12 }}>
            {session.baseUrl}
          </span>
          <button style={disconnectBtn} onClick={() => setSession(null)}>
            Disconnect
          </button>
        </div>
      </div>

      {/* Main view */}
      <div style={{ flex: 1, overflow: 'hidden' }}>
        {session.role === 'admin'
          ? <AdminPanel session={session} />
          : <ChatView session={session} />}
      </div>
    </div>
  );
}

const navStyle: React.CSSProperties = {
  background: '#13151f',
  borderBottom: '1px solid #2d3148',
  padding: '10px 20px',
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'space-between',
  flexShrink: 0,
};

function roleBadge(role: string): React.CSSProperties {
  const colors: Record<string, string> = {
    admin:   '#7c3aed',
    tutor:   '#0369a1',
    scholar: '#065f46',
  };
  return {
    background: colors[role] ?? '#374151',
    color: '#fff',
    borderRadius: 5,
    padding: '2px 10px',
    fontSize: 12,
    fontWeight: 700,
    textTransform: 'uppercase',
    letterSpacing: '0.05em',
  };
}

const disconnectBtn: React.CSSProperties = {
  background: 'transparent',
  border: '1px solid #374151',
  borderRadius: 6,
  color: '#94a3b8',
  fontSize: 12,
  padding: '4px 12px',
  cursor: 'pointer',
};
