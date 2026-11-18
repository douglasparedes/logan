import { useState } from 'react';
import {
  AlertCircle,
  Bookmark,
  BookmarkCheck,
  CheckCircle2,
  Cloud,
  Copy,
  Cpu,
  Download,
  Lock,
  Plus,
  Shield,
  Trash2,
} from 'lucide-react';
import {
  ConfidenceLevel,
  InferenceSource,
  StepPriority,
  type AnalysisResult,
} from '../../core/domain/types';
import { tokenizeEvidenceLine } from '../../processing/parser/evidenceHighlighter';
import { Button } from '../../components/ui/Button';
import { ConfirmDialog } from '../../components/ui/ConfirmDialog';
import {
  SeverityText,
  formatInferenceSource,
  formatRelativeOrDate,
} from '../../components/ui/SeverityLabel';

interface DiagnosisReportScreenProps {
  result: AnalysisResult;
  sanitizedLog: string;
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
      return 'High priority';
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
      <span className={`font-medium ${textColor}`}>{formatConfidenceLabel(confidence)}</span>
    </span>
  );
}

function InferenceSourceLabel({ source }: { source: InferenceSource }) {
  const Icon =
    source === InferenceSource.ON_DEVICE
      ? Cpu
      : source === InferenceSource.IN_CLOUD
        ? Cloud
        : Lock;

  return (
    <span className="inline-flex items-center gap-1.5 text-xs text-[var(--text-primary)] whitespace-nowrap">
      <Icon
        className={`w-3.5 h-3.5 shrink-0 ${
          source === InferenceSource.IN_CLOUD
            ? 'text-amber-600 dark:text-amber-400'
            : 'text-[#0e7c66] dark:text-[#259d84]'
        }`}
        aria-hidden="true"
      />
      <span>{formatInferenceSource(source)}</span>
    </span>
  );
}

function HighlightedLogLine({ text }: { text: string }) {
  const tokens = tokenizeEvidenceLine(text);
  return (
    <>
      {tokens.map((token, index) => {
        if (token.kind === 'redacted') {
          return (
            <mark
              key={index}
              className="bg-amber-500/12 text-amber-700 dark:text-amber-300 px-1 rounded-[2px]"
            >
              {token.text}
            </mark>
          );
        }
        if (token.kind === 'error') {
          return (
            <span
              key={index}
              className="bg-red-500/12 text-red-700 dark:text-red-300 px-1 rounded-[2px] font-medium"
            >
              {token.text}
            </span>
          );
        }
        if (token.kind === 'warn') {
          return (
            <span key={index} className="text-amber-700 dark:text-amber-400 font-medium">
              {token.text}
            </span>
          );
        }
        return <span key={index}>{token.text}</span>;
      })}
    </>
  );
}

export function DiagnosisReportScreen({
  result,
  createdAt,
  isSaved,
  onSave,
  onAnalyzeAnother,
  onCopyDiagnosis,
  onExportJson,
  onExportMarkdown,
  onDelete,
}: DiagnosisReportScreenProps) {
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);
  const { diagnosis } = result;

  const primaryCause = diagnosis.probableCauses[0];
  const totalRedacted = diagnosis.securityFindings.reduce((acc, s) => acc + s.redactedCount, 0);
  const totalDetected = diagnosis.securityFindings.reduce((acc, s) => acc + s.count, 0);
  const analyzedTimestamp = createdAt || new Date().toISOString();

  return (
    <article className="space-y-9" aria-label="Diagnosis report">
      {/* 1 & 2. Five-second brief: Severity, category, clear summary, top cause & inference source */}
      <header className="space-y-5">
        <div className="space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[var(--text-secondary)]">
              <SeverityText severity={diagnosis.severity} />
              <span aria-hidden="true">·</span>
              <span className="font-medium text-[var(--text-primary)]">{diagnosis.category}</span>
              {totalDetected > 0 && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="text-[var(--text-muted)] tabular-nums">
                    {totalRedacted} redacted
                  </span>
                </>
              )}
              {result.isSampleData && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="text-amber-700 dark:text-amber-400 font-medium">
                    Sample preview
                  </span>
                </>
              )}
            </div>

            <InferenceSourceLabel source={result.inferenceSource} />
          </div>

          <h1 className="font-display text-xl sm:text-[26px] font-semibold tracking-[-0.02em] text-balance leading-tight">
            {diagnosis.title}
          </h1>

          <p className="text-sm sm:text-[15px] leading-relaxed text-[var(--text-secondary)]">
            {diagnosis.summary}
          </p>
        </div>

        {/* 5-second glanceable diagnostic strip */}
        <dl className="grid grid-cols-2 sm:grid-cols-[minmax(0,1fr)_auto_auto] gap-x-6 gap-y-3 py-3.5 border-y border-[var(--border-subtle)] text-xs">
          <div className="min-w-0 col-span-2 sm:col-span-1">
            <dt className="text-[var(--text-muted)]">Most probable cause</dt>
            <dd className="mt-1 font-medium text-[var(--text-primary)] leading-snug">
              {diagnosis.undeterminedRootCause
                ? 'Undetermined from excerpt'
                : primaryCause?.title ?? 'See root causes'}
            </dd>
          </div>

          <div className="min-w-0">
            <dt className="text-[var(--text-muted)]">Confidence</dt>
            <dd className="mt-1">
              {primaryCause ? (
                <ConfidenceIndicator confidence={primaryCause.confidence} />
              ) : (
                <span className="text-[var(--text-muted)]">—</span>
              )}
            </dd>
          </div>

          <div className="min-w-0">
            <dt className="text-[var(--text-muted)]">Inference source</dt>
            <dd className="mt-1">
              <InferenceSourceLabel source={result.inferenceSource} />
            </dd>
          </div>
        </dl>

        {/* Report actions */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
          <div className="flex items-center gap-2">
            <Button
              size="md"
              variant={isSaved ? 'secondary' : 'primary'}
              onClick={onSave}
              disabled={isSaved}
              className="flex-1 sm:flex-none disabled:opacity-75"
            >
              {isSaved ? (
                <>
                  <BookmarkCheck className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Saved locally</span>
                </>
              ) : (
                <>
                  <Bookmark className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Save analysis</span>
                </>
              )}
            </Button>
            <Button
              variant="secondary"
              size="md"
              onClick={onAnalyzeAnother}
              className="flex-1 sm:flex-none"
            >
              <Plus className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Analyze another log</span>
            </Button>
          </div>

          <div className="flex flex-wrap items-center gap-1">
            <Button variant="ghost" size="sm" onClick={onCopyDiagnosis}>
              <Copy className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Copy</span>
            </Button>
            <Button variant="ghost" size="sm" onClick={onExportMarkdown}>
              <Download className="w-3.5 h-3.5" aria-hidden="true" />
              <span>.md</span>
            </Button>
            <Button variant="ghost" size="sm" onClick={onExportJson}>
              <Download className="w-3.5 h-3.5" aria-hidden="true" />
              <span>.json</span>
            </Button>
            {onDelete && (
              <Button variant="ghost" size="sm" onClick={() => setConfirmDeleteOpen(true)}>
                <Trash2 className="w-3.5 h-3.5 text-red-600 dark:text-red-400" aria-hidden="true" />
                <span className="text-red-600 dark:text-red-400">Delete</span>
              </Button>
            )}
          </div>
        </div>
      </header>

      {/* 3 & 5. Most probable root cause + confidence indicators */}
      <section aria-labelledby="probable-causes-heading" className="space-y-3">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 id="probable-causes-heading" className="text-sm font-medium text-[var(--text-primary)]">
            Probable root cause
          </h2>
          <span className="text-xs text-[var(--text-muted)]">
            Inferred hypotheses · Separated from observed evidence
          </span>
        </div>

        {diagnosis.undeterminedRootCause && (
          <div className="py-2.5 flex items-start gap-2 text-xs text-amber-700 dark:text-amber-400 border-t border-[var(--border-subtle)]">
            <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" aria-hidden="true" />
            <span className="leading-relaxed">
              Root cause could not be conclusively established from this log excerpt alone. Review Missing diagnostic information below.
            </span>
          </div>
        )}

        <div className="border-y border-[var(--border-subtle)] divide-y divide-[var(--border-subtle)]">
          {diagnosis.probableCauses.map((cause, idx) => (
            <div key={idx} className="py-3.5 space-y-1.5">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1.5 sm:gap-4">
                <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 min-w-0">
                  <h3 className="text-[13px] sm:text-sm font-medium text-[var(--text-primary)]">
                    {cause.title}
                  </h3>
                  {idx === 0 && !diagnosis.undeterminedRootCause && (
                    <span className="text-[11px] font-medium text-[#0e7c66] dark:text-[#259d84]">
                      Most probable
                    </span>
                  )}
                </div>

                <div className="flex items-center gap-2 shrink-0 text-xs text-[var(--text-muted)]">
                  <span>{cause.isHypothesis ? 'Hypothesis' : 'Observed'}</span>
                  <span aria-hidden="true">·</span>
                  <ConfidenceIndicator confidence={cause.confidence} />
                </div>
              </div>

              <p className="text-xs sm:text-[13px] text-[var(--text-secondary)] leading-relaxed">
                {cause.explanation}
              </p>
            </div>
          ))}
        </div>
      </section>

      {/* 4. Supporting log evidence (Monospace, subtle highlighting, minimal containers) */}
      <section aria-labelledby="evidence-heading" className="space-y-3">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 id="evidence-heading" className="text-sm font-medium text-[var(--text-primary)]">
            Supporting log evidence
          </h2>
          <span className="text-xs text-[var(--text-muted)]">
            Verbatim sanitized excerpts · Source lines preserved
          </span>
        </div>

        <div className="border-y border-[var(--border-subtle)] divide-y divide-[var(--border-subtle)]">
          {diagnosis.evidence.map((ev, idx) => {
            const excerptLines = ev.excerpt.split('\n');
            return (
              <div key={idx} className="py-3.5 space-y-2">
                <div className="flex items-baseline justify-between gap-3 text-xs">
                  <span className="text-[var(--text-secondary)]">{ev.explanation}</span>
                  <span className="font-mono text-[11px] text-[var(--text-muted)] tabular-nums shrink-0">
                    {ev.startLine === ev.endLine
                      ? `L${ev.startLine}`
                      : `L${ev.startLine}–L${ev.endLine}`}
                  </span>
                </div>

                <div className="rounded-md bg-[var(--bg-surface)] px-3 py-2.5 overflow-x-auto log-scroll">
                  <table className="w-full border-collapse font-mono text-xs leading-relaxed">
                    <tbody>
                      {excerptLines.map((lineText, offset) => {
                        const lineNum = ev.startLine + offset;
                        return (
                          <tr key={offset} className="align-top">
                            <td className="w-7 pr-3 text-right select-none text-[11px] text-[var(--text-muted)] tabular-nums whitespace-nowrap">
                              {lineNum}
                            </td>
                            <td className="text-[var(--text-primary)] whitespace-pre-wrap [overflow-wrap:anywhere]">
                              <HighlightedLogLine text={lineText} />
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* 6. Prioritized recommendations */}
      <section aria-labelledby="actions-heading" className="space-y-3">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 id="actions-heading" className="text-sm font-medium text-[var(--text-primary)]">
            Prioritized recommendations
          </h2>
          <span className="text-xs text-[var(--text-muted)]">
            Ordered by impact
          </span>
        </div>

        <ol className="border-y border-[var(--border-subtle)] divide-y divide-[var(--border-subtle)]">
          {diagnosis.recommendedSteps.map((step, idx) => (
            <li key={idx} className="py-3.5 flex items-start gap-3">
              <span className="font-mono text-xs text-[var(--text-muted)] pt-0.5 shrink-0 tabular-nums w-5">
                {String(idx + 1).padStart(2, '0')}
              </span>
              <div className="space-y-1 min-w-0 flex-1">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-0.5 sm:gap-3">
                  <span className="text-[13px] sm:text-sm font-medium text-[var(--text-primary)]">
                    {step.title}
                  </span>
                  <span
                    className={`text-xs font-medium whitespace-nowrap shrink-0 ${
                      step.priority === StepPriority.IMMEDIATE
                        ? 'text-red-600 dark:text-red-400'
                        : step.priority === StepPriority.HIGH
                          ? 'text-amber-700 dark:text-amber-400'
                          : 'text-[var(--text-muted)]'
                    }`}
                  >
                    {formatPriorityLabel(step.priority)}
                  </span>
                </div>
                <p className="text-xs sm:text-[13px] text-[var(--text-secondary)] leading-relaxed">
                  {step.explanation}
                </p>
              </div>
            </li>
          ))}
        </ol>
      </section>

      {/* 7. Missing diagnostic information & Security audit */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
        <section aria-labelledby="missing-context-heading" className="space-y-2.5">
          <h2 id="missing-context-heading" className="text-sm font-medium text-[var(--text-primary)]">
            Missing diagnostic information
          </h2>
          {diagnosis.missingContext.length === 0 ? (
            <p className="text-xs sm:text-[13px] text-[var(--text-secondary)]">
              Sufficient context was present in this log excerpt.
            </p>
          ) : (
            <ul className="border-t border-[var(--border-subtle)] divide-y divide-[var(--border-subtle)] text-xs sm:text-[13px] text-[var(--text-secondary)]">
              {diagnosis.missingContext.map((item, idx) => (
                <li key={idx} className="py-2 leading-relaxed">
                  {item}
                </li>
              ))}
            </ul>
          )}
        </section>

        <section aria-labelledby="security-findings-heading" className="space-y-2.5">
          <h2 id="security-findings-heading" className="text-sm font-medium text-[var(--text-primary)]">
            Redaction audit
          </h2>
          {diagnosis.securityFindings.length === 0 ? (
            <div className="flex items-center gap-2 py-2 border-t border-[var(--border-subtle)] text-xs sm:text-[13px] text-[var(--text-secondary)]">
              <CheckCircle2
                className="w-3.5 h-3.5 text-[#0e7c66] dark:text-[#259d84] shrink-0"
                aria-hidden="true"
              />
              <span>No sensitive tokens flagged during local scan.</span>
            </div>
          ) : (
            <div className="space-y-2">
              <div className="flex items-center gap-2 text-xs sm:text-[13px] text-[var(--text-primary)]">
                <Shield className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0" aria-hidden="true" />
                <span>
                  {totalRedacted} of {totalDetected} detected exposure{totalDetected === 1 ? '' : 's'} redacted
                </span>
              </div>
              <ul className="border-t border-[var(--border-subtle)] divide-y divide-[var(--border-subtle)] text-xs text-[var(--text-secondary)]">
                {diagnosis.securityFindings.map((sf, idx) => (
                  <li key={idx} className="flex items-center justify-between py-2">
                    <span>{sf.category}</span>
                    <span className="font-mono tabular-nums text-[var(--text-muted)]">
                      {sf.redactedCount}/{sf.count} redacted
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </section>
      </div>

      {/* 8. Actual AI inference source & execution metadata */}
      <section
        aria-labelledby="metadata-heading"
        className="pt-6 border-t border-[var(--border-subtle)] space-y-3"
      >
        <h2 id="metadata-heading" className="text-sm font-medium text-[var(--text-primary)]">
          Inference source & execution details
        </h2>
        <dl className="grid grid-cols-2 sm:grid-cols-4 gap-4 text-xs">
          <div className="min-w-0">
            <dt className="text-[var(--text-muted)]">Actual inference</dt>
            <dd className="mt-1">
              <InferenceSourceLabel source={result.inferenceSource} />
            </dd>
          </div>
          <div className="min-w-0">
            <dt className="text-[var(--text-muted)]">Execution mode</dt>
            <dd className="mt-1 font-mono text-[var(--text-primary)] truncate">
              {result.modeUsed}
            </dd>
          </div>
          <div className="min-w-0">
            <dt className="text-[var(--text-muted)]">Model / Engine</dt>
            <dd className="mt-1 font-mono text-[var(--text-primary)] [overflow-wrap:anywhere]">
              {result.modelName || 'logan-deterministic-rules-v1'}
            </dd>
          </div>
          <div className="min-w-0">
            <dt className="text-[var(--text-muted)]">Analyzed</dt>
            <dd className="mt-1 text-[var(--text-primary)] tabular-nums">
              {formatRelativeOrDate(analyzedTimestamp)} · {result.elapsedMs} ms
            </dd>
          </div>
        </dl>
        {(diagnosis.caveats.length > 0 || result.caveatNotice) && (
          <p className="text-xs text-[var(--text-muted)] leading-relaxed">
            {result.caveatNotice || diagnosis.caveats.join(' ')}
          </p>
        )}
      </section>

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
