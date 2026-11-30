import type { ComponentPropsWithRef } from 'react';

export interface TextareaProps extends ComponentPropsWithRef<'textarea'> {
  mono?: boolean;
  bare?: boolean;
}

export function Textarea({
  mono = false,
  bare = false,
  className = '',
  ...props
}: TextareaProps) {
  const surfaceStyles = bare
    ? 'bg-transparent focus:outline-none'
    : 'rounded-[9px] bg-[var(--bg-surface)] dark:bg-[var(--bg-well)] border border-[var(--border-strong)] focus:outline-none focus:border-[var(--accent-primary)] focus-visible:shadow-[0_0_0_3px_var(--ring-accent)]';

  return (
    <textarea
      className={`w-full p-3.5 text-sm leading-relaxed text-[var(--text-primary)] placeholder:text-[var(--text-muted)] resize-y log-scroll transition-colors ${
        mono ? 'font-mono text-[12.5px] leading-[1.65]' : ''
      } ${surfaceStyles} ${className}`}
      {...props}
    />
  );
}
