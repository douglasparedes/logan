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
    : 'rounded-md bg-[var(--bg-surface)] border border-[var(--border-subtle)] focus:outline-none focus:border-[#0e7c66] dark:focus:border-[#259d84] focus-visible:ring-1 focus-visible:ring-[#0e7c66] dark:focus-visible:ring-[#259d84]';

  return (
    <textarea
      className={`w-full p-3.5 text-sm leading-relaxed text-[var(--text-primary)] placeholder:text-[var(--text-muted)] resize-y log-scroll transition-colors ${
        mono ? 'font-mono text-[13px]' : ''
      } ${surfaceStyles} ${className}`}
      {...props}
    />
  );
}
