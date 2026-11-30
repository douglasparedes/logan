import type { ReactNode } from 'react';
import { Badge } from './Badge';

export interface ClaimCardProps {
  variant: 'fact' | 'hypothesis';
  invalid?: boolean;
  title?: string;
  body: ReactNode;
  badge?: ReactNode;
  meta?: ReactNode;
  citations?: ReactNode;
  footer?: ReactNode;
  className?: string;
}

/**
 * Enforces the core epistemic distinction:
 * - `fact`: solid green-tinted container (unless `invalid`, then error-tinted)
 * - `hypothesis`: dashed amber container (never fact styling; unless `invalid`, then error-tinted)
 */
export function ClaimCard({
  variant,
  invalid = false,
  title,
  body,
  badge,
  meta,
  citations,
  footer,
  className = '',
}: ClaimCardProps) {
  const surfaceClass = invalid
    ? 'logan-claim-invalid'
    : variant === 'fact'
      ? 'logan-fact'
      : 'logan-hypothesis';

  const defaultBadge =
    variant === 'fact' ? (
      invalid ? (
        <Badge tone="danger">Unverified citation</Badge>
      ) : (
        <Badge tone="ok">Verified evidence</Badge>
      )
    ) : invalid ? (
      <Badge tone="danger">Unverified hypothesis</Badge>
    ) : (
      <Badge tone="warning">Hypothesis</Badge>
    );

  return (
    <div className={`${surfaceClass} p-3.5 sm:p-4 space-y-2.5 ${className}`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2 min-w-0">
          {badge ?? defaultBadge}
          {variant === 'hypothesis' && !invalid && (
            <Badge tone="outline">Not proven</Badge>
          )}
        </div>
        {meta && <div className="flex flex-wrap items-center gap-2 shrink-0">{meta}</div>}
      </div>

      {title && (
        <h3 className="text-[14.5px] font-semibold text-[var(--text-primary)] leading-snug">
          {title}
        </h3>
      )}

      <div className="text-[13.5px] text-[var(--text-secondary)] leading-relaxed">{body}</div>

      {citations && <div className="pt-0.5">{citations}</div>}
      {footer && <div className="pt-0.5">{footer}</div>}
    </div>
  );
}
