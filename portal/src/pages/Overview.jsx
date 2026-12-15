import { useEffect, useState } from 'react';
import Avatar from '../components/Avatar.jsx';
import PageHead from '../components/PageHead.jsx';
import Pill from '../components/Pill.jsx';
import StatGrid from '../components/StatGrid.jsx';
import { useAuth } from '../auth/AuthContext.jsx';
import { api } from '../lib/api.js';
import { formatWhen } from '../lib/format.js';

export default function Overview() {
  const { user } = useAuth();
  const isAdmin = user?.role === 'admin';
  const [apps, setApps] = useState(null);
  const [notes, setNotes] = useState(null);
  const [appsError, setAppsError] = useState('');
  const [notesError, setNotesError] = useState('');
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let live = true;
    setApps(null);
    setNotes(null);
    setAppsError('');
    setNotesError('');
    api('/api/apps')
      .then((data) => {
        if (!live) return;
        const list = Array.isArray(data.apps) ? data.apps : [];
        list.sort((a, b) => a.name.localeCompare(b.name, 'zh'));
        setApps(list);
      })
      .catch((err) => {
        if (!live) return;
        setAppsError(err.message || '没法读取');
      });
    api('/api/notes')
      .then((data) => {
        if (!live) return;
        setNotes(Array.isArray(data.notes) ? data.notes : []);
      })
      .catch((err) => {
        if (!live) return;
        setNotesError(err.message || '没法读取留言');
      });
    return () => {
      live = false;
    };
  }, [user?.id, attempt]);

  const appsReady = apps != null;
  const notesReady = notes != null;
  const granted = (apps || []).filter((app) => app.granted);
  const stats = [];
  if (isAdmin) {
    stats.push({ label: '授权给你', value: appsReady ? granted.length : null });
    if (appsReady && granted.length !== apps.length) {
      stats.push({ label: '在册原型', value: apps.length });
    }
  } else {
    stats.push({ label: '可进入', value: appsReady ? granted.length : null });
  }
  if (notesReady) stats.push({ label: '留言', value: notes.length });
  const recent = notesReady ? notes.slice(0, 5) : [];

  return (
    <main className="stage">
      <PageHead title={user?.username}>
        {user?.company || user?.title ? (
          <span className="pagehead__place">
            {user.company ? <span>{user.company}</span> : null}
            {user.title ? <Pill>{user.title}</Pill> : null}
          </span>
        ) : (
          <span>未填写资料</span>
        )}
        <span className="pagehead__when">开通于 {user?.created_at ? formatWhen(user.created_at) : '—'}</span>
      </PageHead>
      {appsError ? (
        <p className="banner banner--bad" role="alert">
          {appsError}{' '}
          <button type="button" className="act" onClick={() => setAttempt((value) => value + 1)}>
            重试
          </button>
        </p>
      ) : null}
      <StatGrid items={stats} loading={!appsReady && !appsError} />
      <section className="block">
        <h2>最近留言</h2>
        {!notesReady && !notesError ? <p className="empty-copy">正在读取…</p> : null}
        {notesError ? (
          <p className="empty-copy">
            {notesError}{' '}
            <button type="button" className="act" onClick={() => setAttempt((value) => value + 1)}>
              重试
            </button>
          </p>
        ) : null}
        {notesReady && recent.length === 0 ? <p className="empty-copy">还没有留言。</p> : null}
        {notesReady && recent.length > 0 ? (
          <ul className="ledger">
            {recent.map((note) => (
              <li key={note.id}>
                <div className="ledger__row">
                  <Avatar name={note.username || user?.username} size={28} />
                  <div>
                    <header>
                      <strong>{note.username || user?.username || '—'}</strong>
                      <time dateTime={note.created_at ? new Date(note.created_at * 1000).toISOString() : undefined}>
                        {formatWhen(note.created_at)}
                      </time>
                    </header>
                    <p className="clamp">{note.content}</p>
                  </div>
                </div>
              </li>
            ))}
          </ul>
        ) : null}
      </section>
    </main>
  );
}
