import type { ReactNode } from 'react';

export type BadgeTone = 'neutral' | 'accent' | 'warning' | 'danger';

export interface BadgeProps {
  tone?: BadgeTone;
  mono?: boolean;
  className?: string;
  children: ReactNode;
}

const TONE_CLASSES: Record<BadgeTone, string> = {
  neutral:
    'bg-[var(--bg-elevated)] text-[var(--text-secondary)] border border-[var(--border-subtle)]',
  accent:
    'bg-[#0e7c66]/12 text-[#0e7c66] dark:bg-[#259d84]/15 dark:text-[#259d84] border border-[#0e7c66]/20 dark:border-[#259d84]/25',
  warning:
    'bg-amber-500/12 text-amber-800 dark:text-amber-300 border border-amber-500/25',
  danger:
    'bg-red-500/12 text-red-700 dark:text-red-300 border border-red-500/25',
};

export function Badge({
  tone = 'neutral',
  mono = false,
  className = '',
  children,
}: BadgeProps) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded text-xs font-medium whitespace-nowrap ${
        mono ? 'font-mono' : ''
      } ${TONE_CLASSES[tone]} ${className}`}
    >
      {children}
    </span>
  );
}
