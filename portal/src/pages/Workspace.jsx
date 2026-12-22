import { useEffect, useState } from 'react';
import TrialCard from '../components/TrialCard.jsx';
import { useAuth } from '../auth/AuthContext.jsx';
import { api } from '../lib/api.js';
import { greeting } from '../lib/format.js';
import { trialState } from '../lib/trial.js';

function lede(open, others) {
  if (open > 0) return `你现在可以使用 ${open} 个原型。用过之后有什么想法，欢迎给我们留言。`;
  if (others > 0) return '你还没有开通任何原型。看到感兴趣的，点进去就可以申请试用。';
  return '现在还没有可以试用的原型。有新的原型时，我们会放在这里。';
}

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
        setApps(Array.isArray(data.apps) ? data.apps : []);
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

  const open = apps.filter((app) => trialState(app, isAdmin) === 'open');
  const others = apps.filter((app) => trialState(app, isAdmin) !== 'open');

  return (
    <main className="gallery">
      <header className="gallery__head">
        <h1>
          {greeting()}，{user?.username}
        </h1>
        {status === 'ready' ? <p>{lede(open.length, others.length)}</p> : null}
      </header>

      {status === 'loading' ? (
        <div className="gallery__open" aria-label="正在加载" role="status">
          <div className="tcard-wait" />
          <div className="tcard-wait" />
        </div>
      ) : null}

      {status === 'error' ? (
        <p className="banner banner--bad" role="alert">
          {error}{' '}
          <button type="button" className="act" onClick={() => setAttempt((value) => value + 1)}>
            重新加载
          </button>
        </p>
      ) : null}

      {open.length > 0 ? (
        <section aria-labelledby="open-title">
          <h2 id="open-title">现在可以使用的原型</h2>
          <div className={open.length === 1 ? 'gallery__one' : 'gallery__open'}>
            {open.map((app) => (
              <TrialCard key={app.id} app={app} isAdmin={isAdmin} size={open.length === 1 ? 'wide' : 'large'} />
            ))}
          </div>
        </section>
      ) : null}

      {others.length > 0 ? (
        <section aria-labelledby="more-title">
          <h2 id="more-title">{open.length > 0 ? '其他原型' : '全部原型'}</h2>
          <div className="gallery__more">
            {others.map((app) => (
              <TrialCard key={app.id} app={app} isAdmin={isAdmin} />
            ))}
          </div>
        </section>
      ) : null}
    </main>
  );
}
