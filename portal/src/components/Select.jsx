import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';

function placeList(rect) {
  const gap = 6;
  const max = 260;
  const below = window.innerHeight - rect.bottom - gap - 8;
  const above = rect.top - gap - 8;
  const openUp = below < 160 && above > below;
  const maxHeight = Math.max(96, Math.min(max, openUp ? above : below));
  const top = openUp ? Math.max(8, rect.top - gap - maxHeight) : rect.bottom + gap;
  const width = Math.min(Math.max(rect.width, 140), window.innerWidth - 16);
  const left = Math.min(Math.max(8, rect.left), Math.max(8, window.innerWidth - width - 8));
  return { top, left, width, maxHeight };
}

export default function Select({ value, onChange, options, placeholder = '选择', disabled = false, 'aria-label': ariaLabel }) {
  const listId = useId();
  const root = useRef(null);
  const buttonRef = useRef(null);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const [box, setBox] = useState(null);
  const selected = options.find((option) => String(option.value) === String(value));

  function measure() {
    const rect = buttonRef.current?.getBoundingClientRect();
    if (rect) setBox(placeList(rect));
  }

  useLayoutEffect(() => {
    if (!open) return undefined;
    measure();
    function onScroll(event) {
      if (root.current?.contains(event.target)) return;
      measure();
    }
    window.addEventListener('resize', measure);
    window.addEventListener('scroll', onScroll, true);
    return () => {
      window.removeEventListener('resize', measure);
      window.removeEventListener('scroll', onScroll, true);
    };
  }, [open, options.length]);

  useEffect(() => {
    if (!open) return undefined;
    const index = options.findIndex((option) => String(option.value) === String(value));
    setActive(index < 0 ? 0 : index);
    queueMicrotask(() => root.current?.querySelector('[role="listbox"]')?.focus());
    function onDoc(event) {
      if (!root.current?.contains(event.target)) setOpen(false);
    }
    function onKey(event) {
      if (event.key === 'Escape') {
        event.preventDefault();
        setOpen(false);
        buttonRef.current?.focus();
      }
    }
    document.addEventListener('mousedown', onDoc);
    window.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDoc);
      window.removeEventListener('keydown', onKey);
    };
  }, [open, options, value]);

  function choose(option) {
    onChange(option.value);
    setOpen(false);
  }

  function reveal() {
    measure();
    setOpen(true);
  }

  function onButtonKey(event) {
    if (disabled) return;
    if (event.key === 'ArrowDown' || event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      reveal();
    }
  }

  function onListKey(event) {
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      setActive((index) => Math.min(options.length - 1, index + 1));
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      setActive((index) => Math.max(0, index - 1));
    } else if (event.key === 'Enter') {
      event.preventDefault();
      const option = options[active];
      if (option) choose(option);
    } else if (event.key === 'Home') {
      event.preventDefault();
      setActive(0);
    } else if (event.key === 'End') {
      event.preventDefault();
      setActive(options.length - 1);
    }
  }

  return (
    <div className={`select${open ? ' select--open' : ''}`} ref={root}>
      <button
        ref={buttonRef}
        type="button"
        className="select__button"
        disabled={disabled}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={listId}
        aria-label={ariaLabel}
        onClick={() => (open ? setOpen(false) : reveal())}
        onKeyDown={onButtonKey}
      >
        <span className={selected ? '' : 'select__placeholder'}>{selected ? selected.label : placeholder}</span>
        <svg viewBox="0 0 16 16" width="12" height="12" aria-hidden="true">
          <path d="M4 6l4 4 4-4" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
        </svg>
      </button>
      {open && box ? (
        <ul
          id={listId}
          className="select__list"
          role="listbox"
          tabIndex={-1}
          style={{ top: box.top, left: box.left, width: box.width, maxHeight: box.maxHeight }}
          onKeyDown={onListKey}
        >
          {options.map((option, index) => (
            <li key={String(option.value)} role="presentation">
              <button
                type="button"
                role="option"
                className="select__option"
                aria-selected={String(option.value) === String(value)}
                data-active={index === active ? 'true' : undefined}
                onMouseEnter={() => setActive(index)}
                onClick={() => choose(option)}
              >
                {option.label}
              </button>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
