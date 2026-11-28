import {
  AlertTriangle,
  Check,
  Copy,
  Download,
  FileText,
  Share2,
  ShieldCheck,
  Terminal,
} from 'lucide-react';
import { useState } from 'react';
import type {
  EvidenceExportFormat,
  SharePreviewPayload,
} from '../../core/services/shareService';
import { Badge } from '../ui/Badge';
import { Button } from '../ui/Button';
import { Drawer } from '../ui/Drawer';

export interface SharePreviewModalProps {
  open: boolean;
  preview: SharePreviewPayload | null;
  evidenceFormat?: EvidenceExportFormat;
  onChangeEvidenceFormat?: (format: EvidenceExportFormat) => void;
  includeFixPromptExcerpts?: boolean;
  onChangeIncludeFixPromptExcerpts?: (include: boolean) => void;
  onConfirmShare: () => Promise<void> | void;
  onDownload: () => void;
  onCopy: () => Promise<void> | void;
  onClose: () => void;
}

export function SharePreviewModal({
  open,
  preview,
  evidenceFormat = 'txt',
  onChangeEvidenceFormat,
  includeFixPromptExcerpts = true,
  onChangeIncludeFixPromptExcerpts,
  onConfirmShare,
  onDownload,
  onCopy,
  onClose,
}: SharePreviewModalProps) {
  const [isSharing, setIsSharing] = useState(false);
  const [copiedJustNow, setCopiedJustNow] = useState(false);

  if (!preview) return null;

  const totalRedactions = preview.priorRedactionCount + preview.additionalShareRedactions;
  const isEvidence = preview.kind === 'evidence';
  const isFixPrompt = preview.kind === 'fix_prompt';

  const modalTitle = isEvidence
    ? 'Preview evidence export'
    : isFixPrompt
      ? 'Preview AI agent fix prompt'
      : 'Preview investigation result';

  const summaryLabel = isEvidence
    ? 'Sanitized supporting log excerpts'
    : isFixPrompt
      ? 'AI coding agent remediation prompt'
      : 'Structured diagnosis summary';

  const handleShareClick = async () => {
    setIsSharing(true);
    try {
      await onConfirmShare();
    } finally {
      setIsSharing(false);
    }
  };

  const handleCopyClick = async () => {
    await onCopy();
    setCopiedJustNow(true);
    window.setTimeout(() => setCopiedJustNow(false), 2000);
  };

  return (
    <Drawer
      open={open}
      title={modalTitle}
      onClose={onClose}
    >
      <div className="space-y-4 pt-1">
        {/* Summary & Privacy Metadata */}
        <div className="rounded-md bg-[var(--bg-canvas)] border border-[var(--border-subtle)] p-3 space-y-2 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-semibold text-[var(--text-primary)]">
              {summaryLabel}
            </span>
            <Badge tone="accent" mono>
              {preview.filename}
            </Badge>
          </div>

          <dl className="grid grid-cols-2 gap-x-3 gap-y-1.5 text-[var(--text-secondary)] pt-1 border-t border-[var(--border-subtle)]">
            <div>
              <dt className="text-[var(--text-muted)]">Evidence entries</dt>
              <dd className="font-mono text-[var(--text-primary)] tabular-nums">
                {preview.evidenceIncludedCount} of {preview.totalEvidenceCount} included
              </dd>
            </div>
            <div>
              <dt className="text-[var(--text-muted)]">Secret redaction</dt>
              <dd className="font-mono text-[var(--text-primary)] tabular-nums">
                {totalRedactions > 0
                  ? `${totalRedactions} exposure${totalRedactions === 1 ? '' : 's'} masked`
                  : '0 exposures detected'}
              </dd>
            </div>
          </dl>

          {preview.additionalShareRedactions > 0 && (
            <div className="flex items-start gap-1.5 text-amber-700 dark:text-amber-300 pt-1">
              <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" aria-hidden="true" />
              <span>
                Final outbound scan masked {preview.additionalShareRedactions} additional sensitive
                pattern{preview.additionalShareRedactions === 1 ? '' : 's'} before export.
              </span>
            </div>
          )}

          {(preview.omittedEvidenceCount > 0 || preview.wasTruncated) && (
            <div className="text-[var(--text-muted)] pt-0.5">
              {preview.omittedEvidenceCount > 0
                ? `${preview.omittedEvidenceCount} unselected evidence item${
                    preview.omittedEvidenceCount === 1 ? '' : 's'
                  } omitted from this export.`
                : 'Analysis used a bounded context window; full raw log is excluded.'}
            </div>
          )}

          <div className="flex items-center gap-1.5 text-[#0e7c66] dark:text-[#259d84] pt-0.5">
            <ShieldCheck className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span>
              Original unredacted logs and local filesystem paths are never included.
            </span>
          </div>
        </div>

        {/* Excerpt Inclusion Toggle for AI Coding Agent Fix Prompt */}
        {isFixPrompt && onChangeIncludeFixPromptExcerpts && (
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="font-medium text-[var(--text-secondary)]">
              Prompt evidence context
            </span>
            <div
              role="group"
              aria-label="Prompt evidence inclusion"
              className="inline-flex rounded-md border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-0.5"
            >
              {[
                { include: true, label: 'With sanitized excerpts' },
                { include: false, label: 'Diagnosis only' },
              ].map((opt) => {
                const active = includeFixPromptExcerpts === opt.include;
                return (
                  <button
                    key={opt.label}
                    type="button"
                    onClick={() => onChangeIncludeFixPromptExcerpts(opt.include)}
                    className={`min-h-[36px] px-2.5 rounded text-xs font-medium cursor-pointer transition-colors ${
                      active
                        ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] border border-[var(--border-subtle)]'
                        : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Format Switcher for Evidence Exports */}
        {isEvidence && onChangeEvidenceFormat && (
          <div className="flex items-center justify-between gap-2 text-xs">
            <span className="font-medium text-[var(--text-secondary)]">Export file format</span>
            <div
              role="group"
              aria-label="Evidence file format"
              className="inline-flex rounded-md border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-0.5"
            >
              {(['txt', 'md'] as const).map((fmt) => {
                const active = evidenceFormat === fmt;
                return (
                  <button
                    key={fmt}
                    type="button"
                    onClick={() => onChangeEvidenceFormat(fmt)}
                    className={`min-h-[34px] px-3 rounded text-xs font-mono font-medium cursor-pointer transition-colors ${
                      active
                        ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] border border-[var(--border-subtle)]'
                        : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    .{fmt}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Exact Outbound Content Preview */}
        <div className="space-y-1.5">
          <div className="flex items-center justify-between text-xs text-[var(--text-muted)]">
            <span>Exact outbound content preview</span>
            <span className="font-mono tabular-nums">
              {preview.content.length.toLocaleString()} chars
            </span>
          </div>
          <pre className="rounded-md bg-[var(--bg-canvas)] border border-[var(--border-subtle)] p-3 font-mono text-[11.5px] leading-relaxed text-[var(--text-primary)] max-h-[150px] sm:max-h-[240px] overflow-auto whitespace-pre-wrap break-words log-scroll">
            {preview.content}
          </pre>
        </div>

        {/* Explicit User-Initiated Share & Fallback Actions */}
        <div className="space-y-2 pt-1">
          {isFixPrompt ? (
            <>
              <Button size="md" fullWidth onClick={handleCopyClick}>
                {copiedJustNow ? (
                  <>
                    <Check
                      className="w-4 h-4 text-[#0e7c66] dark:text-[#259d84]"
                      aria-hidden="true"
                    />
                    <span>Fix prompt copied to clipboard</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-4 h-4" aria-hidden="true" />
                    <span>Copy prompt for AI code agent</span>
                  </>
                )}
              </Button>

              <div className="grid grid-cols-2 gap-2">
                <Button
                  variant="secondary"
                  size="sm"
                  fullWidth
                  disabled={isSharing || preview.content.trim().length === 0}
                  onClick={handleShareClick}
                >
                  <Terminal className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>{isSharing ? 'Sharing...' : 'Share prompt'}</span>
                </Button>

                <Button variant="secondary" size="sm" fullWidth onClick={onDownload}>
                  <Download className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Download (.md)</span>
                </Button>
              </div>
            </>
          ) : (
            <>
              <Button
                size="md"
                fullWidth
                disabled={isSharing || preview.content.trim().length === 0}
                onClick={handleShareClick}
              >
                {isEvidence ? (
                  <FileText className="w-4 h-4" aria-hidden="true" />
                ) : (
                  <Share2 className="w-4 h-4" aria-hidden="true" />
                )}
                <span>
                  {isSharing
                    ? 'Opening share sheet...'
                    : isEvidence
                      ? 'Share sanitized evidence'
                      : 'Share investigation result'}
                </span>
              </Button>

              <div className="grid grid-cols-2 gap-2">
                <Button variant="secondary" size="sm" fullWidth onClick={onDownload}>
                  <Download className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Download ({isEvidence ? `.${evidenceFormat}` : '.md'})</span>
                </Button>

                <Button variant="secondary" size="sm" fullWidth onClick={handleCopyClick}>
                  {copiedJustNow ? (
                    <>
                      <Check
                        className="w-3.5 h-3.5 text-[#0e7c66] dark:text-[#259d84]"
                        aria-hidden="true"
                      />
                      <span>Copied</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Copy text</span>
                    </>
                  )}
                </Button>
              </div>
            </>
          )}
        </div>
      </div>
    </Drawer>
  );
}
