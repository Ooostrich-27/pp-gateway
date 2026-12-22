import { useEffect, useLayoutEffect, useRef } from 'react';

const GAP = 6;
const EDGE = 8;

function place(node, anchor, align, limit) {
  const rect = anchor.getBoundingClientRect();
  node.style.minWidth = `${Math.min(rect.width, window.innerWidth - EDGE * 2)}px`;
  node.style.maxHeight = 'none';
  const wanted = Math.min(node.offsetHeight, limit);
  const below = window.innerHeight - rect.bottom - GAP - EDGE;
  const above = rect.top - GAP - EDGE;
  const up = wanted > below && above > below;
  const height = Math.min(wanted, Math.max(96, up ? above : below));
  const left = align === 'end' ? rect.right - node.offsetWidth : rect.left;
  node.style.maxHeight = `${height}px`;
  node.style.top = `${up ? rect.top - GAP - height : rect.bottom + GAP}px`;
  node.style.left = `${Math.max(EDGE, Math.min(left, window.innerWidth - node.offsetWidth - EDGE))}px`;
}

/* 用浏览器的 popover 放到最上层，表格的滚动区和对话框都挡不住它。 */
export default function Popover({ anchor, onClose, align = 'start', limit = 420, className = '', children, ...rest }) {
  const ref = useRef(null);
  const close = useRef(onClose);
  close.current = onClose;

  useLayoutEffect(() => {
    const node = ref.current;
    if (!node.matches(':popover-open')) node.showPopover();
    const update = () => anchor.current && place(node, anchor.current, align, limit);
    update();
    const onScroll = (event) => {
      if (!node.contains(event.target)) update();
    };
    const observer = new ResizeObserver(update);
    observer.observe(anchor.current);
    window.addEventListener('resize', update);
    window.addEventListener('scroll', onScroll, true);
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', update);
      window.removeEventListener('scroll', onScroll, true);
    };
  }, [anchor, align, limit]);

  useEffect(() => {
    const node = ref.current;
    (node.querySelector('[data-autofocus]') || node).focus({ preventScroll: true });
    function onDown(event) {
      if (node.contains(event.target) || anchor.current?.contains(event.target)) return;
      close.current();
    }
    function onKey(event) {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      event.stopPropagation();
      close.current();
      anchor.current?.focus();
    }
    document.addEventListener('mousedown', onDown, true);
    document.addEventListener('keydown', onKey, true);
    return () => {
      document.removeEventListener('mousedown', onDown, true);
      document.removeEventListener('keydown', onKey, true);
    };
  }, [anchor]);

  return (
    <div ref={ref} popover="manual" tabIndex={-1} className={`float ${className}`} {...rest}>
      {children}
    </div>
  );
}
