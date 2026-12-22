import { useState } from 'react';
import DataTable from '../components/DataTable.jsx';
import { TREND, TrendChart } from '../components/InsightCharts.jsx';
import PageHead from '../components/PageHead.jsx';
import Pill from '../components/Pill.jsx';
import Who from '../components/Who.jsx';
import { NOTE_CATEGORY_LABELS, NOTE_CATEGORY_TONES, formatWhen } from '../lib/format.js';
import { useResource } from '../lib/useResource.js';

const TABS = [
  { key: 'overview', label: '总览' },
  { key: 'people', label: '用户画像' },
  { key: 'apps', label: '原型使用' },
  { key: 'voices', label: '留言和客户' },
];

/* 键和后端 segments 的键一致。 */
const SEGMENTS = [
  { key: 'industry', label: '行业' },
  { key: 'company_size', label: '团队规模' },
  { key: 'department', label: '部门' },
  { key: 'title', label: '职位' },
  { key: 'use_case', label: '试用场景' },
  { key: 'referral_source', label: '了解渠道' },
  { key: 'company', label: '公司' },
];

const SPEED = [
  { key: 'day', label: '24 小时内' },
  { key: 'three_days', label: '3 天内' },
  { key: 'week', label: '7 天内' },
  { key: 'later', label: '7 天以后' },
  { key: 'never', label: '还没有用过' },
];

const FILL = [
  { key: 'industry', label: '行业' },
  { key: 'department', label: '部门' },
  { key: 'company_size', label: '团队规模' },
  { key: 'use_case', label: '试用场景' },
  { key: 'referral_source', label: '了解渠道' },
  { key: 'bio', label: '简介' },
];

function share(part, total) {
  return total > 0 ? Math.round((part / total) * 100) : 0;
}

function Switch({ label, items, value, onChange }) {
  return (
    <div className="inline-flex max-w-full gap-0.5 overflow-x-auto rounded-[11px] bg-ink/6 p-0.75" role="group" aria-label={label}>
      {items.map((item) => (
        <button
          key={item.key}
          type="button"
          className="min-h-7.5 flex-none rounded-lg px-3 text-note text-muted transition-colors hover:text-ink aria-pressed:bg-card aria-pressed:text-ink aria-pressed:shadow-sm"
          aria-pressed={item.key === value}
          onClick={() => onChange(item.key)}
        >
          {item.label}
        </button>
      ))}
    </div>
  );
}

function Card({ title, note, className = '', children }) {
  return (
    <section className={`min-w-0 rounded-2xl border border-line-soft bg-card p-6 max-md:p-4 ${className}`}>
      <h2 className="text-[15px] font-medium">{title}</h2>
      {note ? <p className="mt-0.5 text-note text-faint">{note}</p> : null}
      <div className="mt-4">{children}</div>
    </section>
  );
}

function Bars({ items, total }) {
  return (
    <ul className="space-y-3.5">
      {items.map((item) => (
        <li key={item.label}>
          <p className="flex justify-between gap-4 text-sm">
            <span>{item.label}</span>
            <span className="text-faint tabular-nums">
              <span className="mr-2 text-ink">{item.value} 人</span>
              {share(item.value, total)}%
            </span>
          </p>
          <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-ink/6">
            <div className="h-full rounded-full bg-accent" style={{ width: `${share(item.value, total)}%` }} />
          </div>
        </li>
      ))}
    </ul>
  );
}

function Numbers({ board }) {
  const items = [
    { label: '注册人数', value: board.roster },
    { label: '用过原型', value: board.funnel.active_trial_users, hint: `占注册人数的 ${share(board.funnel.active_trial_users, board.roster)}%` },
    { label: '用过不止一次', value: board.funnel.repeat_trial_users, hint: '隔了 30 分钟以上再次打开' },
    { label: '写过留言', value: board.funnel.feedback_users },
    { label: '没有权限打不开', value: board.deny_count, hint: '最近 7 天发生的次数' },
  ];
  return (
    <dl className="grid grid-cols-[repeat(auto-fit,minmax(150px,1fr))] gap-x-6 gap-y-5 border-y border-line-soft py-5">
      {items.map((item) => (
        <div key={item.label}>
          <dt className="text-note text-faint">{item.label}</dt>
          <dd className="mt-1 font-display text-[32px] leading-tight tabular-nums">{item.value}</dd>
          {item.hint ? <dd className="text-xs text-faint">{item.hint}</dd> : null}
        </div>
      ))}
    </dl>
  );
}

function Overview({ board }) {
  const { funnel } = board;
  const steps = [
    { label: '注册', value: board.roster },
    { label: '开通了试用', value: funnel.granted_users },
    { label: '登录过', value: funnel.logged_in_users },
    { label: '打开过原型', value: funnel.active_trial_users },
    { label: '用过不止一次', value: funnel.repeat_trial_users },
    { label: '写过留言', value: funnel.feedback_users },
  ];
  const days = board.days.map((row) => ({ ...row, label: row.day.slice(5).replace('-', '/') }));
  return (
    <div className="space-y-4">
      <Numbers board={board} />
      <Card title="最近 14 天" note="日期按北京时间计算。注册之后会自动登录，所以也算一次登录。">
        <ul className="mb-2 flex flex-wrap gap-x-5 gap-y-1 text-note text-muted">
          {TREND.map((line) => (
            <li key={line.key} className="flex items-center gap-2">
              <span className="size-2 rounded-full" style={{ background: line.color }} />
              {line.name}
            </li>
          ))}
        </ul>
        <TrendChart rows={days} />
      </Card>
      <div className="grid grid-cols-2 gap-4 max-lg:grid-cols-1">
        <Card title="从注册到留言" note="百分比是占全部注册人数的比例。">
          <Bars items={steps} total={board.roster} />
        </Card>
        <Card title="注册后多久开始试用" note="从注册到第一次打开原型，中间隔了多久。">
          <Bars items={SPEED.map((item) => ({ label: item.label, value: board.activation[item.key] }))} total={board.roster} />
        </Card>
      </div>
    </div>
  );
}

/* 颜色越深，这群人里用过这个原型的比例越高。 */
function Heat({ rows, cells, apps }) {
  const testers = new Map(cells.map((cell) => [`${cell.label}\n${cell.app_id}`, cell.testers]));
  return (
    <div className="overflow-x-auto">
      <table className="w-full border-separate border-spacing-1 text-note">
        <thead>
          <tr>
            <th className="w-36" />
            {apps.map((app) => (
              <th key={app.id} className="min-w-18 px-1 pb-1 font-normal text-faint">
                {app.name}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.label}>
              <th className="max-w-36 truncate pr-3 text-left font-normal">{row.label}</th>
              {apps.map((app) => {
                const count = testers.get(`${row.label}\n${app.id}`) ?? 0;
                const rate = share(count, row.people);
                return (
                  <td
                    key={app.id}
                    className="h-10 rounded-lg text-center tabular-nums"
                    style={{ background: count ? `rgba(163, 73, 47, ${0.1 + Math.min(rate, 60) / 130})` : 'rgba(31, 30, 28, 0.03)' }}
                    title={`${row.label}：${row.people} 人里有 ${count} 人用过${app.name}`}
                  >
                    {count || <span className="text-faint">0</span>}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function People({ board }) {
  const [by, setBy] = useState('industry');
  const segment = board.segments[by];
  const name = SEGMENTS.find((item) => item.key === by).label;
  return (
    <div className="space-y-4">
      <Switch label="选择分组方式" items={SEGMENTS} value={by} onChange={setBy} />
      <Card title={`不同${name}的使用情况`} note="这里只列出人数最多的 12 组。">
        <DataTable
          key={by}
          rowKey="label"
          pageSize={12}
          columns={[
            { key: 'label', title: name, width: 170 },
            { key: 'people', title: '注册', width: 80, numeric: true },
            { key: 'granted', title: '已开通', width: 80, numeric: true },
            { key: 'testers', title: '试用', width: 80, numeric: true },
            { key: 'repeat_testers', title: '多次使用', width: 80, numeric: true },
            { key: 'feedback', title: '留言', width: 80, numeric: true },
            { key: 'intents', title: '想聊聊', width: 86, numeric: true },
            {
              key: 'rate',
              title: '试用率',
              width: 150,
              render: (row) => (
                <span className="flex items-center gap-2.5">
                  <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-ink/6">
                    <span className="block h-full rounded-full bg-accent" style={{ width: `${share(row.testers, row.people)}%` }} />
                  </span>
                  <span className="w-9 text-right text-note tabular-nums">{share(row.testers, row.people)}%</span>
                </span>
              ),
            },
          ]}
          rows={segment.rows}
          empty="还没有人注册。"
        />
      </Card>
      <Card title={`不同${name}都在用哪些原型`} note="格子里的数字是用过的人数。颜色越深，说明这组人里用过的比例越高。">
        {segment.rows.length > 0 && board.apps.length > 0 ? (
          <Heat rows={segment.rows} cells={segment.apps} apps={board.apps} />
        ) : (
          <p className="text-note text-faint">还没有试用记录。</p>
        )}
      </Card>
      <Card title="资料填写情况" note="这些资料不强制填写。填的人越多，上面的统计就越准确。">
        <Bars items={FILL.map((item) => ({ label: item.label, value: board.profile_fill[item.key] }))} total={board.roster} />
      </Card>
    </div>
  );
}

function Apps({ board }) {
  return (
    <div className="space-y-4">
      <Card title="每个原型的使用情况" note="打不开的次数只统计最近 7 天，其他数字都是累计的。">
        <DataTable
          columns={[
            { key: 'name', title: '原型', width: 130 },
            { key: 'granted_users', title: '已开通', width: 78, numeric: true },
            { key: 'testers', title: '试用', width: 70, numeric: true },
            { key: 'repeat_testers', title: '多次使用', width: 70, numeric: true },
            { key: 'visits', title: '访问', width: 70, numeric: true },
            { key: 'denies', title: '打不开', width: 80, numeric: true },
            { key: 'notes', title: '留言', width: 70, numeric: true },
            { key: 'bugs', title: '问题', width: 70, numeric: true },
            { key: 'features', title: '建议', width: 70, numeric: true },
            { key: 'intents', title: '想聊聊', width: 80, numeric: true },
            { key: 'last_seen', title: '最近使用', width: 130, render: (row) => (row.last_seen ? formatWhen(row.last_seen) : '—') },
          ]}
          rows={board.apps}
          pageSize={12}
          empty="还没有登记过原型。"
        />
      </Card>
      <Card title="谁在用哪个原型">
        <DataTable
          rowKey="_key"
          columns={[
            { key: 'username', title: '用户', width: 140, render: (row) => <Who name={row.username} /> },
            { key: 'company', title: '公司', width: 130 },
            { key: 'industry', title: '行业', width: 110, render: (row) => row.industry || '—' },
            { key: 'app_name', title: '原型', width: 110 },
            { key: 'visits', title: '访问', width: 70, numeric: true },
            { key: 'active_days', title: '用过几天', width: 86, numeric: true },
            { key: 'last_seen', title: '最近使用', width: 130, render: (row) => formatWhen(row.last_seen) },
          ]}
          rows={board.cross.map((row) => ({ ...row, _key: `${row.user_id}:${row.app_id}` }))}
          pageSize={12}
          empty="还没有人进过原型。"
        />
      </Card>
    </div>
  );
}

function Voices({ board }) {
  return (
    <div className="space-y-4">
      <Card title="大家的留言" note="这里显示最近 30 条留言。试用者之间看不到彼此写的内容。">
        <DataTable
          columns={[
            { key: 'username', title: '用户', width: 130, render: (row) => <Who name={row.username} /> },
            { key: 'app_name', title: '原型', width: 100, render: (row) => row.app_name || '没有指定' },
            {
              key: 'category',
              title: '类型',
              width: 132,
              render: (row) => (
                <Pill tone={NOTE_CATEGORY_TONES[row.category] || 'muted'}>{NOTE_CATEGORY_LABELS[row.category] || row.category}</Pill>
              ),
            },
            { key: 'content', title: '内容', width: 320, render: (row) => <span className="wrap-anywhere whitespace-pre-wrap">{row.content}</span> },
            {
              key: 'company',
              title: '公司和职位',
              width: 170,
              render: (row) => [row.company, row.company_size, row.title].filter(Boolean).join('，') || '—',
            },
            { key: 'visits', title: '用过几次', width: 84, numeric: true },
            { key: 'created_at', title: '时间', width: 130, render: (row) => formatWhen(row.created_at) },
          ]}
          rows={board.feedback_attribution}
          pageSize={10}
          empty="还没有收到留言。"
        />
      </Card>
      <Card title="可以优先联系的人" note="留言说想进一步聊聊的人排在前面，其次看使用次数。联系方式可以在用户管理里查到。">
        <DataTable
          rowKey="user_id"
          columns={[
            { key: 'username', title: '用户', width: 130, render: (row) => <Who name={row.username} /> },
            { key: 'company', title: '公司', width: 120 },
            { key: 'title', title: '职位', width: 90 },
            { key: 'industry', title: '行业', width: 90, render: (row) => row.industry || '—' },
            { key: 'use_case', title: '试用场景', width: 140, render: (row) => row.use_case || '—' },
            { key: 'apps_used', title: '原型数', width: 76, numeric: true },
            { key: 'total_visits', title: '访问', width: 70, numeric: true },
            { key: 'intent_notes', title: '想聊聊', width: 80, numeric: true },
            { key: 'last_seen', title: '最近使用', width: 130, render: (row) => formatWhen(row.last_seen) },
          ]}
          rows={board.high_intent_leads}
          pageSize={10}
          empty="还没有人试用过。"
        />
      </Card>
    </div>
  );
}

const VIEWS = { overview: Overview, people: People, apps: Apps, voices: Voices };

export default function Board() {
  const { data: board, error, status, reload } = useResource('/api/admin/insights');
  const [tab, setTab] = useState('overview');
  const View = VIEWS[tab];
  return (
    <main className="stage stage--board">
      <PageHead title="商业洞察">看看有哪些人在试用、用得怎么样，以及他们留下了什么意见。管理员自己的使用不算在内。</PageHead>
      <div className="mb-6">
        <Switch label="看板" items={TABS} value={tab} onChange={setTab} />
      </div>
      {status === 'loading' ? <p className="empty-copy">正在加载，请稍等。</p> : null}
      {error ? (
        <p className="banner banner--bad" role="alert">
          {error}{' '}
          <button type="button" className="act" onClick={reload}>
            重新加载
          </button>
        </p>
      ) : null}
      {board ? <View board={board} /> : null}
    </main>
  );
}
