export default function PageHead({ kicker, title, children }) {
  return (
    <header className="pagehead">
      {kicker ? <p className="pagehead__kicker">{kicker}</p> : null}
      <h1>{title}</h1>
      {children ? <div className="pagehead__lede">{children}</div> : null}
    </header>
  );
}
