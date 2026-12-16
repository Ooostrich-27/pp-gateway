import { useEffect, useMemo, useState } from 'react';
import DataTable from '../../components/DataTable.jsx';
import Pill from '../../components/Pill.jsx';
import Select from '../../components/Select.jsx';
import Who from '../../components/Who.jsx';
import { ApiError, api } from '../../lib/api.js';
import { PAGE_LIMIT_OPTIONS } from '../../lib/format.js';
import { useResource } from '../../lib/useResource.js';

const MINUTE = 60 * 1000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

function cellKey(userId, appId) {
  return `${userId}:${appId}`;
}

function expiryFromRow(row) {
  if (row.expires_at == null || row.expires_at === '') return null;
  const value = Number(row.expires_at);
  return Number.isFinite(value) ? value : Number.NaN;
}

function daysInMonth(year, month) {
  return new Date(year, month, 0).getDate();
}

function endOfLocalDayUnix(value) {
  if (!value) return null;
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return undefined;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (month < 1 || month > 12 || day < 1 || day > daysInMonth(year, month)) return undefined;
  const end = new Date(year, month - 1, day + 1, 0, 0, 0, 0);
  if (Number.isNaN(end.getTime())) return undefined;
  return Math.floor(end.getTime() / 1000);
}

function expiryLabel(expiresAt, now) {
  if (expiresAt == null) return '不过期';
  if (typeof expiresAt !== 'number' || !Number.isFinite(expiresAt)) return '到期';
  const ms = expiresAt * 1000 - now;
  if (!(ms > 0)) return '到期';
  if (ms >= DAY) return `剩余 ${Math.floor(ms / DAY)} 天`;
  if (ms >= HOUR) return `剩余 ${Math.floor(ms / HOUR)} 小时`;
  return `剩余 ${Math.max(1, Math.ceil(ms / MINUTE))} 分钟`;
}

function GrantCell({ state, expiresAt, busy, now, onGrant, onRevoke }) {
  const [end, setEnd] = useState('');
  if (state == null) return <span className="quiet">—</span>;
  const locked = Boolean(busy);
  if (state) {
    const when = expiryLabel(expiresAt, now);
    const due = when === '到期';
    return (
      <div className="grant-cell">
        <Pill tone={due ? 'muted' : 'sage'}>{due ? '已到期' : '已授权'}</Pill>
        {due ? (
          <>
            <input
              className="grant-until"
              type="date"
              value={end}
              aria-label="续期结束日期，当天仍可用，留空则不过期"
              disabled={locked}
              onChange={(event) => setEnd(event.target.value)}
            />
            <button type="button" className="act" disabled={locked} onClick={() => onGrant(end)}>
              {busy === 'POST' ? '续期中' : '续期'}
            </button>
          </>
        ) : (
          <span className="grant-when">{when}</span>
        )}
        <button type="button" className="act" disabled={locked} onClick={onRevoke}>
          {busy === 'DELETE' ? '收回中' : '收回'}
        </button>
      </div>
    );
  }
  return (
    <div className="grant-cell">
      <input
        className="grant-until"
        type="date"
        value={end}
        aria-label="结束日期，当天仍可用，留空则不过期"
        disabled={locked}
        onChange={(event) => setEnd(event.target.value)}
      />
      {end ? null : <span className="grant-when">不过期</span>}
      <button type="button" className="act" disabled={locked} onClick={() => onGrant(end)}>
        {busy === 'POST' ? '授予中' : '授予'}
      </button>
    </div>
  );
}

export default function GrantsPanel() {
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(50);
  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const usersQuery = useMemo(() => {
    const params = new URLSearchParams({ page: String(page), limit: String(limit) });
    if (search) params.set('q', search);
    return `/api/admin/users?${params}`;
  }, [page, limit, search]);
  const users = useResource(usersQuery);
  const apps = useResource('/api/admin/apps');
  const [listed, setListed] = useState(null);
  const [stock, setStock] = useState(() => new Map());
  const [overrides, setOverrides] = useState(() => new Map());
  const [pending, setPending] = useState('');
  const [error, setError] = useState('');
  const [now, setNow] = useState(() => Date.now());

  const userList = users.data?.users ?? [];
  const appList = apps.data?.apps ?? [];
  const loadError = users.error || apps.error;
  const ready = Boolean(users.data && apps.data && listed !== null);

  useEffect(() => {
    let live = true;
    api('/api/admin/grants')
      .then((data) => {
        if (!live) return;
        const next = new Map();
        for (const row of data.grants ?? []) {
          if (row?.user_id != null && row?.app_id != null) {
            next.set(cellKey(row.user_id, row.app_id), expiryFromRow(row));
          }
        }
        setStock(next);
        setListed(true);
      })
      .catch((err) => {
        if (!live) return;
        if (err instanceof ApiError && (err.status === 404 || err.status === 405)) {
          setListed(false);
          return;
        }
        setError(err.message);
        setListed(false);
      });
    return () => {
      live = false;
    };
  }, [page, limit, search]);

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 30000);
    return () => window.clearInterval(timer);
  }, []);

  function cellState(userId, appId) {
    const key = cellKey(userId, appId);
    if (overrides.has(key)) return overrides.get(key).on;
    if (!listed) return null;
    return stock.has(key);
  }

  function cellExpiry(userId, appId) {
    const key = cellKey(userId, appId);
    if (overrides.has(key)) return overrides.get(key).expiresAt;
    return stock.has(key) ? stock.get(key) : null;
  }

  async function submit(method, user, app, expiresAt) {
    const key = cellKey(user.id, app.id);
    setPending(`${method}:${key}`);
    setError('');
    const payload = { user_id: user.id, app_id: app.id };
    if (method === 'POST') payload.expires_at = expiresAt;
    try {
      await api('/api/admin/grants', {
        method,
        body: JSON.stringify(payload),
      });
      const on = method === 'POST';
      setOverrides((current) => {
        const next = new Map(current);
        next.set(key, { on, expiresAt: on ? expiresAt : null });
        return next;
      });
      setStock((current) => {
        const next = new Map(current);
        if (on) next.set(key, expiresAt);
        else next.delete(key);
        return next;
      });
    } catch (err) {
      setError(err.message);
    } finally {
      setPending('');
    }
  }

  function grant(user, app, iso) {
    const expiresAt = endOfLocalDayUnix(iso);
    if (expiresAt === undefined) {
      setError('结束日期不合法');
      return;
    }
    submit('POST', user, app, expiresAt);
  }

  const columns = useMemo(
    () => [
      {
        key: 'who',
        title: '用户',
        label: '用户',
        width: 220,
        minWidth: 160,
        render: (row) => (
          <span className="who-cell">
            <Who name={row.username} />
            <Pill tone={row.role === 'admin' ? 'ink' : 'muted'}>{row.role === 'admin' ? '管理员' : '用户'}</Pill>
          </span>
        ),
      },
      ...appList.map((app) => ({
        key: `app-${app.id}`,
        title: (
          <>
            {app.name}
            <small className="cell-sub">{app.path_prefix}</small>
          </>
        ),
        label: app.name,
        width: 220,
        minWidth: 176,
        render: (row) => {
          const key = cellKey(row.id, app.id);
          const op = pending === `POST:${key}` ? 'POST' : pending === `DELETE:${key}` ? 'DELETE' : '';
          return (
            <GrantCell
              state={cellState(row.id, app.id)}
              expiresAt={cellExpiry(row.id, app.id)}
              busy={pending ? op || true : false}
              now={now}
              onGrant={(iso) => grant(row, app, iso)}
              onRevoke={() => submit('DELETE', row, app)}
            />
          );
        },
      })),
    ],
    [appList, listed, now, overrides, pending, stock],
  );

  return (
    <section className="panel">
      <form
        className="toolbar-row"
        onSubmit={(event) => {
          event.preventDefault();
          setPage(1);
          setSearch(searchInput.trim());
        }}
      >
        <div className="toolbar-row__search">
          <input
            type="search"
            value={searchInput}
            onChange={(event) => {
              const val = event.target.value;
              setSearchInput(val);
              if (!val.trim() && search) {
                setPage(1);
                setSearch('');
              }
            }}
            placeholder="筛选用户、公司或行业…"
            aria-label="筛选用户"
          />
        </div>
        <button type="submit" className="act act--strong">
          筛选
        </button>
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
      </form>
      {!ready && !loadError && !error && <p className="empty-copy">正在读取…</p>}
      {(loadError || error) && (
        <p className="note note--bad" role="alert">
          {error || loadError}
        </p>
      )}
      {ready && appList.length === 0 && <p className="empty-copy">还没有登记原型。</p>}
      {ready && appList.length > 0 && (
        <DataTable
          columns={columns}
          rows={userList}
          freezeFirst
          page={page}
          pageSize={limit}
          total={users.data?.total ?? 0}
          onPage={setPage}
          loading={users.status === 'loading' && !users.data}
          empty={search ? '没有匹配的用户。' : '还没有用户。'}
        />
      )}
    </section>
  );
}
