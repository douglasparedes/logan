import { useMemo } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle2,
  Loader2,
  Lock,
} from 'lucide-react';
import type { LogPreprocessingMetadata, SecretFinding } from '../../core/domain/types';
import { Alert } from '../../components/feedback/Alert';
import { Button } from '../../components/ui/Button';
import { SectionHeader } from '../../components/ui/SectionHeader';

export interface ScanStageState {
  id: 'reading' | 'structure' | 'secrets' | 'sanitizing';
  label: string;
  status: 'pending' | 'active' | 'done';
}

interface SecurityScanScreenProps {
  stages: ScanStageState[];
  isComplete: boolean;
  metadata: LogPreprocessingMetadata | null;
  findings: SecretFinding[];
  onBackToLog: () => void;
  onProceedToReview: () => void;
  onSkipToDiagnosis?: () => void;
}

export function SecurityScanScreen({
  stages,
  isComplete,
  metadata,
  findings,
  onBackToLog,
  onProceedToReview,
  onSkipToDiagnosis,
}: SecurityScanScreenProps) {
  const categoryBreakdown = useMemo(() => {
    const counts = new Map<string, number>();
    for (const f of findings) {
      counts.set(f.category, (counts.get(f.category) || 0) + 1);
    }
    return Array.from(counts.entries());
  }, [findings]);

  return (
    <div className="max-w-2xl mx-auto py-2 sm:py-4 space-y-6">
      <div className="space-y-1.5">
        <h1 className="font-display text-xl sm:text-2xl font-semibold text-[var(--text-primary)]">
          {isComplete ? 'Local security scan complete' : 'Scanning log locally'}
        </h1>
        <p className="text-sm text-[var(--text-secondary)] leading-relaxed">
          Parsing log structure and scanning for potentially sensitive content on your device.
        </p>
      </div>

      <div className="rounded-[10px] border border-[color-mix(in_srgb,var(--accent-primary)_26%,transparent)] bg-[var(--accent-soft)] p-3.5 flex items-start gap-2.5 text-xs sm:text-[13px]">
        <Lock className="w-4 h-4 mt-0.5 text-[var(--accent-primary)] shrink-0" aria-hidden="true" />
        <div className="text-[var(--text-secondary)] leading-relaxed">
          <strong className="font-semibold text-[var(--text-primary)]">
            Local deterministic scan.
          </strong>{' '}
          Pattern rules run on this device — no AI and no network requests are used.
        </div>
      </div>

      <section aria-label="Scan progress" className="space-y-2.5">
        <SectionHeader title="Pipeline stages" />
        <div
          aria-live="polite"
          className="surface-list divide-y divide-[var(--border-subtle)]"
        >
          {stages.map((stage, idx) => (
            <div
              key={stage.id}
              className="px-4 py-3.5 min-h-[54px] flex items-center justify-between gap-3"
            >
              <div className="flex items-center gap-3 min-w-0">
                {stage.status === 'done' ? (
                  <span
                    className="w-[22px] h-[22px] rounded-full bg-[var(--accent-primary)] text-[var(--on-accent)] inline-flex items-center justify-center shrink-0"
                    aria-hidden="true"
                  >
                    <Check className="w-3.5 h-3.5 stroke-[2.5]" />
                  </span>
                ) : stage.status === 'active' ? (
                  <span
                    className="w-[22px] h-[22px] rounded-full border-[1.5px] border-[var(--accent-primary)] text-[var(--accent-primary)] inline-flex items-center justify-center shrink-0"
                    aria-hidden="true"
                  >
                    <Loader2 className="w-3.5 h-3.5 animate-spin motion-reduce:animate-none" />
                  </span>
                ) : (
                  <span
                    className="w-[22px] h-[22px] rounded-full border-[1.5px] border-[var(--border-strong)] font-mono text-[11px] font-semibold text-[var(--text-muted)] inline-flex items-center justify-center shrink-0 tabular-nums"
                    aria-hidden="true"
                  >
                    {idx + 1}
                  </span>
                )}
                <span
                  className={`text-sm truncate ${
                    stage.status === 'pending'
                      ? 'text-[var(--text-muted)]'
                      : 'text-[var(--text-primary)] font-medium'
                  }`}
                >
                  {stage.label}
                </span>
              </div>

              <span className="font-mono text-[11px] text-[var(--text-muted)] shrink-0">
                {stage.status === 'done'
                  ? 'Done'
                  : stage.status === 'active'
                    ? 'Running'
                    : 'Queued'}
              </span>
            </div>
          ))}
        </div>
      </section>

      {isComplete && metadata && (
        <div className="space-y-5">
          {/* 2x2 Summary KPI Grid (derived strictly from metadata & findings) */}
          <section aria-labelledby="scan-summary-heading" className="space-y-2.5">
            <SectionHeader id="scan-summary-heading" title="Scan summary" />
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              <div className="surface-card p-3.5 space-y-1">
                <div className="logan-section-label">Lines</div>
                <div className="font-mono text-xl font-medium text-[var(--text-primary)] tabular-nums">
                  {metadata.lineCount.toLocaleString()}
                </div>
              </div>
              <div className="surface-card p-3.5 space-y-1">
                <div className="logan-section-label">Error lines</div>
                <div
                  className={`font-mono text-xl font-medium tabular-nums ${
                    metadata.errorLineCount > 0
                      ? 'text-[var(--status-error)]'
                      : 'text-[var(--text-primary)]'
                  }`}
                >
                  {metadata.errorLineCount.toLocaleString()}
                </div>
              </div>
              <div className="surface-card p-3.5 space-y-1">
                <div className="logan-section-label">Primary category</div>
                <div className="text-sm font-semibold text-[var(--text-primary)] truncate pt-0.5">
                  {metadata.primaryCategory}
                </div>
              </div>
              <div className="surface-card p-3.5 space-y-1">
                <div className="logan-section-label">Potential exposures</div>
                <div
                  className={`font-mono text-xl font-medium tabular-nums ${
                    findings.length > 0
                      ? 'text-[var(--status-warn)]'
                      : 'text-[var(--status-ok)]'
                  }`}
                >
                  {findings.length.toLocaleString()}
                </div>
              </div>
            </div>
          </section>

          {/* Exposure Status & Category Breakdown */}
          <section aria-labelledby="scan-exposures-heading" className="space-y-2.5">
            <SectionHeader id="scan-exposures-heading" title="Exposure categories" />
            <div className="surface-list divide-y divide-[var(--border-subtle)]">
              <div className="px-4 py-3.5 flex items-center gap-2.5">
                {findings.length > 0 ? (
                  <AlertTriangle
                    className="w-4 h-4 text-[var(--status-warn)] shrink-0"
                    aria-hidden="true"
                  />
                ) : (
                  <CheckCircle2
                    className="w-4 h-4 text-[var(--status-ok)] shrink-0"
                    aria-hidden="true"
                  />
                )}
                <span className="text-sm font-semibold text-[var(--text-primary)]">
                  {findings.length > 0
                    ? `${findings.length} potential exposure${findings.length === 1 ? '' : 's'} detected`
                    : 'No built-in secret patterns matched'}
                </span>
              </div>

              {categoryBreakdown.map(([category, count]) => (
                <div
                  key={category}
                  className="px-4 py-3 min-h-[44px] flex items-center justify-between gap-2 text-xs sm:text-[13px]"
                >
                  <span className="font-medium text-[var(--text-primary)]">{category}</span>
                  <span className="font-mono tabular-nums text-[var(--status-warn)] font-medium">
                    {count} potential {count === 1 ? 'exposure' : 'exposures'}
                  </span>
                </div>
              ))}
            </div>
          </section>

          <Alert tone="warning">
            Automated pattern scanning flags likely exposures but cannot guarantee detection of every custom secret. Review the sanitized preview on the next screen before running AI analysis.
          </Alert>

          {/* Desktop Action Footer (>= 1024px) */}
          <div className="hidden lg:flex items-center justify-between gap-3 pt-2 border-t border-[var(--border-subtle)]">
            <Button variant="secondary" size="md" onClick={onBackToLog}>
              <ArrowLeft className="w-4 h-4" aria-hidden="true" />
              <span>Back to log</span>
            </Button>
            <div className="flex items-center gap-2.5">
              {findings.length === 0 && onSkipToDiagnosis ? (
                <>
                  <Button variant="secondary" size="md" onClick={onProceedToReview}>
                    <span>Inspect preview &amp; manual mask</span>
                  </Button>
                  <Button size="lg" onClick={onSkipToDiagnosis}>
                    <span>Skip to diagnosis</span>
                    <ArrowRight className="w-4 h-4" aria-hidden="true" />
                  </Button>
                </>
              ) : (
                <Button size="lg" onClick={onProceedToReview}>
                  <span>Review redactions</span>
                  <ArrowRight className="w-4 h-4" aria-hidden="true" />
                </Button>
              )}
            </div>
          </div>

          {/* Mobile & Tablet Sticky Bottom Action Bar (< 1024px) */}
          <div className="lg:hidden fixed bottom-0 left-0 right-0 z-40 bg-[var(--bg-surface)] border-t border-[var(--border-subtle)] px-4 sm:px-6 pt-2.5 pb-[calc(0.625rem+max(env(safe-area-inset-bottom,0px),var(--safe-area-inset-bottom,0px)))]">
            <div className="max-w-2xl mx-auto flex items-center gap-2">
              <Button variant="secondary" size="md" onClick={onBackToLog}>
                <ArrowLeft className="w-4 h-4" aria-hidden="true" />
                <span>Back</span>
              </Button>
              {findings.length === 0 && onSkipToDiagnosis ? (
                <>
                  <Button variant="secondary" size="md" onClick={onProceedToReview}>
                    <span>Preview</span>
                  </Button>
                  <Button size="lg" onClick={onSkipToDiagnosis} className="flex-1">
                    <span>Skip to diagnosis</span>
                    <ArrowRight className="w-4 h-4" aria-hidden="true" />
                  </Button>
                </>
              ) : (
                <Button size="lg" onClick={onProceedToReview} className="flex-1">
                  <span>Review redactions</span>
                  <ArrowRight className="w-4 h-4" aria-hidden="true" />
                </Button>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
