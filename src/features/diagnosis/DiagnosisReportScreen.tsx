import { useState } from 'react';
import {
  Bookmark,
  BookmarkCheck,
  CheckCircle2,
  Copy,
  Download,
  MoreHorizontal,
  Plus,
  Shield,
  Trash2,
} from 'lucide-react';
import {
  ConfidenceLevel,
  StepPriority,
  type AnalysisResult,
  type RedactionRecord,
} from '../../core/domain/types';
import { Alert } from '../../components/feedback/Alert';
import { Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { ConfirmDialog } from '../../components/ui/ConfirmDialog';
import { Drawer } from '../../components/ui/Drawer';
import { LogViewer } from '../../components/ui/LogViewer';
import {
  InferenceSourceBadge,
  SeverityBadge,
  formatInferenceSource,
  formatRelativeOrDate,
} from '../../components/ui/SeverityLabel';

interface DiagnosisReportScreenProps {
  result: AnalysisResult;
  sanitizedLog: string;
  savedRedactions?: RedactionRecord[];
  createdAt?: string;
  isSaved: boolean;
  onSave: () => void;
  onAnalyzeAnother: () => void;
  onCopyDiagnosis: () => void;
  onExportJson: () => void;
  onExportMarkdown: () => void;
  onDelete?: () => void;
}

function formatPriorityLabel(priority: StepPriority): string {
  switch (priority) {
    case StepPriority.IMMEDIATE:
      return 'Immediate';
    case StepPriority.HIGH:
      return 'High';
    case StepPriority.MEDIUM:
      return 'Medium';
    case StepPriority.LOW:
      return 'Low';
  }
}

function formatConfidenceLabel(confidence: ConfidenceLevel): string {
  switch (confidence) {
    case ConfidenceLevel.HIGH:
      return 'High';
    case ConfidenceLevel.MEDIUM:
      return 'Medium';
    case ConfidenceLevel.LOW:
      return 'Low';
  }
}

function ConfidenceIndicator({ confidence }: { confidence: ConfidenceLevel }) {
  const filledBars =
    confidence === ConfidenceLevel.HIGH ? 3 : confidence === ConfidenceLevel.MEDIUM ? 2 : 1;
  const barColor =
    confidence === ConfidenceLevel.HIGH
      ? 'bg-[#0e7c66] dark:bg-[#259d84]'
      : confidence === ConfidenceLevel.MEDIUM
        ? 'bg-amber-600 dark:bg-amber-400'
        : 'bg-[var(--text-secondary)]';
  const textColor =
    confidence === ConfidenceLevel.HIGH
      ? 'text-[#0e7c66] dark:text-[#259d84]'
      : confidence === ConfidenceLevel.MEDIUM
        ? 'text-amber-700 dark:text-amber-400'
        : 'text-[var(--text-muted)]';

  return (
    <span
      className="inline-flex items-center gap-1.5 text-xs whitespace-nowrap"
      aria-label={`${formatConfidenceLabel(confidence)} confidence`}
    >
      <span className="inline-flex items-end gap-[2px] h-2.5" aria-hidden="true">
        {[1, 2, 3].map((step) => (
          <span
            key={step}
            className={`w-[3px] rounded-[1px] ${
              step === 1 ? 'h-1.5' : step === 2 ? 'h-2' : 'h-2.5'
            } ${step <= filledBars ? barColor : 'bg-[var(--border-subtle)]'}`}
          />
        ))}
      </span>
      <span className={`font-semibold ${textColor}`}>{formatConfidenceLabel(confidence)}</span>
    </span>
  );
}

export function DiagnosisReportScreen({
  result,
  savedRedactions = [],
  createdAt,
  isSaved,
  onSave,
  onAnalyzeAnother,
  onCopyDiagnosis,
  onExportJson,
  onExportMarkdown,
  onDelete,
}: DiagnosisReportScreenProps) {
  const [actionsDrawerOpen, setActionsDrawerOpen] = useState(false);
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);
  const { diagnosis } = result;

  const totalRedacted = diagnosis.securityFindings.reduce((acc, s) => acc + s.redactedCount, 0);
  const totalDetected = diagnosis.securityFindings.reduce((acc, s) => acc + s.count, 0);
  const analyzedTimestamp = createdAt || new Date().toISOString();
  const activeModelLabel = result.modelName || 'logan-deterministic-rules-v1';

  return (
    <article className="space-y-8" aria-label="Technical diagnosis report">
      {result.isSampleData && (
        <Alert tone="warning" title="Sample diagnostic report">
          This report displays sample preview data rather than live model inference.
        </Alert>
      )}

      {/* 1. Executive Summary & 2. Severity, Category, Source & Model */}
      <header className="space-y-4 pb-6 border-b border-[var(--border-subtle)]">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <SeverityBadge severity={diagnosis.severity} />
            <Badge tone="neutral">{diagnosis.category}</Badge>
            <InferenceSourceBadge
              source={result.inferenceSource}
              localEngine={result.localEngine}
              modelName={result.modelName}
            />
            {result.modelName && (
              <Badge tone="neutral" mono className="hidden sm:inline-flex">
                {result.modelName}
              </Badge>
            )}
          </div>

          <button
            type="button"
            onClick={() => setActionsDrawerOpen(true)}
            aria-label="Export and report actions"
            className="md:hidden min-h-[40px] min-w-[40px] inline-flex items-center justify-center rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer transition-colors"
          >
            <MoreHorizontal className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        <div className="space-y-2">
          <h1 className="font-display text-xl sm:text-2xl font-semibold text-balance leading-snug">
            {diagnosis.title}
          </h1>
          <p className="text-sm sm:text-[15px] leading-relaxed text-[var(--text-secondary)] max-w-3xl">
            {diagnosis.summary}
          </p>
        </div>

        {/* Desktop primary & secondary actions */}
        <div className="hidden md:flex flex-wrap items-center justify-between gap-3 pt-1">
          <div className="flex items-center gap-2">
            <Button
              size="md"
              variant={isSaved ? 'secondary' : 'primary'}
              onClick={onSave}
              disabled={isSaved}
            >
              {isSaved ? (
                <>
                  <BookmarkCheck className="w-4 h-4" aria-hidden="true" />
                  <span>Saved locally</span>
                </>
              ) : (
                <>
                  <Bookmark className="w-4 h-4" aria-hidden="true" />
                  <span>Save analysis</span>
                </>
              )}
            </Button>
            <Button variant="secondary" size="md" onClick={onAnalyzeAnother}>
              <Plus className="w-4 h-4" aria-hidden="true" />
              <span>Analyze another log</span>
            </Button>
          </div>

          <div className="flex items-center gap-1.5">
            <Button variant="ghost" size="sm" onClick={onCopyDiagnosis}>
              <Copy className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Copy diagnosis</span>
            </Button>
            <Button variant="ghost" size="sm" onClick={() => setActionsDrawerOpen(true)}>
              <Download className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Export sanitized report</span>
            </Button>
            {onDelete && (
              <Button
                variant="ghost"
                size="sm"
                onClick={() => setConfirmDeleteOpen(true)}
                className="text-red-600 dark:text-red-400 hover:text-red-700"
              >
                <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Delete analysis</span>
              </Button>
            )}
          </div>
        </div>
      </header>

      {diagnosis.undeterminedRootCause && (
        <Alert tone="warning" title="Root cause not conclusively proven from excerpt">
          The submitted log lines do not contain a definitive failure signature on their own. Treat the explanations below as hypotheses and review the missing context section.
        </Alert>
      )}

      {/* 3. Probable Root Causes */}
      <section aria-labelledby="probable-causes-heading" className="space-y-3">
        <div className="flex items-baseline justify-between gap-2">
          <h2
            id="probable-causes-heading"
            className="text-sm font-semibold text-[var(--text-primary)]"
          >
            Probable root causes
          </h2>
          <span className="text-xs text-[var(--text-muted)]">
            Distinguishes confirmed observations from hypotheses
          </span>
        </div>

        {diagnosis.probableCauses.length === 0 ? (
          <p className="text-sm text-[var(--text-secondary)]">
            No specific root cause explanations could be derived from this log snippet.
          </p>
        ) : (
          <div className="border-y border-[var(--border-subtle)] divide-y divide-[var(--border-subtle)]">
            {diagnosis.probableCauses.map((cause, idx) => (
              <div key={idx} className="py-4 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2 min-w-0">
                    <h3 className="text-sm font-semibold text-[var(--text-primary)]">
                      {cause.title}
                    </h3>
                    <Badge tone={cause.isHypothesis ? 'warning' : 'accent'}>
                      {cause.isHypothesis ? 'Hypothesis' : 'Confirmed observation'}
                    </Badge>
                    {cause.evidenceLines && cause.evidenceLines.length > 0 && (
                      <span className="font-mono text-xs text-[var(--text-muted)] tabular-nums">
                        {cause.evidenceLines.map((ln) => `L${ln}`).join(', ')}
                      </span>
                    )}
                  </div>
                  <ConfidenceIndicator confidence={cause.confidence} />
                </div>
                <p className="text-sm text-[var(--text-secondary)] leading-relaxed">
                  {cause.explanation}
                </p>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* 4. Supporting Evidence */}
      <section aria-labelledby="evidence-heading" className="space-y-3">
        <h2 id="evidence-heading" className="text-sm font-semibold text-[var(--text-primary)]">
          Supporting evidence
        </h2>

        {diagnosis.evidence.length === 0 ? (
          <p className="text-sm text-[var(--text-secondary)]">
            No specific log excerpts were cited for this diagnosis.
          </p>
        ) : (
          <div className="space-y-4">
            {diagnosis.evidence.map((ev, idx) => (
              <div key={idx} className="space-y-2">
                <div className="flex items-start justify-between gap-3">
                  <span className="text-xs sm:text-sm text-[var(--text-secondary)] leading-snug">
                    {ev.explanation}
                  </span>
                  <Badge tone="neutral" mono>
                    {ev.startLine === ev.endLine
                      ? `L${ev.startLine}`
                      : `L${ev.startLine}–L${ev.endLine}`}
                  </Badge>
                </div>

                <LogViewer
                  content={ev.excerpt}
                  startLineNumber={ev.startLine}
                  maxHeightClass="max-h-[260px]"
                  wrapLines
                />
              </div>
            ))}
          </div>
        )}
      </section>

      {/* 5. Recommended Actions */}
      <section aria-labelledby="actions-heading" className="space-y-3">
        <h2 id="actions-heading" className="text-sm font-semibold text-[var(--text-primary)]">
          Recommended actions
        </h2>

        {diagnosis.recommendedSteps.length === 0 ? (
          <p className="text-sm text-[var(--text-secondary)]">
            No prioritized troubleshooting steps were generated.
          </p>
        ) : (
          <ol className="border-y border-[var(--border-subtle)] divide-y divide-[var(--border-subtle)]">
            {diagnosis.recommendedSteps.map((step, idx) => (
              <li key={idx} className="py-3.5 flex items-start gap-3.5">
                <span className="w-6 h-6 rounded bg-[var(--bg-elevated)] font-mono text-xs font-semibold text-[var(--text-primary)] flex items-center justify-center shrink-0 tabular-nums mt-0.5">
                  {idx + 1}
                </span>
                <div className="space-y-1 min-w-0 flex-1">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-sm font-semibold text-[var(--text-primary)]">
                      {step.title}
                    </span>
                    <Badge
                      tone={
                        step.priority === StepPriority.IMMEDIATE
                          ? 'danger'
                          : step.priority === StepPriority.HIGH
                            ? 'warning'
                            : 'neutral'
                      }
                    >
                      {formatPriorityLabel(step.priority)}
                    </Badge>
                  </div>
                  <p className="text-sm text-[var(--text-secondary)] leading-relaxed">
                    {step.explanation}
                  </p>
                </div>
              </li>
            ))}
          </ol>
        )}
      </section>

      {/* 6. Missing Context & 7. Security Findings (Responsive 2-column grid on desktop) */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 pt-1">
        <section aria-labelledby="missing-context-heading" className="space-y-2.5">
          <h2
            id="missing-context-heading"
            className="text-sm font-semibold text-[var(--text-primary)]"
          >
            Missing context
          </h2>
          {diagnosis.missingContext.length === 0 ? (
            <p className="text-xs sm:text-sm text-[var(--text-secondary)] leading-relaxed">
              Sufficient context was present in the analyzed log excerpt.
            </p>
          ) : (
            <ul className="border-t border-[var(--border-subtle)] divide-y divide-[var(--border-subtle)] text-xs sm:text-sm text-[var(--text-secondary)]">
              {diagnosis.missingContext.map((item, idx) => (
                <li key={idx} className="py-2.5 leading-relaxed">
                  {item}
                </li>
              ))}
            </ul>
          )}
        </section>

        <section aria-labelledby="security-findings-heading" className="space-y-2.5">
          <h2
            id="security-findings-heading"
            className="text-sm font-semibold text-[var(--text-primary)]"
          >
            Security findings
          </h2>
          {diagnosis.securityFindings.length === 0 ? (
            <div className="flex items-center gap-2 text-xs sm:text-sm text-[var(--text-secondary)] pt-1">
              <CheckCircle2
                className="w-4 h-4 text-[#0e7c66] dark:text-[#259d84] shrink-0"
                aria-hidden="true"
              />
              <span>No potential exposures flagged during local scan.</span>
            </div>
          ) : (
            <div className="space-y-2">
              <div className="flex items-center gap-2 text-xs sm:text-sm font-medium text-[var(--text-primary)]">
                <Shield
                  className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0"
                  aria-hidden="true"
                />
                <span>
                  {totalRedacted} of {totalDetected} potential exposure
                  {totalDetected === 1 ? '' : 's'} masked locally
                </span>
              </div>
              <ul className="border-t border-[var(--border-subtle)] divide-y divide-[var(--border-subtle)] text-xs sm:text-sm text-[var(--text-secondary)]">
                {diagnosis.securityFindings.map((sf, idx) => (
                  <li key={idx} className="flex items-center justify-between py-2">
                    <span>{sf.category}</span>
                    <span className="font-mono tabular-nums text-[var(--text-muted)]">
                      {sf.redactedCount}/{sf.count} redacted
                    </span>
                  </li>
                ))}
              </ul>
              {savedRedactions.length > 0 && (
                <p className="text-[11px] text-[var(--text-muted)] font-mono">
                  Placeholders: {savedRedactions.slice(0, 4).map((r) => r.placeholder).join(', ')}
                  {savedRedactions.length > 4 ? ` (+${savedRedactions.length - 4} more)` : ''}
                </p>
              )}
            </div>
          )}
        </section>
      </div>

      {/* 8. Analysis Metadata */}
      <section
        aria-labelledby="analysis-metadata-heading"
        className="pt-5 border-t border-[var(--border-subtle)] space-y-3"
      >
        <h2
          id="analysis-metadata-heading"
          className="text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]"
        >
          Analysis metadata
        </h2>
        <dl className="grid grid-cols-2 sm:grid-cols-5 gap-4 text-xs">
          <div>
            <dt className="text-[var(--text-muted)]">Timestamp</dt>
            <dd className="mt-0.5 text-[var(--text-primary)] tabular-nums">
              {formatRelativeOrDate(analyzedTimestamp)}
            </dd>
          </div>
          <div>
            <dt className="text-[var(--text-muted)]">Inference source</dt>
            <dd className="mt-0.5 font-medium text-[var(--text-primary)]">
              {formatInferenceSource(
                result.inferenceSource,
                result.localEngine,
                result.modelName
              )}
            </dd>
          </div>
          <div>
            <dt className="text-[var(--text-muted)]">Elapsed time</dt>
            <dd className="mt-0.5 font-mono text-[var(--text-primary)] tabular-nums">
              {result.elapsedMs} ms
            </dd>
          </div>
          <div>
            <dt className="text-[var(--text-muted)]">Execution mode</dt>
            <dd className="mt-0.5 font-mono text-[var(--text-primary)]">{result.modeUsed}</dd>
          </div>
          <div className="col-span-2 sm:col-span-1">
            <dt className="text-[var(--text-muted)]">Model identifier</dt>
            <dd className="mt-0.5 font-mono text-[var(--text-primary)] break-all">
              {activeModelLabel}
            </dd>
          </div>
        </dl>

        {(diagnosis.caveats.length > 0 || result.caveatNotice) && (
          <p className="text-xs text-[var(--text-muted)] leading-relaxed pt-1">
            {result.caveatNotice || diagnosis.caveats.join(' ')}
          </p>
        )}
      </section>

      {/* Mobile sticky bottom action bar */}
      <div className="md:hidden fixed bottom-0 left-0 right-0 z-40 bg-[var(--bg-surface)] border-t border-[var(--border-subtle)] px-4 pt-2.5 pb-[calc(0.625rem+env(safe-area-inset-bottom,0px))] flex items-center gap-2">
        <Button
          size="md"
          variant={isSaved ? 'secondary' : 'primary'}
          onClick={onSave}
          disabled={isSaved}
          className="flex-1"
        >
          {isSaved ? (
            <>
              <BookmarkCheck className="w-4 h-4" aria-hidden="true" />
              <span>Saved</span>
            </>
          ) : (
            <>
              <Bookmark className="w-4 h-4" aria-hidden="true" />
              <span>Save analysis</span>
            </>
          )}
        </Button>
        <Button variant="secondary" size="md" onClick={onAnalyzeAnother} className="flex-1">
          <Plus className="w-4 h-4" aria-hidden="true" />
          <span>Analyze another log</span>
        </Button>
      </div>

      <Drawer
        open={actionsDrawerOpen}
        title="Export sanitized report"
        onClose={() => setActionsDrawerOpen(false)}
      >
        <div className="space-y-2">
          <button
            type="button"
            onClick={() => {
              setActionsDrawerOpen(false);
              onCopyDiagnosis();
            }}
            className="w-full min-h-[46px] px-3.5 rounded-md bg-[var(--bg-canvas)] border border-[var(--border-subtle)] flex items-center gap-3 text-xs sm:text-sm font-medium text-[var(--text-primary)] hover:bg-[var(--bg-elevated)] cursor-pointer transition-colors"
          >
            <Copy className="w-4 h-4 text-[var(--text-secondary)]" aria-hidden="true" />
            <span>Copy diagnosis (Markdown)</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setActionsDrawerOpen(false);
              onExportMarkdown();
            }}
            className="w-full min-h-[46px] px-3.5 rounded-md bg-[var(--bg-canvas)] border border-[var(--border-subtle)] flex items-center gap-3 text-xs sm:text-sm font-medium text-[var(--text-primary)] hover:bg-[var(--bg-elevated)] cursor-pointer transition-colors"
          >
            <Download className="w-4 h-4 text-[var(--text-secondary)]" aria-hidden="true" />
            <span>Export sanitized report (.md)</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setActionsDrawerOpen(false);
              onExportJson();
            }}
            className="w-full min-h-[46px] px-3.5 rounded-md bg-[var(--bg-canvas)] border border-[var(--border-subtle)] flex items-center gap-3 text-xs sm:text-sm font-medium text-[var(--text-primary)] hover:bg-[var(--bg-elevated)] cursor-pointer transition-colors"
          >
            <Download className="w-4 h-4 text-[var(--text-secondary)]" aria-hidden="true" />
            <span>Export structured report (.json)</span>
          </button>

          {onDelete && (
            <button
              type="button"
              onClick={() => {
                setActionsDrawerOpen(false);
                setConfirmDeleteOpen(true);
              }}
              className="w-full min-h-[46px] px-3.5 rounded-md bg-red-500/10 border border-red-500/20 flex items-center gap-3 text-xs sm:text-sm font-medium text-red-600 dark:text-red-400 hover:bg-red-500/15 cursor-pointer transition-colors"
            >
              <Trash2 className="w-4 h-4" aria-hidden="true" />
              <span>Delete analysis</span>
            </button>
          )}
        </div>
      </Drawer>

      <ConfirmDialog
        open={confirmDeleteOpen}
        title="Delete saved analysis?"
        description="This permanently deletes the analysis and its local redaction records from this device."
        confirmLabel="Delete permanently"
        destructive
        onCancel={() => setConfirmDeleteOpen(false)}
        onConfirm={() => {
          setConfirmDeleteOpen(false);
          onDelete?.();
        }}
      />
    </article>
  );
}
