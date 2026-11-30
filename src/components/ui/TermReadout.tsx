import type { ReactNode } from 'react';

export type TermDotTone = 'ok' | 'warn' | 'error' | 'info' | 'neutral';

const DOT_CLASSES: Record<TermDotTone, string> = {
  ok: 'logan-dot-ok',
  warn: 'bg-[var(--status-warn)]',
  error: 'bg-[var(--status-error)]',
  info: 'bg-[var(--status-info)]',
  neutral: 'bg-[var(--text-muted)]',
};

export function TermReadout({
  children,
  className = '',
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={`surface-well font-mono text-[11.5px] sm:text-xs px-3.5 py-3 flex flex-col gap-2 ${className}`}
    >
      {children}
    </div>
  );
}

export function TermRow({
  label,
  value,
  dotTone = 'neutral',
}: {
  label: string;
  value: ReactNode;
  dotTone?: TermDotTone;
}) {
  return (
    <div className="flex items-start gap-2.5 text-[var(--text-muted)] min-w-0">
      <span
        className={`w-2 h-2 rounded-full shrink-0 mt-[5px] ${DOT_CLASSES[dotTone]}`}
        aria-hidden="true"
      />
      <span className="shrink-0">{label}</span>
      <span className="ml-auto font-medium text-[var(--text-primary)] text-right break-words min-w-0">
        {value}
      </span>
    </div>
  );
}
