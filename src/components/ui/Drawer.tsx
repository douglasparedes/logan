import { useEffect, useId, useRef, type ReactNode } from 'react';
import { X } from 'lucide-react';
import { registerModalCloseHandler, trapFocusInContainer } from '../../utils/modalStack';

export interface DrawerProps {
  open: boolean;
  title: string;
  onClose: () => void;
  children: ReactNode;
}

export function Drawer({ open, title, onClose, children }: DrawerProps) {
  const titleId = useId();
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const closeBtnRef = useRef<HTMLButtonElement | null>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    if (!open) return;
    const previousOverflow = document.body.style.overflow;
    const previouslyFocused = document.activeElement as HTMLElement | null;
    document.body.style.overflow = 'hidden';

    const unregisterBack = registerModalCloseHandler(() => onCloseRef.current());

    const timer = window.setTimeout(() => {
      closeBtnRef.current?.focus();
    }, 0);

    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onCloseRef.current();
        return;
      }
      trapFocusInContainer(e, dialogRef.current);
    };
    window.addEventListener('keydown', handleKey);

    return () => {
      unregisterBack();
      window.clearTimeout(timer);
      document.body.style.overflow = previousOverflow;
      window.removeEventListener('keydown', handleKey);
      previouslyFocused?.focus?.();
    };
  }, [open]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 !m-0 z-[60] flex items-end sm:items-center justify-center sm:p-4 bg-[var(--scrim)]"
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        ref={dialogRef}
        className="w-full sm:max-w-lg logan-sheet sm:rounded-[16px] sm:shadow-none bg-[var(--bg-surface)] border-t sm:border border-[var(--border-strong)] px-4 pt-3 pb-[calc(1.25rem+max(env(safe-area-inset-bottom,0px),var(--safe-area-inset-bottom,0px)))] sm:p-5 flex flex-col max-h-[85dvh]"
      >
        <div
          aria-hidden="true"
          className="w-9 h-1 rounded-full bg-[var(--border-strong)] mx-auto mb-2.5 sm:hidden shrink-0"
        />
        <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-[var(--border-subtle)] shrink-0">
          <h2 id={titleId} className="text-[15px] sm:text-base font-semibold text-[var(--text-primary)]">
            {title}
          </h2>
          <button
            ref={closeBtnRef}
            type="button"
            onClick={onClose}
            aria-label="Close panel"
            className="min-h-[44px] min-w-[44px] sm:min-h-[36px] sm:min-w-[36px] inline-flex items-center justify-center rounded-[8px] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-elevated)] active:bg-[var(--bg-elevated)] logan-focus-ring cursor-pointer transition-colors"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>
        <div className="overflow-y-auto overflow-x-hidden pt-3.5 min-h-0 log-scroll">{children}</div>
      </div>
    </div>
  );
}
