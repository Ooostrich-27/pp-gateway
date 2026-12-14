import { useEffect, useState } from 'react';
import { DenyByAppChart, LoginTrendChart, RosterMixChart } from '../components/InsightCharts.jsx';
import DataTable from '../components/DataTable.jsx';
import PageHead from '../components/PageHead.jsx';
import StatGrid from '../components/StatGrid.jsx';
import Who from '../components/Who.jsx';
import { api } from '../lib/api.js';
import { formatWhen } from '../lib/format.js';

export default function Board() {
  const [board, setBoard] = useState(null);
  const [error, setError] = useState('');
  const [status, setStatus] = useState('loading');
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let live = true;
    setStatus('loading');
    setError('');
    api('/api/admin/insights')
      .then((data) => {
        if (!live) return;
        setBoard(data);
        setStatus('ready');
      })
      .catch((err) => {
        if (!live) return;
        setBoard(null);
        setError(err.message);
        setStatus('error');
      });
    return () => {
      live = false;
    };
  }, [attempt]);

  const loginRows = (board?.logins_by_day || []).map((row) => ({
    label: row.day,
    logins: row.logins,
  }));
  const denyRows = (board?.apps || [])
    .filter((app) => app.denies > 0)
    .map((app) => ({ id: app.id, name: app.name, count: app.denies }));
  const mixRows = (board?.companies || []).map((row) => ({
    id: row.label,
    label: row.label,
    people: row.people,
  }));

  return (
    <main className="stage stage--board">
      <PageHead title="看板">谁进过哪个原型，以及被拒。不记页面 URL。</PageHead>
      {status === 'loading' ? <p className="empty-copy">正在读取…</p> : null}
      {status === 'error' ? (
        <p className="banner banner--bad" role="alert">
          {error}{' '}
          <button type="button" className="act" onClick={() => setAttempt((value) => value + 1)}>
            重试
          </button>
        </p>
      ) : null}
      <StatGrid
        loading={status === 'loading'}
        items={[
          { label: '名册人数', value: board?.roster ?? null },
          { label: '在册原型', value: board?.app_count ?? null },
          { label: '进过网关', value: board?.portal_people ?? null },
          { label: '被拒', value: board?.deny_count ?? null },
        ]}
      />

      {status === 'ready' && board ? (
        <>
          <section className="insight">
            <div className="insight__cell insight__cell--wide">
              <h2>网关登录</h2>
              {loginRows.length >= 2 ? (
                <LoginTrendChart rows={loginRows} />
              ) : (
                <p className="insight__note">这两周的登录还不够画成线。</p>
              )}
            </div>
            <div className="insight__cell">
              <h2>被拒</h2>
              {denyRows.length > 0 ? (
                <DenyByAppChart rows={denyRows} />
              ) : (
                <p className="insight__note">还没有被拒。</p>
              )}
            </div>
            <div className="insight__cell">
              <h2>名册公司</h2>
              {mixRows.length >= 2 ? (
                <RosterMixChart rows={mixRows} />
              ) : (
                <p className="insight__note">公司还不到两家。</p>
              )}
            </div>
          </section>

          <section className="insight-tables">
            <div>
              <h2>按原型</h2>
              <DataTable
                columns={[
                  { key: 'name', title: '原型' },
                  { key: 'testers', title: '试用者', width: 88, numeric: true },
                  { key: 'allow_hits', title: '放行次数', width: 96, numeric: true },
                  { key: 'denies', title: '被拒', width: 72, numeric: true },
                  { key: 'notes', title: '留言', width: 72, numeric: true },
                  {
                    key: 'last_seen',
                    title: '最近',
                    width: 132,
                    render: (row) => (row.last_seen ? formatWhen(row.last_seen) : '—'),
                  },
                ]}
                rows={board.apps || []}
                pageSize={12}
                empty="还没有登记原型。"
              />
            </div>
            <div>
              <h2>谁进过哪个原型</h2>
              <DataTable
                columns={[
                  { key: 'username', title: '用户', render: (row) => <Who name={row.username} /> },
                  { key: 'company', title: '公司' },
                  { key: 'industry', title: '行业' },
                  { key: 'app_name', title: '原型' },
                  { key: 'allow_hits', title: '放行', width: 72, numeric: true },
                  {
                    key: 'last_seen',
                    title: '最近',
                    width: 132,
                    render: (row) => formatWhen(row.last_seen),
                  },
                ]}
                rows={board.cross || []}
                pageSize={12}
                empty="还没有人进过原型。"
              />
            </div>
          </section>
        </>
      ) : null}
    </main>
  );
}
