import {
  ArrowLeft,
  Bookmark,
  BookmarkCheck,
  Copy,
  MoreHorizontal,
  Plus,
  Share2,
  Terminal,
  Trash2,
} from 'lucide-react';
import type { InvestigationResult } from '../../../core/domain/investigationTypes';
import type { AnalysisResult, SeverityLevel } from '../../../core/domain/types';
import { Alert } from '../../../components/feedback/Alert';
import { Badge } from '../../../components/ui/Badge';
import { Button } from '../../../components/ui/Button';
import {
  InferenceSourceBadge,
  SeverityBadge,
  formatRelativeOrDate,
} from '../../../components/ui/SeverityLabel';
import {
  ConfidenceBars,
  InvestigationStatusBadge,
  VerificationStatusPill,
  formatElapsedCompact,
} from './reportHelpers';

interface ReportHeaderProps {
  result: AnalysisResult;
  investigation: InvestigationResult;
  severityForBadge: SeverityLevel;
  activeModelLabel: string;
  analyzedTimestamp: string;
  isSaved: boolean;
  onBack?: () => void;
  onSave: () => void;
  onAnalyzeAnother: () => void;
  onCopyDiagnosis: () => void;
  onOpenFixPrompt: () => void;
  onOpenShareResult: () => void;
  onOpenActionsDrawer: () => void;
  onRequestDelete?: () => void;
}

export function ReportHeader({
  result,
  investigation,
  severityForBadge,
  activeModelLabel,
  analyzedTimestamp,
  isSaved,
  onBack,
  onSave,
  onAnalyzeAnother,
  onCopyDiagnosis,
  onOpenFixPrompt,
  onOpenShareResult,
  onOpenActionsDrawer,
  onRequestDelete,
}: ReportHeaderProps) {
  const elapsedLabel = formatElapsedCompact(
    investigation.inference.elapsedMs ?? result.elapsedMs
  );

  return (
    <div className="space-y-4">
      {result.isSampleData && (
        <Alert tone="warning" title="Sample diagnostic report">
          This report displays sample preview data rather than live model inference.
        </Alert>
      )}

      <header className="space-y-4 pb-5 border-b border-[var(--border-subtle)]">
        {/* Top breadcrumb + primary header actions */}
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex items-center gap-2 text-xs text-[var(--text-muted)] min-w-0">
            {onBack && (
              <button
                type="button"
                onClick={onBack}
                className="hidden lg:inline-flex items-center gap-1 pr-2.5 border-r border-[var(--border-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] active:text-[var(--text-primary)] logan-focus-ring rounded-[6px] cursor-pointer transition-colors"
              >
                <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Back</span>
              </button>
            )}
            <span className="logan-section-label">Investigation result</span>
            <span aria-hidden="true">·</span>
            <time dateTime={analyzedTimestamp} className="font-mono text-[11px] tabular-nums">
              {formatRelativeOrDate(analyzedTimestamp)}
            </time>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button size="sm" variant="secondary" onClick={onOpenFixPrompt}>
              <Terminal className="w-3.5 h-3.5" aria-hidden="true" />
              <span>AI fix prompt</span>
            </Button>

            <Button size="sm" variant="primary" onClick={onOpenShareResult}>
              <Share2 className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Share result</span>
            </Button>

            <button
              type="button"
              onClick={onOpenActionsDrawer}
              aria-label="More report actions"
              className="min-h-[38px] max-lg:min-h-[44px] min-w-[38px] max-lg:min-w-[44px] inline-flex items-center justify-center rounded-[8px] border border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:border-[var(--border-strong)] active:bg-[var(--bg-surface)] logan-focus-ring cursor-pointer transition-colors"
            >
              <MoreHorizontal className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>
        </div>

        {/* Status, Severity, Verification, Source, Elapsed & Saved badges */}
        <div className="flex flex-wrap items-center gap-1.5">
          <SeverityBadge severity={severityForBadge} />
          <VerificationStatusPill status={investigation.verification.status} />
          <InvestigationStatusBadge status={investigation.status} />
          <InferenceSourceBadge
            source={result.inferenceSource}
            localEngine={result.localEngine}
            modelName={activeModelLabel}
          />
          <Badge tone="neutral" mono>
            {activeModelLabel}
          </Badge>
          {elapsedLabel && (
            <Badge tone="neutral" mono>
              {elapsedLabel}
            </Badge>
          )}
          <Badge tone={isSaved ? 'ok' : 'outline'}>
            {isSaved ? 'Saved' : 'Unsaved'}
          </Badge>
          {investigation.aiConfidence && (
            <span className="pl-1">
              <ConfidenceBars confidence={investigation.aiConfidence} />
            </span>
          )}
        </div>

        {/* Title & Executive Summary */}
        <div className="space-y-2">
          <h1 className="font-display text-xl sm:text-2xl font-semibold tracking-[-0.02em] text-balance leading-snug text-[var(--text-primary)]">
            {investigation.title}
          </h1>
          <p className="text-sm sm:text-[15px] leading-relaxed text-[var(--text-secondary)] max-w-3xl">
            {investigation.summary}
          </p>
        </div>

        {investigation.aiConfidence && (
          <Alert tone="info">
            AI confidence:{' '}
            <strong className="font-semibold text-[var(--text-primary)]">
              {investigation.aiConfidence}
            </strong>
            . This is an estimate, not proof.
          </Alert>
        )}

        {/* Desktop Secondary Action Bar */}
        <div className="hidden lg:flex flex-wrap items-center justify-between gap-3 pt-1">
          <div className="flex items-center gap-2">
            <Button size="md" variant="secondary" onClick={onSave} disabled={isSaved}>
              {isSaved ? (
                <>
                  <BookmarkCheck className="w-4 h-4 text-[var(--status-ok)]" aria-hidden="true" />
                  <span>Saved locally</span>
                </>
              ) : (
                <>
                  <Bookmark className="w-4 h-4" aria-hidden="true" />
                  <span>Save investigation</span>
                </>
              )}
            </Button>
            <Button variant="secondary" size="md" onClick={onAnalyzeAnother}>
              <Plus className="w-4 h-4" aria-hidden="true" />
              <span>Investigate another log</span>
            </Button>
          </div>

          <div className="flex items-center gap-1.5">
            <Button variant="ghost" size="sm" onClick={onCopyDiagnosis}>
              <Copy className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Copy Markdown</span>
            </Button>
            {onRequestDelete && (
              <Button
                variant="ghost"
                size="sm"
                onClick={onRequestDelete}
                className="text-[var(--status-error)] hover:text-[var(--status-error)]"
              >
                <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Delete</span>
              </Button>
            )}
          </div>
        </div>
      </header>

      {(investigation.status === 'insufficient_evidence' ||
        result.diagnosis.undeterminedRootCause) && (
        <Alert tone="warning" title="Insufficient log evidence for a definitive cause">
          The inspected log lines do not establish a single root cause on their own. Review what
          was directly observed vs. the hypotheses and missing context below.
        </Alert>
      )}

      {investigation.verification.status === 'failed' && (
        <Alert tone="error" title="One or more citation or factual checks failed">
          Deterministic code verification rejected at least one model citation or factual claim.
          Affected items are flagged below—inspect Verification details before acting on them.
        </Alert>
      )}
    </div>
  );
}
