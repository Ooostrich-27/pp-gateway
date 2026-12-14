import { useState } from 'react';
import Field from '../../components/Field.jsx';
import { api } from '../../lib/api.js';
import { useResource } from '../../lib/useResource.js';

export default function AppsPanel() {
  const { data, error, reload, status } = useResource('/api/admin/apps');
  const { data: gateway, reload: reloadGateway } = useResource('/api/admin/gateway');
  const [open, setOpen] = useState(false);
  const [pending, setPending] = useState(false);
  const [confirmId, setConfirmId] = useState(null);
  const [formError, setFormError] = useState('');

  async function onCreate(event) {
    event.preventDefault();
    const form = event.currentTarget;
    setPending(true);
    setFormError('');
    try {
      await api('/api/admin/apps', {
        method: 'POST',
        body: JSON.stringify({
          slug: form.slug.value.trim(),
          name: form.name.value.trim(),
          path_prefix: form.path_prefix.value.trim(),
          upstream_port: Number(form.upstream_port.value),
        }),
      });
      form.reset();
      setOpen(false);
      reload();
      reloadGateway();
    } catch (err) {
      setFormError(err.message);
    } finally {
      setPending(false);
    }
  }

  async function remove(app) {
    setFormError('');
    try {
      await api(`/api/admin/apps/${app.id}`, { method: 'DELETE' });
      setConfirmId(null);
      reload();
      reloadGateway();
    } catch (err) {
      setFormError(err.message);
    }
  }

  const apps = data?.apps ?? [];
  const loading = status === 'loading' && !data;

  return (
    <section className="panel">
      <div className="panel__head">
        <h2>{data ? `${apps.length} 个` : '原型'}</h2>
        <button type="button" className="act act--strong" onClick={() => setOpen((value) => !value)}>
          {open ? '取消' : '登记'}
        </button>
      </div>
      <p className="panel__help">
        对外是路径前缀，转给原型时剥掉。
        {gateway?.gateway
          ? gateway.gateway.reload_ok
            ? ` 当前路由 ${gateway.gateway.app_count} 条，已同步。`
            : ` 数据面未同步：${gateway.gateway.last_error || '未知原因'}。`
          : ''}
      </p>
      {open && (
        <form className="composer" onSubmit={onCreate}>
          <Field label="名称">
            <input name="name" required maxLength={80} placeholder="纪要" />
          </Field>
          <Field label="短名">
            <input name="slug" required maxLength={64} spellCheck={false} placeholder="notes" />
          </Field>
          <Field label="路径" wide>
            <input name="path_prefix" required maxLength={128} spellCheck={false} placeholder="/notes/" />
          </Field>
          <Field label="本机端口">
            <input name="upstream_port" type="number" required min={1} max={65535} placeholder="9001" />
          </Field>
          <div className="actions">
            <button className="btn btn--primary" type="submit" disabled={pending}>
              {pending ? '正在登记' : '登记'}
            </button>
          </div>
        </form>
      )}
      {(formError || error) && (
        <p className="note note--bad" role="alert">
          {formError || error}
        </p>
      )}
      {loading ? (
        <p className="empty-copy">正在读取…</p>
      ) : apps.length === 0 ? (
        <p className="empty-copy">还没有登记原型。</p>
      ) : (
        <ul className="doors">
          {apps.map((app) => (
            <li key={app.id}>
              <div className="doors__row">
                <span className="doors__copy">
                  <strong>{app.name}</strong>
                  <span className="doors__path">
                    {app.path_prefix} → 127.0.0.1:{app.upstream_port}
                  </span>
                </span>
                {confirmId === app.id ? (
                  <span className="row-actions">
                    <button type="button" className="act" onClick={() => setConfirmId(null)}>
                      取消
                    </button>
                    <button type="button" className="act act--danger" onClick={() => remove(app)}>
                      确认移除
                    </button>
                  </span>
                ) : (
                  <button type="button" className="act" onClick={() => setConfirmId(app.id)}>
                    移除
                  </button>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
