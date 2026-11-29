import type { ComponentPropsWithRef, ReactNode } from 'react';

export interface InputProps extends ComponentPropsWithRef<'input'> {
  leadingIcon?: ReactNode;
  trailingAction?: ReactNode;
  mono?: boolean;
  invalid?: boolean;
}

export function Input({
  leadingIcon,
  trailingAction,
  mono = false,
  invalid = false,
  className = '',
  ...props
}: InputProps) {
  const borderClass = invalid
    ? 'border-[var(--status-error)] focus:border-[var(--status-error)]'
    : 'border-[var(--border-strong)] focus:border-[var(--accent-primary)]';

  const baseInput = `w-full min-h-[48px] md:min-h-[40px] py-2 rounded-[9px] bg-[var(--bg-surface)] dark:bg-[var(--bg-well)] border ${borderClass} text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus-visible:shadow-[0_0_0_3px_var(--ring-accent)] transition-colors ${
    mono ? 'font-mono text-[13px]' : ''
  }`;

  if (!leadingIcon && !trailingAction) {
    return <input className={`${baseInput} px-3 ${className}`} {...props} />;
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
        className={`${baseInput} ${leadingIcon ? 'pl-9' : 'pl-3'} ${
          trailingAction ? 'pr-11' : 'pr-3'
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
