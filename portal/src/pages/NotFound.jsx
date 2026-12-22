import { Link } from 'react-router-dom';
import { useAuth } from '../auth/AuthContext.jsx';
import Boot from '../components/Boot.jsx';
import PageHead from '../components/PageHead.jsx';
import Shell from '../components/Shell.jsx';

export default function NotFound() {
  const { user, ready } = useAuth();
  if (!ready) return <Boot />;
  const page = (
    <main className="stage">
      <PageHead title="找不到这个页面">可能是地址输错了，也可能是这个页面已经不在了。</PageHead>
      <p>
        <Link className="btn btn--line" to={user ? '/workspace' : '/'}>
          回到原型门户
        </Link>
      </p>
    </main>
  );
  if (user) return <Shell>{page}</Shell>;
  return <div className="miss">{page}</div>;
}
