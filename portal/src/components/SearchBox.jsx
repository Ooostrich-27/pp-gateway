import { useEffect, useRef, useState } from 'react';
import Icon from './Icon.jsx';

/* 停下输入就搜，不用再点按钮。 */
export default function SearchBox({ label, placeholder, onSearch }) {
  const [text, setText] = useState('');
  const last = useRef('');
  const search = useRef(onSearch);
  search.current = onSearch;

  useEffect(() => {
    const next = text.trim();
    if (next === last.current) return undefined;
    const timer = window.setTimeout(
      () => {
        last.current = next;
        search.current(next);
      },
      next ? 300 : 0,
    );
    return () => window.clearTimeout(timer);
  }, [text]);

  return (
    <div className="search" role="search">
      <Icon name="search" />
      <input type="search" value={text} onChange={(event) => setText(event.target.value)} placeholder={placeholder} aria-label={label} />
    </div>
  );
}
