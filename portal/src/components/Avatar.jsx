function tone(name) {
  let hash = 0;
  for (const char of name || '') hash = (hash * 33 + char.charCodeAt(0)) >>> 0;
  return ['#a3492f', '#4d6a4b', '#3c5c6c', '#84434f', '#6c5641'][hash % 5];
}

function initial(name) {
  const text = String(name || '').trim();
  return text ? [...text][0] : '?';
}

export default function Avatar({ name, size = 36 }) {
  const fill = tone(name);
  return (
    <span
      className="avatar-mark"
      role="img"
      aria-label={name ? `${name} 的头像` : '头像'}
      style={{ width: size, height: size, fontSize: Math.round(size * 0.42), background: fill }}
    >
      {initial(name)}
    </span>
  );
}
