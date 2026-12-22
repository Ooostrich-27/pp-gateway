import { Fragment, useRef, useState } from 'react';
import Icon from './Icon.jsx';
import Popover from './Popover.jsx';

/* 一行里次要的操作收进这里。危险的放最后，用线隔开。 */
export default function Menu({ label, items, disabled = false }) {
  const anchor = useRef(null);
  const [open, setOpen] = useState(false);

  function onKey(event) {
    if (event.key === 'Tab') setOpen(false);
    const step = event.key === 'ArrowDown' ? 1 : event.key === 'ArrowUp' ? -1 : 0;
    if (!step) return;
    event.preventDefault();
    const nodes = [...event.currentTarget.querySelectorAll('[role="menuitem"]')];
    const next = (nodes.indexOf(document.activeElement) + step + nodes.length) % nodes.length;
    nodes[next].focus();
  }

  return (
    <>
      <button
        ref={anchor}
        type="button"
        className="btn btn--icon"
        aria-label={label}
        aria-haspopup="menu"
        aria-expanded={open}
        disabled={disabled}
        onClick={() => setOpen((value) => !value)}
      >
        <Icon name="more" />
      </button>
      {open ? (
        <Popover anchor={anchor} align="end" onClose={() => setOpen(false)} role="menu" aria-label={label} onKeyDown={onKey}>
          {items.map((item, index) => (
            <Fragment key={item.label}>
              {item.danger && index > 0 ? <hr /> : null}
              <button
                type="button"
                role="menuitem"
                className={item.danger ? 'option option--danger' : 'option'}
                data-autofocus={index === 0 ? '' : undefined}
                onClick={() => {
                  setOpen(false);
                  anchor.current?.focus();
                  item.onSelect();
                }}
              >
                <Icon name={item.icon} />
                <span>{item.label}</span>
              </button>
            </Fragment>
          ))}
        </Popover>
      ) : null}
    </>
  );
}
