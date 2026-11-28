import type { ComponentPropsWithRef, ReactNode } from 'react';

export interface InputProps extends ComponentPropsWithRef<'input'> {
  leadingIcon?: ReactNode;
  trailingAction?: ReactNode;
  mono?: boolean;
}

export function Input({
  leadingIcon,
  trailingAction,
  mono = false,
  className = '',
  ...props
}: InputProps) {
  if (!leadingIcon && !trailingAction) {
    return (
      <input
        className={`w-full min-h-[44px] md:min-h-[38px] px-3 py-2 rounded-md bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[#0e7c66] dark:focus:border-[#259d84] focus-visible:ring-1 focus-visible:ring-[#0e7c66] dark:focus-visible:ring-[#259d84] transition-colors ${
          mono ? 'font-mono text-xs sm:text-[13px]' : ''
        } ${className}`}
        {...props}
      />
    );
  }

  return (
    <div className="relative flex items-center w-full">
      {leadingIcon && (
        <span
          aria-hidden="true"
          className="absolute left-3 top-1/2 -translate-y-1/2 text-[var(--text-muted)] pointer-events-none flex items-center"
        >
          {leadingIcon}
        </span>
      )}
      <input
        className={`w-full min-h-[44px] md:min-h-[38px] py-2 rounded-md bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[#0e7c66] dark:focus:border-[#259d84] focus-visible:ring-1 focus-visible:ring-[#0e7c66] dark:focus-visible:ring-[#259d84] transition-colors ${
          leadingIcon ? 'pl-9' : 'pl-3'
        } ${trailingAction ? 'pr-10' : 'pr-3'} ${
          mono ? 'font-mono text-xs sm:text-[13px]' : ''
        } ${className}`}
        {...props}
      />
      {trailingAction && (
        <span className="absolute right-1.5 top-1/2 -translate-y-1/2 flex items-center">
          {trailingAction}
        </span>
      )}
    </div>
  );
}
