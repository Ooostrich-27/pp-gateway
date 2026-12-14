import Pill from './Pill.jsx';

function Chevron() {
  return (
    <span className="chev" aria-hidden="true">
      <svg viewBox="0 0 16 16" width="16" height="16">
        <path
          d="M6 3.5 11 8l-5 4.5"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    </span>
  );
}

export default function Doors({ apps, isAdmin = false, label = '原型' }) {
  if (!apps.length) {
    return <p className="empty-copy">还没有可进入的原型。</p>;
  }

  return (
    <ul className="doors" aria-label={label}>
      {apps.map((app) => {
        const open = app.granted || isAdmin;
        const status = !open ? '未授权' : isAdmin && !app.granted ? '管理员可进' : null;
        const body = (
          <>
            <span className="doors__copy">
              <strong>{app.name}</strong>
              <span className="doors__path">{app.path_prefix}</span>
            </span>
            <span className="doors__trail">
              {status ? <Pill tone={open ? 'clay' : 'muted'}>{status}</Pill> : null}
              {open ? <Chevron /> : null}
            </span>
          </>
        );

        if (!open) {
          return (
            <li key={app.id}>
              <div className="doors__row doors__row--off">{body}</div>
            </li>
          );
        }

        return (
          <li key={app.id}>
            <a className="doors__row" href={app.path_prefix}>
              {body}
            </a>
          </li>
        );
      })}
    </ul>
  );
}
