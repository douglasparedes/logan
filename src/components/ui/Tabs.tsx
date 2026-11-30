import { useRef, type KeyboardEvent } from 'react';

export interface TabOption<T extends string> {
  value: T;
  label: string;
  count?: number;
}

export interface TabsProps<T extends string> {
  options: TabOption<T>[];
  value: T;
  onChange: (next: T) => void;
  ariaLabel: string;
  idPrefix?: string;
}

export function Tabs<T extends string>({
  options,
  value,
  onChange,
  ariaLabel,
  idPrefix = 'logan-tab',
}: TabsProps<T>) {
  const buttonRefs = useRef<Array<HTMLButtonElement | null>>([]);

  const handleKeyDown = (event: KeyboardEvent<HTMLButtonElement>, index: number) => {
    if (options.length === 0) return;
    let nextIndex: number | null = null;

    if (event.key === 'ArrowRight') {
      nextIndex = (index + 1) % options.length;
    } else if (event.key === 'ArrowLeft') {
      nextIndex = (index - 1 + options.length) % options.length;
    } else if (event.key === 'Home') {
      nextIndex = 0;
    } else if (event.key === 'End') {
      nextIndex = options.length - 1;
    }

    if (nextIndex !== null) {
      event.preventDefault();
      const nextOpt = options[nextIndex];
      onChange(nextOpt.value);
      buttonRefs.current[nextIndex]?.focus();
    }
  };

  return (
    <div
      role="tablist"
      aria-label={ariaLabel}
      className="flex items-center p-[3px] gap-1 rounded-[11px] bg-[var(--bg-well)] border border-[var(--border-subtle)] overflow-x-auto no-scrollbar"
    >
      {options.map((opt, idx) => {
        const active = opt.value === value;
        return (
          <button
            key={opt.value}
            ref={(el) => {
              buttonRefs.current[idx] = el;
            }}
            id={`${idPrefix}-tab-${opt.value}`}
            type="button"
            role="tab"
            tabIndex={active ? 0 : -1}
            aria-selected={active}
            aria-controls={`${idPrefix}-panel-${opt.value}`}
            onClick={() => onChange(opt.value)}
            onKeyDown={(e) => handleKeyDown(e, idx)}
            className={`flex-1 min-w-0 min-h-[44px] md:min-h-[38px] px-2 sm:px-3 py-1.5 rounded-[8px] text-xs sm:text-[13px] font-semibold whitespace-nowrap transition-colors logan-focus-ring cursor-pointer inline-flex items-center justify-center gap-1.5 select-none ${
              active
                ? 'bg-[var(--bg-elevated)] text-[var(--text-primary)] shadow-[inset_0_1px_0_var(--surface-highlight),0_0_0_1px_var(--border-strong)]'
                : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] active:bg-[var(--bg-elevated)]/60'
            }`}
          >
            <span>{opt.label}</span>
            {typeof opt.count === 'number' && (
              <span
                className={`px-1.5 py-0.5 rounded-[5px] font-mono text-[11px] tabular-nums leading-none ${
                  active
                    ? 'bg-[var(--accent-soft)] text-[var(--accent-primary)]'
                    : 'bg-[var(--bg-elevated)] text-[var(--text-muted)]'
                }`}
              >
                {opt.count}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}
