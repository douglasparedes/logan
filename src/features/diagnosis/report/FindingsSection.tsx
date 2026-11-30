import { AlertTriangle, Check, GitCompareArrows } from 'lucide-react';
import type {
  EvidenceReference,
  InvestigationResult,
} from '../../../core/domain/investigationTypes';
import { sanitizeSourceName } from '../../../processing';
import { Badge } from '../../../components/ui/Badge';
import { ClaimCard } from '../../../components/ui/ClaimCard';
import { SectionHeader } from '../../../components/ui/SectionHeader';
import { CitationChips, ConfidenceBars } from './reportHelpers';

interface FindingsSectionProps {
  investigation: InvestigationResult;
  evidenceById: Map<string, EvidenceReference>;
  onJumpToEvidence: (evidenceId: string) => void;
}

export function FindingsSection({
  investigation,
  evidenceById,
  onJumpToEvidence,
}: FindingsSectionProps) {
  const cmp = investigation.comparison;

  return (
    <div className="space-y-7">
      {/* Optional Baseline / Multi-Log Comparison Diff */}
      {cmp && (
        <section aria-labelledby="comparison-diff-heading" className="space-y-3">
          <SectionHeader
            id="comparison-diff-heading"
            title="Baseline comparison diff"
            subtitle={`Compared against sanitized ${sanitizeSourceName(cmp.baselineSourceName)}`}
            right={
              <Badge tone="accent" mono>
                <GitCompareArrows className="w-3 h-3" aria-hidden="true" />
                <span>Diff</span>
              </Badge>
            }
          />

          <div className="surface-card p-4 space-y-3">
            <p className="text-sm text-[var(--text-primary)] leading-relaxed">{cmp.summaryText}</p>
            {(cmp.newExceptionTypes.length > 0 ||
              cmp.newErrorCodes.length > 0 ||
              cmp.newHttpStatuses.length > 0 ||
              cmp.resolvedExceptionTypes.length > 0) && (
              <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                {cmp.newExceptionTypes.map((exc) => (
                  <Badge key={`new_exc_${exc}`} tone="danger" mono>
                    + {exc}
                  </Badge>
                ))}
                {cmp.newErrorCodes
                  .filter(
                    (code) =>
                      !cmp.newExceptionTypes.some(
                        (exc) => exc.toLowerCase() === code.toLowerCase()
                      )
                  )
                  .map((code) => (
                    <Badge key={`new_code_${code}`} tone="warning" mono>
                      + {code}
                    </Badge>
                  ))}
                {cmp.newHttpStatuses.map((st) => (
                  <Badge key={`new_http_${st}`} tone="warning" mono>
                    + HTTP {st}
                  </Badge>
                ))}
                {cmp.resolvedExceptionTypes.map((res) => (
                  <Badge key={`res_exc_${res}`} tone="ok" mono>
                    resolved: {res}
                  </Badge>
                ))}
              </div>
            )}
          </div>
        </section>
      )}

      {/* 3. Observed Facts (What the logs directly show — solid green-tinted boxes) */}
      <section aria-labelledby="observed-facts-heading" className="space-y-3">
        <SectionHeader
          id="observed-facts-heading"
          title="Observed facts"
          subtitle="Events directly recorded in sanitized log lines"
          right={
            <Badge tone="ok">
              <Check className="w-3 h-3" aria-hidden="true" />
              <span>Cited in logs</span>
            </Badge>
          }
        />

        {investigation.observedFacts.length === 0 ? (
          <div className="surface-card px-4 py-3.5 text-sm text-[var(--text-secondary)]">
            No discrete error or event facts were established from the provided log lines.
          </div>
        ) : (
          <div className="space-y-2.5">
            {investigation.observedFacts.map((fact) => {
              const hasIssue =
                fact.verificationStatus === 'invalid_citation' ||
                fact.verificationStatus === 'unverified';
              return (
                <ClaimCard
                  key={fact.id}
                  variant="fact"
                  invalid={hasIssue}
                  title={fact.title}
                  body={fact.text}
                  citations={
                    <CitationChips
                      ids={fact.supportingEvidenceIds}
                      evidenceById={evidenceById}
                      onJumpToEvidence={onJumpToEvidence}
                    />
                  }
                  footer={
                    fact.verificationNote && hasIssue ? (
                      <p className="text-xs text-[var(--status-error)] leading-relaxed">
                        {fact.verificationNote}
                      </p>
                    ) : undefined
                  }
                />
              );
            })}
          </div>
        )}
      </section>

      {/* 4. Root-Cause Hypotheses (Dashed amber boxes — NEVER fact styling) */}
      <section aria-labelledby="hypotheses-heading" className="space-y-3">
        <SectionHeader
          id="hypotheses-heading"
          title="Root-cause hypotheses"
          subtitle="Plausible explanations to test — never proven root causes"
          right={
            <Badge tone="warning">
              <AlertTriangle className="w-3 h-3" aria-hidden="true" />
              <span>Not proven</span>
            </Badge>
          }
        />

        {investigation.rootCauseHypotheses.length === 0 ? (
          <div className="surface-card px-4 py-3.5 text-sm text-[var(--text-secondary)]">
            No specific root-cause hypotheses could be supported by the available log lines.
          </div>
        ) : (
          <div className="space-y-3">
            {investigation.rootCauseHypotheses.map((hyp) => {
              const isUnverified =
                hyp.verificationStatus === 'unverified' ||
                hyp.verificationStatus === 'invalid_citation' ||
                hyp.supportingEvidenceIds.length === 0;
              return (
                <ClaimCard
                  key={hyp.id}
                  variant="hypothesis"
                  invalid={isUnverified}
                  title={hyp.title || 'Candidate hypothesis'}
                  body={hyp.text}
                  meta={<ConfidenceBars confidence={hyp.confidence || 'medium'} />}
                  citations={
                    (hyp.supportingEvidenceIds.length > 0 ||
                      (hyp.contradictingEvidenceIds &&
                        hyp.contradictingEvidenceIds.length > 0)) && (
                      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-xs">
                        {hyp.supportingEvidenceIds.length > 0 && (
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="text-[var(--text-muted)]">Supporting:</span>
                            <CitationChips
                              ids={hyp.supportingEvidenceIds}
                              evidenceById={evidenceById}
                              onJumpToEvidence={onJumpToEvidence}
                              tone="support"
                            />
                          </div>
                        )}
                        {hyp.contradictingEvidenceIds &&
                          hyp.contradictingEvidenceIds.length > 0 && (
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="text-[var(--text-muted)]">Contradicting:</span>
                              <CitationChips
                                ids={hyp.contradictingEvidenceIds}
                                evidenceById={evidenceById}
                                onJumpToEvidence={onJumpToEvidence}
                                tone="contra"
                              />
                            </div>
                          )}
                      </div>
                    )
                  }
                  footer={
                    hyp.verificationNote ? (
                      <div className="text-xs text-[var(--text-secondary)] bg-[var(--bg-surface)] border border-[var(--border-subtle)] rounded-[8px] px-3 py-2 leading-relaxed">
                        <span className="font-medium text-[var(--text-primary)]">
                          To confirm or rule out:{' '}
                        </span>
                        {hyp.verificationNote}
                      </div>
                    ) : undefined
                  }
                />
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
