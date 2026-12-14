import Avatar from './Avatar.jsx';

export default function Who({ name }) {
  const label = name == null || name === '' ? '' : String(name);
  if (!label || label === '—') return '—';
  return (
    <span className="who">
      <Avatar name={label} size={22} />
      <span>{label}</span>
    </span>
  );
}
