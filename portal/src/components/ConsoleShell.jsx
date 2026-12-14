import { useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../auth/AuthContext.jsx';
import Avatar from './Avatar.jsx';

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
        <Link to="/workspace" className="console__brand">
          <span className="console__stamp" aria-hidden="true">
            <img src="/pp-bird.png" alt="" />
          </span>
          pp-gateway
        </Link>
        <nav aria-label="工作台">
          <p className="console__label">个人信息</p>
          <NavLink to="/workspace/settings">账号</NavLink>
          {isAdmin && (
            <>
              <p className="console__label">管理网关</p>
              {ADMIN.map((item) => (
                <Link
                  key={item.tab}
                  to={item.to}
                  aria-current={location.pathname === '/admin' && adminTab === item.tab ? 'page' : undefined}
                >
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
            {isAdmin ? <NavLink to="/workspace/board">看板</NavLink> : null}
          </nav>
          <button type="button" className="act" onClick={onLogout} disabled={leaving}>
            {leaving ? '正在退出' : '退出'}
          </button>
        </header>
        <div className="console__body">
          {children ?? <Outlet />}
        </div>
      </div>
    </div>
  );
}
