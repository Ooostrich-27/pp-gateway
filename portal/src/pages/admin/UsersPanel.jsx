import { useMemo, useState } from 'react';
import Avatar from '../../components/Avatar.jsx';
import { ActionDialog } from '../../components/Dialog.jsx';
import Field from '../../components/Field.jsx';
import Icon from '../../components/Icon.jsx';
import Menu from '../../components/Menu.jsx';
import Pager from '../../components/Pager.jsx';
import Pill from '../../components/Pill.jsx';
import { Row, Rows } from '../../components/Rows.jsx';
import SearchBox from '../../components/SearchBox.jsx';
import Select from '../../components/Select.jsx';
import { api } from '../../lib/api.js';
import { COMPANY_SIZE_OPTIONS, REFERRAL_SOURCE_OPTIONS } from '../../lib/format.js';
import { useResource } from '../../lib/useResource.js';

const ROLES = [
  { value: 'user', label: '试用者' },
  { value: 'admin', label: '管理员' },
];

function setRole(person, role) {
  return api(`/api/admin/users/${person.id}/role`, { method: 'PATCH', body: JSON.stringify({ role }) });
}

function setActive(person, active) {
  return api(`/api/admin/users/${person.id}/status`, { method: 'PATCH', body: JSON.stringify({ active }) });
}

function endSessions(person) {
  return api(`/api/admin/users/${person.id}/revoke-sessions`, { method: 'POST' });
}

/* 影响别人的操作都先说清后果，再执行。 */
const ASKS = {
  promote: {
    title: (name) => `把 ${name} 设为管理员？`,
    copy: '管理员可以使用所有原型，还可以管理用户和试用权限。',
    action: '设为管理员',
    run: (person) => setRole(person, 'admin'),
  },
  demote: {
    title: (name) => `把 ${name} 改回试用者？`,
    copy: '改回之后，对方只能使用单独开通过的原型，也不能再打开管理页面。',
    action: '改回试用者',
    run: (person) => setRole(person, 'user'),
  },
  signout: {
    title: (name) => `让 ${name} 下线？`,
    copy: '对方在所有设备上都会退出登录，之后可以重新登录。',
    action: '强制下线',
    run: endSessions,
  },
  stop: {
    title: (name) => `停用 ${name}？`,
    copy: '停用之后对方就不能登录了。资料和留言都会保留，你可以随时重新启用。',
    action: '停用',
    danger: true,
    run: (person) => setActive(person, false),
  },
};

function CreateUser({ onClose, onDone }) {
  const [role, setNewRole] = useState('user');
  const [companySize, setCompanySize] = useState('');
  const [referral, setReferral] = useState('');

  async function run(form) {
    const text = (name) => form.elements.namedItem(name).value.trim();
    await api('/api/admin/users', {
      method: 'POST',
      body: JSON.stringify({
        username: text('username'),
        password: form.elements.namedItem('password').value,
        role,
        company: text('company'),
        title: text('title'),
        email: text('email'),
        phone: text('phone'),
        department: text('department'),
        industry: text('industry'),
        company_size: companySize,
        use_case: text('use_case'),
        referral_source: referral,
        bio: text('bio'),
      }),
    });
    onDone();
  }

  return (
    <ActionDialog wide title="新建用户" action="创建" busy="正在创建" run={run} onClose={onClose}>
      <div className="composer">
        <Field label="用户名">
          <input name="username" required minLength={2} maxLength={40} autoComplete="off" spellCheck={false} autoFocus />
        </Field>
        <Field label="密码" hint="至少 8 位">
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
        <Field label="部门" hint="选填">
          <input name="department" maxLength={80} />
        </Field>
        <Field label="行业" hint="选填">
          <input name="industry" maxLength={80} />
        </Field>
        <div className="field">
          <span className="field__name">团队规模</span>
          <Select aria-label="团队规模" value={companySize} onChange={setCompanySize} options={COMPANY_SIZE_OPTIONS} />
        </div>
        <div className="field">
          <span className="field__name">了解渠道</span>
          <Select aria-label="了解渠道" value={referral} onChange={setReferral} options={REFERRAL_SOURCE_OPTIONS} />
        </div>
        <Field label="试用场景" hint="选填" wide>
          <input name="use_case" maxLength={120} placeholder="比如团队内部使用，或者给客户做演示" />
        </Field>
        <Field label="简介" hint="选填" wide>
          <textarea name="bio" maxLength={200} rows={2} />
        </Field>
        <div className="field wide">
          <span className="field__name">角色</span>
          <Select aria-label="角色" value={role} onChange={setNewRole} options={ROLES} />
        </div>
      </div>
    </ActionDialog>
  );
}

function metaOf(person) {
  return [
    person.title,
    person.company_size ? `团队 ${person.company_size}` : '',
    person.use_case ? `打算用于${person.use_case}` : '',
    person.referral_source ? `通过${person.referral_source}知道我们` : '',
    person.email,
  ]
    .filter(Boolean)
    .join('，');
}

export default function UsersPanel({ me }) {
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(100);
  const [search, setSearch] = useState('');
  const queryUrl = useMemo(() => {
    const params = new URLSearchParams({ page: String(page), limit: String(limit) });
    if (search) params.set('q', search);
    return `/api/admin/users?${params}`;
  }, [page, limit, search]);
  const { data, error, reload, status } = useResource(queryUrl);
  const [creating, setCreating] = useState(false);
  const [ask, setAsk] = useState(null);
  const [actionError, setActionError] = useState('');

  const users = data?.users ?? [];
  const total = data?.total ?? 0;

  const groups = useMemo(() => {
    const map = new Map();
    for (const person of users) {
      const key = person.company?.trim() || '未填公司';
      if (!map.has(key)) map.set(key, []);
      map.get(key).push(person);
    }
    return [...map.entries()]
      .sort((a, b) => a[0].localeCompare(b[0], 'zh'))
      .map(([name, people]) => [name, people.slice().sort((a, b) => a.username.localeCompare(b.username, 'zh'))]);
  }, [users]);

  async function enable(person) {
    setActionError('');
    try {
      await setActive(person, true);
      reload();
    } catch (err) {
      setActionError(err.message);
    }
  }

  function itemsFor(person) {
    const admin = person.role === 'admin';
    const open = (kind) => () => setAsk({ kind, person });
    return [
      { label: admin ? '改回试用者' : '设为管理员', icon: 'shield', onSelect: open(admin ? 'demote' : 'promote') },
      { label: '强制下线', icon: 'exit', onSelect: open('signout') },
      { label: '停用', icon: 'block', danger: true, onSelect: open('stop') },
    ];
  }

  function endFor(person) {
    if (person.id === me?.id) return <span className="pr-1 text-note text-faint">这是你自己</span>;
    if (!person.active) {
      return (
        <button type="button" className="btn btn--sm btn--line" onClick={() => enable(person)}>
          启用
        </button>
      );
    }
    return <Menu label={`管理 ${person.username}`} items={itemsFor(person)} />;
  }

  const asking = ask ? ASKS[ask.kind] : null;
  return (
    <section>
      <div className="mb-6 flex flex-wrap items-center gap-2.5">
        <SearchBox
          label="搜索用户"
          placeholder="搜索用户名、公司、行业或职位"
          onSearch={(value) => {
            setPage(1);
            setSearch(value);
          }}
        />
        <button type="button" className="btn btn--primary" onClick={() => setCreating(true)}>
          <Icon name="plus" />
          新建用户
        </button>
      </div>
      {actionError || error ? (
        <p className="note note--bad" role="alert">
          {actionError || error}
        </p>
      ) : null}
      {status === 'loading' ? <p className="empty-copy">正在加载，请稍等。</p> : null}
      {data && users.length === 0 ? <p className="empty-copy">{search ? '没有找到符合的用户。' : '还没有用户。'}</p> : null}
      <div className="space-y-7">
        {groups.map(([company, people]) => (
          <section key={company}>
            <h3 className="mb-2 px-1 text-note font-normal text-faint">{company}</h3>
            <Rows label={company}>
              {people.map((person) => (
                <Row
                  key={person.id}
                  dim={!person.active}
                  lead={<Avatar name={person.username} size={34} />}
                  title={person.username}
                  tags={
                    <>
                      {person.role === 'admin' ? <Pill tone="clay">管理员</Pill> : null}
                      {person.active ? null : <Pill>已停用</Pill>}
                    </>
                  }
                  meta={metaOf(person)}
                  end={endFor(person)}
                />
              ))}
            </Rows>
          </section>
        ))}
      </div>
      <Pager
        page={page}
        pages={Math.max(1, Math.ceil(total / limit))}
        total={total}
        pageSize={limit}
        onPage={setPage}
        onPageSize={(value) => {
          setPage(1);
          setLimit(value);
        }}
      />
      {creating ? <CreateUser onClose={() => setCreating(false)} onDone={reload} /> : null}
      {asking ? (
        <ActionDialog
          title={asking.title(ask.person.username)}
          action={asking.action}
          danger={asking.danger}
          onClose={() => setAsk(null)}
          run={async () => {
            await asking.run(ask.person);
            reload();
          }}
        >
          <p>{asking.copy}</p>
        </ActionDialog>
      ) : null}
    </section>
  );
}
