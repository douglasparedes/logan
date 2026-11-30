import { useEffect, useRef } from 'react';
import { Trash2 } from 'lucide-react';
import { registerModalCloseHandler, trapFocusInContainer } from '../../utils/modalStack';
import { Button } from './Button';

export interface ConfirmDialogProps {
  open: boolean;
  title: string;
  description: string;
  confirmLabel?: string;
  cancelLabel?: string;
  destructive?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

export function ConfirmDialog({
  open,
  title,
  description,
  confirmLabel = 'Confirm',
  cancelLabel = 'Cancel',
  destructive = false,
  onConfirm,
  onCancel,
}: ConfirmDialogProps) {
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const cancelBtnRef = useRef<HTMLButtonElement | null>(null);
  const onCancelRef = useRef(onCancel);
  onCancelRef.current = onCancel;

  useEffect(() => {
    if (!open) return;
    const previousOverflow = document.body.style.overflow;
    const previouslyFocused = document.activeElement as HTMLElement | null;
    document.body.style.overflow = 'hidden';

    const unregisterBack = registerModalCloseHandler(() => onCancelRef.current());

    const focusTimer = window.setTimeout(() => {
      cancelBtnRef.current?.focus();
    }, 0);

    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onCancelRef.current();
        return;
      }
      trapFocusInContainer(e, dialogRef.current);
    };
    window.addEventListener('keydown', handleKey);
    return () => {
      unregisterBack();
      window.clearTimeout(focusTimer);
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
      aria-labelledby="confirm-dialog-title"
      aria-describedby="confirm-dialog-description"
      onClick={(e) => {
        if (e.target === e.currentTarget) onCancel();
      }}
    >
      <div
        ref={dialogRef}
        className="w-full sm:max-w-md logan-sheet sm:rounded-[16px] sm:shadow-none bg-[var(--bg-surface)] border-t sm:border border-[var(--border-strong)] px-5 pt-3.5 pb-[calc(1.25rem+max(env(safe-area-inset-bottom,0px),var(--safe-area-inset-bottom,0px)))] sm:p-5 space-y-5"
      >
        <div
          aria-hidden="true"
          className="w-9 h-1 rounded-full bg-[var(--border-strong)] mx-auto sm:hidden"
        />
        <div className="space-y-2.5">
          <div className="flex items-center gap-3">
            {destructive && (
              <div className="w-9 h-9 rounded-[9px] bg-[var(--status-error-soft)] border border-[color-mix(in_srgb,var(--status-error)_28%,transparent)] flex items-center justify-center text-[var(--status-error)] shrink-0">
                <Trash2 className="w-4 h-4" aria-hidden="true" />
              </div>
            )}
            <h2
              id="confirm-dialog-title"
              className="text-[17px] sm:text-base font-semibold text-[var(--text-primary)]"
            >
              {title}
            </h2>
          </div>
          <p
            id="confirm-dialog-description"
            className="text-sm sm:text-[13px] leading-relaxed text-[var(--text-secondary)]"
          >
            {description}
          </p>
        </div>
        <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2">
          <Button
            ref={cancelBtnRef}
            variant="secondary"
            size="md"
            onClick={onCancel}
            className="w-full sm:w-auto"
          >
            {cancelLabel}
          </Button>
          <Button
            variant={destructive ? 'danger' : 'primary'}
            size="md"
            onClick={onConfirm}
            className="w-full sm:w-auto"
          >
            {confirmLabel}
          </Button>
        </div>
      </div>
    </div>
  );
}
