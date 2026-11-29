import type { ReactNode } from 'react';

export interface KeyValueRowProps {
  label: string;
  value: ReactNode;
  mono?: boolean;
  className?: string;
}

export function KeyValueRow({
  label,
  value,
  mono = false,
  className = '',
}: KeyValueRowProps) {
  return (
    <div
      className={`flex items-center justify-between gap-3 py-2 text-[13px] border-t border-[var(--border-subtle)] first:border-t-0 first:pt-0 last:pb-0 ${className}`}
    >
      <span className="text-[var(--text-muted)] shrink-0">{label}</span>
      <span
        className={`text-[var(--text-primary)] text-right min-w-0 break-words ${
          mono ? 'font-mono text-xs tabular-nums' : 'font-medium'
        }`}
      >
        {value}
      </span>
    </div>
  );
}
