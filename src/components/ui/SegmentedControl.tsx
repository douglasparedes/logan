import { useRef, type KeyboardEvent } from 'react';

export interface SegmentedOption<T extends string> {
  value: T;
  label: string;
}

export function SegmentedControl<T extends string>({
  options,
  value,
  onChange,
  ariaLabel,
  fullWidthOnMobile = false,
}: {
  options: SegmentedOption<T>[];
  value: T;
  onChange: (next: T) => void;
  ariaLabel: string;
  fullWidthOnMobile?: boolean;
}) {
  const buttonRefs = useRef<Array<HTMLButtonElement | null>>([]);

  const handleKeyDown = (event: KeyboardEvent<HTMLButtonElement>, index: number) => {
    if (options.length === 0) return;
    let nextIndex: number | null = null;
    if (event.key === 'ArrowRight' || event.key === 'ArrowDown') {
      nextIndex = (index + 1) % options.length;
    } else if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') {
      nextIndex = (index - 1 + options.length) % options.length;
    } else if (event.key === 'Home') {
      nextIndex = 0;
    } else if (event.key === 'End') {
      nextIndex = options.length - 1;
    }

    if (nextIndex !== null) {
      event.preventDefault();
      const target = options[nextIndex];
      onChange(target.value);
      buttonRefs.current[nextIndex]?.focus();
    }
  };

  return (
    <div
      role="radiogroup"
      aria-label={ariaLabel}
      className={`inline-flex items-center p-[3px] gap-[2px] rounded-[11px] bg-[var(--bg-well)] border border-[var(--border-subtle)] ${
        fullWidthOnMobile ? 'max-sm:flex max-sm:w-full' : ''
      }`}
    >
      {options.map((opt, idx) => {
        const active = opt.value === value;
        return (
          <button
            key={opt.value}
            ref={(el) => {
              buttonRefs.current[idx] = el;
            }}
            type="button"
            role="radio"
            tabIndex={active ? 0 : -1}
            aria-checked={active}
            onClick={() => onChange(opt.value)}
            onKeyDown={(e) => handleKeyDown(e, idx)}
            className={`min-h-[36px] max-md:min-h-[44px] px-3.5 py-1.5 text-[13px] font-semibold rounded-[8px] transition-colors duration-150 whitespace-nowrap shrink-0 logan-focus-ring cursor-pointer select-none ${
              fullWidthOnMobile ? 'max-sm:flex-1 max-sm:text-center' : ''
            } ${
              active
                ? 'bg-[var(--bg-elevated)] text-[var(--text-primary)] shadow-[inset_0_1px_0_var(--surface-highlight),0_0_0_1px_var(--border-strong)]'
                : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] active:bg-[var(--bg-elevated)]/60'
            }`}
          >
            {opt.label}
          </button>
        );
      })}
    </div>
  );
}
