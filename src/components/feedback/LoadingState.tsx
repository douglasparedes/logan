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
      <div className="w-10 h-10 rounded-[10px] bg-[var(--bg-surface)] border border-[var(--border-subtle)] flex items-center justify-center">
        <Loader2
          className="w-5 h-5 text-[var(--accent-primary)] animate-spin motion-reduce:animate-none"
          aria-hidden="true"
        />
      </div>
      <div className="space-y-1 max-w-sm">
        <div className="text-sm font-medium text-[var(--text-primary)]">{title}</div>
        {subtitle && (
          <p className="text-xs text-[var(--text-secondary)] leading-relaxed">{subtitle}</p>
        )}
      </div>
    </div>
  );
}
