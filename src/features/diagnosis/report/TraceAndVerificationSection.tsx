import { Activity, ChevronDown, ChevronUp, ShieldCheck } from 'lucide-react';
import type {
  EvidenceReference,
  InvestigationResult,
  VerificationCheck,
} from '../../../core/domain/investigationTypes';
import type { AnalysisResult } from '../../../core/domain/types';
import { Alert } from '../../../components/feedback/Alert';
import { Badge } from '../../../components/ui/Badge';
import { KeyValueRow } from '../../../components/ui/KeyValueRow';
import { formatInferenceSource } from '../../../components/ui/SeverityLabel';
import {
  CheckStatusIcon,
  CitationChips,
  VerificationStatusPill,
} from './reportHelpers';

interface TraceAndVerificationSectionProps {
  result: AnalysisResult;
  investigation: InvestigationResult;
  activeModelLabel: string;
  evidenceById: Map<string, EvidenceReference>;
  traceExpanded: boolean;
  verificationExpanded: boolean;
  onToggleTrace: () => void;
  onToggleVerification: () => void;
  onJumpToEvidence: (evidenceId: string) => void;
}

function checkTone(
  status: VerificationCheck['status']
): 'ok' | 'warning' | 'danger' | 'neutral' {
  switch (status) {
    case 'passed':
      return 'ok';
    case 'warning':
      return 'warning';
    case 'failed':
      return 'danger';
    default:
      return 'neutral';
  }
}

export function TraceAndVerificationSection({
  result,
  investigation,
  activeModelLabel,
  evidenceById,
  traceExpanded,
  verificationExpanded,
  onToggleTrace,
  onToggleVerification,
  onJumpToEvidence,
}: TraceAndVerificationSectionProps) {
  return (
    <div className="space-y-3 pt-2 border-t border-[var(--border-subtle)]">
      {/* Investigation Trace */}
      <section
        aria-labelledby="investigation-trace-heading"
        className="surface-card overflow-hidden"
      >
        <button
          type="button"
          onClick={onToggleTrace}
          aria-expanded={traceExpanded}
          className="w-full min-h-[48px] px-4 py-3 flex items-center justify-between gap-3 text-left hover:bg-[var(--bg-elevated)]/45 active:bg-[var(--bg-elevated)] logan-focus-ring cursor-pointer transition-colors"
        >
          <div className="flex items-center gap-2 min-w-0">
            <Activity className="w-4 h-4 text-[var(--accent-primary)] shrink-0" aria-hidden="true" />
            <span
              id="investigation-trace-heading"
              className="text-xs sm:text-sm font-semibold text-[var(--text-primary)]"
            >
              Investigation activity
            </span>
            <Badge tone="neutral" mono>
              {investigation.trace.length} step{investigation.trace.length === 1 ? '' : 's'}
            </Badge>
          </div>
          {traceExpanded ? (
            <ChevronUp className="w-4 h-4 text-[var(--text-muted)] shrink-0" aria-hidden="true" />
          ) : (
            <ChevronDown className="w-4 h-4 text-[var(--text-muted)] shrink-0" aria-hidden="true" />
          )}
        </button>

        {traceExpanded && (
          <ol className="border-t border-[var(--border-subtle)] divide-y divide-[var(--border-subtle)] px-4 text-xs">
            {investigation.trace.map((step) => (
              <li
                key={step.id}
                className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
              >
                <div className="flex items-start gap-2.5 min-w-0">
                  <span className="font-mono text-[var(--text-muted)] tabular-nums shrink-0 mt-0.5">
                    #{step.stepNumber}
                  </span>
                  <div className="space-y-0.5 min-w-0">
                    <div className="text-[var(--text-primary)] leading-snug">
                      {step.shortReason}
                    </div>
                    <div className="font-mono text-[11px] text-[var(--text-muted)]">
                      {step.action}
                    </div>
                  </div>
                </div>
                {step.returnedEvidenceIds.length > 0 && (
                  <CitationChips
                    ids={step.returnedEvidenceIds}
                    evidenceById={evidenceById}
                    onJumpToEvidence={onJumpToEvidence}
                  />
                )}
              </li>
            ))}
          </ol>
        )}
      </section>

      {/* Deterministic Verification Details */}
      <section
        aria-labelledby="verification-details-heading"
        className="surface-card overflow-hidden"
      >
        <button
          type="button"
          onClick={onToggleVerification}
          aria-expanded={verificationExpanded}
          className="w-full min-h-[48px] px-4 py-3 flex items-center justify-between gap-3 text-left hover:bg-[var(--bg-elevated)]/45 active:bg-[var(--bg-elevated)] logan-focus-ring cursor-pointer transition-colors"
        >
          <div className="flex flex-wrap items-center gap-2 min-w-0">
            <ShieldCheck
              className="w-4 h-4 text-[var(--accent-primary)] shrink-0"
              aria-hidden="true"
            />
            <span
              id="verification-details-heading"
              className="text-xs sm:text-sm font-semibold text-[var(--text-primary)]"
            >
              Verification details
            </span>
            <VerificationStatusPill status={investigation.verification.status} />
          </div>
          {verificationExpanded ? (
            <ChevronUp className="w-4 h-4 text-[var(--text-muted)] shrink-0" aria-hidden="true" />
          ) : (
            <ChevronDown className="w-4 h-4 text-[var(--text-muted)] shrink-0" aria-hidden="true" />
          )}
        </button>

        {verificationExpanded && (
          <div className="border-t border-[var(--border-subtle)] p-4 space-y-4 text-xs">
            <Alert tone="warning" title="Evidence checks passed ≠ cause proven">
              Deterministic code checks verify that every citation ID, line range, verbatim
              sanitized excerpt, and discrete mechanical token matches the imported log. Passing
              checks validate the evidence—not that an AI hypothesis is mathematically proven.
            </Alert>

            <ul className="surface-list">
              {investigation.verification.checks.map((chk) => (
                <li key={chk.id} className="px-3.5 py-3 flex items-start gap-2.5">
                  <CheckStatusIcon status={chk.status} />
                  <div className="space-y-1 min-w-0 flex-1">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-semibold text-[var(--text-primary)]">{chk.label}</span>
                      <Badge tone={checkTone(chk.status)} className="capitalize">
                        {chk.status.replace(/_/g, ' ')}
                      </Badge>
                    </div>
                    <p className="text-[var(--text-secondary)] leading-relaxed">{chk.message}</p>
                    {chk.affectedClaimIds && chk.affectedClaimIds.length > 0 && (
                      <p className="font-mono text-[11px] text-[var(--text-muted)]">
                        Affected items: {chk.affectedClaimIds.join(', ')}
                      </p>
                    )}
                  </div>
                </li>
              ))}
            </ul>

            {/* 5-field Inference Metadata */}
            <div className="rounded-[10px] border border-[var(--border-subtle)] bg-[var(--bg-well)] px-3.5 py-2.5">
              <KeyValueRow label="Provider" value={investigation.inference.provider} mono />
              <KeyValueRow
                label="Actual source"
                value={formatInferenceSource(
                  result.inferenceSource,
                  result.localEngine,
                  activeModelLabel
                )}
              />
              <KeyValueRow label="Mode" value={investigation.inference.analysisMode} mono />
              <KeyValueRow
                label="Elapsed"
                value={`${investigation.inference.elapsedMs ?? result.elapsedMs} ms`}
                mono
              />
              <KeyValueRow label="Model / Runtime" value={activeModelLabel} mono />
            </div>

            {investigation.inference.usageMetadata?.totalTokenCount !== undefined && (
              <p className="font-mono text-[11px] text-[var(--text-muted)] tabular-nums">
                Tokens reported by SDK: total{' '}
                {investigation.inference.usageMetadata.totalTokenCount.toLocaleString()} (prompt{' '}
                {(investigation.inference.usageMetadata.promptTokenCount ?? 0).toLocaleString()},
                output{' '}
                {(
                  investigation.inference.usageMetadata.candidatesTokenCount ?? 0
                ).toLocaleString()}
                {typeof investigation.inference.usageMetadata.thoughtsTokenCount === 'number' &&
                  investigation.inference.usageMetadata.thoughtsTokenCount > 0 &&
                  `, thinking ${investigation.inference.usageMetadata.thoughtsTokenCount.toLocaleString()}`}
                )
              </p>
            )}
          </div>
        )}
      </section>
    </div>
  );
}
