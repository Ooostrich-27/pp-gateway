import { useMemo, useState } from 'react';
import Pager from './Pager.jsx';

export default function DataTable({
  columns,
  rows,
  rowKey = 'id',
  pageSize = 10,
  page: pageProp,
  onPage,
  onPageSize,
  total: totalProp,
  empty = '这里还没有数据。',
  loading = false,
  freezeFirst = false,
}) {
  const [innerPage, setInnerPage] = useState(1);
  const [widths, setWidths] = useState(() =>
    Object.fromEntries(columns.map((column) => [column.key, column.width || 140])),
  );
  const server = typeof onPage === 'function';
  const page = server ? pageProp || 1 : innerPage;
  const setPage = server ? onPage : setInnerPage;
  const total = server ? totalProp ?? rows.length : rows.length;
  const pages = Math.max(1, Math.ceil(total / pageSize));
  const slice = server ? rows : rows.slice((page - 1) * pageSize, page * pageSize);

  const style = useMemo(
    () => ({
      minWidth: columns.reduce((sum, column) => sum + (widths[column.key] || column.width || 140), 0),
    }),
    [columns, widths],
  );

  function startResize(event, column) {
    event.preventDefault();
    event.stopPropagation();
    const min = column.minWidth || 72;
    const origin = event.clientX;
    const start = widths[column.key] || column.width || 140;
    function move(next) {
      const width = Math.max(min, start + next.clientX - origin);
      setWidths((current) => ({ ...current, [column.key]: width }));
    }
    function up() {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
    }
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
  }

  return (
    <div className={freezeFirst ? 'dtable dtable--freeze' : 'dtable'}>
      <div className="dtable__scroll">
        <table style={style}>
          <thead>
            <tr>
              {columns.map((column) => (
                <th
                  key={column.key}
                  style={{ width: widths[column.key], minWidth: column.minWidth || 72 }}
                  className={column.numeric ? 'is-num' : undefined}
                >
                  {column.title}
                  <span
                    className="dtable__resize"
                    onPointerDown={(event) => startResize(event, column)}
                    role="separator"
                    aria-orientation="vertical"
                    aria-label={`调整${column.label || column.title}列宽`}
                  />
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr>
                <td colSpan={columns.length} className="dtable__empty">
                  正在加载，请稍等。
                </td>
              </tr>
            ) : slice.length === 0 ? (
              <tr>
                <td colSpan={columns.length} className="dtable__empty">
                  {empty}
                </td>
              </tr>
            ) : (
              slice.map((row, index) => (
                <tr key={row[rowKey] ?? index} className="dtable__row">
                  {columns.map((column) => (
                    <td key={column.key} className={column.numeric ? 'is-num' : column.mono ? 'is-mono' : undefined}>
                      {column.render ? column.render(row) : (row[column.key] ?? '—')}
                    </td>
                  ))}
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
      <Pager page={page} pages={pages} total={total} pageSize={pageSize} onPage={setPage} onPageSize={onPageSize} />
    </div>
  );
}
