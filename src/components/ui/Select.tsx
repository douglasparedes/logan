import type { ComponentPropsWithRef } from 'react';

export interface SelectOption<T extends string | number> {
  value: T;
  label: string;
}

export interface SelectProps extends ComponentPropsWithRef<'select'> {
  options?: Array<SelectOption<string | number>>;
}

export function Select({ options, children, className = '', ...props }: SelectProps) {
  return (
    <select
      className={`min-h-[48px] md:min-h-[40px] px-3 py-1.5 rounded-[9px] bg-[var(--bg-surface)] dark:bg-[var(--bg-well)] border border-[var(--border-strong)] text-sm md:text-[13px] text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent-primary)] focus-visible:shadow-[0_0_0_3px_var(--ring-accent)] transition-colors cursor-pointer ${className}`}
      {...props}
    >
      {options
        ? options.map((opt) => (
            <option key={String(opt.value)} value={opt.value}>
              {opt.label}
            </option>
          ))
        : children}
    </select>
  );
}
