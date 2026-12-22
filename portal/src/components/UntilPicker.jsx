import { useState } from 'react';
import { dateOf, isoAfter, isoOf, sayUntil } from '../lib/until.js';
import Icon from './Icon.jsx';

const QUICK = [7, 14, 30];
const WEEK = ['一', '二', '三', '四', '五', '六', '日'];

function daysOf(year, month) {
  const lead = (new Date(year, month, 1).getDay() + 6) % 7;
  const count = new Date(year, month + 1, 0).getDate();
  return { lead, days: Array.from({ length: count }, (_, index) => new Date(year, month, index + 1)) };
}

export default function UntilPicker({ value, onChange }) {
  const today = isoOf(new Date());
  const [view, setView] = useState(() => {
    const date = value ? dateOf(value) : new Date();
    return { year: date.getFullYear(), month: date.getMonth() };
  });
  const { lead, days } = daysOf(view.year, view.month);
  const first = view.year === new Date().getFullYear() && view.month === new Date().getMonth();

  function turn(step) {
    const next = new Date(view.year, view.month + step, 1);
    setView({ year: next.getFullYear(), month: next.getMonth() });
  }

  function pick(iso) {
    onChange(iso);
    if (iso) {
      const date = dateOf(iso);
      setView({ year: date.getFullYear(), month: date.getMonth() });
    }
  }

  return (
    <div className="until">
      <div className="until__quick" role="group" aria-label="常用期限">
        {QUICK.map((count) => (
          <button key={count} type="button" aria-pressed={value === isoAfter(count)} onClick={() => pick(isoAfter(count))}>
            {count} 天
          </button>
        ))}
        <button type="button" aria-pressed={value === ''} onClick={() => pick('')}>
          不限
        </button>
      </div>
      <div className="until__month">
        <button type="button" className="btn btn--icon" aria-label="上个月" disabled={first} onClick={() => turn(-1)}>
          <Icon name="left" size={14} />
        </button>
        <span aria-live="polite">
          {view.year} 年 {view.month + 1} 月
        </span>
        <button type="button" className="btn btn--icon" aria-label="下个月" onClick={() => turn(1)}>
          <Icon name="right" size={14} />
        </button>
      </div>
      <div className="until__grid">
        {WEEK.map((name) => (
          <span key={name} aria-hidden="true">
            {name}
          </span>
        ))}
        {days.map((date, index) => {
          const iso = isoOf(date);
          return (
            <button
              key={iso}
              type="button"
              style={index === 0 ? { gridColumnStart: lead + 1 } : undefined}
              disabled={iso < today}
              data-today={iso === today}
              aria-pressed={iso === value}
              aria-label={`${date.getMonth() + 1} 月 ${date.getDate()} 日`}
              onClick={() => pick(iso)}
            >
              {date.getDate()}
            </button>
          );
        })}
      </div>
      <p className="until__say">{sayUntil(value)}</p>
    </div>
  );
}
