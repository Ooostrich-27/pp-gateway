import { useEffect, useState } from 'react';
import Avatar from '../components/Avatar.jsx';
import PageHead from '../components/PageHead.jsx';
import Pill from '../components/Pill.jsx';
import Select from '../components/Select.jsx';
import { useAuth } from '../auth/AuthContext.jsx';
import { api } from '../lib/api.js';
import { NOTE_CATEGORIES, NOTE_CATEGORY_LABELS, NOTE_CATEGORY_TONES, formatWhen } from '../lib/format.js';

export default function Notes() {
  const { user } = useAuth();
  const [notes, setNotes] = useState([]);
  const [status, setStatus] = useState('loading');
  const [error, setError] = useState('');
  const [draft, setDraft] = useState('');
  const [appId, setAppId] = useState('');
  const [category, setCategory] = useState('feedback');
  const [apps, setApps] = useState([]);
  const [pending, setPending] = useState(false);
  const [removing, setRemoving] = useState(null);

  async function load() {
    setStatus('loading');
    setError('');
    try {
      const data = await api('/api/notes');
      setNotes(Array.isArray(data.notes) ? data.notes : []);
      setStatus('ready');
    } catch (err) {
      setError(err.message);
      setStatus('error');
    }
  }

  useEffect(() => {
    let live = true;
    load();
    api('/api/apps')
      .then((catalog) => {
        if (live) setApps(Array.isArray(catalog.apps) ? catalog.apps : []);
      })
      .catch(() => {
        if (live) setApps([]);
      });
    return () => {
      live = false;
    };
  }, []);

  function appName(id) {
    if (id == null) return '';
    return apps.find((app) => String(app.id) === String(id))?.name || '已不在册';
  }

  async function onSubmit(event) {
    event.preventDefault();
    const content = draft.trim();
    if (!content || pending) return;
    setPending(true);
    setError('');
    try {
      const data = await api('/api/notes', {
        method: 'POST',
        body: JSON.stringify({
          content,
          app_id: appId ? Number(appId) : null,
          category,
        }),
      });
      const note = data.note || {};
      setNotes((current) => [
        {
          ...note,
          username: note.username || user?.username,
          user_id: note.user_id ?? user?.id,
          app_id: note.app_id ?? (appId ? Number(appId) : null),
          category: note.category || category,
        },
        ...current,
      ]);
      setDraft('');
    } catch (err) {
      setError(err.message);
    } finally {
      setPending(false);
    }
  }

  async function remove(id) {
    setError('');
    try {
      await api(`/api/notes/${id}`, { method: 'DELETE' });
      setNotes((current) => current.filter((note) => note.id !== id));
      setRemoving(null);
    } catch (err) {
      setError(err.message);
    }
  }

  function mine(note) {
    if (note.user_id != null) return note.user_id === user?.id;
    return !note.username || note.username === user?.username;
  }

  return (
    <main className="stage">
      <PageHead title="留言">可以挂到某个原型上，给开发者看试用反馈。</PageHead>

      <div className="wall">
        <form className="wall__write" onSubmit={onSubmit}>
          <Avatar name={user?.username} size={28} />
          <div>
            <textarea
              value={draft}
              onChange={(event) => setDraft(event.target.value)}
              maxLength={2000}
              rows={3}
              aria-label="留言"
              placeholder="写一句就够。"
            />
            <div className="wall__send">
              <div className="wall__proto">
                <span className="quiet">原型</span>
                <Select
                  aria-label="原型"
                  value={appId}
                  onChange={setAppId}
                  options={[
                    { value: '', label: '不指定' },
                    ...apps.map((app) => ({ value: String(app.id), label: app.name })),
                  ]}
                />
                <span className="quiet">类型</span>
                <Select
                  aria-label="类型"
                  value={category}
                  onChange={setCategory}
                  options={NOTE_CATEGORIES.map((value) => ({ value, label: NOTE_CATEGORY_LABELS[value] }))}
                />
              </div>
              <div className="wall__commit">
                <span className="quiet">已写 {draft.length} / 2000</span>
                <button className="act act--strong" type="submit" disabled={pending || !draft.trim()}>
                  {pending ? '发送中' : '发送'}
                </button>
              </div>
            </div>
          </div>
        </form>

        {error ? (
          <p className="banner banner--bad" role="alert">
            {error}
          </p>
        ) : null}

        {status === 'loading' && <p className="empty-copy">正在读取…</p>}
        {status === 'error' && (
          <p className="empty-copy">
            没法读取留言。{' '}
            <button type="button" className="act" onClick={load}>
              重试
            </button>
          </p>
        )}
        {status === 'ready' && notes.length === 0 && <p className="empty-copy">还没有留言。</p>}

        {notes.length > 0 ? (
          <div className="wall__list">
            {notes.map((note) => (
              <article key={note.id} className="wall__post">
                <Avatar name={note.username || user?.username} size={28} />
                <div>
                  <header>
                    <strong>{note.username || user?.username}</strong>
                    <Pill tone={NOTE_CATEGORY_TONES[note.category] || 'muted'}>
                      {NOTE_CATEGORY_LABELS[note.category] || '体验反馈'}
                    </Pill>
                    <time dateTime={note.created_at ? new Date(note.created_at * 1000).toISOString() : undefined}>
                      {formatWhen(note.created_at)}
                    </time>
                    {mine(note) ? (
                      removing === note.id ? (
                        <>
                          <button type="button" className="act" onClick={() => setRemoving(null)}>
                            取消
                          </button>
                          <button type="button" className="act act--danger" onClick={() => remove(note.id)}>
                            确认删除
                          </button>
                        </>
                      ) : (
                        <button type="button" className="act" onClick={() => setRemoving(note.id)}>
                          删除
                        </button>
                      )
                    ) : null}
                  </header>
                  <p>{note.content}</p>
                  {note.app_id ? <p className="quiet">{appName(note.app_id)}</p> : null}
                </div>
              </article>
            ))}
          </div>
        ) : null}
      </div>
    </main>
  );
}
