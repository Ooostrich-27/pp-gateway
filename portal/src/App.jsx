import { Suspense, lazy } from 'react';
import { Navigate, Outlet, Route, Routes, useLocation } from 'react-router-dom';
import Boot from './components/Boot.jsx';
import Shell from './components/Shell.jsx';
import { useAuth } from './auth/AuthContext.jsx';
import Admin from './pages/Admin.jsx';
import AppDetail from './pages/AppDetail.jsx';
import Login from './pages/Login.jsx';
import NotFound from './pages/NotFound.jsx';
import Notes from './pages/Notes.jsx';
import Settings from './pages/Settings.jsx';
import Workspace from './pages/Workspace.jsx';

/* 图表库很大，只有管理员打开看板时才下载。 */
const Board = lazy(() => import('./pages/Board.jsx'));

function Gate() {
  const { user, ready } = useAuth();
  if (!ready) return <Boot />;
  return <Navigate to={user ? '/workspace' : '/login'} replace />;
}

function RequireAuth() {
  const { user, ready } = useAuth();
  const location = useLocation();
  if (!ready) return <Boot />;
  if (!user) {
    return <Navigate to={`/login?from=${encodeURIComponent(location.pathname + location.search)}`} replace />;
  }
  return <Shell />;
}

function RequireAdmin() {
  const { user } = useAuth();
  return user.role === 'admin' ? <Outlet /> : <Navigate to="/workspace" replace />;
}

export default function App() {
  return (
    <Routes>
      <Route path="/" element={<Gate />} />
      <Route path="/login" element={<Login />} />
      <Route element={<RequireAuth />}>
        <Route path="workspace" element={<Workspace />} />
        <Route path="workspace/app/:id" element={<AppDetail />} />
        <Route path="workspace/notes" element={<Notes />} />
        <Route path="workspace/settings" element={<Settings />} />
        <Route element={<RequireAdmin />}>
          <Route
            path="workspace/board"
            element={
              <Suspense fallback={<p className="empty-copy p-8">正在加载，请稍等。</p>}>
                <Board />
              </Suspense>
            }
          />
          <Route path="admin" element={<Admin />} />
        </Route>
      </Route>
      <Route path="*" element={<NotFound />} />
    </Routes>
  );
}
