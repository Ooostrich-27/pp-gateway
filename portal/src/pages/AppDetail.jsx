import { useEffect, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { AppCover, AppIcon } from '../components/AppArt.jsx';
import { useAuth } from '../auth/AuthContext.jsx';
import { api } from '../lib/api.js';
import { formatWhen } from '../lib/format.js';
import { endingSoon, remaining, trialState } from '../lib/trial.js';

const TOPICS = [
  { value: 'feedback', label: '使用感受', hint: '用着顺手吗？有没有哪里不习惯？' },
  { value: 'bug', label: '遇到问题', hint: '当时你在做什么，页面出现了什么情况？' },
  { value: 'feature', label: '功能建议', hint: '你希望它再多做点什么？' },
  { value: 'intent', label: '想进一步聊聊', hint: '说说你想用在哪里，我们会用你账号里留的方式联系你。' },
];

const TOPIC_LABELS = Object.fromEntries(TOPICS.map((topic) => [topic.value, topic.label]));

function lines(text) {
  return String(text || '')
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
}

function AccessPanel({ app, state, onRequested, onTalk }) {
  const [message, setMessage] = useState('');
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');

  async function onSubmit(event) {
    event.preventDefault();
    if (pending) return;
    setPending(true);
    setError('');
    try {
      await api(`/api/apps/${app.id}/request`, {
        method: 'POST',
        body: JSON.stringify({ message: message.trim() }),
      });
      onRequested();
    } catch (err) {
      setError(err.message);
    } finally {
      setPending(false);
    }
  }

  if (state === 'open') {
    const left = remaining(app);
    return (
      <aside className="access" aria-label="试用">
        {left ? <p className={endingSoon(app) ? 'access__state access__state--soon' : 'access__state'}>{left}</p> : null}
        <a className="btn btn--primary" href={app.path_prefix}>
          开始使用
        </a>
        <button type="button" className="btn btn--line" onClick={onTalk}>
          想进一步聊聊
        </button>
      </aside>
    );
  }

  if (state === 'pending') {
    return (
      <aside className="access" aria-label="试用" role="status">
        <p className="access__state">我们收到你的申请了</p>
        <p className="access__copy">开通之后，这里会出现开始使用的按钮。</p>
      </aside>
    );
  }

  const ended = state === 'ended';
  return (
    <aside className="access" aria-label="试用">
      <p className="access__state">{ended ? '试用已经结束' : '申请试用'}</p>
      <p className="access__copy">
        {ended ? '如果你还想继续用，可以在这里申请延长试用时间。' : '告诉我们你打算用它做什么，我们看过之后会为你开通。'}
      </p>
      <form onSubmit={onSubmit}>
        <label className="field">
          <span className="field__name">{ended ? '你还想用它做什么' : '你想用它做什么'}（选填）</span>
          <textarea value={message} onChange={(event) => setMessage(event.target.value)} maxLength={500} rows={3} />
        </label>
        {error ? (
          <p className="note note--bad" role="alert">
            {error}
          </p>
        ) : null}
        <button type="submit" className="btn btn--primary" disabled={pending}>
          {pending ? '正在提交' : ended ? '申请延长试用' : '申请试用'}
        </button>
      </form>
    </aside>
  );
}

/* /api/notes 只返回自己写的，不用再按人筛。 */
function Feedback({ app, topic, setTopic, boxRef }) {
  const [draft, setDraft] = useState('');
  const [notes, setNotes] = useState([]);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const [sent, setSent] = useState(false);

  useEffect(() => {
    let live = true;
    api('/api/notes')
      .then((data) => {
        if (!live) return;
        const list = Array.isArray(data.notes) ? data.notes : [];
        setNotes(list.filter((note) => note.app_id === app.id));
      })
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [app.id]);

  async function onSubmit(event) {
    event.preventDefault();
    const content = draft.trim();
    if (!content || pending) return;
    setPending(true);
    setError('');
    setSent(false);
    try {
      const data = await api('/api/notes', {
        method: 'POST',
        body: JSON.stringify({ content, app_id: app.id, category: topic }),
      });
      setNotes((current) => [data.note, ...current]);
      setDraft('');
      setSent(true);
    } catch (err) {
      setError(err.message);
    } finally {
      setPending(false);
    }
  }

  const current = TOPICS.find((item) => item.value === topic) || TOPICS[0];
  return (
    <section className="talk" aria-labelledby="talk-title">
      <h2 id="talk-title">用得怎么样</h2>
      <form onSubmit={onSubmit}>
        <div className="talk__topics" role="group" aria-label="留言类型">
          {TOPICS.map((item) => (
            <button key={item.value} type="button" aria-pressed={item.value === topic} onClick={() => setTopic(item.value)}>
              {item.label}
            </button>
          ))}
        </div>
        <textarea
          ref={boxRef}
          value={draft}
          onChange={(event) => {
            setDraft(event.target.value);
            setSent(false);
          }}
          maxLength={2000}
          rows={4}
          aria-label={current.label}
          placeholder={current.hint}
        />
        <div className="talk__send">
          <p className={error ? 'note note--bad' : 'note'} role="status">
            {error || (sent ? '我们收到了，谢谢你告诉我们。' : '')}
          </p>
          <button type="submit" className="btn btn--primary" disabled={pending || !draft.trim()}>
            {pending ? '正在发送' : '发送'}
          </button>
        </div>
      </form>
      {notes.length > 0 ? (
        <ul className="talk__list" aria-label="我写过的留言">
          {notes.map((note) => (
            <li key={note.id}>
              <p className="talk__meta">
                {formatWhen(note.created_at)}，{TOPIC_LABELS[note.category] || '使用感受'}
              </p>
              <p>{note.content}</p>
            </li>
          ))}
        </ul>
      ) : null}
    </section>
  );
}

export default function AppDetail() {
  const { id } = useParams();
  const { user } = useAuth();
  const [app, setApp] = useState(null);
  const [status, setStatus] = useState('loading');
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);
  const [topic, setTopic] = useState('feedback');
  const boxRef = useRef(null);

  useEffect(() => {
    let live = true;
    setStatus('loading');
    setError('');
    api('/api/apps')
      .then((data) => {
        if (!live) return;
        const found = (data.apps || []).find((item) => String(item.id) === id);
        setApp(found || null);
        setStatus(found ? 'ready' : 'missing');
      })
      .catch((err) => {
        if (!live) return;
        setError(err.message);
        setStatus('error');
      });
    return () => {
      live = false;
    };
  }, [id, attempt]);

  function onTalk() {
    setTopic('intent');
    boxRef.current?.scrollIntoView({ block: 'center' });
    boxRef.current?.focus({ preventScroll: true });
  }

  if (status !== 'ready') {
    return (
      <main className="detail">
        <Link to="/workspace" className="detail__back">
          返回原型门户
        </Link>
        {status === 'loading' ? <p className="empty-copy">正在加载，请稍等。</p> : null}
        {status === 'missing' ? <p className="empty-copy">这个原型已经下架，现在看不到了。</p> : null}
        {status === 'error' ? (
          <p className="banner banner--bad" role="alert">
            {error}{' '}
            <button type="button" className="act" onClick={() => setAttempt((value) => value + 1)}>
              重新加载
            </button>
          </p>
        ) : null}
      </main>
    );
  }

  const state = trialState(app, user?.role === 'admin');
  const intro = lines(app.intro);
  const steps = lines(app.try_first);
  return (
    <main className="detail">
      <Link to="/workspace" className="detail__back">
        返回原型门户
      </Link>
      <div className="detail__cover">
        <AppCover app={app} />
      </div>
      <header className="detail__head">
        <AppIcon app={app} size={88} />
        <div>
          <h1>{app.name}</h1>
          {app.tagline ? <p>{app.tagline}</p> : null}
        </div>
      </header>
      <div className="detail__body">
        <div className="detail__main">
          {intro.length > 0 ? (
            <section className="prose" aria-label="介绍">
              {intro.map((line) => (
                <p key={line}>{line}</p>
              ))}
            </section>
          ) : null}
          {steps.length > 0 ? (
            <section aria-labelledby="try-title">
              <h2 id="try-title">可以先从这里试起</h2>
              <ol className="trysteps">
                {steps.map((line) => (
                  <li key={line}>{line}</li>
                ))}
              </ol>
            </section>
          ) : null}
          {state === 'open' ? <Feedback app={app} topic={topic} setTopic={setTopic} boxRef={boxRef} /> : null}
        </div>
        <AccessPanel
          app={app}
          state={state}
          onTalk={onTalk}
          onRequested={() => setApp((value) => ({ ...value, requested_at: Math.floor(Date.now() / 1000) }))}
        />
      </div>
    </main>
  );
}
