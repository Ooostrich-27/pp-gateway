export function Rows({ children, label }) {
  return (
    <ul className="divide-y divide-line-soft border-y border-line-soft" aria-label={label}>
      {children}
    </ul>
  );
}

/* 一行：左边头像或图标，中间标题和一行说明，右边操作。 */
export function Row({ lead, title, tags, meta, end, dim = false }) {
  return (
    <li className="flex min-h-15 items-center gap-3.5 px-1 py-2.5">
      {lead}
      <div className={dim ? 'min-w-0 flex-1 opacity-60' : 'min-w-0 flex-1'}>
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <strong className="text-[15px] font-medium">{title}</strong>
          {tags}
        </div>
        {meta ? <p className="truncate text-note text-faint">{meta}</p> : null}
      </div>
      {end ? <div className="flex flex-none items-center gap-1.5">{end}</div> : null}
    </li>
  );
}
