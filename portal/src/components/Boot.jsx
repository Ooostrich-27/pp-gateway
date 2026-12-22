export default function Boot() {
  return (
    <div className="boot" role="status" aria-live="polite">
      <span className="boot__mark">
        <img src="/pp-bird.png" alt="" />
      </span>
      <span className="sr">正在打开，请稍等</span>
    </div>
  );
}
