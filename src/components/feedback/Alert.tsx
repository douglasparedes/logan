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

const STYLES: Record<AlertTone, { border: string; iconColor: string; Icon: typeof Info }> = {
  info: {
    border: 'border-[var(--border-subtle)] bg-[var(--bg-surface)]',
    iconColor: 'text-[var(--text-secondary)]',
    Icon: Info,
  },
  success: {
    border: 'border-[#0e7c66]/30 dark:border-[#259d84]/30 bg-[#0e7c66]/[0.05] dark:bg-[#259d84]/[0.07]',
    iconColor: 'text-[#0e7c66] dark:text-[#259d84]',
    Icon: CheckCircle2,
  },
  warning: {
    border: 'border-amber-500/30 bg-amber-500/[0.06]',
    iconColor: 'text-amber-600 dark:text-amber-400',
    Icon: AlertTriangle,
  },
  error: {
    border: 'border-red-500/30 bg-red-500/[0.06]',
    iconColor: 'text-red-600 dark:text-red-400',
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
  const { border, iconColor, Icon } = STYLES[tone];
  return (
    <div
      role={tone === 'error' || tone === 'warning' ? 'alert' : 'status'}
      className={`rounded-md border p-3.5 flex items-start justify-between gap-3 ${border} ${className}`}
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
