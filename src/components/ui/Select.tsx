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
      className={`min-h-[44px] md:min-h-[36px] px-3 py-1.5 rounded-md bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-sm md:text-xs text-[var(--text-primary)] focus:outline-none focus:border-[#0e7c66] dark:focus:border-[#259d84] focus-visible:ring-1 focus-visible:ring-[#0e7c66] dark:focus-visible:ring-[#259d84] transition-colors cursor-pointer ${className}`}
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
