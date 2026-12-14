export default function Pill({ children, tone = 'muted' }) {
  return <span className={`pill pill--${tone}`}>{children}</span>;
}
