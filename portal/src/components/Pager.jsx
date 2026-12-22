import { PAGE_LIMIT_OPTIONS } from '../lib/format.js';
import Icon from './Icon.jsx';
import Select from './Select.jsx';

const SMALLEST = Number(PAGE_LIMIT_OPTIONS[0].value);

/* 一页放得下就不出现。每页条数和翻页放在一起。 */
export default function Pager({ page, pages, total, pageSize, onPage, onPageSize }) {
  if (!total || (pages <= 1 && !(onPageSize && total > SMALLEST))) return null;
  const from = (page - 1) * pageSize + 1;
  const to = Math.min(page * pageSize, total);
  return (
    <div className="pager">
      <p className="pager__range">
        第 {from} 到 {to} 条，共 {total} 条
      </p>
      <div className="flex items-center gap-1.5">
        {onPageSize ? (
          <div className="mr-1.5 w-34 max-sm:hidden">
            <Select
              aria-label="每页条数"
              value={String(pageSize)}
              onChange={(value) => onPageSize(Number(value))}
              options={PAGE_LIMIT_OPTIONS}
            />
          </div>
        ) : null}
        <button type="button" className="btn btn--icon" aria-label="上一页" disabled={page <= 1} onClick={() => onPage(page - 1)}>
          <Icon name="left" />
        </button>
        <button type="button" className="btn btn--icon" aria-label="下一页" disabled={page >= pages} onClick={() => onPage(page + 1)}>
          <Icon name="right" />
        </button>
      </div>
    </div>
  );
}
