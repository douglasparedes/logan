import { useMemo } from 'react';
import { AlertTriangle, ArrowLeft, ArrowRight, CheckCircle2, Loader2, Shield } from 'lucide-react';
import type { LogPreprocessingMetadata, SecretFinding } from '../../core/domain/types';
import { Button } from '../../components/ui/Button';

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
}

export function SecurityScanScreen({
  stages,
  isComplete,
  metadata,
  findings,
  onBackToLog,
  onProceedToReview,
}: SecurityScanScreenProps) {
  const categoryBreakdown = useMemo(() => {
    const counts = new Map<string, number>();
    for (const f of findings) {
      counts.set(f.category, (counts.get(f.category) || 0) + 1);
    }
    return Array.from(counts.entries());
  }, [findings]);

  return (
    <div className="max-w-lg mx-auto py-4 sm:py-6 space-y-6">
      <div className="space-y-1.5">
        <div className="inline-flex items-center gap-1.5 text-xs font-medium text-[#0e7c66] dark:text-[#259d84]">
          <Shield className="w-3.5 h-3.5" aria-hidden="true" />
          <span>Local deterministic scan</span>
        </div>
        <h1 className="font-display text-xl sm:text-2xl font-semibold">
          {isComplete ? 'Local security scan complete' : 'Scanning log locally'}
        </h1>
        <p className="text-sm text-[var(--text-secondary)] leading-relaxed">
          Parsing log structure and scanning for potentially sensitive content on your device.
        </p>
      </div>

      <div
        aria-live="polite"
        className="surface-card divide-y divide-[var(--border-subtle)] px-4"
      >
        {stages.map((stage) => (
          <div key={stage.id} className="py-3.5 flex items-center justify-between gap-3">
            <span
              className={`text-sm ${
                stage.status === 'pending'
                  ? 'text-[var(--text-muted)]'
                  : 'text-[var(--text-primary)] font-medium'
              }`}
            >
              {stage.label}
            </span>
            {stage.status === 'done' ? (
              <CheckCircle2
                className="w-4 h-4 text-[#0e7c66] dark:text-[#259d84] shrink-0"
                aria-hidden="true"
              />
            ) : stage.status === 'active' ? (
              <Loader2
                className="w-4 h-4 text-[#0e7c66] dark:text-[#259d84] animate-spin shrink-0"
                aria-hidden="true"
              />
            ) : (
              <span className="text-xs text-[var(--text-muted)]">Queued</span>
            )}
          </div>
        ))}
      </div>

      {isComplete && metadata && (
        <div className="surface-card p-4 space-y-4">
          <div className="space-y-2">
            <div className="flex items-start gap-2.5">
              {findings.length > 0 ? (
                <AlertTriangle
                  className="w-4 h-4 mt-0.5 text-amber-600 dark:text-amber-400 shrink-0"
                  aria-hidden="true"
                />
              ) : (
                <CheckCircle2
                  className="w-4 h-4 mt-0.5 text-[#0e7c66] dark:text-[#259d84] shrink-0"
                  aria-hidden="true"
                />
              )}
              <div className="space-y-1 min-w-0">
                <div className="text-sm font-semibold text-[var(--text-primary)]">
                  {findings.length > 0
                    ? `${findings.length} potential exposure${findings.length === 1 ? '' : 's'} detected`
                    : 'No built-in secret patterns matched'}
                </div>
                <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-[var(--text-secondary)] tabular-nums">
                  <span>{metadata.lineCount.toLocaleString()} lines</span>
                  <span aria-hidden="true">·</span>
                  <span>{metadata.errorLineCount} error lines</span>
                  <span aria-hidden="true">·</span>
                  <span>{metadata.primaryCategory}</span>
                </div>
              </div>
            </div>

            {categoryBreakdown.length > 0 && (
              <ul className="pt-2 border-t border-[var(--border-subtle)] divide-y divide-[var(--border-subtle)] text-xs text-[var(--text-secondary)]">
                {categoryBreakdown.map(([category, count]) => (
                  <li key={category} className="py-1.5 flex items-center justify-between gap-2">
                    <span>{category}</span>
                    <span className="font-mono tabular-nums text-amber-700 dark:text-amber-300 font-medium">
                      {count} potential {count === 1 ? 'exposure' : 'exposures'}
                    </span>
                  </li>
                ))}
              </ul>
            )}

            <p className="text-xs text-[var(--text-muted)] leading-relaxed pt-1">
              Automated pattern scanning flags likely exposures but cannot guarantee detection of every custom secret. Review the sanitized preview on the next screen before running AI analysis.
            </p>
          </div>

          <div className="flex flex-col-reverse sm:flex-row sm:justify-between gap-2 pt-1">
            <Button variant="secondary" size="md" onClick={onBackToLog}>
              <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Back to log</span>
            </Button>
            <Button size="md" onClick={onProceedToReview}>
              <span>Review redactions</span>
              <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
