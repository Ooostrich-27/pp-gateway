import { useSearchParams } from 'react-router-dom';
import { useAuth } from '../auth/AuthContext.jsx';
import PageHead from '../components/PageHead.jsx';
import AppsPanel from './admin/AppsPanel.jsx';
import EventsPanel from './admin/EventsPanel.jsx';
import GrantsPanel from './admin/GrantsPanel.jsx';
import UsersPanel from './admin/UsersPanel.jsx';

const PAGES = {
  users: { title: '用户管理', lede: '在这里新建账号、调整角色，或者停用不再使用的账号。' },
  apps: { title: '原型管理', lede: '登记一个原型之后，它就有了自己的访问地址，可以开通给别人试用。' },
  grants: { title: '访问控制', lede: '点开任意一格，就可以决定这个人能不能用这个原型，以及可以用到哪一天。' },
  events: { title: '操作日志', lede: '这里可以查到谁登录过、谁做了什么修改，以及谁因为没有权限而打不开原型。' },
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
