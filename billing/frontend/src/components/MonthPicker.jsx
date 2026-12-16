import React, { useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, CalendarDays } from 'lucide-react';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const pad = (n) => String(n).padStart(2, '0');
const nowKey = () => {
  const d = new Date();
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}`;
};

function shift(key, by) {
  const [y, m] = key.split('-').map(Number);
  const d = new Date(y, m - 1 + by, 1);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}`;
}

function label(key) {
  if (key === 'all') return 'All months';
  const [y, m] = key.split('-').map(Number);
  return `${new Date(y, m - 1, 1).toLocaleString('en-GB', { month: 'long' })} ${y}`;
}

/**
 * Month picker: ‹ [December 2026 ▾] ›, opening a year + 12-month grid.
 * `value` is "YYYY-MM" or "all"; `withData` is a Set of months that have jobs.
 */
export default function MonthPicker({ value, onChange, withData = new Set() }) {
  const [open, setOpen] = useState(false);
  const current = nowKey();
  const [year, setYear] = useState(() => Number((value === 'all' ? current : value).slice(0, 4)));
  const box = useRef(null);

  useEffect(() => {
    if (!open) return undefined;
    setYear(Number((value === 'all' ? current : value).slice(0, 4)));
    const onDown = (e) => box.current && !box.current.contains(e.target) && setOpen(false);
    const onKey = (e) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps

  const base = value === 'all' ? current : value;
  const canNext = value !== 'all' && shift(base, 1) <= current;
  const thisYear = Number(current.slice(0, 4));

  const pick = (key) => {
    onChange(key);
    setOpen(false);
  };

  return (
    <div className="month-picker" ref={box}>
      <button type="button" className="mp-arrow" onClick={() => onChange(shift(base, -1))} title="Previous month">
        <ChevronLeft size={16} />
      </button>
      <button type="button" className="mp-current" onClick={() => setOpen((o) => !o)} aria-expanded={open}>
        <CalendarDays size={15} />
        {label(value)}
      </button>
      <button
        type="button"
        className="mp-arrow"
        onClick={() => canNext && onChange(shift(base, 1))}
        disabled={!canNext}
        title="Next month"
      >
        <ChevronRight size={16} />
      </button>

      {open && (
        <div className="mp-pop" role="dialog" aria-label="Choose month">
          <div className="mp-year">
            <button type="button" className="mp-arrow" onClick={() => setYear((y) => y - 1)} title="Previous year">
              <ChevronLeft size={16} />
            </button>
            <strong>{year}</strong>
            <button
              type="button"
              className="mp-arrow"
              onClick={() => setYear((y) => y + 1)}
              disabled={year >= thisYear}
              title="Next year"
            >
              <ChevronRight size={16} />
            </button>
          </div>

          <div className="mp-grid">
            {MONTHS.map((m, i) => {
              const key = `${year}-${pad(i + 1)}`;
              const future = key > current;
              return (
                <button
                  type="button"
                  key={key}
                  className={`mp-month ${key === value ? 'active' : ''} ${key === current ? 'now' : ''}`}
                  disabled={future}
                  onClick={() => pick(key)}
                  title={withData.has(key) ? `${label(key)} · has jobs` : label(key)}
                >
                  {m}
                  {withData.has(key) && <span className="mp-dot" />}
                </button>
              );
            })}
          </div>

          <div className="mp-foot">
            <button type="button" onClick={() => pick(current)}>This month</button>
            <button type="button" className={value === 'all' ? 'active' : ''} onClick={() => pick('all')}>
              All months
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
