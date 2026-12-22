import { useEffect, useState } from 'react';
import Field from '../components/Field.jsx';
import PageHead from '../components/PageHead.jsx';
import Select from '../components/Select.jsx';
import { useAuth } from '../auth/AuthContext.jsx';
import { COMPANY_SIZE_OPTIONS, REFERRAL_SOURCE_OPTIONS, formatWhen } from '../lib/format.js';

function draftFrom(user) {
  return {
    company: user?.company || '',
    title: user?.title || '',
    department: user?.department || '',
    industry: user?.industry || '',
    company_size: user?.company_size || '',
    use_case: user?.use_case || '',
    referral_source: user?.referral_source || '',
    bio: user?.bio || '',
    email: user?.email || '',
    phone: user?.phone || '',
  };
}

export default function Settings() {
  const { user, updateProfile } = useAuth();
  const [draft, setDraft] = useState(() => draftFrom(user));
  const [error, setError] = useState('');
  const [saved, setSaved] = useState('');
  const [pending, setPending] = useState(false);

  useEffect(() => {
    setDraft(draftFrom(user));
  }, [user?.id]);

  function setField(name) {
    return (event) => {
      const value = event.target.value;
      setDraft((current) => ({ ...current, [name]: value }));
      setSaved('');
    };
  }

  async function onSubmit(event) {
    event.preventDefault();
    setPending(true);
    setError('');
    setSaved('');
    try {
      await updateProfile({
        company: draft.company.trim(),
        title: draft.title.trim(),
        department: draft.department.trim(),
        industry: draft.industry.trim(),
        company_size: draft.company_size,
        use_case: draft.use_case.trim(),
        referral_source: draft.referral_source,
        bio: draft.bio.trim(),
        email: draft.email.trim(),
        phone: draft.phone.trim(),
      });
      setSaved('已经保存好了');
    } catch (err) {
      setError(err.message);
    } finally {
      setPending(false);
    }
  }

  return (
    <main className="stage">
      <PageHead title="我的账号">你可以在这里修改个人资料。用户名、角色和密码暂时不能自己改。</PageHead>
      <section className="panel profile">
        <dl>
          <div>
            <dt>用户名</dt>
            <dd>{user?.username}</dd>
          </div>
          <div>
            <dt>角色</dt>
            <dd>{user?.role === 'admin' ? '管理员' : '试用者'}</dd>
          </div>
          <div>
            <dt>注册时间</dt>
            <dd>{user?.created_at ? formatWhen(user.created_at) : '—'}</dd>
          </div>
        </dl>
        <form className="composer" onSubmit={onSubmit}>
          <Field label="公司">
            <input value={draft.company} onChange={setField('company')} maxLength={120} required />
          </Field>
          <Field label="职位">
            <input value={draft.title} onChange={setField('title')} maxLength={80} required />
          </Field>
          <Field label="邮箱">
            <input value={draft.email} onChange={setField('email')} type="email" required />
          </Field>
          <Field label="手机号">
            <input value={draft.phone} onChange={setField('phone')} inputMode="numeric" minLength={11} maxLength={11} required />
          </Field>
          <Field label="部门">
            <input value={draft.department} onChange={setField('department')} maxLength={80} />
          </Field>
          <Field label="行业">
            <input value={draft.industry} onChange={setField('industry')} maxLength={80} />
          </Field>
          <div className="field">
            <span className="field__name">团队规模</span>
            <Select
              aria-label="团队规模"
              value={draft.company_size}
              onChange={(value) => {
                setDraft((current) => ({ ...current, company_size: value }));
                setSaved('');
              }}
              options={COMPANY_SIZE_OPTIONS}
            />
          </div>
          <div className="field">
            <span className="field__name">从哪里知道我们的</span>
            <Select
              aria-label="从哪里知道我们的"
              value={draft.referral_source}
              onChange={(value) => {
                setDraft((current) => ({ ...current, referral_source: value }));
                setSaved('');
              }}
              options={REFERRAL_SOURCE_OPTIONS}
            />
          </div>
          <Field label="打算用来做什么" wide>
            <input value={draft.use_case} onChange={setField('use_case')} maxLength={120} placeholder="比如团队内部使用，或者给客户做演示" />
          </Field>
          <Field label="简介" wide>
            <textarea value={draft.bio} onChange={setField('bio')} maxLength={200} rows={3} />
          </Field>
          {error ? (
            <p className="note note--bad wide" role="alert">
              {error}
            </p>
          ) : null}
          {saved ? <p className="note wide">{saved}</p> : null}
          <div className="wide flex justify-end">
            <button className="btn btn--primary" type="submit" disabled={pending}>
              {pending ? '正在保存' : '保存'}
            </button>
          </div>
        </form>
      </section>
    </main>
  );
}
