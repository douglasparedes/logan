import {
  Copy,
  Download,
  FileText,
  Plus,
  Share2,
  Terminal,
  Trash2,
} from 'lucide-react';
import { ConfirmDialog } from '../../../components/ui/ConfirmDialog';
import { Drawer } from '../../../components/ui/Drawer';

interface ReportActionsDrawerProps {
  actionsOpen: boolean;
  confirmDeleteOpen: boolean;
  hasDelete: boolean;
  onCloseActions: () => void;
  onOpenFixPrompt: () => void;
  onOpenShareResult: () => void;
  onOpenShareEvidence: () => void;
  onCopyMarkdown: () => void;
  onExportMarkdown: () => void;
  onExportJson: () => void;
  onAnalyzeAnother: () => void;
  onRequestDelete: () => void;
  onCancelDelete: () => void;
  onConfirmDelete: () => void;
}

const ACTION_ROW_CLASS =
  'w-full min-h-[48px] px-3.5 py-2.5 flex items-center gap-3 text-left text-xs sm:text-sm font-medium text-[var(--text-primary)] hover:bg-[var(--bg-elevated)] active:bg-[var(--bg-elevated)] logan-focus-ring cursor-pointer transition-colors';

export function ReportActionsDrawer({
  actionsOpen,
  confirmDeleteOpen,
  hasDelete,
  onCloseActions,
  onOpenFixPrompt,
  onOpenShareResult,
  onOpenShareEvidence,
  onCopyMarkdown,
  onExportMarkdown,
  onExportJson,
  onAnalyzeAnother,
  onRequestDelete,
  onCancelDelete,
  onConfirmDelete,
}: ReportActionsDrawerProps) {
  return (
    <>
      <Drawer open={actionsOpen} title="Report & export actions" onClose={onCloseActions}>
        <div className="space-y-3">
          <div className="surface-list">
            <button
              type="button"
              onClick={() => {
                onCloseActions();
                onOpenFixPrompt();
              }}
              className={ACTION_ROW_CLASS}
            >
              <Terminal
                className="w-4 h-4 text-[var(--accent-primary)] shrink-0"
                aria-hidden="true"
              />
              <span>Share AI code agent fix prompt</span>
            </button>

            <button
              type="button"
              onClick={() => {
                onCloseActions();
                onOpenShareResult();
              }}
              className={ACTION_ROW_CLASS}
            >
              <Share2 className="w-4 h-4 text-[var(--text-secondary)] shrink-0" aria-hidden="true" />
              <span>Share investigation result</span>
            </button>

            <button
              type="button"
              onClick={() => {
                onCloseActions();
                onOpenShareEvidence();
              }}
              className={ACTION_ROW_CLASS}
            >
              <FileText
                className="w-4 h-4 text-[var(--text-secondary)] shrink-0"
                aria-hidden="true"
              />
              <span>Share supporting evidence</span>
            </button>

            <button
              type="button"
              onClick={() => {
                onCloseActions();
                onCopyMarkdown();
              }}
              className={ACTION_ROW_CLASS}
            >
              <Copy className="w-4 h-4 text-[var(--text-secondary)] shrink-0" aria-hidden="true" />
              <span>Copy report (Markdown)</span>
            </button>

            <button
              type="button"
              onClick={() => {
                onCloseActions();
                onExportMarkdown();
              }}
              className={ACTION_ROW_CLASS}
            >
              <Download
                className="w-4 h-4 text-[var(--text-secondary)] shrink-0"
                aria-hidden="true"
              />
              <span>Export full sanitized report (.md)</span>
            </button>

            <button
              type="button"
              onClick={() => {
                onCloseActions();
                onExportJson();
              }}
              className={ACTION_ROW_CLASS}
            >
              <Download
                className="w-4 h-4 text-[var(--text-secondary)] shrink-0"
                aria-hidden="true"
              />
              <span>Export structured JSON (.json)</span>
            </button>

            <button
              type="button"
              onClick={() => {
                onCloseActions();
                onAnalyzeAnother();
              }}
              className={ACTION_ROW_CLASS}
            >
              <Plus className="w-4 h-4 text-[var(--text-secondary)] shrink-0" aria-hidden="true" />
              <span>Investigate another log</span>
            </button>
          </div>

          {hasDelete && (
            <button
              type="button"
              onClick={() => {
                onCloseActions();
                onRequestDelete();
              }}
              className="w-full min-h-[48px] px-3.5 rounded-[10px] border flex items-center gap-3 text-xs sm:text-sm font-medium text-[var(--status-error)] hover:opacity-90 active:opacity-80 logan-focus-ring cursor-pointer transition-opacity"
              style={{
                backgroundColor: 'var(--status-error-soft)',
                borderColor: 'color-mix(in srgb, var(--status-error) 30%, transparent)',
              }}
            >
              <Trash2 className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>Delete saved investigation</span>
            </button>
          )}
        </div>
      </Drawer>

      <ConfirmDialog
        open={confirmDeleteOpen}
        title="Delete saved investigation?"
        description="This permanently deletes the investigation, trace, verification report, and local redaction records from this device."
        confirmLabel="Delete permanently"
        destructive
        onCancel={onCancelDelete}
        onConfirm={onConfirmDelete}
      />
    </>
  );
}
