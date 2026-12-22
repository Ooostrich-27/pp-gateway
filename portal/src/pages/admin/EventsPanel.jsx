import { useMemo, useState } from 'react';
import DataTable from '../../components/DataTable.jsx';
import { ActionDialog } from '../../components/Dialog.jsx';
import Pill from '../../components/Pill.jsx';
import Select from '../../components/Select.jsx';
import Who from '../../components/Who.jsx';
import { api } from '../../lib/api.js';
import { ACTION_LABELS, ACTION_TONES, EVENT_ACTIONS, eventDetail, formatWhen } from '../../lib/format.js';
import { useResource } from '../../lib/useResource.js';

/* 失败和被拒绝的才上色，其余是普通文字。 */
function Action({ name }) {
  const label = ACTION_LABELS[name] || name;
  return ACTION_TONES[name] === 'clay' ? <Pill tone="clay">{label}</Pill> : label;
}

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
  const [clearing, setClearing] = useState(false);
  const [message, setMessage] = useState('');

  const userName = Object.fromEntries((users.data?.users ?? []).map((user) => [user.id, user.username]));
  const appName = Object.fromEntries((apps.data?.apps ?? []).map((app) => [app.id, app.name]));

  function nameOf(id, saved) {
    if (saved) return saved;
    return id == null ? '—' : userName[id] || `#${id}`;
  }

  const columns = [
    { key: 'created_at', title: '时间', width: 140, render: (row) => <span className="text-muted">{formatWhen(row.created_at)}</span> },
    { key: 'action', title: '操作', width: 132, render: (row) => <Action name={row.action} /> },
    { key: 'actor_id', title: '操作人', width: 150, render: (row) => <Who name={nameOf(row.actor_id, row.actor_username)} /> },
    { key: 'target_user_id', title: '针对谁', width: 150, render: (row) => <Who name={nameOf(row.target_user_id, row.target_username)} /> },
    {
      key: 'app_id',
      title: '原型',
      width: 120,
      render: (row) => row.app_name || (row.app_id ? appName[row.app_id] || `#${row.app_id}` : '—'),
    },
    { key: 'detail', title: '说明', width: 160, render: (row) => eventDetail(row.detail) || '—' },
  ];

  return (
    <section>
      <div className="mb-5 flex flex-wrap items-center gap-2.5">
        <div className="w-40">
          <Select
            aria-label="操作"
            value={action}
            onChange={(value) => {
              setPage(1);
              setAction(value);
            }}
            options={[{ value: '', label: '全部操作' }, ...EVENT_ACTIONS.map((name) => ({ value: name, label: ACTION_LABELS[name] }))]}
          />
        </div>
        <div className="w-40">
          <Select
            aria-label="操作人"
            value={actorId}
            onChange={(value) => {
              setPage(1);
              setActorId(value);
            }}
            options={[
              { value: '', label: '所有人' },
              ...(users.data?.users ?? []).map((user) => ({ value: String(user.id), label: user.username })),
            ]}
          />
        </div>
        <button type="button" className="btn ml-auto text-muted" onClick={() => setClearing(true)}>
          清理旧记录
        </button>
      </div>
      {error ? (
        <p className="note note--bad" role="alert">
          {error}
        </p>
      ) : null}
      {message ? (
        <p className="note" role="status">
          {message}
        </p>
      ) : null}
      <DataTable
        columns={columns}
        rows={data?.events ?? []}
        page={page}
        onPage={setPage}
        pageSize={limit}
        onPageSize={(value) => {
          setPage(1);
          setLimit(value);
        }}
        total={data?.total ?? 0}
        loading={status === 'loading'}
        empty="没有符合条件的记录。"
      />
      {clearing ? (
        <ActionDialog
          danger
          title="清理 7 天前的访问记录？"
          action="清理"
          busy="正在清理"
          onClose={() => setClearing(false)}
          run={async () => {
            const result = await api('/api/admin/events', { method: 'DELETE' });
            setMessage(`清理好了，一共清掉 ${result?.deleted ?? 0} 条记录。`);
            reload();
          }}
        >
          <p>清理之后没有办法恢复。登录成功的记录和管理操作会保留下来。</p>
        </ActionDialog>
      ) : null}
    </section>
  );
}
