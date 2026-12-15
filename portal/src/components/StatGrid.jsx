export default function StatGrid({ items, loading = false }) {
  if (!items.length) return null;
  return (
    <div className="stats">
      {(loading ? items.map((item) => ({ ...item, value: null })) : items).map((item) => (
        <div key={item.label} className="stat">
          <p className="stat__label">{item.label}</p>
          <p className="stat__value">{item.value == null ? '—' : item.value}</p>
          {item.hint ? <p className="stat__hint">{item.hint}</p> : null}
        </div>
      ))}
    </div>
  );
}
