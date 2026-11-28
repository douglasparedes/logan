import { CheckCircle2, AlertTriangle, Info, X } from 'lucide-react';

export interface ToastMessage {
  id: string;
  tone: 'success' | 'warning' | 'info' | 'error';
  message: string;
}

export function ToastBanner({
  toast,
  onDismiss,
}: {
  toast: ToastMessage | null;
  onDismiss: () => void;
}) {
  if (!toast) return null;

  const icon =
    toast.tone === 'success' ? (
      <CheckCircle2 className="w-4 h-4 sm:w-3.5 sm:h-3.5 mt-0.5 text-[#0e7c66] dark:text-[#259d84] shrink-0" />
    ) : toast.tone === 'error' ? (
      <AlertTriangle className="w-4 h-4 sm:w-3.5 sm:h-3.5 mt-0.5 text-red-600 dark:text-red-400 shrink-0" />
    ) : toast.tone === 'warning' ? (
      <AlertTriangle className="w-4 h-4 sm:w-3.5 sm:h-3.5 mt-0.5 text-amber-600 dark:text-amber-400 shrink-0" />
    ) : (
      <Info className="w-4 h-4 sm:w-3.5 sm:h-3.5 mt-0.5 text-[var(--text-secondary)] shrink-0" />
    );

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed bottom-[calc(4.75rem+env(safe-area-inset-bottom,0px))] md:bottom-5 right-4 left-4 md:left-auto md:max-w-md z-[45] flex items-start justify-between gap-2 pl-3.5 pr-1.5 py-2 rounded-md bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-xs text-[var(--text-primary)]"
    >
      <div className="flex items-start gap-2 min-w-0 py-1">
        {icon}
        <span className="break-words leading-relaxed">{toast.message}</span>
      </div>
      <button
        type="button"
        onClick={onDismiss}
        aria-label="Dismiss notification"
        className="min-h-[40px] min-w-[40px] md:min-h-[28px] md:min-w-[28px] inline-flex items-center justify-center rounded text-[var(--text-muted)] hover:text-[var(--text-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0e7c66] dark:focus-visible:ring-[#259d84] shrink-0 cursor-pointer"
      >
        <X className="w-3.5 h-3.5" />
      </button>
    </div>
  );
}
