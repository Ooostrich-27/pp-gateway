import { useState } from 'react';
import {
  DenyByAppChart,
  LoginTrendChart,
  RosterMixChart,
  SegmentCompareChart,
} from '../components/InsightCharts.jsx';
import DataTable from '../components/DataTable.jsx';
import PageHead from '../components/PageHead.jsx';
import Pill from '../components/Pill.jsx';
import StatGrid from '../components/StatGrid.jsx';
import Who from '../components/Who.jsx';
import { api } from '../lib/api.js';
import { NOTE_CATEGORY_LABELS, NOTE_CATEGORY_TONES, formatWhen } from '../lib/format.js';
import { useEffect } from 'react';

const SEGMENTS = [
  { key: 'company_sizes', label: '团队规模' },
  { key: 'referral_sources', label: '获客渠道' },
  { key: 'industries', label: '所属行业' },
  { key: 'use_cases', label: '试用场景' },
  { key: 'companies', label: '客户公司' },
];

function pct(part, total) {
  if (!total || total <= 0) return '0%';
  return `${Math.round((part / total) * 100)}%`;
}

export default function Board() {
  const [board, setBoard] = useState(null);
  const [error, setError] = useState('');
  const [status, setStatus] = useState('loading');
  const [attempt, setAttempt] = useState(0);
  const [segment, setSegment] = useState('company_sizes');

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

  const funnel = board?.funnel || {};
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
    active_testers: row.active_testers ?? 0,
  }));
  const segmentRows = (board?.[segment] || []).map((row) => ({
    id: row.label,
    label: row.label,
    people: row.people,
    active_testers: row.active_testers ?? 0,
  }));
  const crossRows = (board?.cross || []).map((row) => ({
    ...row,
    _key: `${row.user_id}:${row.app_id}`,
  }));

  const registeredTotal = funnel.registered_users ?? board?.roster ?? 0;
  const funnelSteps = [
    { label: '1. 名册注册', value: registeredTotal, rate: '100%' },
    { label: '2. 获准试用', value: funnel.granted_users ?? 0, rate: pct(funnel.granted_users ?? 0, registeredTotal) },
    { label: '3. 登录门户', value: funnel.logged_in_users ?? board?.portal_people ?? 0, rate: pct(funnel.logged_in_users ?? board?.portal_people ?? 0, registeredTotal) },
    { label: '4. 实际进入原型', value: funnel.active_trial_users ?? 0, rate: pct(funnel.active_trial_users ?? 0, registeredTotal) },
    { label: '5. 复访深度试用', value: funnel.repeat_trial_users ?? 0, rate: pct(funnel.repeat_trial_users ?? 0, funnel.active_trial_users ?? 0) },
    { label: '6. 提交反馈', value: funnel.feedback_users ?? 0, rate: pct(funnel.feedback_users ?? 0, funnel.active_trial_users ?? 0) },
  ];

  return (
    <main className="stage stage--board">
      <PageHead title="商业洞察">
        从注册线索到原型激活、复访深度与反馈归因，协助评估产品留存与客群优先级。
      </PageHead>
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
          { label: '实际试用人数', value: funnel.active_trial_users ?? null, hint: '至少进入过 1 个原型' },
          { label: '复访深度人数', value: funnel.repeat_trial_users ?? null, hint: '放行 ≥ 2 次或跨天回访' },
          { label: '提交反馈人数', value: funnel.feedback_users ?? null },
          { label: '越权被拒', value: board?.deny_count ?? null },
        ]}
      />

      {status === 'ready' && board ? (
        <>
          <section className="insight-card" style={{ marginTop: 18 }}>
            <div className="insight__head">
              <div>
                <h2>试用转化漏斗</h2>
                <p className="insight__note">步骤 1–4 相对总名册计算转化率；步骤 5–6 相对实际试用人数计算留存与反馈率。</p>
              </div>
            </div>
            <div className="funnel">
              {funnelSteps.map((step) => {
                const widthPct = registeredTotal > 0 ? Math.min(100, Math.round((step.value / registeredTotal) * 100)) : 0;
                return (
                  <div key={step.label} className="funnel__step">
                    <div className="funnel__head">
                      <span>{step.label}</span>
                      <span className="funnel__rate">{step.rate}</span>
                    </div>
                    <p className="funnel__num">{step.value}</p>
                    <div className="funnel__track">
                      <div className="funnel__bar" style={{ width: `${widthPct}%` }} />
                    </div>
                  </div>
                );
              })}
            </div>
          </section>

          <section className="insight">
            <div className="insight__cell insight__cell--wide">
              <h2>网关登录趋势（近 14 日）</h2>
              {loginRows.length >= 2 ? (
                <LoginTrendChart rows={loginRows} />
              ) : (
                <p className="insight__note">这两周的登录还不够画成线。</p>
              )}
            </div>
            <div className="insight__cell">
              <div className="insight__head">
                <div>
                  <h2>客群结构与激活对比</h2>
                  <p className="insight__note">浅蓝为注册人数，绿色为实际进入过原型的试用人数。</p>
                </div>
                <div className="seg-switch" role="group" aria-label="客群维度">
                  {SEGMENTS.map((item) => (
                    <button
                      key={item.key}
                      type="button"
                      aria-pressed={segment === item.key}
                      onClick={() => setSegment(item.key)}
                    >
                      {item.label}
                    </button>
                  ))}
                </div>
              </div>
              {segmentRows.length > 0 ? (
                <SegmentCompareChart rows={segmentRows} />
              ) : (
                <p className="insight__note">暂无客群数据。</p>
              )}
            </div>
            <div className="insight__cell">
              <h2>公司分布 / 越权被拒</h2>
              {denyRows.length > 0 ? (
                <DenyByAppChart rows={denyRows} />
              ) : mixRows.length >= 2 ? (
                <RosterMixChart rows={mixRows} />
              ) : (
                <p className="insight__note">暂无被拒或足够多的公司分布。</p>
              )}
            </div>
          </section>

          <section className="insight-tables">
            <div className="insight-card insight-card--full">
              <h2>高意向 / 高活跃试用线索（按放行深度排序，脱敏隐藏邮箱手机）</h2>
              <DataTable
                rowKey="user_id"
                columns={[
                  { key: 'username', title: '用户', width: 120, render: (row) => <Who name={row.username} /> },
                  { key: 'company', title: '公司', width: 120 },
                  { key: 'company_size', title: '规模', width: 92, render: (row) => row.company_size || '—' },
                  { key: 'industry', title: '行业', width: 92, render: (row) => row.industry || '—' },
                  { key: 'title', title: '职位', width: 92, render: (row) => row.title || '—' },
                  { key: 'use_case', title: '试用场景', width: 150, render: (row) => row.use_case || '—' },
                  { key: 'referral_source', title: '渠道', width: 96, render: (row) => row.referral_source || '—' },
                  { key: 'apps_used', title: '原型数', width: 76, numeric: true },
                  { key: 'total_hits', title: '放行', width: 72, numeric: true },
                  { key: 'notes_count', title: '留言', width: 68, numeric: true },
                  { key: 'last_seen', title: '最近活跃', width: 126, render: (row) => formatWhen(row.last_seen) },
                ]}
                rows={board.high_intent_leads || []}
                pageSize={10}
                empty="还没有产生试用记录的活跃线索。"
              />
            </div>

            <div className="insight-card insight-card--full">
              <h2>用户反馈与原型归因（结合身份画像与实际试用深度）</h2>
              <DataTable
                columns={[
                  {
                    key: 'category',
                    title: '分类',
                    width: 96,
                    render: (row) => (
                      <Pill tone={NOTE_CATEGORY_TONES[row.category] || 'muted'}>
                        {NOTE_CATEGORY_LABELS[row.category] || row.category}
                      </Pill>
                    ),
                  },
                  { key: 'username', title: '反馈人', width: 120, render: (row) => <Who name={row.username} /> },
                  {
                    key: 'company',
                    title: '企业画像',
                    width: 170,
                    render: (row) => [row.company, row.company_size, row.title].filter(Boolean).join(' · ') || '—',
                  },
                  { key: 'app_name', title: '关联原型', width: 110, render: (row) => row.app_name || '未指定' },
                  { key: 'allow_hits', title: '该原型放行', width: 96, numeric: true },
                  { key: 'content', title: '反馈内容', width: 280 },
                  { key: 'created_at', title: '时间', width: 124, render: (row) => formatWhen(row.created_at) },
                ]}
                rows={board.feedback_attribution || []}
                pageSize={10}
                empty="还没有收到用户反馈。"
              />
            </div>

            <div className="insight-card">
              <h2>按原型激活与反馈分布</h2>
              <DataTable
                columns={[
                  { key: 'name', title: '原型', width: 110 },
                  { key: 'granted_users', title: '已授权', width: 72, numeric: true },
                  { key: 'testers', title: '已试用', width: 72, numeric: true },
                  { key: 'repeat_testers', title: '复访', width: 64, numeric: true },
                  { key: 'allow_hits', title: '放行', width: 72, numeric: true },
                  { key: 'denies', title: '被拒', width: 64, numeric: true },
                  { key: 'notes', title: '留言', width: 64, numeric: true },
                  { key: 'bugs', title: '缺陷', width: 64, numeric: true },
                  { key: 'features', title: '需求', width: 64, numeric: true },
                  { key: 'intents', title: '意向', width: 64, numeric: true },
                  {
                    key: 'last_seen',
                    title: '最近',
                    width: 124,
                    render: (row) => (row.last_seen ? formatWhen(row.last_seen) : '—'),
                  },
                ]}
                rows={board.apps || []}
                pageSize={12}
                empty="还没有登记原型。"
              />
            </div>

            <div className="insight-card">
              <h2>谁进过哪个原型</h2>
              <DataTable
                rowKey="_key"
                columns={[
                  { key: 'username', title: '用户', width: 110, render: (row) => <Who name={row.username} /> },
                  { key: 'company', title: '公司', width: 110 },
                  { key: 'industry', title: '行业', width: 90 },
                  { key: 'app_name', title: '原型', width: 100 },
                  { key: 'allow_hits', title: '放行', width: 68, numeric: true },
                  {
                    key: 'last_seen',
                    title: '最近',
                    width: 124,
                    render: (row) => formatWhen(row.last_seen),
                  },
                ]}
                rows={crossRows}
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
