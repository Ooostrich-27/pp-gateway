import { useEffect, useRef, useState } from 'react';
import { Link, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../auth/AuthContext.jsx';
import Avatar from './Avatar.jsx';
import Dialog from './Dialog.jsx';
import Icon from './Icon.jsx';

const GROUPS = [
  {
    title: '试用',
    items: [
      { to: '/workspace', icon: 'compass', label: '原型门户' },
      { to: '/workspace/notes', icon: 'chat', label: '我的留言' },
    ],
  },
  {
    title: '洞察',
    admin: true,
    items: [{ to: '/workspace/board', icon: 'chart', label: '商业洞察' }],
  },
  {
    title: '管理',
    admin: true,
    items: [
      { to: '/admin?tab=users', icon: 'users', label: '用户管理' },
      { to: '/admin?tab=apps', icon: 'apps', label: '原型管理' },
      { to: '/admin?tab=grants', icon: 'lock', label: '访问控制' },
      { to: '/admin?tab=events', icon: 'list', label: '操作日志' },
    ],
  },
];

/* 原型介绍页算在“原型门户”下面；/admin 不带 tab 就是用户管理。 */
function placeOf({ pathname, search }) {
  if (pathname.startsWith('/workspace/app/')) return '/workspace';
  if (pathname === '/admin') return `/admin?tab=${new URLSearchParams(search).get('tab') || 'users'}`;
  return pathname;
}

function Clock() {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 10000);
    return () => window.clearInterval(timer);
  }, []);
  const day = now.toLocaleDateString('zh-CN', { month: 'long', day: 'numeric', weekday: 'long' });
  const time = now.toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit', hour12: false });
  return (
    <time className="truncate text-note text-muted tabular-nums" dateTime={now.toISOString()}>
      {day}
      <span className="ml-2.5 text-ink">{time}</span>
    </time>
  );
}

function Sidebar({ user, place, leaving, onLogout }) {
  const isAdmin = user?.role === 'admin';
  const link =
    'flex min-h-9 items-center gap-2.5 rounded-[9px] px-2.5 text-sm text-muted transition-colors hover:bg-ink/5 hover:text-ink aria-[current=page]:bg-accent-soft aria-[current=page]:font-medium aria-[current=page]:text-accent';
  return (
    <>
      <Link to="/workspace" className="mb-6 flex items-center gap-2.5 px-2 font-display text-[15px] font-semibold">
        <span className="grid size-9 flex-none place-items-center rounded-[10px] bg-card shadow-sm" aria-hidden="true">
          <img src="/pp-bird.png" alt="" className="size-7" />
        </span>
        pp-gateway
      </Link>
      <nav className="min-h-0 flex-1 space-y-6 overflow-y-auto" aria-label="主导航">
        {GROUPS.filter((group) => isAdmin || !group.admin).map((group) => (
          <div key={group.title}>
            <p className="mb-1.5 px-2.5 text-xs text-faint">{group.title}</p>
            <div className="space-y-0.5">
              {group.items.map((item) => (
                <Link key={item.to} to={item.to} className={link} aria-current={place === item.to ? 'page' : undefined}>
                  <Icon name={item.icon} />
                  {item.label}
                </Link>
              ))}
            </div>
          </div>
        ))}
      </nav>
      <div className="mt-3 flex items-center gap-1 border-t border-line pt-3">
        <Link
          to="/workspace/settings"
          className="flex min-w-0 flex-1 items-center gap-2.5 rounded-[10px] p-2 transition-colors hover:bg-ink/5 aria-[current=page]:bg-accent-soft"
          aria-current={place === '/workspace/settings' ? 'page' : undefined}
        >
          <Avatar name={user?.username} size={34} />
          <span className="min-w-0 leading-snug">
            <strong className="block truncate text-sm font-medium">{user?.username}</strong>
            <small className="block truncate text-xs text-faint">{user?.company || (isAdmin ? '管理员' : '试用者')}</small>
          </span>
        </Link>
        <button type="button" className="btn btn--icon" aria-label="退出登录" title="退出登录" disabled={leaving} onClick={onLogout}>
          <Icon name="exit" />
        </button>
      </div>
    </>
  );
}

export default function Shell({ children }) {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const place = placeOf(location);
  const body = useRef(null);
  const [menu, setMenu] = useState(false);
  const [about, setAbout] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const isAdmin = user?.role === 'admin';

  useEffect(() => {
    setMenu(false);
    body.current?.scrollTo(0, 0);
  }, [location.pathname, location.search]);

  useEffect(() => {
    if (!menu) return undefined;
    const onKey = (event) => event.key === 'Escape' && setMenu(false);
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [menu]);

  async function onLogout() {
    setLeaving(true);
    try {
      await logout();
      navigate('/', { replace: true });
    } catch {
      setLeaving(false);
    }
  }

  return (
    <div className="grid h-dvh grid-cols-[236px_minmax(0,1fr)] overflow-hidden bg-room max-md:grid-cols-1">
      {menu ? (
        <button
          type="button"
          className="fixed inset-0 z-20 bg-ink/30 md:hidden"
          aria-label="收起导航"
          onClick={() => setMenu(false)}
        />
      ) : null}
      <aside
        id="sidebar"
        className={`flex min-h-0 flex-col bg-room px-3.5 pt-5 pb-3 max-md:fixed max-md:inset-y-0 max-md:left-0 max-md:z-30 max-md:w-66 max-md:transition-transform max-md:duration-200 ${
          menu ? 'max-md:shadow-2xl' : 'max-md:invisible max-md:-translate-x-full'
        }`}
      >
        <Sidebar user={user} place={place} leaving={leaving} onLogout={onLogout} />
      </aside>
      <div className="m-2.5 ml-0 flex min-h-0 min-w-0 flex-col overflow-hidden rounded-[18px] bg-paper shadow-[0_0_0_1px_var(--hair-row),0_20px_50px_-22px_rgba(74,48,30,0.22)] max-md:m-0 max-md:rounded-none">
        <header className="flex min-h-14 flex-none items-center gap-2 border-b border-line-soft bg-card pr-4 pl-8 max-md:pl-3">
          <button
            type="button"
            className="btn btn--icon md:hidden"
            aria-label="打开导航"
            aria-controls="sidebar"
            aria-expanded={menu}
            onClick={() => setMenu(true)}
          >
            <Icon name="list" />
          </button>
          <Clock />
          <div className="ml-auto flex items-center gap-1.5">
            <button type="button" className="btn btn--sm text-muted" onClick={() => setAbout(true)}>
              关于
            </button>
            {isAdmin ? (
              <Link to="/admin?tab=grants" className="btn btn--sm btn--line">
                <Icon name="plus" size={14} />
                开通试用
              </Link>
            ) : (
              <Link to="/workspace/notes" className="btn btn--sm btn--line">
                <Icon name="chat" size={14} />
                写留言
              </Link>
            )}
          </div>
        </header>
        <div ref={body} className="min-h-0 flex-1 overflow-auto">
          {children ?? <Outlet />}
        </div>
      </div>
      {about ? (
        <Dialog title="关于 pp-gateway" onClose={() => setAbout(false)}>
          <div className="space-y-2.5 text-[15px] leading-relaxed">
            <p>这里可以试用我们正在开发的原型。管理员为你开通之后，直接在浏览器里打开就能用，不需要安装。</p>
            <p>你写的留言只有你和管理员能看到，其他试用者看不到。</p>
          </div>
        </Dialog>
      ) : null}
    </div>
  );
}
