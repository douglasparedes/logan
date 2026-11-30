import {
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
import { Alert } from '../feedback/Alert';
import { Badge } from '../ui/Badge';
import { Button } from '../ui/Button';
import { Drawer } from '../ui/Drawer';
import { KeyValueRow } from '../ui/KeyValueRow';
import { SectionHeader } from '../ui/SectionHeader';
import { SegmentedControl } from '../ui/SegmentedControl';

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

  const scopeBlurb = isEvidence
    ? 'Selected sanitized log excerpts only. Original unredacted logs and local filesystem paths are never included.'
    : isFixPrompt
      ? 'Handoff prompt for Claude Code, Cursor, Antigravity, Copilot, or Codex. Original unredacted logs and local filesystem paths are never included.'
      : 'Structured investigation summary only. Original unredacted logs and local filesystem paths are never included.';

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
    <Drawer open={open} title={modalTitle} onClose={onClose}>
      <div className="space-y-4 pt-1">
        {/* Header summary + privacy scope callout */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs font-semibold text-[var(--text-primary)]">{summaryLabel}</span>
          <Badge tone="accent" mono>
            {preview.filename}
          </Badge>
        </div>

        <Alert tone="success">
          <span>{scopeBlurb}</span>
        </Alert>

        {/* Excerpt Inclusion Toggle for AI Coding Agent Fix Prompt */}
        {isFixPrompt && onChangeIncludeFixPromptExcerpts && (
          <div className="space-y-1.5">
            <span className="logan-section-label block">Prompt evidence context</span>
            <SegmentedControl
              ariaLabel="Prompt evidence inclusion"
              fullWidthOnMobile
              value={includeFixPromptExcerpts ? 'with_excerpts' : 'diagnosis_only'}
              onChange={(v) => onChangeIncludeFixPromptExcerpts(v === 'with_excerpts')}
              options={[
                { value: 'with_excerpts', label: 'With sanitized excerpts' },
                { value: 'diagnosis_only', label: 'Diagnosis only' },
              ]}
            />
          </div>
        )}

        {/* Format Switcher for Evidence Exports */}
        {isEvidence && onChangeEvidenceFormat && (
          <div className="flex items-center justify-between gap-3">
            <span className="logan-section-label">Export file format</span>
            <SegmentedControl
              ariaLabel="Evidence file format"
              value={evidenceFormat}
              onChange={(v) => onChangeEvidenceFormat(v)}
              options={[
                { value: 'txt', label: '.txt' },
                { value: 'md', label: '.md' },
              ]}
            />
          </div>
        )}

        {/* Exact Outbound Content Preview */}
        <div className="space-y-2">
          <SectionHeader
            as="h3"
            title="Exact outgoing content"
            right={
              <span className="font-mono text-[11px] text-[var(--text-muted)] tabular-nums">
                {preview.content.length.toLocaleString()} chars
              </span>
            }
          />
          <pre className="surface-well p-3 font-mono text-[11.5px] leading-relaxed text-[var(--text-primary)] max-h-[160px] sm:max-h-[240px] overflow-auto whitespace-pre-wrap break-words log-scroll">
            {preview.content}
          </pre>
        </div>

        {/* Outbound Safety & Counts Summary */}
        <div className="surface-card px-3.5 py-2.5">
          <KeyValueRow
            label="Final secret scan"
            value={
              <span className="inline-flex items-center gap-1.5 text-[var(--status-ok)] font-mono text-xs tabular-nums">
                <ShieldCheck className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>
                  {totalRedactions > 0
                    ? `${totalRedactions} exposure${totalRedactions === 1 ? '' : 's'} masked`
                    : '0 exposures detected'}
                </span>
              </span>
            }
          />
          <KeyValueRow
            label="Evidence entries"
            value={`${preview.evidenceIncludedCount} of ${preview.totalEvidenceCount} included`}
            mono
          />
          {(preview.omittedEvidenceCount > 0 || preview.wasTruncated) && (
            <KeyValueRow
              label="Scope note"
              value={
                preview.omittedEvidenceCount > 0
                  ? `${preview.omittedEvidenceCount} unselected item${
                      preview.omittedEvidenceCount === 1 ? '' : 's'
                    } omitted`
                  : 'Bounded context window'
              }
            />
          )}
          <KeyValueRow label="Raw log" value="Never included" />
        </div>

        {preview.additionalShareRedactions > 0 && (
          <Alert tone="warning">
            Final outbound scan masked {preview.additionalShareRedactions} additional sensitive
            pattern{preview.additionalShareRedactions === 1 ? '' : 's'} before export.
          </Alert>
        )}

        {/* Explicit User-Initiated Share & Fallback Actions */}
        <div className="space-y-2.5 pt-1">
          {isFixPrompt ? (
            <>
              <Button size="lg" fullWidth onClick={handleCopyClick}>
                {copiedJustNow ? (
                  <>
                    <Check className="w-4 h-4" aria-hidden="true" />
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
                  size="md"
                  fullWidth
                  disabled={isSharing || preview.content.trim().length === 0}
                  onClick={handleShareClick}
                >
                  <Terminal className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>{isSharing ? 'Sharing...' : 'Share prompt'}</span>
                </Button>

                <Button variant="secondary" size="md" fullWidth onClick={onDownload}>
                  <Download className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Download (.md)</span>
                </Button>
              </div>
            </>
          ) : (
            <>
              <Button
                size="lg"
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
                <Button variant="secondary" size="md" fullWidth onClick={onDownload}>
                  <Download className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Download ({isEvidence ? `.${evidenceFormat}` : '.md'})</span>
                </Button>

                <Button variant="secondary" size="md" fullWidth onClick={handleCopyClick}>
                  {copiedJustNow ? (
                    <>
                      <Check
                        className="w-3.5 h-3.5 text-[var(--status-ok)]"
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

          <p className="text-[11px] text-[var(--text-muted)] text-center leading-relaxed">
            Opens the Android share sheet on mobile. Desktop supports download, copy, or browser
            share.
          </p>
        </div>
      </div>
    </Drawer>
  );
}
