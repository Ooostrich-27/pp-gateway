import { Link } from 'react-router-dom';
import { useAuth } from '../auth/AuthContext.jsx';
import Boot from '../components/Boot.jsx';
import ConsoleShell from '../components/ConsoleShell.jsx';
import PageHead from '../components/PageHead.jsx';

export default function NotFound() {
  const { user, ready } = useAuth();
  if (!ready) return <Boot />;
  const page = (
    <main className="stage">
      <PageHead title="页面不存在">这个地址不在网关里。</PageHead>
      <p>
        <Link className="act act--strong" to={user ? '/workspace' : '/'}>
          返回
        </Link>
      </p>
    </main>
  );
  if (user) return <ConsoleShell>{page}</ConsoleShell>;
  return <div className="miss">{page}</div>;
}
