import { useId } from 'react';
import { motion } from 'framer-motion';

const MotionSpan = motion.span;

const SPRING = { type: 'spring', duration: 0.35, bounce: 0.12 };

/** Pill segmented control with a sliding thumb. options: [value, label, count?] or {value,label,count,title}. */
export function Segmented({ options, value, onChange, size = 'md', block = false, square = false, className = '', ...rest }) {
  const id = useId();
  const radius = square ? 8 : 999;
  return (
    <div
      className={`${block ? 'grid auto-cols-fr grid-flow-col' : 'inline-flex'} isolate max-w-full gap-1 overflow-x-auto bg-gray-100 p-[3px] ${square ? 'rounded-[10px]' : 'rounded-full'} ${className}`}
      {...rest}
    >
      {options.map((option) => {
        const o = Array.isArray(option) ? { value: option[0], label: option[1], count: option[2] } : option;
        const on = o.value === value;
        return (
          <button
            key={String(o.value)}
            type="button"
            title={o.title}
            aria-pressed={on}
            onClick={() => onChange(o.value)}
            className={`relative flex items-center justify-center gap-1.5 whitespace-nowrap px-3 text-xs font-semibold transition-colors ${size === 'sm' ? 'h-7' : 'h-[30px]'} ${on ? 'text-ink' : 'text-gray-500 hover:text-ink'}`}
            style={{ borderRadius: radius }}
          >
            {on && (
              <MotionSpan
                layoutId={`seg-${id}`}
                transition={SPRING}
                className="absolute inset-0 -z-10 bg-white shadow-[0_1px_2px_rgba(11,18,32,0.08)]"
                style={{ borderRadius: radius }}
              />
            )}
            <span className="relative flex items-center gap-1.5">
              {o.label}
              {o.count !== undefined && <span className="text-[11px] tabular-nums text-gray-400">{o.count}</span>}
            </span>
          </button>
        );
      })}
    </div>
  );
}

export function ToggleTrack({ on }) {
  return (
    <span
      aria-hidden="true"
      className={`relative block h-5 w-[34px] flex-none rounded-full transition-colors duration-200 ${on ? 'bg-sky-500' : 'bg-gray-300'}`}
    >
      <span
        className={`absolute left-0.5 top-0.5 h-4 w-4 rounded-full bg-white shadow-[0_1px_2px_rgba(0,0,0,0.2)] transition-transform duration-200 ease-out ${on ? 'translate-x-3.5' : ''}`}
      />
    </span>
  );
}

export function Toggle({ checked, onChange, label, disabled }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={!!checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className="flex-none disabled:opacity-50"
    >
      <ToggleTrack on={checked} />
    </button>
  );
}

export function Progress({ value = 0, className = '', color }) {
  const pct = Math.max(0, Math.min(100, Number(value) || 0));
  return (
    <div className={`bar ${className}`} role="progressbar" aria-valuenow={Math.round(pct)} aria-valuemin={0} aria-valuemax={100}>
      <span style={{ scale: `${pct / 100} 1`, ...(color ? { background: color } : null) }} />
    </div>
  );
}

export function PageHeader({ title, sub, children, className = '' }) {
  return (
    <header className={`rise flex flex-wrap items-end gap-4 ${className}`}>
      <div className="min-w-[220px] flex-1">
        <h1 className="title-page">{title}</h1>
        {sub && <p className="mt-1 text-[13px] text-gray-500">{sub}</p>}
      </div>
      {children}
    </header>
  );
}

export function Spinner({ className = 'h-3 w-3' }) {
  return <span aria-hidden="true" className={`inline-block flex-none animate-spin rounded-full border-2 border-sky-200 border-t-sky-600 ${className}`} />;
}

export function EmptyBlock({ title, body, children }) {
  return (
    <div className="fade rounded-2xl border border-dashed border-gray-300 px-5 py-12 text-center">
      <div className="text-[15px] font-semibold">{title}</div>
      {body && <div className="mt-1 text-[13px] text-gray-500">{body}</div>}
      {children && <div className="mt-3 flex flex-wrap justify-center gap-1.5">{children}</div>}
    </div>
  );
}
