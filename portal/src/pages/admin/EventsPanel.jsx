import { useMemo, useState } from 'react';
import DataTable from '../../components/DataTable.jsx';
import Pill from '../../components/Pill.jsx';
import Select from '../../components/Select.jsx';
import Who from '../../components/Who.jsx';
import { api } from '../../lib/api.js';
import {
  ACTION_LABELS,
  ACTION_TONES,
  EVENT_ACTIONS,
  PAGE_LIMIT_OPTIONS,
  eventDetail,
  formatWhen,
} from '../../lib/format.js';
import { useResource } from '../../lib/useResource.js';

export default function EventsPanel() {
  const users = useResource('/api/admin/users?page=1&limit=500');
  const apps = useResource('/api/admin/apps');
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(50);
  const [action, setAction] = useState('');
  const [actorId, setActorId] = useState('');
  const query = useMemo(() => {
    const params = new URLSearchParams({ page: String(page), limit: String(limit) });
    if (action) params.set('action', action);
    if (actorId) params.set('actor_id', actorId);
    return `/api/admin/events?${params}`;
  }, [page, limit, action, actorId]);
  const { data, error, reload, status } = useResource(query);
  const [pending, setPending] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [message, setMessage] = useState('');
  const [formError, setFormError] = useState('');

  const events = data?.events ?? [];
  const total = data?.total ?? 0;
  const userName = Object.fromEntries((users.data?.users ?? []).map((user) => [user.id, user.username]));
  const appName = Object.fromEntries((apps.data?.apps ?? []).map((app) => [app.id, app.name]));

  async function clearOld() {
    setPending(true);
    setFormError('');
    try {
      const result = await api('/api/admin/events', { method: 'DELETE' });
      setMessage(`已清理 ${result?.deleted ?? 0} 条`);
      setConfirming(false);
      reload();
    } catch (err) {
      setFormError(err.message);
    } finally {
      setPending(false);
    }
  }

  function actorName(row, idKey, nameKey) {
    if (row[nameKey]) return row[nameKey];
    const id = row[idKey];
    if (id == null) return '—';
    return userName[id] || `#${id}`;
  }

  const columns = [
    { key: 'created_at', title: '时间', width: 140, render: (row) => formatWhen(row.created_at) },
    {
      key: 'action',
      title: '动作',
      width: 132,
      render: (row) => <Pill tone={ACTION_TONES[row.action] || 'muted'}>{ACTION_LABELS[row.action] || row.action}</Pill>,
    },
    {
      key: 'actor_id',
      title: '操作者',
      width: 140,
      render: (row) => <Who name={actorName(row, 'actor_id', 'actor_username')} />,
    },
    {
      key: 'target_user_id',
      title: '对象',
      width: 140,
      render: (row) => <Who name={row.target_user_id ? actorName(row, 'target_user_id', 'target_username') : '—'} />,
    },
    {
      key: 'app_id',
      title: '原型',
      width: 120,
      render: (row) => row.app_name || (row.app_id ? appName[row.app_id] || `#${row.app_id}` : '—'),
    },
    { key: 'detail', title: '说明', width: 160, render: (row) => eventDetail(row.detail) || '—' },
  ];

  return (
    <section className="panel">
      <div className="panel__head">
        <h2>{data ? `${total} 条` : '记录'}</h2>
        {confirming ? (
          <div className="row-actions">
            <button type="button" className="act" onClick={() => setConfirming(false)}>
              取消
            </button>
            <button type="button" className="act act--danger" disabled={pending} onClick={clearOld}>
              {pending ? '正在清理' : '确认清理'}
            </button>
          </div>
        ) : (
          <button type="button" className="act" onClick={() => setConfirming(true)}>
            清理 7 天前
          </button>
        )}
      </div>
      <div className="filters">
        <div className="field">
          <span className="field__name">动作</span>
          <Select
            value={action}
            onChange={(value) => {
              setPage(1);
              setAction(value);
            }}
            options={[{ value: '', label: '全部' }, ...EVENT_ACTIONS.map((name) => ({ value: name, label: ACTION_LABELS[name] }))]}
          />
        </div>
        <div className="field">
          <span className="field__name">操作者</span>
          <Select
            value={actorId}
            onChange={(value) => {
              setPage(1);
              setActorId(value);
            }}
            options={[
              { value: '', label: '全部' },
              ...(users.data?.users ?? []).map((user) => ({ value: String(user.id), label: user.username })),
            ]}
          />
        </div>
      </div>
      <div className="toolbar-row">
        <span className="quiet">单页展示</span>
        <div className="toolbar-row__size">
          <Select
            aria-label="每页条数"
            value={String(limit)}
            onChange={(value) => {
              setPage(1);
              setLimit(Number(value));
            }}
            options={PAGE_LIMIT_OPTIONS}
          />
        </div>
      </div>
      {(formError || error) && (
        <p className="note note--bad" role="alert">
          {formError || error}
        </p>
      )}
      {message && !formError && <p className="note">{message}</p>}
      <DataTable
        columns={columns}
        rows={events}
        page={page}
        onPage={setPage}
        pageSize={limit}
        total={total}
        loading={status === 'loading' && !data}
        empty="没有符合条件的记录。"
      />
    </section>
  );
}
