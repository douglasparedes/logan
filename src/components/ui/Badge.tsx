import type { ReactNode } from 'react';

export type BadgeTone = 'neutral' | 'accent' | 'warning' | 'danger' | 'info' | 'ok' | 'outline';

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
    'bg-[var(--accent-soft)] text-[var(--accent-primary)] border border-[color-mix(in_srgb,var(--accent-primary)_24%,transparent)]',
  ok: 'bg-[var(--status-ok-soft)] text-[var(--status-ok)] border border-[color-mix(in_srgb,var(--status-ok)_24%,transparent)]',
  warning:
    'bg-[var(--status-warn-soft)] text-[var(--status-warn)] border border-[color-mix(in_srgb,var(--status-warn)_26%,transparent)]',
  danger:
    'bg-[var(--status-error-soft)] text-[var(--status-error)] border border-[color-mix(in_srgb,var(--status-error)_26%,transparent)]',
  info: 'bg-[var(--status-info-soft)] text-[var(--status-info)] border border-[color-mix(in_srgb,var(--status-info)_24%,transparent)]',
  outline:
    'bg-transparent text-[var(--text-secondary)] border border-[var(--border-strong)]',
};

export function Badge({
  tone = 'neutral',
  mono = false,
  className = '',
  children,
}: BadgeProps) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 min-h-[22px] max-w-full px-2 py-0.5 rounded-[5px] text-[11px] font-semibold tracking-[0.01em] whitespace-nowrap truncate ${
        mono ? 'font-mono' : ''
      } ${TONE_CLASSES[tone]} ${className}`}
    >
      {children}
    </span>
  );
}
