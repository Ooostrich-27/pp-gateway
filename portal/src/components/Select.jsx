import { useEffect, useId, useRef, useState } from 'react';
import Icon from './Icon.jsx';
import Popover from './Popover.jsx';

export default function Select({ value, onChange, options, placeholder = '选择', disabled = false, 'aria-label': ariaLabel }) {
  const listId = useId();
  const buttonRef = useRef(null);
  const listRef = useRef(null);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const selected = options.find((option) => String(option.value) === String(value));

  useEffect(() => {
    if (open) listRef.current?.children[active]?.scrollIntoView({ block: 'nearest' });
  }, [open, active]);

  function show() {
    const index = options.findIndex((option) => String(option.value) === String(value));
    setActive(Math.max(0, index));
    setOpen(true);
  }

  function choose(option) {
    onChange(option.value);
    setOpen(false);
    buttonRef.current?.focus();
  }

  function onListKey(event) {
    const last = options.length - 1;
    const moves = {
      ArrowDown: Math.min(last, active + 1),
      ArrowUp: Math.max(0, active - 1),
      Home: 0,
      End: last,
    };
    if (event.key in moves) {
      event.preventDefault();
      setActive(moves[event.key]);
    } else if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      if (options[active]) choose(options[active]);
    } else if (event.key === 'Tab') {
      setOpen(false);
    }
  }

  return (
    <div className="select">
      <button
        ref={buttonRef}
        type="button"
        className="select__button"
        disabled={disabled}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? listId : undefined}
        aria-label={ariaLabel ? `${ariaLabel}：${selected?.label ?? placeholder}` : undefined}
        onClick={() => (open ? setOpen(false) : show())}
        onKeyDown={(event) => {
          if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
            event.preventDefault();
            show();
          }
        }}
      >
        <span className={selected ? undefined : 'select__placeholder'}>{selected ? selected.label : placeholder}</span>
        <Icon name="down" size={14} />
      </button>
      {open ? (
        <Popover anchor={buttonRef} onClose={() => setOpen(false)} limit={300}>
          <div
            ref={listRef}
            id={listId}
            role="listbox"
            tabIndex={-1}
            data-autofocus
            aria-label={ariaLabel}
            aria-activedescendant={`${listId}-${active}`}
            style={{ outline: 'none' }}
            onKeyDown={onListKey}
          >
            {options.map((option, index) => {
              const on = String(option.value) === String(value);
              return (
                <div
                  key={String(option.value)}
                  id={`${listId}-${index}`}
                  role="option"
                  className="option"
                  aria-selected={on}
                  data-active={index === active}
                  onMouseEnter={() => setActive(index)}
                  onClick={() => choose(option)}
                >
                  <span>{option.label}</span>
                  {on ? <Icon name="check" size={14} /> : null}
                </div>
              );
            })}
          </div>
        </Popover>
      ) : null}
    </div>
  );
}
