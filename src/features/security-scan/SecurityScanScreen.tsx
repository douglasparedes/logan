import { Check, Loader2 } from 'lucide-react';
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
  onProceedToReview: () => void;
}

export function SecurityScanScreen({
  stages,
  isComplete,
  metadata,
  findings,
  onProceedToReview,
}: SecurityScanScreenProps) {
  return (
    <div className="max-w-lg mx-auto py-2 sm:py-4 space-y-6">
      <div className="space-y-1">
        <h1 className="font-display text-xl sm:text-2xl font-semibold tracking-[-0.02em]">
          Local security scan
        </h1>
        <p className="text-sm text-[var(--text-secondary)]">
          Running deterministic parsing and sensitive pattern detection on your device.
        </p>
      </div>

      <div
        aria-live="polite"
        className="border-y border-[var(--border-subtle)] divide-y divide-[var(--border-subtle)]"
      >
        {stages.map((stage) => (
          <div key={stage.id} className="py-3 flex items-center justify-between gap-3">
            <span
              className={`text-[13px] ${
                stage.status === 'pending'
                  ? 'text-[var(--text-muted)]'
                  : 'text-[var(--text-primary)] font-medium'
              }`}
            >
              {stage.label}
            </span>
            {stage.status === 'done' ? (
              <Check className="w-3.5 h-3.5 text-[#0e7c66] dark:text-[#259d84] shrink-0" aria-hidden="true" />
            ) : stage.status === 'active' ? (
              <Loader2 className="w-3.5 h-3.5 text-[#0e7c66] dark:text-[#259d84] animate-spin shrink-0" aria-hidden="true" />
            ) : (
              <span className="text-xs text-[var(--text-muted)]">Queued</span>
            )}
          </div>
        ))}
      </div>

      {isComplete && metadata && (
        <div className="space-y-4">
          <div className="space-y-1 text-xs text-[var(--text-secondary)] tabular-nums">
            <div className="text-[13px] font-medium text-[var(--text-primary)]">
              {findings.length > 0
                ? `${findings.length} potential exposure${findings.length === 1 ? '' : 's'} detected`
                : 'No matching secret patterns detected'}
            </div>
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
              <span>{metadata.lineCount} lines parsed</span>
              <span aria-hidden="true">·</span>
              <span>{metadata.errorLineCount} error lines</span>
              <span aria-hidden="true">·</span>
              <span>Category: {metadata.primaryCategory}</span>
            </div>
          </div>

          <Button size="md" onClick={onProceedToReview}>
            Continue to review
          </Button>
        </div>
      )}
    </div>
  );
}
