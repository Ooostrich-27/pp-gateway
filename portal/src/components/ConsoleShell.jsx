import { useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../auth/AuthContext.jsx';
import Avatar from './Avatar.jsx';

function NavIcon({ name }) {
  const props = { width: 15, height: 15, viewBox: '0 0 16 16', fill: 'none', stroke: 'currentColor', strokeWidth: 1.4, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true };
  if (name === 'settings') {
    return (
      <svg {...props}>
        <circle cx="8" cy="5.2" r="2.7" />
        <path d="M2.8 13.5c.8-2.3 2.7-3.4 5.2-3.4s4.4 1.1 5.2 3.4" />
      </svg>
    );
  }
  if (name === 'users') {
    return (
      <svg {...props}>
        <circle cx="6" cy="5.5" r="2.2" />
        <path d="M2 13c.6-2 2.1-2.9 4-2.9s3.4.9 4 2.9" />
        <path d="M11.3 4.3a2 2 0 0 1 0 3.4M12.4 10.3c1 .3 1.7 1.1 2.1 2.7" />
      </svg>
    );
  }
  if (name === 'apps') {
    return (
      <svg {...props}>
        <rect x="2.2" y="2.2" width="4.8" height="4.8" rx="1.2" />
        <rect x="9" y="2.2" width="4.8" height="4.8" rx="1.2" />
        <rect x="2.2" y="9" width="4.8" height="4.8" rx="1.2" />
        <rect x="9" y="9" width="4.8" height="4.8" rx="1.2" />
      </svg>
    );
  }
  if (name === 'grants') {
    return (
      <svg {...props}>
        <rect x="3" y="7" width="10" height="6.8" rx="1.6" />
        <path d="M5.4 7V5.2a2.6 2.6 0 0 1 5.2 0V7" />
      </svg>
    );
  }
  return (
    <svg {...props}>
      <path d="M3 4.2h10M3 8h10M3 11.8h6.5" />
    </svg>
  );
}

const ADMIN = [
  { to: '/admin?tab=users', tab: 'users', label: '用户管理' },
  { to: '/admin?tab=apps', tab: 'apps', label: '原型管理' },
  { to: '/admin?tab=grants', tab: 'grants', label: '访问控制' },
  { to: '/admin?tab=events', tab: 'events', label: '操作日志' },
];

export default function ConsoleShell({ children }) {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const adminTab = new URLSearchParams(location.search).get('tab') || 'users';
  const [leaving, setLeaving] = useState(false);
  const isAdmin = user?.role === 'admin';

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
    <div className="console">
      <aside className="console__side">
        <div className="mac-lights" aria-hidden="true">
          <span className="mac-lights__close" />
          <span className="mac-lights__min" />
          <span className="mac-lights__max" />
        </div>
        <Link to="/workspace" className="console__brand">
          <span className="console__stamp" aria-hidden="true">
            <img src="/pp-bird.png" alt="" />
          </span>
          pp-gateway
        </Link>
        <nav aria-label="工作台">
          <p className="console__label">个人信息</p>
          <NavLink to="/workspace/settings">
            <NavIcon name="settings" />
            账号设置
          </NavLink>
          {isAdmin && (
            <>
              <p className="console__label">管理网关</p>
              {ADMIN.map((item) => (
                <Link
                  key={item.tab}
                  to={item.to}
                  aria-current={location.pathname === '/admin' && adminTab === item.tab ? 'page' : undefined}
                >
                  <NavIcon name={item.tab} />
                  {item.label}
                </Link>
              ))}
            </>
          )}
        </nav>
        <Link to="/workspace/settings" className="console__account">
          <Avatar name={user?.username} />
          <span>
            <strong>{user?.username}</strong>
            <small>{user?.company || (isAdmin ? '管理员' : '用户')}</small>
          </span>
        </Link>
      </aside>
      <div className="console__paper">
        <header className="console__top">
          <nav className="console__modes" aria-label="工作台视图">
            <NavLink to="/workspace" end>
              原型
            </NavLink>
            <NavLink to="/workspace/overview">概览</NavLink>
            <NavLink to="/workspace/notes">留言</NavLink>
            {isAdmin ? <NavLink to="/workspace/board">商业洞察</NavLink> : null}
          </nav>
          <button type="button" className="act" onClick={onLogout} disabled={leaving}>
            {leaving ? '正在退出' : '退出登录'}
          </button>
        </header>
        <div className="console__body">
          {children ?? <Outlet />}
        </div>
      </div>
    </div>
  );
}
