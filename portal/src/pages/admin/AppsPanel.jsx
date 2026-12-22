import { useState } from 'react';
import { AppIcon } from '../../components/AppArt.jsx';
import { ActionDialog } from '../../components/Dialog.jsx';
import Field from '../../components/Field.jsx';
import Icon from '../../components/Icon.jsx';
import Menu from '../../components/Menu.jsx';
import { Row, Rows } from '../../components/Rows.jsx';
import { api } from '../../lib/api.js';
import { useResource } from '../../lib/useResource.js';

function CreateApp({ onClose, onDone }) {
  async function run(form) {
    const text = (name) => form.elements.namedItem(name).value.trim();
    await api('/api/admin/apps', {
      method: 'POST',
      body: JSON.stringify({
        slug: text('slug'),
        name: text('name'),
        path_prefix: text('path_prefix'),
        upstream_port: Number(text('upstream_port')),
      }),
    });
    onDone();
  }

  return (
    <ActionDialog title="登记原型" action="登记" busy="正在登记" run={run} onClose={onClose}>
      <div className="composer">
        <Field label="名称">
          <input name="name" required maxLength={80} placeholder="纪要" autoFocus />
        </Field>
        <Field label="英文短名" hint="不能和其他原型重复">
          <input name="slug" required maxLength={64} spellCheck={false} placeholder="notes" />
        </Field>
        <Field label="访问路径" hint="前后都要有斜杠">
          <input name="path_prefix" required maxLength={128} spellCheck={false} placeholder="/notes/" />
        </Field>
        <Field label="端口" hint="原型在服务器上用的端口">
          <input name="upstream_port" type="number" required min={1} max={65535} placeholder="9001" />
        </Field>
      </div>
    </ActionDialog>
  );
}

function Routes({ gateway }) {
  if (!gateway) return null;
  if (gateway.reload_ok) return <p className="text-note text-faint">{gateway.app_count} 个原型的访问地址都已经生效</p>;
  return (
    <p className="text-note text-danger" role="alert">
      访问地址没有更新成功，原因是：{gateway.last_error || '暂时不清楚'}
    </p>
  );
}

export default function AppsPanel() {
  const { data, error, reload, status } = useResource('/api/admin/apps');
  const { data: gateway, reload: reloadGateway } = useResource('/api/admin/gateway');
  const [creating, setCreating] = useState(false);
  const [removing, setRemoving] = useState(null);

  const apps = data?.apps ?? [];

  function refresh() {
    reload();
    reloadGateway();
  }

  return (
    <section>
      <div className="mb-5 flex flex-wrap items-center justify-between gap-2.5">
        <Routes gateway={gateway?.gateway} />
        <button type="button" className="btn btn--primary ml-auto" onClick={() => setCreating(true)}>
          <Icon name="plus" />
          登记原型
        </button>
      </div>
      {error ? (
        <p className="note note--bad" role="alert">
          {error}
        </p>
      ) : null}
      {status === 'loading' ? <p className="empty-copy">正在加载，请稍等。</p> : null}
      {data && apps.length === 0 ? <p className="empty-copy">还没有登记过原型。</p> : null}
      {apps.length > 0 ? (
        <Rows label="原型">
          {apps.map((app) => (
            <Row
              key={app.id}
              lead={<AppIcon app={app} size={40} />}
              title={app.name}
              meta={
                <>
                  访问地址是 <span className="font-mono text-xs">{app.path_prefix}</span>，对应服务器的 {app.upstream_port} 端口
                </>
              }
              end={
                <Menu
                  label={`管理 ${app.name}`}
                  items={[{ label: '移除', icon: 'trash', danger: true, onSelect: () => setRemoving(app) }]}
                />
              }
            />
          ))}
        </Rows>
      ) : null}
      {creating ? <CreateApp onClose={() => setCreating(false)} onDone={refresh} /> : null}
      {removing ? (
        <ActionDialog
          danger
          title={`移除 ${removing.name}？`}
          action="移除"
          busy="正在移除"
          onClose={() => setRemoving(null)}
          run={async () => {
            await api(`/api/admin/apps/${removing.id}`, { method: 'DELETE' });
            refresh();
          }}
        >
          <p>移除之后，大家会马上打不开这个原型，已经开通的试用也会一起收回。以前的试用记录会保留。</p>
        </ActionDialog>
      ) : null}
    </section>
  );
}
