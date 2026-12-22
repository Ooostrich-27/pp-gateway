import { useEffect, useMemo, useRef, useState } from 'react';
import DataTable from '../../components/DataTable.jsx';
import Popover from '../../components/Popover.jsx';
import SearchBox from '../../components/SearchBox.jsx';
import UntilPicker from '../../components/UntilPicker.jsx';
import Who from '../../components/Who.jsx';
import { api } from '../../lib/api.js';
import { endingSoon, remaining } from '../../lib/trial.js';
import { isoAfter, isoOf, unixOf } from '../../lib/until.js';
import { useResource } from '../../lib/useResource.js';

const FIRST_TRIAL_DAYS = 14;

/* expiresAt：undefined 没开通，null 不限时间，数字是到期时间。 */
function kindOf(expiresAt) {
  if (expiresAt === undefined) return 'none';
  if (expiresAt !== null && expiresAt * 1000 <= Date.now()) return 'ended';
  return endingSoon({ expires_at: expiresAt }) ? 'soon' : 'on';
}

function startDate(kind, expiresAt) {
  if (kind === 'none' || kind === 'ended') return isoAfter(FIRST_TRIAL_DAYS);
  return expiresAt === null ? '' : isoOf(new Date((expiresAt - 1) * 1000));
}

function GrantCell({ person, app, expiresAt, onDone }) {
  const anchor = useRef(null);
  const [open, setOpen] = useState(false);
  const [until, setUntil] = useState('');
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const kind = kindOf(expiresAt);
  const label = kind === 'none' ? '未开通' : remaining({ expires_at: expiresAt });
  const action = { none: '开通', ended: '续期', soon: '保存期限', on: '保存期限' }[kind];

  function show() {
    setUntil(startDate(kind, expiresAt));
    setError('');
    setOpen(true);
  }

  async function submit(method) {
    setBusy(method);
    setError('');
    const body = { user_id: person.id, app_id: app.id };
    if (method === 'POST') body.expires_at = unixOf(until);
    try {
      await api('/api/admin/grants', { method, body: JSON.stringify(body) });
      setOpen(false);
      anchor.current?.focus();
      onDone();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy('');
    }
  }

  return (
    <>
      <button
        ref={anchor}
        type="button"
        className={`btn btn--sm grant grant--${kind}`}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label={`${person.username}，${app.name}：${label}`}
        onClick={() => (open ? setOpen(false) : show())}
      >
        {label}
      </button>
      {open ? (
        <Popover
          anchor={anchor}
          onClose={() => setOpen(false)}
          className="w-72 p-2.5"
          role="dialog"
          aria-label={`${person.username} 使用 ${app.name} 的期限`}
        >
          <UntilPicker value={until} onChange={setUntil} />
          {error ? (
            <p className="mt-2 text-note text-danger" role="alert">
              {error}
            </p>
          ) : null}
          <div className="mt-3 flex justify-between gap-2">
            {kind === 'on' || kind === 'soon' ? (
              <button type="button" className="btn btn--sm text-danger" disabled={Boolean(busy)} onClick={() => submit('DELETE')}>
                {busy === 'DELETE' ? '正在收回' : '收回'}
              </button>
            ) : null}
            <button type="button" className="btn btn--sm btn--primary ml-auto" disabled={Boolean(busy)} onClick={() => submit('POST')}>
              {busy === 'POST' ? '正在保存' : action}
            </button>
          </div>
        </Popover>
      ) : null}
    </>
  );
}

export default function GrantsPanel() {
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(50);
  const [search, setSearch] = useState('');
  const usersQuery = useMemo(() => {
    const params = new URLSearchParams({ page: String(page), limit: String(limit) });
    if (search) params.set('q', search);
    return `/api/admin/users?${params}`;
  }, [page, limit, search]);
  const users = useResource(usersQuery);
  const apps = useResource('/api/admin/apps');
  const grants = useResource('/api/admin/grants');
  const [, tick] = useState(0);

  /* 剩余时间会变，页面一直开着也要跟着更新。 */
  useEffect(() => {
    const timer = window.setInterval(() => tick((value) => value + 1), 60000);
    return () => window.clearInterval(timer);
  }, []);

  const stock = useMemo(
    () => new Map((grants.data?.grants ?? []).map((row) => [`${row.user_id}:${row.app_id}`, row.expires_at ?? null])),
    [grants.data],
  );
  const appList = apps.data?.apps ?? [];
  const error = users.error || apps.error || grants.error;
  const ready = Boolean(users.data && apps.data && grants.data);

  const columns = [
    { key: 'who', title: '用户', width: 170, minWidth: 140, render: (row) => <Who name={row.username} /> },
    ...appList.map((app) => ({
      key: `app-${app.id}`,
      title: app.name,
      width: 140,
      minWidth: 130,
      render: (row) =>
        row.role === 'admin' ? (
          <span className="text-note text-faint">始终可用</span>
        ) : (
          <GrantCell person={row} app={app} expiresAt={stock.get(`${row.id}:${app.id}`)} onDone={grants.reload} />
        ),
    })),
  ];

  return (
    <section>
      <div className="mb-5 flex max-w-md">
        <SearchBox
          label="搜索用户"
          placeholder="搜索用户、公司或行业"
          onSearch={(value) => {
            setPage(1);
            setSearch(value);
          }}
        />
      </div>
      {error ? (
        <p className="note note--bad" role="alert">
          {error}
        </p>
      ) : null}
      {!ready && !error ? <p className="empty-copy">正在加载，请稍等。</p> : null}
      {ready && appList.length === 0 ? <p className="empty-copy">还没有登记过原型。</p> : null}
      {ready && appList.length > 0 ? (
        <DataTable
          columns={columns}
          rows={users.data.users ?? []}
          freezeFirst
          page={page}
          pageSize={limit}
          total={users.data.total ?? 0}
          onPage={setPage}
          onPageSize={(value) => {
            setPage(1);
            setLimit(value);
          }}
          empty={search ? '没有找到符合的用户。' : '还没有用户。'}
        />
      ) : null}
    </section>
  );
}
