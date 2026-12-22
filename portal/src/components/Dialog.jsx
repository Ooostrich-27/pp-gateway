import { useId, useLayoutEffect, useRef, useState } from 'react';
import Icon from './Icon.jsx';

export default function Dialog({ title, wide = false, onClose, children }) {
  const ref = useRef(null);
  const titleId = useId();

  /* 关闭要赶在节点移除之前，焦点才能回到打开它的按钮上。 */
  useLayoutEffect(() => {
    const node = ref.current;
    if (!node.open) node.showModal();
    (node.querySelector('form input, form textarea') || node.querySelector('.dialog__foot button'))?.focus();
    return () => node.close();
  }, []);

  return (
    <dialog
      ref={ref}
      className={wide ? 'dialog dialog--wide' : 'dialog'}
      aria-labelledby={titleId}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onMouseDown={(event) => {
        if (event.target === ref.current) onClose();
      }}
    >
      <header className="dialog__head">
        <h2 id={titleId}>{title}</h2>
        <button type="button" className="btn btn--icon" aria-label="关闭" onClick={onClose}>
          <Icon name="close" />
        </button>
      </header>
      <div className="dialog__body">{children}</div>
    </dialog>
  );
}

/* 表单和确认共用：提交、等待、出错都在这里，页面只管传 run。 */
export function ActionDialog({ title, action, busy = '正在处理', danger = false, wide = false, run, onClose, children }) {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');

  async function onSubmit(event) {
    event.preventDefault();
    if (pending) return;
    setPending(true);
    setError('');
    try {
      await run(event.currentTarget);
      onClose();
    } catch (err) {
      setError(err.message);
      setPending(false);
    }
  }

  return (
    <Dialog title={title} wide={wide} onClose={pending ? () => {} : onClose}>
      <form onSubmit={onSubmit}>
        {children}
        {error ? (
          <p className="note note--bad" role="alert">
            {error}
          </p>
        ) : null}
        <div className="dialog__foot">
          <button type="button" className="btn" disabled={pending} onClick={onClose}>
            取消
          </button>
          <button type="submit" className={danger ? 'btn btn--danger' : 'btn btn--primary'} disabled={pending}>
            {pending ? busy : action}
          </button>
        </div>
      </form>
    </Dialog>
  );
}
