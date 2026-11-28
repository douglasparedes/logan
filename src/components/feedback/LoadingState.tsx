import { Loader2 } from 'lucide-react';

export interface LoadingStateProps {
  title: string;
  subtitle?: string;
}

export function LoadingState({ title, subtitle }: LoadingStateProps) {
  return (
    <div
      role="status"
      aria-live="polite"
      className="py-12 px-4 flex flex-col items-center justify-center text-center space-y-3"
    >
      <Loader2
        className="w-5 h-5 text-[#0e7c66] dark:text-[#259d84] animate-spin"
        aria-hidden="true"
      />
      <div className="space-y-1 max-w-sm">
        <div className="text-sm font-medium text-[var(--text-primary)]">{title}</div>
        {subtitle && (
          <p className="text-xs text-[var(--text-secondary)] leading-relaxed">{subtitle}</p>
        )}
      </div>
    </div>
  );
}
