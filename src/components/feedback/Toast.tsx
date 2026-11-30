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
      <CheckCircle2 className="w-4 h-4 mt-0.5 text-[var(--status-ok)] shrink-0" aria-hidden="true" />
    ) : toast.tone === 'error' ? (
      <AlertTriangle className="w-4 h-4 mt-0.5 text-[var(--status-error)] shrink-0" aria-hidden="true" />
    ) : toast.tone === 'warning' ? (
      <AlertTriangle className="w-4 h-4 mt-0.5 text-[var(--status-warn)] shrink-0" aria-hidden="true" />
    ) : (
      <Info className="w-4 h-4 mt-0.5 text-[var(--status-info)] shrink-0" aria-hidden="true" />
    );

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed bottom-[calc(4.85rem+max(env(safe-area-inset-bottom,0px),var(--safe-area-inset-bottom,0px)))] lg:bottom-5 right-4 left-4 lg:left-auto lg:max-w-md z-[45] flex items-center justify-between gap-2 pl-3.5 pr-1.5 py-2 rounded-[10px] bg-[var(--bg-elevated)] border border-[var(--border-strong)] text-[13px] text-[var(--text-primary)]"
    >
      <div className="flex items-start gap-2.5 min-w-0 py-1">
        {icon}
        <span className="break-words leading-snug">{toast.message}</span>
      </div>
      <button
        type="button"
        onClick={onDismiss}
        aria-label="Dismiss notification"
        className="min-h-[44px] min-w-[44px] md:min-h-[32px] md:min-w-[32px] inline-flex items-center justify-center rounded-[7px] text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-surface)] active:bg-[var(--bg-surface)] logan-focus-ring shrink-0 cursor-pointer transition-colors"
      >
        <X className="w-4 h-4" aria-hidden="true" />
      </button>
    </div>
  );
}
