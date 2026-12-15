import { useMemo, useState } from 'react';
import Avatar from '../../components/Avatar.jsx';
import Field from '../../components/Field.jsx';
import Pager from '../../components/Pager.jsx';
import Pill from '../../components/Pill.jsx';
import Select from '../../components/Select.jsx';
import { api } from '../../lib/api.js';
import { COMPANY_SIZE_OPTIONS, PAGE_LIMIT_OPTIONS, REFERRAL_SOURCE_OPTIONS } from '../../lib/format.js';
import { useResource } from '../../lib/useResource.js';

export default function UsersPanel({ me }) {
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(100);
  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const queryUrl = useMemo(() => {
    const params = new URLSearchParams({ page: String(page), limit: String(limit) });
    if (search) params.set('q', search);
    return `/api/admin/users?${params}`;
  }, [page, limit, search]);
  const { data, error, reload, status } = useResource(queryUrl);
  const [open, setOpen] = useState(false);
  const [pending, setPending] = useState(false);
  const [role, setRole] = useState('user');
  const [companySize, setCompanySize] = useState('');
  const [referralSource, setReferralSource] = useState('');
  const [formError, setFormError] = useState('');
  const [busyId, setBusyId] = useState(null);

  const users = data?.users ?? [];
  const total = data?.total ?? 0;
  const pages = Math.max(1, Math.ceil(total / limit));
  const loading = status === 'loading' && !data;

  const groups = useMemo(() => {
    const map = new Map();
    for (const person of users) {
      const key = person.company?.trim() || '未填公司';
      if (!map.has(key)) map.set(key, []);
      map.get(key).push(person);
    }
    return [...map.entries()]
      .sort((a, b) => a[0].localeCompare(b[0], 'zh'))
      .map(([name, people]) => [
        name,
        people.slice().sort((a, b) => a.username.localeCompare(b.username, 'zh')),
      ]);
  }, [users]);

  function onSearch(event) {
    event.preventDefault();
    setPage(1);
    setSearch(searchInput.trim());
  }

  async function onCreate(event) {
    event.preventDefault();
    const form = event.currentTarget;
    setPending(true);
    setFormError('');
    try {
      await api('/api/admin/users', {
        method: 'POST',
        body: JSON.stringify({
          username: form.username.value.trim(),
          password: form.password.value,
          role,
          company: form.company.value.trim(),
          title: form.title.value.trim(),
          email: form.email.value.trim(),
          phone: form.phone.value.trim(),
          department: form.department.value.trim(),
          industry: form.industry.value.trim(),
          company_size: companySize,
          use_case: form.use_case.value.trim(),
          referral_source: referralSource,
          bio: form.bio.value.trim(),
        }),
      });
      form.reset();
      setRole('user');
      setCompanySize('');
      setReferralSource('');
      setOpen(false);
      reload();
    } catch (err) {
      setFormError(err.message);
    } finally {
      setPending(false);
    }
  }

  async function run(id, work) {
    setFormError('');
    setBusyId(id);
    try {
      await work();
      reload();
    } catch (err) {
      setFormError(err.message);
    } finally {
      setBusyId(null);
    }
  }

  function actions(row) {
    if (row.id === me?.id) return <span className="quiet">当前账号</span>;
    const busy = busyId === row.id;
    return (
      <div className="person__actions">
        <button
          type="button"
          className="act"
          disabled={busy}
          onClick={() =>
            run(row.id, () =>
              api(`/api/admin/users/${row.id}/role`, {
                method: 'PATCH',
                body: JSON.stringify({ role: row.role === 'admin' ? 'user' : 'admin' }),
              }),
            )
          }
        >
          {row.role === 'admin' ? '改为用户' : '改为管理员'}
        </button>
        <button
          type="button"
          className="act"
          disabled={busy}
          onClick={() =>
            run(row.id, () =>
              api(`/api/admin/users/${row.id}/status`, {
                method: 'PATCH',
                body: JSON.stringify({ active: !row.active }),
              }),
            )
          }
        >
          {row.active ? '停用' : '启用'}
        </button>
        <button
          type="button"
          className="act"
          disabled={busy}
          onClick={() => run(row.id, () => api(`/api/admin/users/${row.id}/revoke-sessions`, { method: 'POST' }))}
        >
          结束会话
        </button>
      </div>
    );
  }

  return (
    <section className="panel">
      <div className="panel__head">
        <h2>{total} 人</h2>
        <button type="button" className="act act--strong" onClick={() => setOpen((value) => !value)}>
          {open ? '取消' : '新建'}
        </button>
      </div>
      <form className="toolbar-row" onSubmit={onSearch}>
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
            placeholder="搜索用户名、公司、行业或职位…"
            aria-label="搜索用户"
          />
        </div>
        <button type="submit" className="act act--strong">
          搜索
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
      {open && (
        <form className="composer" onSubmit={onCreate}>
          <Field label="用户名">
            <input name="username" required minLength={2} maxLength={40} autoComplete="off" spellCheck={false} />
          </Field>
          <Field label="密码">
            <input name="password" type="password" required minLength={8} maxLength={128} autoComplete="new-password" />
          </Field>
          <Field label="公司">
            <input name="company" required maxLength={120} />
          </Field>
          <Field label="职位">
            <input name="title" required maxLength={80} />
          </Field>
          <Field label="邮箱">
            <input name="email" type="email" required />
          </Field>
          <Field label="手机号">
            <input name="phone" inputMode="numeric" required minLength={11} maxLength={11} />
          </Field>
          <Field label="部门">
            <input name="department" maxLength={80} />
          </Field>
          <Field label="行业">
            <input name="industry" maxLength={80} />
          </Field>
          <div className="field">
            <span className="field__name">团队规模</span>
            <Select aria-label="团队规模" value={companySize} onChange={setCompanySize} options={COMPANY_SIZE_OPTIONS} />
          </div>
          <div className="field">
            <span className="field__name">了解渠道</span>
            <Select aria-label="了解渠道" value={referralSource} onChange={setReferralSource} options={REFERRAL_SOURCE_OPTIONS} />
          </div>
          <Field label="试用场景" wide>
            <input name="use_case" maxLength={120} placeholder="例如：内部提效 / 客户演示 / 技术选型" />
          </Field>
          <Field label="简介" wide>
            <textarea name="bio" maxLength={200} rows={3} />
          </Field>
          <div className="field wide">
            <span className="field__name">角色</span>
            <Select
              value={role}
              onChange={setRole}
              options={[
                { value: 'user', label: '用户' },
                { value: 'admin', label: '管理员' },
              ]}
            />
          </div>
          <div className="actions">
            <button className="btn btn--primary" type="submit" disabled={pending}>
              {pending ? '正在创建' : '创建'}
            </button>
          </div>
        </form>
      )}
      {(formError || error) && (
        <p className="note note--bad" role="alert">
          {formError || error}
        </p>
      )}
      {loading ? (
        <p className="empty-copy">正在读取…</p>
      ) : users.length === 0 ? (
        <p className="empty-copy">{search ? '没有匹配的用户。' : '还没有用户。'}</p>
      ) : (
        <div className="roster">
          {groups.map(([company, people]) => (
            <section key={company} className="cohort">
              <h3>{company}</h3>
              {people.map((person) => (
                <div key={person.id} className={`person${person.active ? '' : ' person--off'}`}>
                  <Avatar name={person.username} size={28} />
                  <div>
                    <div className="person__id">
                      <strong>{person.username}</strong>
                      <Pill tone={person.role === 'admin' ? 'blue' : 'muted'}>
                        {person.role === 'admin' ? '管理员' : '用户'}
                      </Pill>
                      <Pill tone={person.active ? 'sage' : 'muted'}>{person.active ? '启用' : '停用'}</Pill>
                      {person.company_size ? <Pill tone="muted">{person.company_size}</Pill> : null}
                      {person.referral_source ? <Pill tone="purple">{person.referral_source}</Pill> : null}
                    </div>
                    {person.title || person.email || person.use_case ? (
                      <p className="person__meta">
                        {person.title ? <span>{person.title}</span> : null}
                        {person.use_case ? <span>{person.use_case}</span> : null}
                        {person.email ? <span className="person__cap">{person.email}</span> : null}
                      </p>
                    ) : null}
                  </div>
                  {actions(person)}
                </div>
              ))}
            </section>
          ))}
        </div>
      )}
      <Pager page={page} pages={pages} total={total} pageSize={limit} onPage={setPage} />
    </section>
  );
}
