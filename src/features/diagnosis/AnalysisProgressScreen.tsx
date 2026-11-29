import { useEffect, useState } from 'react';
import { Check, Cloud, Cpu, Loader2 } from 'lucide-react';
import type {
  InvestigationTraceAction,
  InvestigationTraceStep,
} from '../../core/domain/investigationTypes';
import {
  InferenceMode,
  InferenceSource,
  isCarbonDeepModel,
  type LocalAiEngine,
} from '../../core/domain/types';
import type { AIErrorCode } from '../../core/interfaces/ai';
import { Alert } from '../../components/feedback/Alert';
import { ErrorState } from '../../components/feedback/ErrorState';
import { Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { KeyValueRow } from '../../components/ui/KeyValueRow';
import { SectionHeader } from '../../components/ui/SectionHeader';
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

const TRACE_ACTION_LABELS: Record<InvestigationTraceAction, string> = {
  initial_triage: 'Initial triage',
  search_logs: 'Search relevant log events',
  read_log_range: 'Read log range',
  inspect_stacktrace: 'Inspect stack trace',
  correlate_events: 'Correlate related events',
  extract_event_facts: 'Extract event facts',
  finish: 'Finalize findings',
};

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
  const isConfirmedLocal = confirmedSource === InferenceSource.ON_DEVICE;
  const showLocalTint = confirmedSource ? isConfirmedLocal : isLocal;
  const latestStep =
    liveTraceSteps.length > 0 ? liveTraceSteps[liveTraceSteps.length - 1] : null;

  return (
    <div className="max-w-xl mx-auto py-4 sm:py-8 space-y-5" aria-live="polite">
      {/* Header + elapsed readout */}
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-start gap-3 min-w-0">
          <div
            className="w-10 h-10 rounded-[10px] border flex items-center justify-center shrink-0 mt-0.5"
            style={{
              backgroundColor: showLocalTint
                ? 'color-mix(in srgb, var(--accent-primary) 12%, transparent)'
                : 'color-mix(in srgb, var(--status-info) 12%, transparent)',
              borderColor: showLocalTint
                ? 'color-mix(in srgb, var(--accent-primary) 30%, transparent)'
                : 'color-mix(in srgb, var(--status-info) 30%, transparent)',
              color: showLocalTint ? 'var(--accent-primary)' : 'var(--status-info)',
            }}
          >
            {showLocalTint ? (
              <Cpu className="w-4 h-4" aria-hidden="true" />
            ) : (
              <Cloud className="w-4 h-4" aria-hidden="true" />
            )}
          </div>
          <div className="space-y-1 min-w-0">
            <h1 className="text-lg sm:text-xl font-semibold tracking-tight text-[var(--text-primary)]">
              {isLocal ? 'Investigating on your device' : 'Investigating sanitized evidence'}
            </h1>
            <p className="text-xs sm:text-sm text-[var(--text-secondary)] leading-relaxed">
              {isLocal
                ? 'Running local evidence analysis and code-based citation verification...'
                : isCarbonDeepModel(activeCloudModel)
                  ? 'Running Gemini 4 Carbon deep multi-hypothesis reasoning via controlled read-only tools...'
                  : 'Inspecting log evidence step-by-step via controlled read-only tools...'}
            </p>
          </div>
        </div>

        <span className="font-mono text-sm font-medium text-[var(--text-muted)] tabular-nums shrink-0 pt-1">
          {(elapsedMs / 1000).toFixed(1)}s
        </span>
      </div>

      {/* Indeterminate progress strip */}
      <div className="logan-pbar" aria-hidden="true">
        <div className="logan-pbar-indet" />
      </div>

      {/* Session status readout (never displays requested mode as confirmed source) */}
      <div className="surface-card px-4 py-3">
        <KeyValueRow label="Requested mode" value={mode} mono />
        {confirmedSource && (
          <KeyValueRow
            label="Confirmed source"
            value={
              <InferenceSourceBadge
                source={confirmedSource}
                localEngine={confirmedLocalEngine}
              />
            }
          />
        )}
        {!isLocal && activeCloudModel && (
          <KeyValueRow
            label="Model"
            value={
              <Badge
                tone={isCarbonDeepModel(activeCloudModel) ? 'info' : 'neutral'}
                mono
              >
                {activeCloudModel}
              </Badge>
            }
          />
        )}
      </div>

      {/* Live investigation trace */}
      <section className="space-y-2.5">
        <SectionHeader
          title="Investigation trace"
          subtitle="Actions and evidence collected. Model reasoning is not shown."
        />

        <ol className="surface-list">
          {liveTraceSteps.map((step) => {
            const actionLabel = TRACE_ACTION_LABELS[step.action] ?? step.action;
            return (
              <li
                key={step.id}
                className="flex items-start gap-3 px-3.5 py-3 text-xs"
              >
                <span
                  className="w-5 h-5 rounded-full flex items-center justify-center shrink-0 mt-0.5 border"
                  style={{
                    backgroundColor: 'color-mix(in srgb, var(--status-ok) 14%, transparent)',
                    borderColor: 'color-mix(in srgb, var(--status-ok) 35%, transparent)',
                    color: 'var(--status-ok)',
                  }}
                  aria-hidden="true"
                >
                  <Check className="w-3 h-3" strokeWidth={2.5} />
                </span>
                <div className="min-w-0 flex-1 space-y-0.5">
                  <div className="font-medium text-[var(--text-primary)] leading-snug">
                    {step.stepNumber} · {actionLabel}
                  </div>
                  <div className="text-[var(--text-secondary)] leading-snug break-words">
                    {step.shortReason}
                  </div>
                </div>
                {step.returnedEvidenceIds.length > 0 && (
                  <span className="font-mono text-[11px] text-[var(--text-muted)] shrink-0 pt-0.5">
                    {step.returnedEvidenceIds.join(' ')}
                  </span>
                )}
              </li>
            );
          })}

          {/* Active waiting/synthesis step */}
          <li className="flex items-center justify-between gap-3 px-3.5 py-3 text-xs">
            <div className="flex items-center gap-3 min-w-0">
              <span
                className="w-5 h-5 rounded-full flex items-center justify-center shrink-0 border border-[var(--border-strong)] bg-[var(--bg-elevated)]"
                aria-hidden="true"
              >
                <Loader2
                  className="w-3 h-3 animate-spin motion-reduce:animate-none"
                  style={{ color: showLocalTint ? 'var(--accent-primary)' : 'var(--status-info)' }}
                />
              </span>
              <span className="text-[var(--text-secondary)] font-medium truncate">
                {latestStep
                  ? 'Validating evidence & synthesizing findings...'
                  : 'Awaiting investigator step...'}
              </span>
            </div>
            <Badge tone={showLocalTint ? 'accent' : 'info'}>Running</Badge>
          </li>
        </ol>
      </section>

      {/* No silent mode-switch privacy guarantee (B22) */}
      <Alert tone="info">
        If the connection drops, Logan stops and asks. It will not switch to local or cloud silently.
      </Alert>

      {/* Cancel action */}
      <div className="pt-1 flex justify-center sm:justify-start">
        <Button
          variant="danger"
          size="md"
          onClick={onCancel}
          className="w-full sm:w-auto"
        >
          Cancel investigation
        </Button>
      </div>
    </div>
  );
}
