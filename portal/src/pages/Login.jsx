import { useEffect, useId, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useAuth } from '../auth/AuthContext.jsx';
import Boot from '../components/Boot.jsx';
import Field from '../components/Field.jsx';
import Select from '../components/Select.jsx';
import { safeNext } from '../lib/api.js';
import { COMPANY_SIZE_OPTIONS, REFERRAL_SOURCE_OPTIONS } from '../lib/format.js';

const EMPTY = {
  username: '',
  password: '',
  email: '',
  company: '',
  title: '',
  phone: '',
  department: '',
  industry: '',
  company_size: '',
  use_case: '',
  referral_source: '',
  bio: '',
  register_code: '',
};

function chars(value) {
  return [...value].length;
}

function badUsernameChar(ch) {
  const code = ch.codePointAt(0);
  if (/\s/u.test(ch) || code < 32 || code === 127) return true;
  return (
    code === 0xad ||
    code === 0x61c ||
    (code >= 0x200b && code <= 0x200f) ||
    (code >= 0x202a && code <= 0x202e) ||
    (code >= 0x2060 && code <= 0x2064) ||
    (code >= 0x2066 && code <= 0x206f) ||
    code === 0xfeff ||
    (code >= 0xfff9 && code <= 0xfffb)
  );
}

function emailOk(value) {
  const email = value.trim();
  if (!email || email.length > 254) return false;
  const at = email.indexOf('@');
  if (at <= 0 || email.lastIndexOf('@') !== at) return false;
  const domain = email.slice(at + 1);
  if (!domain || domain.startsWith('.') || domain.endsWith('.') || !domain.includes('.')) return false;
  return [...email].every((ch) => {
    const code = ch.charCodeAt(0);
    return code > 32 && code < 127;
  });
}

function registerIssue(draft) {
  const username = draft.username.trim();
  if (!username) return ['username', '请填写用户名'];
  if (chars(username) < 2 || chars(username) > 40) return ['username', '用户名需要 2 到 40 个字符'];
  if ([...username].some(badUsernameChar)) {
    return ['username', '用户名里不能有空格或看不见的字符'];
  }
  if (!draft.password) return ['password', '请填写密码'];
  if (chars(draft.password) < 8) return ['password', '密码至少要 8 位'];
  if (chars(draft.password) > 128) return ['password', '密码最多 128 位'];
  const company = draft.company.trim();
  if (!company) return ['company', '请填写公司'];
  if (chars(company) > 120) return ['company', '公司最多 120 个字符'];
  const title = draft.title.trim();
  if (!title) return ['title', '请填写职位'];
  if (chars(title) > 80) return ['title', '职位最多 80 个字符'];
  if (!emailOk(draft.email)) return ['email', '邮箱地址不正确，请检查一下'];
  if (!/^1\d{10}$/.test(draft.phone.trim())) return ['phone', '请填写 11 位的手机号码'];
  const optional = [
    ['department', '部门', 80],
    ['industry', '行业', 80],
    ['use_case', '试用场景', 120],
    ['bio', '简介', 200],
  ];
  for (const [name, label, limit] of optional) {
    if (chars(draft[name].trim()) > limit) return [name, `${label}最多 ${limit} 个字符`];
  }
  return null;
}

function Password({ label, hint, shown, onToggle, invalid, error, ...rest }) {
  return (
    <Field label={label} hint={hint} invalid={invalid} error={error}>
      <span className="secret">
        <input type={shown ? 'text' : 'password'} {...rest} />
        <button
          type="button"
          className="secret__toggle"
          aria-pressed={shown}
          aria-label={shown ? '隐藏密码' : '显示密码'}
          onMouseDown={(event) => event.preventDefault()}
          onClick={onToggle}
        >
          {shown ? '隐藏' : '显示'}
        </button>
      </span>
    </Field>
  );
}

export default function Login() {
  const { user, ready, login, register } = useAuth();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const from = safeNext(params.get('from'));
  const titleId = useId();
  const aboutId = useId();
  const loginForm = useRef(null);
  const dialogRef = useRef(null);
  const aboutRef = useRef(null);
  const registerButton = useRef(null);
  const aboutButton = useRef(null);
  const restoreRef = useRef(null);
  const [open, setOpen] = useState(false);
  const [about, setAbout] = useState(false);
  const [showLoginPassword, setShowLoginPassword] = useState(false);
  const [showRegisterPassword, setShowRegisterPassword] = useState(false);
  const [draft, setDraft] = useState(EMPTY);
  const [error, setError] = useState('');
  const [formError, setFormError] = useState('');
  const [bad, setBad] = useState('');
  const [loginPending, setLoginPending] = useState(false);
  const [registerPending, setRegisterPending] = useState(false);

  useEffect(() => {
    if (!user) return;
    const page = from.split('?')[0];
    const inside = [
      '/',
      '/admin',
      '/workspace',
      '/workspace/settings',
      '/workspace/notes',
      '/workspace/board',
    ];
    if (inside.includes(page)) navigate(page, { replace: true });
    else window.location.assign(from);
  }, [user, from, navigate]);

  useEffect(() => {
    const card = open ? dialogRef.current : about ? aboutRef.current : null;
    if (!card) {
      const node = restoreRef.current;
      restoreRef.current = null;
      node?.focus();
      return undefined;
    }
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const start = open
      ? card.querySelector('input[name="username"]')
      : card.querySelector('button, input, textarea');
    start?.focus();
    function onKey(event) {
      if (event.key === 'Escape') {
        event.preventDefault();
        if (open) {
          restoreRef.current = registerButton.current;
          setOpen(false);
        } else {
          restoreRef.current = aboutButton.current;
          setAbout(false);
        }
        return;
      }
      if (event.key !== 'Tab') return;
      const items = [...card.querySelectorAll('input, textarea, button')].filter((el) => !el.disabled);
      const first = items[0];
      const last = items[items.length - 1];
      if (!first || !last) return;
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    }
    window.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = previous;
      window.removeEventListener('keydown', onKey);
    };
  }, [open, about]);

  if (!ready) return <Boot />;
  if (user && !loginPending && !registerPending) return <Boot />;

  function setField(name) {
    return (event) => {
      const value = event.target.value;
      setDraft((current) => ({ ...current, [name]: value }));
      setError('');
      setFormError('');
      setBad('');
    };
  }

  function point(form, name, message, setMessage) {
    setBad(name);
    setMessage(message);
    form?.elements.namedItem(name)?.focus();
  }

  function closeDialog(target) {
    restoreRef.current = target ?? registerButton.current;
    setFormError('');
    setBad('');
    setOpen(false);
  }

  async function onLogin(event) {
    event.preventDefault();
    if (loginPending || registerPending) return;
    const username = draft.username.trim();
    if (!username) {
      point(loginForm.current, 'username', '请填写用户名', setError);
      return;
    }
    if (!draft.password) {
      point(loginForm.current, 'password', '请填写密码', setError);
      return;
    }
    setLoginPending(true);
    setError('');
    setBad('');
    try {
      await login(username, draft.password);
    } catch (err) {
      setError(err.message);
      setLoginPending(false);
    }
  }

  async function onRegister(event) {
    event.preventDefault();
    if (loginPending || registerPending) return;
    const issue = registerIssue(draft);
    if (issue) {
      point(event.currentTarget, issue[0], issue[1], setFormError);
      return;
    }
    setRegisterPending(true);
    setFormError('');
    setBad('');
    try {
      await register({
        username: draft.username.trim(),
        password: draft.password,
        email: draft.email.trim(),
        company: draft.company.trim(),
        title: draft.title.trim(),
        phone: draft.phone.trim(),
        department: draft.department.trim(),
        industry: draft.industry.trim(),
        company_size: draft.company_size,
        use_case: draft.use_case.trim(),
        referral_source: draft.referral_source,
        bio: draft.bio.trim(),
        register_code: draft.register_code.trim(),
        from,
      });
    } catch (err) {
      setFormError(err.message);
      setRegisterPending(false);
    }
  }

  return (
    <main className="login">
      <header className="login__nav">
        <p className="login__brand">
          <strong>pp-gateway</strong>
          <span className="login__brand-sep" aria-hidden="true">|</span>
          <span>在线试用我们的原型</span>
        </p>
        <button ref={aboutButton} type="button" onClick={() => setAbout(true)}>
          关于
        </button>
      </header>
      <div className="login__main">
        <div className="login__sheet">
          <div className="login__logo">
            <img src="/pp-bird.png" alt="" />
          </div>
          <h1>登录</h1>
          <p className="login__lede">登录之后就可以试用原型。</p>
          <form ref={loginForm} onSubmit={onLogin} noValidate aria-busy={loginPending}>
            <Field
              label="用户名"
              invalid={bad === 'username' && !open}
              error={!open && bad === 'username' ? error : ''}
            >
              <input
                name="username"
                value={draft.username}
                onChange={setField('username')}
                autoComplete="username"
                autoCapitalize="off"
                spellCheck={false}
                maxLength={40}
                autoFocus
              />
            </Field>
            <Password
              label="密码"
              shown={showLoginPassword}
              onToggle={() => setShowLoginPassword((value) => !value)}
              invalid={bad === 'password' && !open}
              error={!open && bad === 'password' ? error : ''}
              name="password"
              value={draft.password}
              onChange={setField('password')}
              autoComplete="current-password"
              maxLength={128}
            />
            {error && !open && bad !== 'username' && bad !== 'password' ? (
              <p className="login__error" role="alert">
                {error}
              </p>
            ) : null}
            <button className="btn btn--primary" type="submit" disabled={loginPending}>
              {loginPending ? '登录中' : '登录'}
            </button>
          </form>
          <p className="login__switch">
            还没有账号？
            <button
              ref={registerButton}
              type="button"
              disabled={loginPending}
              onClick={() => {
                setError('');
                setFormError('');
                setBad('');
                setOpen(true);
              }}
            >
              注册
            </button>
          </p>
          {import.meta.env.MODE === 'preview' ? (
            <p className="hint">这是预览环境。你可以用 ada 或 guest 登录，密码随便填。guest 还没有开通任何原型。</p>
          ) : null}
        </div>
      </div>
      <footer className="login__foot">
        <p>Copyright © 2026 pp-gateway</p>
        <a
          className="login__repo"
          href="https://github.com/Ooostrich-27/pp-gateway"
          target="_blank"
          rel="noopener noreferrer"
          aria-label="GitHub 仓库"
        >
          <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">
            <path
              fill="currentColor"
              d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27s1.36.09 2 .27c1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.01 8.01 0 0 0 16 8c0-4.42-3.58-8-8-8"
            />
          </svg>
        </a>
      </footer>

      {about ? (
        <div
          className="reg"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) {
              restoreRef.current = aboutButton.current;
              setAbout(false);
            }
          }}
        >
          <div className="reg__card reg__card--note" ref={aboutRef} role="dialog" aria-modal="true" aria-labelledby={aboutId}>
            <header className="reg__head">
              <h2 id={aboutId}>关于</h2>
              <button
                type="button"
                className="reg__close"
                onClick={() => {
                  restoreRef.current = aboutButton.current;
                  setAbout(false);
                }}
                aria-label="关闭"
              >
                <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true">
                  <path d="M3.5 3.5l9 9M12.5 3.5l-9 9" fill="none" stroke="currentColor" strokeWidth="1.25" strokeLinecap="round" />
                </svg>
              </button>
            </header>
            <div className="reg__note">
              <p>这里可以试用我们正在开发的原型，直接在浏览器里打开，不需要安装。</p>
              <p>你可以自己注册账号，也可以请管理员帮你开通。</p>
            </div>
          </div>
        </div>
      ) : null}

      {open ? (
        <div
          className="reg"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) closeDialog();
          }}
        >
          <div className="reg__card" ref={dialogRef} role="dialog" aria-modal="true" aria-labelledby={titleId}>
            <header className="reg__head">
              <h2 id={titleId}>注册</h2>
              <button type="button" className="reg__close" onClick={() => closeDialog()} aria-label="关闭">
                <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true">
                  <path d="M3.5 3.5l9 9M12.5 3.5l-9 9" fill="none" stroke="currentColor" strokeWidth="1.25" strokeLinecap="round" />
                </svg>
              </button>
            </header>
            {formError && !bad ? (
              <p className="reg__error" role="alert">
                {formError}
              </p>
            ) : null}
            <form className="reg__form" onSubmit={onRegister} noValidate>
              <Field label="用户名" invalid={bad === 'username'} error={bad === 'username' ? formError : ''}>
                <input
                  name="username"
                  value={draft.username}
                  onChange={setField('username')}
                  autoComplete="username"
                  autoCapitalize="off"
                  spellCheck={false}
                  maxLength={40}
                />
              </Field>
              <Password
                label="密码"
                hint="至少 8 位"
                shown={showRegisterPassword}
                onToggle={() => setShowRegisterPassword((value) => !value)}
                invalid={bad === 'password'}
                error={bad === 'password' ? formError : ''}
                name="password"
                value={draft.password}
                onChange={setField('password')}
                autoComplete="new-password"
                maxLength={128}
              />
              <div className="login__pair">
                <Field label="公司" invalid={bad === 'company'} error={bad === 'company' ? formError : ''}>
                  <input name="company" value={draft.company} onChange={setField('company')} autoComplete="organization" maxLength={120} />
                </Field>
                <Field label="职位" invalid={bad === 'title'} error={bad === 'title' ? formError : ''}>
                  <input name="title" value={draft.title} onChange={setField('title')} autoComplete="organization-title" maxLength={80} />
                </Field>
              </div>
              <div className="login__pair">
                <Field label="邮箱" invalid={bad === 'email'} error={bad === 'email' ? formError : ''}>
                  <input name="email" value={draft.email} onChange={setField('email')} type="email" autoComplete="email" inputMode="email" maxLength={254} />
                </Field>
                <Field label="手机号" invalid={bad === 'phone'} error={bad === 'phone' ? formError : ''}>
                  <input name="phone" value={draft.phone} onChange={setField('phone')} autoComplete="tel" inputMode="numeric" maxLength={11} />
                </Field>
              </div>
              <div className="reg__opt">选填</div>
              <Field label="邀请码" hint="没有就不用填" invalid={bad === 'register_code'} error={bad === 'register_code' ? formError : ''}>
                <input name="register_code" value={draft.register_code} onChange={setField('register_code')} autoComplete="off" spellCheck={false} />
              </Field>
              <div className="login__pair">
                <Field label="部门" invalid={bad === 'department'} error={bad === 'department' ? formError : ''}>
                  <input name="department" value={draft.department} onChange={setField('department')} autoComplete="organization" maxLength={80} />
                </Field>
                <Field label="行业" invalid={bad === 'industry'} error={bad === 'industry' ? formError : ''}>
                  <input name="industry" value={draft.industry} onChange={setField('industry')} autoComplete="organization" maxLength={80} />
                </Field>
              </div>
              <div className="login__pair">
                <div className="field">
                  <span className="field__name">团队规模</span>
                  <Select
                    aria-label="团队规模"
                    value={draft.company_size}
                    onChange={(value) => setDraft((current) => ({ ...current, company_size: value }))}
                    options={COMPANY_SIZE_OPTIONS}
                  />
                </div>
                <div className="field">
                  <span className="field__name">从哪里知道我们的</span>
                  <Select
                    aria-label="从哪里知道我们的"
                    value={draft.referral_source}
                    onChange={(value) => setDraft((current) => ({ ...current, referral_source: value }))}
                    options={REFERRAL_SOURCE_OPTIONS}
                  />
                </div>
              </div>
              <Field label="打算用来做什么" invalid={bad === 'use_case'} error={bad === 'use_case' ? formError : ''}>
                <input
                  name="use_case"
                  value={draft.use_case}
                  onChange={setField('use_case')}
                  placeholder="比如团队内部使用，或者给客户做演示"
                  maxLength={120}
                />
              </Field>
              <Field label="简介" invalid={bad === 'bio'} error={bad === 'bio' ? formError : ''}>
                <textarea name="bio" value={draft.bio} onChange={setField('bio')} maxLength={200} rows={2} />
              </Field>
              <button className="btn btn--primary" type="submit" disabled={registerPending}>
                {registerPending ? '注册中' : '注册'}
              </button>
            </form>
            <p className="login__switch reg__foot">
              已经有账号了？
              <button type="button" onClick={() => closeDialog(loginForm.current?.elements.namedItem('username'))}>
                登录
              </button>
            </p>
          </div>
        </div>
      ) : null}
    </main>
  );
}
