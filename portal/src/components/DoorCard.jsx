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

function DoorMark({ name }) {
  const glyph = [...String(name || '').trim()][0] || '门';
  return (
    <span className="door-card__mark" aria-hidden="true">
      {glyph}
    </span>
  );
}

function statusOf(app, isAdmin) {
  const open = app.granted || isAdmin;
  if (!open) return { open: false, label: '未授权', tone: 'muted' };
  if (isAdmin && !app.granted) return { open: true, label: '管理员可进', tone: 'clay' };
  return { open: true, label: '已授权', tone: 'muted' };
}

export function DoorCard({ app, isAdmin = false }) {
  const { open, label, tone } = statusOf(app, isAdmin);
  const body = (
    <>
      <span className="door-card__top">
        <DoorMark name={app.name} />
        {open ? <Chevron /> : null}
      </span>
      <span className="door-card__copy">
        <strong>{app.name}</strong>
        <span className="door-card__path">{app.path_prefix}</span>
      </span>
      <span className={`door-card__tag door-card__tag--${tone}`}>{label}</span>
    </>
  );

  if (!open) {
    return (
      <div className="door-card door-card--off" aria-disabled="true">
        {body}
      </div>
    );
  }

  return (
    <a className="door-card" href={app.path_prefix}>
      {body}
    </a>
  );
}

export default function DoorGrid({ apps, isAdmin = false, label = '原型' }) {
  if (!apps.length) {
    return <p className="empty-copy">还没有可进入的原型。</p>;
  }

  return (
    <ul className="door-grid" aria-label={label}>
      {apps.map((app, index) => (
        <li key={app.id} style={{ '--i': index }}>
          <DoorCard app={app} isAdmin={isAdmin} />
        </li>
      ))}
    </ul>
  );
}
