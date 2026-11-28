import { useEffect, useState } from 'react';
import { CheckCircle2, Cloud, Cpu, Loader2 } from 'lucide-react';
import type { InvestigationTraceStep } from '../../core/domain/investigationTypes';
import {
  InferenceMode,
  InferenceSource,
  isCarbonDeepModel,
  type LocalAiEngine,
} from '../../core/domain/types';
import type { AIErrorCode } from '../../core/interfaces/ai';
import { ErrorState } from '../../components/feedback/ErrorState';
import { Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { InferenceSourceBadge } from '../../components/ui/SeverityLabel';

interface AnalysisProgressScreenProps {
  mode: InferenceMode;
  activeCloudModel?: string;
  confirmedSource: InferenceSource | null;
  confirmedLocalEngine?: LocalAiEngine;
  liveTraceSteps?: InvestigationTraceStep[];
  error: { code: AIErrorCode; message: string } | null;
  onCancel: () => void;
  onFallbackLocal: () => void;
  onRetry: () => void;
}

export function AnalysisProgressScreen({
  mode,
  activeCloudModel,
  confirmedSource,
  confirmedLocalEngine,
  liveTraceSteps = [],
  error,
  onCancel,
  onFallbackLocal,
  onRetry,
}: AnalysisProgressScreenProps) {
  const [elapsedMs, setElapsedMs] = useState(0);

  useEffect(() => {
    if (error) return;
    setElapsedMs(0);
    const start = Date.now();
    const timer = window.setInterval(() => {
      setElapsedMs(Date.now() - start);
    }, 150);
    return () => window.clearInterval(timer);
  }, [error]);

  if (error) {
    return (
      <ErrorState
        code={error.code}
        message={error.message}
        onRetry={onRetry}
        onFallbackLocal={onFallbackLocal}
        onBack={onCancel}
      />
    );
  }

  const isLocal = mode === InferenceMode.LOCAL_ONLY;
  const latestStep =
    liveTraceSteps.length > 0 ? liveTraceSteps[liveTraceSteps.length - 1] : null;

  return (
    <div className="max-w-lg mx-auto py-8 space-y-6" aria-live="polite">
      <div className="surface-card p-6 space-y-5">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="w-9 h-9 rounded-md bg-[var(--bg-elevated)] border border-[var(--border-subtle)] flex items-center justify-center shrink-0 mt-0.5">
              {isLocal ? (
                <Cpu className="w-4 h-4 text-[#0e7c66] dark:text-[#259d84]" aria-hidden="true" />
              ) : (
                <Cloud className="w-4 h-4 text-[#0e7c66] dark:text-[#259d84]" aria-hidden="true" />
              )}
            </div>
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="font-display text-lg sm:text-xl font-semibold">
                  {isLocal ? 'Investigating on your device' : 'Investigating sanitized evidence'}
                </h1>
                {!isLocal && activeCloudModel && (
                  <Badge tone={isCarbonDeepModel(activeCloudModel) ? 'accent' : 'neutral'} mono>
                    {activeCloudModel}
                  </Badge>
                )}
              </div>
              <p className="text-xs sm:text-sm text-[var(--text-secondary)] leading-relaxed">
                {isLocal
                  ? 'Running local evidence analysis and code-based citation verification...'
                  : isCarbonDeepModel(activeCloudModel)
                    ? 'Running Gemini 4 Carbon deep multi-hypothesis reasoning via controlled read-only tools...'
                    : 'Inspecting log evidence step-by-step via controlled read-only tools...'}
              </p>
            </div>
          </div>

          <span className="font-mono text-sm font-medium text-[var(--text-primary)] tabular-nums shrink-0">
            {(elapsedMs / 1000).toFixed(1)}s
          </span>
        </div>

        {liveTraceSteps.length > 0 && (
          <ol className="border-t border-[var(--border-subtle)] pt-3 space-y-2 text-xs">
            {liveTraceSteps.map((step) => (
              <li key={step.id} className="flex items-start gap-2 text-[var(--text-secondary)]">
                <CheckCircle2
                  className="w-3.5 h-3.5 text-[#0e7c66] dark:text-[#259d84] shrink-0 mt-0.5"
                  aria-hidden="true"
                />
                <span className="leading-snug">{step.shortReason}</span>
              </li>
            ))}
          </ol>
        )}

        <div className="pt-4 border-t border-[var(--border-subtle)] flex items-center justify-between gap-3 text-xs text-[var(--text-secondary)]">
          <div className="flex items-center gap-2 min-w-0">
            <Loader2
              className="w-4 h-4 text-[#0e7c66] dark:text-[#259d84] animate-spin shrink-0"
              aria-hidden="true"
            />
            <span className="truncate">
              {latestStep
                ? 'Validating evidence & synthesizing findings...'
                : 'Awaiting investigator step...'}
            </span>
          </div>

          {confirmedSource && (
            <InferenceSourceBadge
              source={confirmedSource}
              localEngine={confirmedLocalEngine}
            />
          )}
        </div>
      </div>

      <div className="flex justify-center sm:justify-start">
        <Button variant="secondary" size="md" onClick={onCancel} className="w-full sm:w-auto">
          Cancel investigation
        </Button>
      </div>
    </div>
  );
}
