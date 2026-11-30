import {
  AlertTriangle,
  CheckCircle2,
  ShieldCheck,
  XCircle,
} from 'lucide-react';
import type {
  EvidenceReference,
  InvestigationResult,
  InvestigationStatus,
  VerificationCheck,
} from '../../../core/domain/investigationTypes';
import { SeverityLevel } from '../../../core/domain/types';
import { Badge } from '../../../components/ui/Badge';

export function mapInvSeverityToBadge(
  sev: InvestigationResult['severity'],
  fallback: SeverityLevel
): SeverityLevel {
  switch (sev) {
    case 'critical':
      return SeverityLevel.CRITICAL;
    case 'high':
      return SeverityLevel.HIGH;
    case 'medium':
      return SeverityLevel.MEDIUM;
    case 'low':
      return SeverityLevel.LOW;
    case 'info':
      return SeverityLevel.INFO;
    default:
      return fallback;
  }
}

export function formatConfidenceText(conf?: 'low' | 'medium' | 'high'): string {
  if (!conf) return 'Not estimated';
  return conf.charAt(0).toUpperCase() + conf.slice(1);
}

export function formatElapsedCompact(ms?: number): string | null {
  if (typeof ms !== 'number' || !Number.isFinite(ms) || ms <= 0) return null;
  if (ms >= 1000) return `${(ms / 1000).toFixed(1)} s`;
  return `${Math.round(ms)} ms`;
}

export function InvestigationStatusBadge({ status }: { status: InvestigationStatus }) {
  switch (status) {
    case 'complete':
      return <Badge tone="ok">Complete</Badge>;
    case 'partial':
      return <Badge tone="warning">Partial</Badge>;
    case 'insufficient_evidence':
      return <Badge tone="warning">Insufficient evidence</Badge>;
    case 'failed':
      return <Badge tone="danger">Failed</Badge>;
  }
}

export function ConfidenceBars({ confidence }: { confidence?: 'low' | 'medium' | 'high' }) {
  if (!confidence) return null;
  const filled = confidence === 'high' ? 3 : confidence === 'medium' ? 2 : 1;
  const barColor =
    confidence === 'high'
      ? 'bg-[var(--status-ok)]'
      : confidence === 'medium'
        ? 'bg-[var(--status-warn)]'
        : 'bg-[var(--text-muted)]';

  return (
    <span
      className="inline-flex items-center gap-1.5 text-xs text-[var(--text-secondary)] whitespace-nowrap"
      title="Confidence is an AI estimate, not mathematical proof"
    >
      <span className="inline-flex items-end gap-[2px] h-2.5" aria-hidden="true">
        {[1, 2, 3].map((step) => (
          <span
            key={step}
            className={`w-[3px] rounded-[1px] ${
              step === 1 ? 'h-1.5' : step === 2 ? 'h-2' : 'h-2.5'
            } ${step <= filled ? barColor : 'bg-[var(--border-strong)]'}`}
          />
        ))}
      </span>
      <span className="font-mono text-[11px]">{formatConfidenceText(confidence)} estimate</span>
    </span>
  );
}

export function VerificationStatusPill({
  status,
}: {
  status: InvestigationResult['verification']['status'];
}) {
  if (status === 'passed') {
    return (
      <Badge tone="ok">
        <ShieldCheck className="w-3 h-3" aria-hidden="true" />
        <span>Evidence checks passed</span>
      </Badge>
    );
  }
  if (status === 'partial') {
    return (
      <Badge tone="warning">
        <AlertTriangle className="w-3 h-3" aria-hidden="true" />
        <span>Partially validated</span>
      </Badge>
    );
  }
  return (
    <Badge tone="danger">
      <XCircle className="w-3 h-3" aria-hidden="true" />
      <span>Verification failed</span>
    </Badge>
  );
}

export function CheckStatusIcon({ status }: { status: VerificationCheck['status'] }) {
  switch (status) {
    case 'passed':
      return (
        <CheckCircle2
          className="w-4 h-4 text-[var(--status-ok)] shrink-0 mt-0.5"
          aria-hidden="true"
        />
      );
    case 'warning':
      return (
        <AlertTriangle
          className="w-4 h-4 text-[var(--status-warn)] shrink-0 mt-0.5"
          aria-hidden="true"
        />
      );
    case 'failed':
      return (
        <XCircle
          className="w-4 h-4 text-[var(--status-error)] shrink-0 mt-0.5"
          aria-hidden="true"
        />
      );
    default:
      return (
        <span
          className="w-2 h-2 rounded-full bg-[var(--border-strong)] shrink-0 mt-1.5 mx-1"
          aria-hidden="true"
        />
      );
  }
}

export function CitationChips({
  ids,
  evidenceById,
  onJumpToEvidence,
  tone = 'support',
}: {
  ids: string[];
  evidenceById: Map<string, EvidenceReference>;
  onJumpToEvidence: (evidenceId: string) => void;
  tone?: 'support' | 'contra';
}) {
  if (ids.length === 0) return null;
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      {ids.map((evId) => {
        const ev = evidenceById.get(evId);
        if (!ev || ev.verificationStatus === 'invalid') {
          return (
            <span
              key={evId}
              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-[5px] font-mono text-[11px] text-[var(--status-error)] border"
              style={{
                backgroundColor: 'var(--status-error-soft)',
                borderColor: 'color-mix(in srgb, var(--status-error) 30%, transparent)',
              }}
              title="Citation rejected by deterministic verification"
            >
              <span>{evId} (unverified)</span>
            </span>
          );
        }

        const rangeLabel =
          ev.lineStart === ev.lineEnd ? `L${ev.lineStart}` : `L${ev.lineStart}–L${ev.lineEnd}`;
        return (
          <button
            key={evId}
            type="button"
            onClick={() => onJumpToEvidence(evId)}
            className={`min-h-[30px] max-lg:min-h-[36px] px-2 py-0.5 rounded-[6px] font-mono text-[11px] transition-colors cursor-pointer inline-flex items-center gap-1 border logan-focus-ring ${
              tone === 'contra'
                ? 'bg-[var(--status-warn-soft)] text-[var(--status-warn)] border-[color-mix(in_srgb,var(--status-warn)_30%,transparent)] hover:border-[var(--status-warn)] active:opacity-85'
                : 'bg-[var(--bg-elevated)] text-[var(--text-primary)] border-[var(--border-strong)] hover:border-[var(--accent-primary)] active:bg-[var(--bg-surface)]'
            }`}
          >
            <span
              className={`font-semibold ${
                tone === 'contra' ? 'text-[var(--status-warn)]' : 'text-[var(--accent-primary)]'
              }`}
            >
              {ev.id}
            </span>
            <span className="text-[var(--text-muted)]">·</span>
            <span className="tabular-nums">{rangeLabel}</span>
          </button>
        );
      })}
    </div>
  );
}
