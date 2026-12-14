import { useEffect, useState } from 'react';
import DoorGrid from '../components/DoorCard.jsx';
import PageHead from '../components/PageHead.jsx';
import Pill from '../components/Pill.jsx';
import { useAuth } from '../auth/AuthContext.jsx';
import { api } from '../lib/api.js';
import { greeting } from '../lib/format.js';

export default function Workspace() {
  const { user } = useAuth();
  const [status, setStatus] = useState('loading');
  const [apps, setApps] = useState([]);
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);
  const isAdmin = user?.role === 'admin';

  useEffect(() => {
    let live = true;
    setStatus('loading');
    setError('');
    api('/api/apps')
      .then((data) => {
        if (!live) return;
        const list = Array.isArray(data.apps) ? data.apps : [];
        list.sort((a, b) => Number(b.granted) - Number(a.granted) || a.id - b.id);
        setApps(list);
        setStatus('ready');
      })
      .catch((err) => {
        if (!live) return;
        setError(err.message);
        setStatus('error');
      });
    return () => {
      live = false;
    };
  }, [user?.id, attempt]);

  return (
    <main className="stage stage--wide">
      <PageHead title={`${greeting()}，${user?.username}`}>
        {user?.company || user?.title ? (
          <span className="pagehead__place">
            {user.company ? <span>{user.company}</span> : null}
            {user.title ? <Pill>{user.title}</Pill> : null}
          </span>
        ) : null}
      </PageHead>

      {status === 'loading' && <p className="quiet">正在读取…</p>}

      {status === 'error' && (
        <p className="banner banner--bad" role="alert">
          {error}{' '}
          <button type="button" className="act" onClick={() => setAttempt((value) => value + 1)}>
            重试
          </button>
        </p>
      )}

      {status === 'ready' && <DoorGrid apps={apps} isAdmin={isAdmin} />}
    </main>
  );
}
