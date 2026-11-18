import { useEffect, useState } from 'react';
import { Loader2, AlertTriangle, RotateCcw, ArrowLeft } from 'lucide-react';
import { InferenceMode, InferenceSource } from '../../core/domain/types';
import type { AIErrorCode } from '../../core/interfaces/ai';
import { Button } from '../../components/ui/Button';
import { formatInferenceSource } from '../../components/ui/SeverityLabel';

interface AnalysisProgressScreenProps {
  mode: InferenceMode;
  confirmedSource: InferenceSource | null;
  error: { code: AIErrorCode; message: string } | null;
  onCancel: () => void;
  onFallbackLocal: () => void;
  onRetry: () => void;
}

export function AnalysisProgressScreen({
  mode,
  confirmedSource,
  error,
  onCancel,
  onFallbackLocal,
  onRetry,
}: AnalysisProgressScreenProps) {
  const [elapsedMs, setElapsedMs] = useState(0);

  useEffect(() => {
    if (error) return;
    const start = Date.now();
    const timer = window.setInterval(() => {
      setElapsedMs(Date.now() - start);
    }, 100);
    return () => window.clearInterval(timer);
  }, [error]);

  if (error) {
    return (
      <div className="max-w-lg mx-auto py-2 sm:py-4 space-y-6" role="alert">
        <div className="py-4 border-y border-[var(--border-subtle)] space-y-2">
          <div className="flex items-start gap-2.5">
            <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" aria-hidden="true" />
            <div className="space-y-1">
              <div className="text-[11px] font-mono text-[var(--text-muted)]">{error.code}</div>
              <h1 className="font-display text-lg sm:text-xl font-semibold tracking-[-0.02em] text-[var(--text-primary)]">
                Inference could not complete in {mode === InferenceMode.LOCAL_ONLY ? 'local' : 'hybrid'} mode
              </h1>
              <p className="text-xs sm:text-sm text-[var(--text-secondary)] leading-relaxed">
                {error.message}
              </p>
            </div>
          </div>
        </div>

        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
          <Button size="md" onClick={onFallbackLocal}>
            Run deterministic local diagnosis
          </Button>
          <Button variant="secondary" size="md" onClick={onRetry}>
            <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Retry</span>
          </Button>
          <Button variant="ghost" size="md" onClick={onCancel}>
            <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Back</span>
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-lg mx-auto py-4 sm:py-6 space-y-6" aria-live="polite">
      <div className="flex items-start gap-3">
        <Loader2 className="w-4 h-4 mt-1.5 text-[#0e7c66] dark:text-[#259d84] animate-spin shrink-0" aria-hidden="true" />
        <div className="space-y-1">
          <h1 className="font-display text-xl sm:text-2xl font-semibold tracking-[-0.02em]">
            {mode === InferenceMode.LOCAL_ONLY
              ? 'Analyzing on your device'
              : 'Analyzing sanitized logs'}
          </h1>
          <p className="text-xs sm:text-sm text-[var(--text-secondary)]">
            {confirmedSource
              ? `Confirmed inference source: ${formatInferenceSource(confirmedSource)}`
              : 'Waiting for runtime execution response...'}
          </p>
        </div>
      </div>

      <div className="py-3 border-y border-[var(--border-subtle)] flex items-center justify-between text-xs text-[var(--text-secondary)] tabular-nums">
        <span>Elapsed time</span>
        <span className="font-mono text-[var(--text-primary)]">
          {(elapsedMs / 1000).toFixed(1)}s
        </span>
      </div>

      <div>
        <Button variant="secondary" size="sm" onClick={onCancel}>
          Cancel analysis
        </Button>
      </div>
    </div>
  );
}
