import { useEffect, useState } from 'react';
import { Cloud, Cpu, Loader2 } from 'lucide-react';
import { InferenceMode, InferenceSource, type LocalAiEngine } from '../../core/domain/types';
import type { AIErrorCode } from '../../core/interfaces/ai';
import { ErrorState } from '../../components/feedback/ErrorState';
import { Button } from '../../components/ui/Button';
import { InferenceSourceBadge } from '../../components/ui/SeverityLabel';

interface AnalysisProgressScreenProps {
  mode: InferenceMode;
  confirmedSource: InferenceSource | null;
  confirmedLocalEngine?: LocalAiEngine;
  error: { code: AIErrorCode; message: string } | null;
  onCancel: () => void;
  onFallbackLocal: () => void;
  onRetry: () => void;
}

export function AnalysisProgressScreen({
  mode,
  confirmedSource,
  confirmedLocalEngine,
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
              <h1 className="font-display text-lg sm:text-xl font-semibold">
                {isLocal ? 'Analyzing on your device' : 'Analyzing sanitized logs'}
              </h1>
              <p className="text-xs sm:text-sm text-[var(--text-secondary)] leading-relaxed">
                {isLocal
                  ? 'Running local diagnostic engine on sanitized log lines...'
                  : 'Generating structured diagnostic report from sanitized log content...'}
              </p>
            </div>
          </div>

          <span className="font-mono text-sm font-medium text-[var(--text-primary)] tabular-nums shrink-0">
            {(elapsedMs / 1000).toFixed(1)}s
          </span>
        </div>

        {/* Honest indeterminate activity row — no fabricated percentage or fake stages */}
        <div className="pt-4 border-t border-[var(--border-subtle)] flex items-center justify-between gap-3 text-xs text-[var(--text-secondary)]">
          <div className="flex items-center gap-2">
            <Loader2
              className="w-4 h-4 text-[#0e7c66] dark:text-[#259d84] animate-spin shrink-0"
              aria-hidden="true"
            />
            <span>Awaiting structured diagnosis response</span>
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
          Cancel analysis
        </Button>
      </div>
    </div>
  );
}
