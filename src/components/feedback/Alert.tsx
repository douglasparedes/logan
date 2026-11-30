import type { ReactNode } from 'react';
import { AlertCircle, AlertTriangle, CheckCircle2, Info } from 'lucide-react';

export type AlertTone = 'info' | 'success' | 'warning' | 'error';

export interface AlertProps {
  tone?: AlertTone;
  title?: string;
  children: ReactNode;
  action?: ReactNode;
  className?: string;
}

const STYLES: Record<AlertTone, { container: string; iconColor: string; Icon: typeof Info }> = {
  info: {
    container:
      'bg-[var(--status-info-soft)] border-[color-mix(in_srgb,var(--status-info)_24%,transparent)]',
    iconColor: 'text-[var(--status-info)]',
    Icon: Info,
  },
  success: {
    container:
      'bg-[var(--status-ok-soft)] border-[color-mix(in_srgb,var(--status-ok)_26%,transparent)]',
    iconColor: 'text-[var(--status-ok)]',
    Icon: CheckCircle2,
  },
  warning: {
    container:
      'bg-[var(--status-warn-soft)] border-[color-mix(in_srgb,var(--status-warn)_26%,transparent)]',
    iconColor: 'text-[var(--status-warn)]',
    Icon: AlertTriangle,
  },
  error: {
    container:
      'bg-[var(--status-error-soft)] border-[color-mix(in_srgb,var(--status-error)_26%,transparent)]',
    iconColor: 'text-[var(--status-error)]',
    Icon: AlertCircle,
  },
};

export function Alert({
  tone = 'info',
  title,
  children,
  action,
  className = '',
}: AlertProps) {
  const { container, iconColor, Icon } = STYLES[tone];
  return (
    <div
      role={tone === 'error' || tone === 'warning' ? 'alert' : 'status'}
      className={`rounded-[10px] border p-3.5 flex items-start justify-between gap-3 ${container} ${className}`}
    >
      <div className="flex items-start gap-2.5 min-w-0">
        <Icon className={`w-4 h-4 mt-0.5 shrink-0 ${iconColor}`} aria-hidden="true" />
        <div className="space-y-0.5 text-xs sm:text-[13px] leading-relaxed min-w-0">
          {title && <div className="font-semibold text-[var(--text-primary)]">{title}</div>}
          <div className="text-[var(--text-secondary)] break-words">{children}</div>
        </div>
      </div>
      {action && <div className="shrink-0">{action}</div>}
    </div>
  );
}
