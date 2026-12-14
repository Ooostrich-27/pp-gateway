import { Children, cloneElement, isValidElement, useId } from 'react';

function bind(node, invalid, describedBy) {
  if (!isValidElement(node)) return node;
  if (node.type === 'input' || node.type === 'textarea' || node.type === 'select') {
    return cloneElement(node, {
      'aria-invalid': invalid || undefined,
      'aria-describedby': describedBy,
    });
  }
  if (node.props?.children) {
    return cloneElement(node, undefined, Children.map(node.props.children, (child) => bind(child, invalid, describedBy)));
  }
  return node;
}

export default function Field({ label, hint, wide = false, invalid = false, error = '', children }) {
  const errorId = useId();
  const classes = ['field', wide ? 'wide' : '', invalid ? 'field--bad' : ''].filter(Boolean).join(' ');
  const describedBy = error ? errorId : undefined;
  return (
    <label className={classes}>
      <span className="field__name">
        {label}
        {hint ? <span className="field__hint">{hint}</span> : null}
      </span>
      <span className="field__box">{bind(children, invalid, describedBy)}</span>
      {error ? (
        <span className="field__error" id={errorId} role="alert">
          {error}
        </span>
      ) : null}
    </label>
  );
}
