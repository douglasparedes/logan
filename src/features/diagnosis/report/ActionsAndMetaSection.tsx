import { useMemo } from 'react';
import { CheckCircle2, Copy, Lock, Share2, Shield, Terminal } from 'lucide-react';
import type {
  EvidenceReference,
  InvestigationResult,
} from '../../../core/domain/investigationTypes';
import type { SecurityFindingSummary } from '../../../core/domain/types';
import { buildLeakPreventionGuidance } from '../../../processing';
import { Badge } from '../../../components/ui/Badge';
import { Button } from '../../../components/ui/Button';
import { SectionHeader } from '../../../components/ui/SectionHeader';
import { CitationChips } from './reportHelpers';

interface ActionsAndMetaSectionProps {
  investigation: InvestigationResult;
  securityFindings: SecurityFindingSummary[];
  totalRedacted: number;
  totalDetected: number;
  evidenceById: Map<string, EvidenceReference>;
  onJumpToEvidence: (evidenceId: string) => void;
  onQuickCopyFixPrompt: () => void;
  onOpenFixPrompt: () => void;
}

export function ActionsAndMetaSection({
  investigation,
  securityFindings,
  totalRedacted,
  totalDetected,
  evidenceById,
  onJumpToEvidence,
  onQuickCopyFixPrompt,
  onOpenFixPrompt,
}: ActionsAndMetaSectionProps) {
  const leakPreventionItems = useMemo(
    () => buildLeakPreventionGuidance(securityFindings),
    [securityFindings]
  );

  return (
    <div className="space-y-7">
      {/* 6. Recommended Actions */}
      <section aria-labelledby="actions-heading" className="space-y-3">
        <SectionHeader
          id="actions-heading"
          title="Recommended actions"
          subtitle="Manual verification & remediation steps (never executed automatically)"
        />

        {investigation.recommendedActions.length === 0 ? (
          <div className="surface-card px-4 py-3.5 text-sm text-[var(--text-secondary)]">
            No prioritized debugging steps were generated.
          </div>
        ) : (
          <ol className="surface-list">
            {investigation.recommendedActions.map((step, idx) => {
              const prio = step.priority || 'medium';
              return (
                <li key={step.id} className="px-4 py-3.5 flex items-start gap-3.5">
                  <span className="w-6 h-6 rounded-[6px] bg-[var(--bg-elevated)] border border-[var(--border-subtle)] font-mono text-xs font-semibold text-[var(--text-primary)] flex items-center justify-center shrink-0 tabular-nums mt-0.5">
                    {idx + 1}
                  </span>
                  <div className="space-y-1.5 min-w-0 flex-1">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-sm font-semibold text-[var(--text-primary)]">
                        {step.title || `Debugging step ${idx + 1}`}
                      </span>
                      <Badge
                        tone={
                          prio === 'immediate'
                            ? 'danger'
                            : prio === 'high'
                              ? 'warning'
                              : 'neutral'
                        }
                        className="capitalize"
                      >
                        {prio}
                      </Badge>
                    </div>
                    <p className="text-[13.5px] text-[var(--text-secondary)] leading-relaxed">
                      {step.text}
                    </p>
                    {step.supportingEvidenceIds.length > 0 && (
                      <div className="pt-0.5">
                        <CitationChips
                          ids={step.supportingEvidenceIds}
                          evidenceById={evidenceById}
                          onJumpToEvidence={onJumpToEvidence}
                        />
                      </div>
                    )}
                  </div>
                </li>
              );
            })}
          </ol>
        )}
      </section>

      {/* 6b. AI Code Agent Remediation Prompt Card */}
      <section
        aria-labelledby="ai-fix-prompt-heading"
        className="surface-card p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
      >
        <div className="flex items-start gap-3 min-w-0">
          <div
            className="w-9 h-9 rounded-[9px] border flex items-center justify-center shrink-0 mt-0.5"
            style={{
              backgroundColor: 'color-mix(in srgb, var(--accent-primary) 12%, transparent)',
              borderColor: 'color-mix(in srgb, var(--accent-primary) 28%, transparent)',
              color: 'var(--accent-primary)',
            }}
          >
            <Terminal className="w-4 h-4" aria-hidden="true" />
          </div>
          <div className="space-y-1 min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2
                id="ai-fix-prompt-heading"
                className="text-sm font-semibold text-[var(--text-primary)]"
              >
                Fix with an AI code agent
              </h2>
              <Badge tone="accent">Sanitized</Badge>
            </div>
            <p className="text-xs sm:text-[13px] text-[var(--text-secondary)] leading-relaxed max-w-2xl">
              Generate a structured remediation prompt separating verified log facts from candidate
              hypotheses—ready to paste or share into Claude Code, Cursor, Antigravity, Copilot, or
              Codex without exposing secrets.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <Button size="sm" variant="primary" onClick={onQuickCopyFixPrompt}>
            <Copy className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Copy AI fix prompt</span>
          </Button>
          <Button size="sm" variant="secondary" onClick={onOpenFixPrompt}>
            <Share2 className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Preview &amp; share</span>
          </Button>
        </div>
      </section>

      {/* 6c. Leak-Prevention Logger Remediation ("Fix the Leak, Not Just the Crash") */}
      {leakPreventionItems.length > 0 && (
        <section aria-labelledby="leak-prevention-heading" className="space-y-3">
          <SectionHeader
            id="leak-prevention-heading"
            title="Prevent future secret leaks"
            subtitle="Harden logging at the source so sensitive values never hit stdout or log sinks again"
            right={
              <Badge tone="warning">
                <Lock className="w-3 h-3" aria-hidden="true" />
                <span>Logger hardening</span>
              </Badge>
            }
          />
          <ul className="surface-list divide-y divide-[var(--border-subtle)]">
            {leakPreventionItems.map((item) => (
              <li key={item.category} className="p-4 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-sm font-semibold text-[var(--text-primary)]">
                    {item.title}
                  </span>
                  <Badge tone="neutral" mono>
                    {item.category}
                  </Badge>
                </div>
                <p className="text-xs sm:text-[13px] text-[var(--text-secondary)] leading-relaxed">
                  {item.recommendation}
                </p>
                <pre className="surface-well px-3 py-2 font-mono text-[11.5px] text-[var(--text-primary)] overflow-x-auto log-scroll">
                  {item.codeHint}
                </pre>
              </li>
            ))}
          </ul>
        </section>
      )}

      {/* 7. Missing Context, Caveats & Security Findings */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
        <section aria-labelledby="missing-context-heading" className="space-y-2.5">
          <SectionHeader id="missing-context-heading" title="Missing context & caveats" />
          {investigation.missingContext.length === 0 &&
          investigation.caveats.length === 0 &&
          !investigation.omittedMaterialNote ? (
            <div className="surface-card px-4 py-3.5 text-xs sm:text-[13px] text-[var(--text-secondary)] leading-relaxed">
              No additional missing context noted for this excerpt.
            </div>
          ) : (
            <ul className="surface-list text-xs sm:text-[13px] text-[var(--text-secondary)]">
              {investigation.omittedMaterialNote && (
                <li className="px-4 py-3 leading-relaxed text-[var(--status-warn)]">
                  {investigation.omittedMaterialNote}
                </li>
              )}
              {investigation.missingContext.map((item, idx) => (
                <li key={`mc_${idx}`} className="px-4 py-3 leading-relaxed">
                  {item}
                </li>
              ))}
              {investigation.caveats.map((item, idx) => (
                <li key={`cav_${idx}`} className="px-4 py-3 leading-relaxed text-[var(--text-muted)]">
                  {item}
                </li>
              ))}
            </ul>
          )}
        </section>

        <section aria-labelledby="security-findings-heading" className="space-y-2.5">
          <SectionHeader id="security-findings-heading" title="Redaction & privacy summary" />
          {securityFindings.length === 0 ? (
            <div className="surface-card px-4 py-3.5 flex items-center gap-2.5 text-xs sm:text-[13px] text-[var(--text-secondary)]">
              <CheckCircle2
                className="w-4 h-4 text-[var(--status-ok)] shrink-0"
                aria-hidden="true"
              />
              <span>No potential secret exposures flagged during local scan.</span>
            </div>
          ) : (
            <div className="surface-card overflow-hidden">
              <div className="px-4 py-3 bg-[var(--bg-elevated)]/45 border-b border-[var(--border-subtle)] flex items-center gap-2 text-xs sm:text-[13px] font-medium text-[var(--text-primary)]">
                <Shield
                  className="w-4 h-4 text-[var(--status-warn)] shrink-0"
                  aria-hidden="true"
                />
                <span>
                  {totalRedacted} of {totalDetected} potential exposure
                  {totalDetected === 1 ? '' : 's'} masked locally
                </span>
              </div>
              <ul className="divide-y divide-[var(--border-subtle)] text-xs sm:text-[13px] text-[var(--text-secondary)]">
                {securityFindings.map((sf, idx) => (
                  <li key={idx} className="flex items-center justify-between gap-2 px-4 py-2.5">
                    <span>{sf.category}</span>
                    <span className="font-mono text-xs tabular-nums text-[var(--text-muted)]">
                      {sf.redactedCount}/{sf.count} redacted
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
