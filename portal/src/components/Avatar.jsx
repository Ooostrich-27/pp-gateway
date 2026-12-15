function tone(name) {
  let hash = 0;
  for (const char of name || '') hash = (hash * 33 + char.charCodeAt(0)) >>> 0;
  return ['#007aff', '#34c759', '#5856d6', '#af52de', '#ff9500'][hash % 5];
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
