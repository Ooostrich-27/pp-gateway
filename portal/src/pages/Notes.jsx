import { useEffect, useState } from 'react';
import { ActionDialog } from '../components/Dialog.jsx';
import PageHead from '../components/PageHead.jsx';
import Select from '../components/Select.jsx';
import { useAuth } from '../auth/AuthContext.jsx';
import { api } from '../lib/api.js';
import { NOTE_CATEGORIES, NOTE_CATEGORY_LABELS, formatWhen } from '../lib/format.js';
import { trialState } from '../lib/trial.js';

const LIMIT = 2000;

/* /api/notes 只返回自己写的，所以每条都能删。 */
function Note({ note, appName, onRemove }) {
  const target = appName ? ` 写给${appName}` : '';
  return (
    <li className="py-5">
      <div className="flex min-h-7.5 items-center justify-between gap-4">
        <p className="text-note text-faint">{formatWhen(note.created_at)}{target}，{NOTE_CATEGORY_LABELS[note.category] || '使用感受'}</p>
        <button type="button" className="btn btn--sm -mr-2.5 text-faint" onClick={onRemove}>
          删除
        </button>
      </div>
      <p className="mt-1 text-[15px] leading-relaxed wrap-anywhere whitespace-pre-wrap">{note.content}</p>
    </li>
  );
}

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
      .catch(() => {});
    return () => {
      live = false;
    };
  }, []);

  function appName(id) {
    if (id == null) return '';
    return apps.find((app) => app.id === id)?.name || '';
  }

  async function onSubmit(event) {
    event.preventDefault();
    const content = draft.trim();
    if (!content || pending) return;
    setPending(true);
    setError('');
    try {
      const body = { content, app_id: appId ? Number(appId) : null, category };
      const data = await api('/api/notes', { method: 'POST', body: JSON.stringify(body) });
      setNotes((current) => [data.note, ...current]);
      setDraft('');
    } catch (err) {
      setError(err.message);
    } finally {
      setPending(false);
    }
  }

  const open = apps.filter((app) => trialState(app, user?.role === 'admin') === 'open');
  return (
    <main className="stage">
      <PageHead title="我的留言">用完原型有什么想法，都可以写在这里。你写的内容只有你和管理员能看到。</PageHead>
      <form
        className="rounded-2xl border border-line bg-card p-2 transition-shadow focus-within:border-accent focus-within:shadow-(--ring)"
        onSubmit={onSubmit}
      >
        <textarea
          className="block w-full resize-none px-3 pt-2.5 text-base leading-relaxed outline-none"
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          maxLength={LIMIT}
          rows={3}
          aria-label="留言内容"
          placeholder="用着顺手吗？有没有哪里不习惯？"
        />
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <div className="w-36">
            <Select
              aria-label="留言类型"
              value={category}
              onChange={setCategory}
              options={NOTE_CATEGORIES.map((value) => ({ value, label: NOTE_CATEGORY_LABELS[value] }))}
            />
          </div>
          <div className="w-44">
            <Select
              aria-label="原型"
              value={appId}
              onChange={setAppId}
              options={[{ value: '', label: '不针对具体原型' }, ...open.map((app) => ({ value: String(app.id), label: app.name }))]}
            />
          </div>
          <span className="ml-auto text-note text-faint tabular-nums">
            {draft.length > LIMIT - 200 ? `还能写 ${LIMIT - draft.length} 字` : ''}
          </span>
          <button className="btn btn--primary min-h-9 rounded-[10px] text-sm" type="submit" disabled={pending || !draft.trim()}>
            {pending ? '正在发送' : '发送'}
          </button>
        </div>
      </form>

      {error ? (
        <p className="banner banner--bad mt-4" role="alert">
          {error}{' '}
          {status === 'error' ? (
            <button type="button" className="act" onClick={load}>
              重新加载
            </button>
          ) : null}
        </p>
      ) : null}
      {status === 'loading' ? <p className="empty-copy mt-4">正在加载，请稍等。</p> : null}
      {status === 'ready' && notes.length === 0 ? <p className="empty-copy mt-4">你还没有写过留言。</p> : null}

      <ul className="mt-6 divide-y divide-line">
        {notes.map((note) => (
          <Note
            key={note.id}
            note={note}
            appName={appName(note.app_id)}
            onRemove={() => setRemoving(note)}
          />
        ))}
      </ul>

      {removing ? (
        <ActionDialog
          danger
          title="删除这条留言？"
          action="删除"
          busy="正在删除"
          onClose={() => setRemoving(null)}
          run={async () => {
            await api(`/api/notes/${removing.id}`, { method: 'DELETE' });
            setNotes((current) => current.filter((note) => note.id !== removing.id));
          }}
        >
          <p>删除之后，管理员也看不到这条留言了，而且没有办法恢复。</p>
        </ActionDialog>
      ) : null}
    </main>
  );
}
