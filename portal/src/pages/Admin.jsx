import { useSearchParams } from 'react-router-dom';
import { useAuth } from '../auth/AuthContext.jsx';
import PageHead from '../components/PageHead.jsx';
import AppsPanel from './admin/AppsPanel.jsx';
import EventsPanel from './admin/EventsPanel.jsx';
import GrantsPanel from './admin/GrantsPanel.jsx';
import UsersPanel from './admin/UsersPanel.jsx';

const PAGES = {
  users: { title: '用户', lede: '开通、停用、改角色。' },
  apps: { title: '原型', lede: '登记会改写网关路由。' },
  grants: { title: '访问控制', lede: '人和原型交叉，格子里授予或收回。' },
  events: { title: '操作日志', lede: '登录、授权、被挡在门外。打开原型本身不记。' },
};

export default function Admin() {
  const { user } = useAuth();
  const [params] = useSearchParams();
  const tab = PAGES[params.get('tab')] ? params.get('tab') : 'users';
  const page = PAGES[tab];

  return (
    <main className={tab === 'grants' ? 'stage stage--matrix' : 'stage stage--wide'}>
      <PageHead title={page.title}>
        {page.lede}
      </PageHead>
      {tab === 'users' && <UsersPanel me={user} />}
      {tab === 'apps' && <AppsPanel />}
      {tab === 'grants' && <GrantsPanel />}
      {tab === 'events' && <EventsPanel />}
    </main>
  );
}
