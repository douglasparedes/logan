import {
  INVESTIGATION_SCHEMA_VERSION,
  type EvidenceReference,
  type InvestigationClaim,
  type InvestigationResult,
  type VerificationCheck,
  type VerificationReport,
} from '../core/domain/investigationTypes';
import type { CustomRedactionPattern, SecretFinding } from '../core/domain/types';
import type { EvidenceWorkspace } from '../processing/evidence/evidenceEngine';
import { sanitizeGeneratedText } from '../processing/redaction/redactionEngine';

export interface VerifyInvestigationParams {
  draft: Omit<InvestigationResult, 'verification' | 'schemaVersion'> & {
    schemaVersion?: number;
  };
  workspace: EvidenceWorkspace;
  allowedEvidenceMap: Map<string, EvidenceReference>;
  secretFindings?: SecretFinding[];
  customPatterns?: CustomRedactionPattern[];
}

const HTTP_CODE_CLAIM_REGEX =
  /\b(?:HTTP(?:\/[\d.]+)?\s+|status(?:\s+code)?\s*(?:of|=|:)?\s*)([45]\d{2})\b/gi;
const EXPLICIT_LINE_CLAIM_REGEX = /\b(?:line\s+|L)(\d{1,7})\b/g;
const ISO_TS_CLAIM_REGEX =
  /\b(\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}:\d{2}(?:[.,]\d{1,9})?(?:Z|[+-]\d{2}:?\d{2})?)\b/g;
const ERROR_CODE_CLAIM_REGEX =
  /\b(ECONNREFUSED|ECONNRESET|ETIMEDOUT|ENOTFOUND|EADDRINUSE|EHOSTUNREACH|ORA-\d{5}|SQLSTATE\[\w+\]|ERR_[A-Z0-9_]+|OOMKilled|CrashLoopBackOff|exit code \d{1,3})\b/gi;
const DURATION_MS_CLAIM_REGEX =
  /\b(\d{1,3}(?:,\d{3})+|\d{2,8})\s*ms\b/gi;
const OCCURRENCE_COUNT_CLAIM_REGEX =
  /\b(?:occurred|repeated|appeared)\s+(\d{1,5})\s+times\b/gi;
const UNTESTED_FIX_CLAIM_REGEX =
  /\b(?:already tested|already verified|fix has been applied|executed command|ran script)\b/i;
const BACKTICK_IDENTIFIER_REGEX = /`([A-Za-z0-9_./:-]{4,80})`/g;

function extractParsedTimestampMs(text: string): number[] {
  const timestamps: number[] = [];
  const seen = new Set<number>();
  for (const m of text.matchAll(ISO_TS_CLAIM_REGEX)) {
    const raw = m[1];
    const normalized =
      raw.includes(' ') && /^\d{4}-\d{2}-\d{2} /.test(raw)
        ? raw.replace(' ', 'T').replace(',', '.')
        : raw.replace(',', '.');
    const ms = Date.parse(normalized);
    if (!Number.isNaN(ms) && !seen.has(ms)) {
      seen.add(ms);
      timestamps.push(ms);
    }
  }
  return timestamps;
}

function hasMatchingTimestampDelta(timestampMsList: number[], targetMs: number): boolean {
  if (timestampMsList.length < 2) return false;
  // Cap pairwise comparisons for huge logs to stay O(1) bounded
  const capped = timestampMsList.slice(0, 120);
  for (let i = 0; i < capped.length; i++) {
    for (let j = i + 1; j < capped.length; j++) {
      const diff = Math.abs(capped[j] - capped[i]);
      if (Math.abs(diff - targetMs) <= 1) {
        return true;
      }
    }
  }
  return false;
}

function normalizeLineText(text: string): string {
  return text.replace(/\r\n/g, '\n');
}

function collectCitedSliceText(
  claim: InvestigationClaim,
  validEvidenceById: Map<string, EvidenceReference>
): string {
  const parts: string[] = [];
  for (const id of claim.supportingEvidenceIds) {
    const ev = validEvidenceById.get(id);
    if (ev) {
      parts.push(ev.excerpt);
    }
  }
  return parts.join('\n');
}

/**
 * Model-independent deterministic verification engine.
 * Validates evidence provenance, source-line bounds, exact sanitized excerpts,
 * claim coverage, checkable mechanical facts, and output secret safety.
 */
export function verifyInvestigationResult(
  params: VerifyInvestigationParams
): InvestigationResult {
  const {
    draft,
    workspace,
    allowedEvidenceMap,
    secretFindings = [],
    customPatterns = [],
  } = params;

  const checks: VerificationCheck[] = [];

  // Clone mutable structures so verification never mutates caller inputs unexpectedly
  const evidenceList: EvidenceReference[] = draft.evidence.map((e) => ({ ...e }));
  const observedFacts: InvestigationClaim[] = draft.observedFacts.map((c) => ({
    ...c,
    type: 'observed_fact',
    supportingEvidenceIds: [...c.supportingEvidenceIds],
    ...(c.contradictingEvidenceIds
      ? { contradictingEvidenceIds: [...c.contradictingEvidenceIds] }
      : {}),
  }));
  const hypotheses: InvestigationClaim[] = draft.rootCauseHypotheses.map((c) => ({
    ...c,
    type: 'hypothesis',
    supportingEvidenceIds: [...c.supportingEvidenceIds],
    ...(c.contradictingEvidenceIds
      ? { contradictingEvidenceIds: [...c.contradictingEvidenceIds] }
      : {}),
  }));
  const actions: InvestigationClaim[] = draft.recommendedActions.map((c) => ({
    ...c,
    type: 'recommendation',
    supportingEvidenceIds: [...c.supportingEvidenceIds],
    ...(c.contradictingEvidenceIds
      ? { contradictingEvidenceIds: [...c.contradictingEvidenceIds] }
      : {}),
  }));

  const allClaims = [...observedFacts, ...hypotheses, ...actions];

  // Ensure any allowed evidence cited by a claim is included in `evidenceList` for inspection
  const presentEvidenceIds = new Set(evidenceList.map((e) => e.id));
  for (const claim of allClaims) {
    for (const refId of [
      ...claim.supportingEvidenceIds,
      ...(claim.contradictingEvidenceIds ?? []),
    ]) {
      if (!presentEvidenceIds.has(refId) && allowedEvidenceMap.has(refId)) {
        const canonical = allowedEvidenceMap.get(refId)!;
        evidenceList.push({ ...canonical });
        presentEvidenceIds.add(refId);
      }
    }
  }

  // =========================================================================
  // Check A: Evidence ID existence & provenance
  // =========================================================================
  const inventedCitations: string[] = [];
  const checkAAffectedClaims = new Set<string>();

  for (const claim of allClaims) {
    const referencedIds = [
      ...claim.supportingEvidenceIds,
      ...(claim.contradictingEvidenceIds ?? []),
    ];
    const invalidForClaim: string[] = [];

    for (const refId of referencedIds) {
      const allowed = allowedEvidenceMap.get(refId);
      const sourceExists = allowed ? workspace.sources.has(allowed.sourceId) : false;
      if (!allowed || !sourceExists) {
        inventedCitations.push(refId);
        invalidForClaim.push(refId);
        checkAAffectedClaims.add(claim.id);
      }
    }

    if (invalidForClaim.length > 0) {
      claim.verificationStatus = 'invalid_citation';
      const issueMsg = `Rejected nonexistent or uncollected citation ID(s): ${Array.from(
        new Set(invalidForClaim)
      ).join(', ')}.`;
      claim.verificationNote = claim.verificationNote
        ? `${claim.verificationNote} (${issueMsg})`
        : issueMsg;
    }
  }

  // Also check if `evidenceList` itself contains any evidence ID not minted by the application
  for (const ev of evidenceList) {
    if (!allowedEvidenceMap.has(ev.id)) {
      ev.verificationStatus = 'invalid';
      ev.verificationMessage = `Evidence ID "${ev.id}" was not generated by logan's parser or tools.`;
      inventedCitations.push(ev.id);
    }
  }

  if (allClaims.length === 0 && evidenceList.length === 0) {
    checks.push({
      id: 'evidence_id_existence',
      label: 'Evidence ID provenance',
      status: 'not_applicable',
      message: 'No evidence citations were emitted for this result.',
    });
  } else if (inventedCitations.length > 0) {
    checks.push({
      id: 'evidence_id_existence',
      label: 'Evidence ID provenance',
      status: 'failed',
      message: `Rejected ${inventedCitations.length} unverified or invented evidence ID reference(s): ${Array.from(
        new Set(inventedCitations)
      ).join(', ')}.`,
      affectedClaimIds: Array.from(checkAAffectedClaims),
    });
  } else {
    checks.push({
      id: 'evidence_id_existence',
      label: 'Evidence ID provenance',
      status: 'passed',
      message: `All cited evidence IDs (${evidenceList.length} item${
        evidenceList.length === 1 ? '' : 's'
      }) were generated by logan during this investigation.`,
    });
  }

  // =========================================================================
  // Check B: Source-line & verbatim sanitized excerpt validity
  // =========================================================================
  const invalidEvidenceDescriptions: string[] = [];
  const validEvidenceById = new Map<string, EvidenceReference>();

  for (const ev of evidenceList) {
    if (ev.verificationStatus === 'invalid') {
      invalidEvidenceDescriptions.push(`${ev.id} (unrecognized ID)`);
      continue;
    }

    const source = workspace.sources.get(ev.sourceId);
    if (!source) {
      ev.verificationStatus = 'invalid';
      ev.verificationMessage = `Source "${ev.sourceId}" does not exist in the current investigation.`;
      invalidEvidenceDescriptions.push(`${ev.id} (missing source ${ev.sourceId})`);
      continue;
    }

    const validNumbers =
      Number.isInteger(ev.lineStart) &&
      Number.isInteger(ev.lineEnd) &&
      ev.lineStart >= 1 &&
      ev.lineStart <= ev.lineEnd &&
      ev.lineEnd <= source.totalLines;

    if (!validNumbers) {
      ev.verificationStatus = 'invalid';
      ev.verificationMessage = `Line range L${ev.lineStart}–L${ev.lineEnd} is outside source bounds (1..${source.totalLines}).`;
      invalidEvidenceDescriptions.push(`${ev.id} (invalid range L${ev.lineStart}–L${ev.lineEnd})`);
      continue;
    }

    const expectedExcerpt = source.lines
      .slice(ev.lineStart - 1, ev.lineEnd)
      .map((l) => l.redactedText)
      .join('\n');

    if (normalizeLineText(ev.excerpt) !== normalizeLineText(expectedExcerpt)) {
      ev.verificationStatus = 'invalid';
      ev.verificationMessage = `Excerpt for ${ev.id} did not match exact sanitized source lines L${ev.lineStart}–L${ev.lineEnd}.`;
      invalidEvidenceDescriptions.push(`${ev.id} (excerpt mismatch)`);
      continue;
    }

    ev.verificationStatus = 'valid';
    validEvidenceById.set(ev.id, ev);
  }

  // Mark any claim referencing an invalid evidence item
  const checkBAffectedClaims = new Set<string>();
  for (const claim of allClaims) {
    const hasInvalidRef = [
      ...claim.supportingEvidenceIds,
      ...(claim.contradictingEvidenceIds ?? []),
    ].some((id) => allowedEvidenceMap.has(id) && !validEvidenceById.has(id));
    if (hasInvalidRef) {
      checkBAffectedClaims.add(claim.id);
      claim.verificationStatus = 'invalid_citation';
    }
  }

  if (evidenceList.length === 0) {
    checks.push({
      id: 'source_line_validity',
      label: 'Source line & excerpt bounds',
      status: draft.status === 'insufficient_evidence' ? 'not_applicable' : 'warning',
      message:
        draft.status === 'insufficient_evidence'
          ? 'No source line excerpts were available to validate.'
          : 'Result contains zero supporting log excerpts.',
    });
  } else if (invalidEvidenceDescriptions.length > 0) {
    checks.push({
      id: 'source_line_validity',
      label: 'Source line & excerpt bounds',
      status: 'failed',
      message: `Source-line validation failed for ${invalidEvidenceDescriptions.join(', ')}.`,
      affectedClaimIds: Array.from(checkBAffectedClaims),
    });
  } else {
    checks.push({
      id: 'source_line_validity',
      label: 'Source line & excerpt bounds',
      status: 'passed',
      message: `Verified ${validEvidenceById.size} evidence excerpt${
        validEvidenceById.size === 1 ? '' : 's'
      } against exact 1-based sanitized source lines.`,
    });
  }

  // =========================================================================
  // Check C: Claim coverage & epistemic separation
  // =========================================================================
  const unsupportedFactIds: string[] = [];
  const unsupportedHypothesisIds: string[] = [];
  const overclaimedActionIds: string[] = [];

  for (const fact of observedFacts) {
    const validSupport = fact.supportingEvidenceIds.filter((id) => validEvidenceById.has(id));
    if (validSupport.length === 0) {
      unsupportedFactIds.push(fact.id);
      if (fact.verificationStatus !== 'invalid_citation') {
        fact.verificationStatus = 'unverified';
      }
      fact.verificationNote = fact.verificationNote
        ? `${fact.verificationNote} (Observed fact lacks valid supporting log evidence.)`
        : 'Observed fact lacks valid supporting log evidence.';
    } else if (!fact.verificationStatus) {
      fact.verificationStatus = 'verified_evidence';
    }
  }

  for (const hyp of hypotheses) {
    const validSupport = hyp.supportingEvidenceIds.filter((id) => validEvidenceById.has(id));
    if (validSupport.length === 0) {
      unsupportedHypothesisIds.push(hyp.id);
      if (hyp.verificationStatus !== 'invalid_citation') {
        hyp.verificationStatus = 'unverified';
      }
      const note = 'Hypothesis is not backed by verified supporting log evidence.';
      hyp.verificationNote = hyp.verificationNote ? `${hyp.verificationNote} (${note})` : note;
    } else if (!hyp.verificationStatus) {
      hyp.verificationStatus = 'hypothesis_supported';
    }
  }

  for (const action of actions) {
    if (UNTESTED_FIX_CLAIM_REGEX.test(action.text)) {
      overclaimedActionIds.push(action.id);
      action.verificationStatus = 'unverified';
      action.verificationNote =
        'Recommended action is a suggestion only and has not been tested or executed by logan.';
    }
  }

  if (unsupportedFactIds.length > 0) {
    checks.push({
      id: 'claim_coverage',
      label: 'Observed fact & hypothesis support',
      status: 'failed',
      message: `${unsupportedFactIds.length} observed fact(s) lacked valid supporting evidence (${unsupportedFactIds.join(
        ', '
      )}).`,
      affectedClaimIds: [...unsupportedFactIds, ...unsupportedHypothesisIds],
    });
  } else if (unsupportedHypothesisIds.length > 0 || overclaimedActionIds.length > 0) {
    const issues: string[] = [];
    if (unsupportedHypothesisIds.length > 0) {
      issues.push(
        `${unsupportedHypothesisIds.length} hypothesis item(s) marked unverified due to missing supporting evidence`
      );
    }
    if (overclaimedActionIds.length > 0) {
      issues.push(`${overclaimedActionIds.length} recommendation(s) flagged for overclaiming execution`);
    }
    checks.push({
      id: 'claim_coverage',
      label: 'Observed fact & hypothesis support',
      status: 'warning',
      message: issues.join('; ') + '.',
      affectedClaimIds: [...unsupportedHypothesisIds, ...overclaimedActionIds],
    });
  } else if (observedFacts.length === 0 && hypotheses.length === 0) {
    checks.push({
      id: 'claim_coverage',
      label: 'Observed fact & hypothesis support',
      status: draft.status === 'insufficient_evidence' ? 'not_applicable' : 'warning',
      message:
        draft.status === 'insufficient_evidence'
          ? 'Investigation concluded with insufficient evidence; no causal claims asserted.'
          : 'No observed facts or hypotheses were generated.',
    });
  } else {
    checks.push({
      id: 'claim_coverage',
      label: 'Observed fact & hypothesis support',
      status: 'passed',
      message: `All ${observedFacts.length} observed fact(s) and ${hypotheses.length} hypothesis item(s) cite valid supporting evidence.`,
    });
  }

  // =========================================================================
  // Check D: Deterministic mechanical fact validation
  // =========================================================================
  const primarySource = workspace.sources.get(workspace.primarySourceId);
  const fullSanitizedLower = primarySource
    ? primarySource.lines.map((l) => l.redactedText).join('\n').toLowerCase()
    : '';
  const allHttpCodes = new Set<number>(
    workspace.events
      .map((e) => e.httpStatus)
      .filter((n): n is number => typeof n === 'number')
  );
  if (primarySource) {
    for (const l of primarySource.lines) {
      if (l.metadata?.httpStatus) allHttpCodes.add(Number(l.metadata.httpStatus));
    }
  }

  const factFailureClaims = new Set<string>();
  const factWarningClaims = new Set<string>();
  const mechanicalFindings: string[] = [];
  let checkedMechanicalTokens = 0;

  for (const claim of [...observedFacts, ...hypotheses]) {
    const citedText = collectCitedSliceText(claim, validEvidenceById);
    const citedLower = citedText.toLowerCase();
    const isFact = claim.type === 'observed_fact';

    const recordMismatch = (detail: string) => {
      mechanicalFindings.push(`${claim.id}: ${detail}`);
      if (isFact) {
        factFailureClaims.add(claim.id);
        claim.verificationStatus = 'unverified';
      } else {
        factWarningClaims.add(claim.id);
        if (claim.verificationStatus === 'hypothesis_supported') {
          claim.verificationStatus = 'unverified';
        }
      }
      claim.verificationNote = claim.verificationNote
        ? `${claim.verificationNote} (${detail})`
        : detail;
    };

    // 1. HTTP status codes
    for (const m of claim.text.matchAll(HTTP_CODE_CLAIM_REGEX)) {
      checkedMechanicalTokens += 1;
      const code = Number(m[1]);
      if (!citedText.includes(String(code)) && !allHttpCodes.has(code)) {
        recordMismatch(`Claimed HTTP status ${code} does not appear in cited log lines.`);
      }
    }

    // 2. Explicit line numbers (allow source-code stack frame `:line` numbers present verbatim in logs)
    if (primarySource && primarySource.totalLines > 0) {
      for (const m of claim.text.matchAll(EXPLICIT_LINE_CLAIM_REGEX)) {
        checkedMechanicalTokens += 1;
        const ln = Number(m[1]);
        if (ln < 1 || ln > primarySource.totalLines) {
          const isShortLPrefix = m[0].startsWith('L');
          const matchesStackFrameLine =
            !isShortLPrefix &&
            (citedText.includes(`:${ln}`) ||
              fullSanitizedLower.includes(`:${ln}`) ||
              citedLower.includes(`line ${ln}`) ||
              fullSanitizedLower.includes(`line ${ln}`));
          if (!matchesStackFrameLine) {
            recordMismatch(
              `Referenced line ${ln} is outside log bounds (1..${primarySource.totalLines}).`
            );
          }
        }
      }
    }

    // 3. ISO timestamps
    for (const m of claim.text.matchAll(ISO_TS_CLAIM_REGEX)) {
      checkedMechanicalTokens += 1;
      const ts = m[1];
      const normalizedTs =
        ts.includes(' ') && /^\d{4}-\d{2}-\d{2} /.test(ts)
          ? ts.replace(' ', 'T').replace(',', '.')
          : ts;
      if (Number.isNaN(Date.parse(normalizedTs))) {
        recordMismatch(`Timestamp "${ts}" could not be parsed as a valid date/time.`);
      } else if (
        citedLower.length > 0 &&
        !citedLower.includes(ts.toLowerCase()) &&
        !fullSanitizedLower.includes(ts.toLowerCase())
      ) {
        recordMismatch(`Timestamp "${ts}" does not match cited log lines.`);
      }
    }

    // 4. Deterministic error codes (only enforced strictly on observed_fact; checked against log for hypothesis)
    for (const m of claim.text.matchAll(ERROR_CODE_CLAIM_REGEX)) {
      checkedMechanicalTokens += 1;
      const codeLower = m[1].toLowerCase();
      if (isFact && citedLower.length > 0 && !citedLower.includes(codeLower) && !fullSanitizedLower.includes(codeLower)) {
        recordMismatch(`Error code "${m[1]}" was not found in the cited log lines.`);
      }
    }

    // 5. Exact millisecond durations on observed facts (verbatim or deterministic timestamp delta)
    if (isFact) {
      const citedTimestamps = extractParsedTimestampMs(citedText);
      const sourceTimestamps =
        citedTimestamps.length >= 2 || !primarySource
          ? citedTimestamps
          : extractParsedTimestampMs(primarySource.lines.map((l) => l.redactedText).join('\n'));

      for (const m of claim.text.matchAll(DURATION_MS_CLAIM_REGEX)) {
        checkedMechanicalTokens += 1;
        const rawMsToken = m[1];
        const digitsOnly = rawMsToken.replace(/,/g, '');
        const msNum = Number(digitsOnly);
        const secAlt = String(msNum / 1000);
        const matchesLiteral =
          citedLower.includes(`${rawMsToken.toLowerCase()}ms`) ||
          citedLower.includes(`${rawMsToken.toLowerCase()} ms`) ||
          citedLower.includes(`${digitsOnly}ms`) ||
          citedLower.includes(`${digitsOnly} ms`) ||
          citedLower.includes(`timeout=${secAlt}`) ||
          fullSanitizedLower.includes(`${digitsOnly}ms`) ||
          fullSanitizedLower.includes(`${rawMsToken.toLowerCase()}ms`);
        const matchesDelta =
          Number.isFinite(msNum) &&
          msNum > 0 &&
          (hasMatchingTimestampDelta(citedTimestamps, msNum) ||
            hasMatchingTimestampDelta(sourceTimestamps, msNum));
        if (!matchesLiteral && !matchesDelta) {
          recordMismatch(`Duration "${rawMsToken}ms" was not found in cited log lines.`);
        }
      }

      // 6. Event occurrence counts on observed facts
      for (const m of claim.text.matchAll(OCCURRENCE_COUNT_CLAIM_REGEX)) {
        const claimedCount = Number(m[1]);
        if (claimedCount >= 2) {
          checkedMechanicalTokens += 1;
          const matchingEvtCount = workspace.events.some(
            (e) => e.occurrences === claimedCount
          );
          if (!matchingEvtCount && primarySource && claimedCount > primarySource.totalLines) {
            recordMismatch(
              `Claimed occurrence count (${claimedCount}) exceeds deterministic log records.`
            );
          }
        }
      }
    }

    // 7. Request / Correlation IDs when workspace has known IDs
    for (const knownReqId of workspace.availableCorrelationKeys.requestIds) {
      if (claim.text.includes(knownReqId)) {
        checkedMechanicalTokens += 1;
        if (citedText.length > 0 && !citedText.includes(knownReqId)) {
          recordMismatch(
            `Request ID "${knownReqId}" was not present in the cited evidence lines.`
          );
        }
      }
    }

    // 8. Backticked code/symbol identifiers asserted in observed_fact prose
    if (isFact && citedLower.length > 0) {
      for (const m of claim.text.matchAll(BACKTICK_IDENTIFIER_REGEX)) {
        const ident = m[1].trim();
        if (!ident || /^ev_\d{3}$/i.test(ident) || /^L\d+/i.test(ident) || /^REDACTED/i.test(ident)) {
          continue;
        }
        checkedMechanicalTokens += 1;
        const identLower = ident.toLowerCase();
        if (!citedLower.includes(identLower) && !fullSanitizedLower.includes(identLower)) {
          recordMismatch(
            `Backticked identifier \`${ident}\` was not found in the cited log lines.`
          );
        }
      }
    }
  }

  if (factFailureClaims.size > 0) {
    checks.push({
      id: 'deterministic_fact_validation',
      label: 'Mechanical fact consistency',
      status: 'failed',
      message: `Mechanical fact mismatch in observed fact(s): ${mechanicalFindings.slice(0, 3).join(' ')}`,
      affectedClaimIds: Array.from(new Set([...factFailureClaims, ...factWarningClaims])),
    });
  } else if (factWarningClaims.size > 0) {
    checks.push({
      id: 'deterministic_fact_validation',
      label: 'Mechanical fact consistency',
      status: 'warning',
      message: `Some values in hypotheses could not be mechanically matched to cited lines: ${mechanicalFindings.slice(0, 2).join(' ')}`,
      affectedClaimIds: Array.from(factWarningClaims),
    });
  } else if (checkedMechanicalTokens === 0) {
    checks.push({
      id: 'deterministic_fact_validation',
      label: 'Mechanical fact consistency',
      status: 'not_applicable',
      message: 'No discrete status codes, timestamps, or durations were asserted in claims.',
    });
  } else {
    checks.push({
      id: 'deterministic_fact_validation',
      label: 'Mechanical fact consistency',
      status: 'passed',
      message: `Validated ${checkedMechanicalTokens} checkable mechanical token(s) (codes, line bounds, timestamps, IDs, durations) against source data.`,
    });
  }

  // =========================================================================
  // Check E: Output safety (second-pass secret scan & redaction)
  // =========================================================================
  let totalOutputRedactions = 0;
  const scrub = (val: string): string => {
    const res = sanitizeGeneratedText(val, secretFindings, customPatterns);
    totalOutputRedactions += res.redactionsApplied;
    return res.sanitizedText;
  };

  const safeTitle = scrub(draft.title);
  const safeSummary = scrub(draft.summary);

  for (const claim of allClaims) {
    if (claim.title) claim.title = scrub(claim.title);
    claim.text = scrub(claim.text);
    if (claim.verificationNote) claim.verificationNote = scrub(claim.verificationNote);
  }
  for (const ev of evidenceList) {
    ev.excerpt = scrub(ev.excerpt);
  }
  const safeMissingContext = draft.missingContext.map(scrub);
  const safeCaveats = draft.caveats.map(scrub);
  const safeTrace = draft.trace.map((step) => ({
    ...step,
    shortReason: scrub(step.shortReason),
  }));

  if (totalOutputRedactions > 0) {
    checks.push({
      id: 'output_safety',
      label: 'Output secret scan',
      status: 'warning',
      message: `Second-pass safety scan intercepted and masked ${totalOutputRedactions} sensitive pattern(s) in generated output.`,
    });
  } else {
    checks.push({
      id: 'output_safety',
      label: 'Output secret scan',
      status: 'passed',
      message: 'Second-pass secret scan confirmed zero unredacted sensitive patterns in output.',
    });
  }

  // =========================================================================
  // Check F: Overall VerificationReport aggregation
  // =========================================================================
  const hasFailed = checks.some((c) => c.status === 'failed');
  const hasWarning = checks.some((c) => c.status === 'warning');

  const overallStatus: VerificationReport['status'] = hasFailed
    ? 'failed'
    : hasWarning || draft.status === 'partial' || draft.status === 'insufficient_evidence'
      ? 'partial'
      : 'passed';

  const verification: VerificationReport = {
    status: overallStatus,
    checkedAt: new Date().toISOString(),
    checks,
  };

  // Downgrade result status if critical verification failed so invalid citations are never marked "complete"
  const finalResultStatus =
    hasFailed && draft.status === 'complete' ? 'partial' : draft.status;

  return {
    schemaVersion: draft.schemaVersion ?? INVESTIGATION_SCHEMA_VERSION,
    id: draft.id,
    createdAt: draft.createdAt,
    status: finalResultStatus,
    title: safeTitle,
    severity: draft.severity,
    summary: safeSummary,
    ...(draft.aiConfidence ? { aiConfidence: draft.aiConfidence } : {}),
    observedFacts,
    rootCauseHypotheses: hypotheses,
    recommendedActions: actions,
    evidence: evidenceList,
    missingContext: safeMissingContext,
    caveats: safeCaveats,
    ...(draft.omittedMaterialNote ? { omittedMaterialNote: scrub(draft.omittedMaterialNote) } : {}),
    inference: { ...draft.inference },
    verification,
    trace: safeTrace,
  };
}
