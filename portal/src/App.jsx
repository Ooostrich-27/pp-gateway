import { Navigate, Route, Routes, useLocation } from 'react-router-dom';
import Boot from './components/Boot.jsx';
import ConsoleShell from './components/ConsoleShell.jsx';
import { useAuth } from './auth/AuthContext.jsx';
import Admin from './pages/Admin.jsx';
import Board from './pages/Board.jsx';
import Login from './pages/Login.jsx';
import NotFound from './pages/NotFound.jsx';
import Notes from './pages/Notes.jsx';
import Overview from './pages/Overview.jsx';
import Settings from './pages/Settings.jsx';
import Workspace from './pages/Workspace.jsx';

function Gate() {
  const { user, ready } = useAuth();
  if (!ready) return <Boot />;
  return <Navigate to={user ? '/workspace' : '/login'} replace />;
}

function RequireAuth({ children }) {
  const { user, ready } = useAuth();
  const location = useLocation();
  if (!ready) return <Boot />;
  if (!user) {
    return <Navigate to={`/login?from=${encodeURIComponent(location.pathname)}`} replace />;
  }
  return children;
}

function RequireAdmin({ children }) {
  const { user, ready } = useAuth();
  const location = useLocation();
  if (!ready) return <Boot />;
  if (!user) {
    return <Navigate to={`/login?from=${encodeURIComponent(location.pathname + location.search)}`} replace />;
  }
  if (user.role !== 'admin') return <Navigate to="/workspace" replace />;
  return children;
}

export default function App() {
  return (
    <Routes>
      <Route path="/" element={<Gate />} />
      <Route path="/login" element={<Login />} />
      <Route
        element={
          <RequireAuth>
            <ConsoleShell />
          </RequireAuth>
        }
      >
        <Route path="workspace" element={<Workspace />} />
        <Route path="workspace/overview" element={<Overview />} />
        <Route path="workspace/notes" element={<Notes />} />
        <Route path="workspace/settings" element={<Settings />} />
        <Route
          path="workspace/board"
          element={
            <RequireAdmin>
              <Board />
            </RequireAdmin>
          }
        />
        <Route
          path="admin"
          element={
            <RequireAdmin>
              <Admin />
            </RequireAdmin>
          }
        />
      </Route>
      <Route path="*" element={<NotFound />} />
    </Routes>
  );
}
