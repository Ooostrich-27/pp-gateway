export default function Pager({ page, pages, total, pageSize, onPage }) {
  if (!total || pages <= 1) return null;
  const from = (page - 1) * pageSize + 1;
  const to = Math.min(page * pageSize, total);

  function onKey(event) {
    if (event.key === 'ArrowLeft' && page > 1) {
      event.preventDefault();
      onPage(page - 1);
    }
    if (event.key === 'ArrowRight' && page < pages) {
      event.preventDefault();
      onPage(page + 1);
    }
  }

  return (
    <div className="pager" onKeyDown={onKey}>
      <p className="pager__range">
        第 {from}–{to} 条，共 {total}
      </p>
      <div className="pager__controls">
        <button type="button" className="pager__btn" disabled={page <= 1} onClick={() => onPage(page - 1)}>
          上一页
        </button>
        <button type="button" className="pager__btn" disabled={page >= pages} onClick={() => onPage(page + 1)}>
          下一页
        </button>
      </div>
    </div>
  );
}
