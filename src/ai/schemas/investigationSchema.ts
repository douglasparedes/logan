import {
  INVESTIGATION_SCHEMA_VERSION,
  type EvidenceReference,
  type InvestigationClaim,
  type InvestigationResult,
  type InvestigationSeverity,
  type InvestigationStatus,
  type InvestigationTraceStep,
} from '../../core/domain/investigationTypes';
import {
  ConfidenceLevel,
  ErrorCategory,
  InferenceMode,
  InferenceSource,
  SeverityLevel,
  StepPriority,
  type CustomRedactionPattern,
  type LocalAiEngine,
  type ProbableCause,
  type RecommendedStep,
  type SecretFinding,
  type SecurityFindingSummary,
  type StructuredDiagnosis,
} from '../../core/domain/types';
import { buildEvidenceWorkspace } from '../../processing/evidence/evidenceEngine';
import { collapseRepetitiveProse } from '../../processing/redaction/redactionEngine';
import { verifyInvestigationResult } from '../../verification/verificationEngine';

export interface ValidatedModelInvestigationDraft {
  status: InvestigationStatus;
  title: string;
  severity: InvestigationSeverity;
  summary: string;
  aiConfidence?: 'low' | 'medium' | 'high';
  observedFacts: InvestigationClaim[];
  rootCauseHypotheses: InvestigationClaim[];
  recommendedActions: InvestigationClaim[];
  missingContext: string[];
  caveats: string[];
}

export interface InvestigationDraftValidationResult {
  valid: boolean;
  errors: string[];
  draft?: ValidatedModelInvestigationDraft;
}

const VALID_STATUSES = new Set<InvestigationStatus>([
  'complete',
  'partial',
  'insufficient_evidence',
  'failed',
]);

const VALID_SEVERITIES = new Set<InvestigationSeverity>([
  'critical',
  'high',
  'medium',
  'low',
  'info',
  'unknown',
]);

const VALID_CONFIDENCE = new Set<'low' | 'medium' | 'high'>(['low', 'medium', 'high']);
const VALID_PRIORITIES = new Set<'immediate' | 'high' | 'medium' | 'low'>([
  'immediate',
  'high',
  'medium',
  'low',
]);

function cleanStringArray(raw: unknown, maxItems = 25, maxLen = 500): string[] {
  if (!Array.isArray(raw)) return [];
  const out: string[] = [];
  for (const item of raw) {
    if (typeof item === 'string' && item.trim()) {
      out.push(item.trim().slice(0, maxLen));
      if (out.length >= maxItems) break;
    }
  }
  return out;
}

function cleanEvidenceIdArray(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const out: string[] = [];
  const seen = new Set<string>();
  for (const item of raw) {
    if (typeof item === 'string' && item.trim()) {
      const id = item.trim().slice(0, 40);
      if (!seen.has(id)) {
        seen.add(id);
        out.push(id);
      }
    }
  }
  return out;
}

function normalizeClaimItems(
  raw: unknown,
  type: InvestigationClaim['type'],
  idPrefix: string
): InvestigationClaim[] {
  if (!Array.isArray(raw)) return [];
  const out: InvestigationClaim[] = [];

  for (let i = 0; i < raw.length && out.length < 20; i += 1) {
    const item = raw[i];
    if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
    const obj = item as Record<string, unknown>;

    const rawTitle = typeof obj.title === 'string' ? obj.title.trim().slice(0, 200) : undefined;
    const rawText =
      typeof obj.text === 'string' && obj.text.trim()
        ? obj.text.trim()
        : typeof obj.explanation === 'string' && obj.explanation.trim()
          ? obj.explanation.trim()
          : '';

    if (!rawText && !rawTitle) continue;
    const text = (rawText || rawTitle || '').slice(0, 1500);

    const supportingEvidenceIds = cleanEvidenceIdArray(
      obj.supportingEvidenceIds ?? obj.evidenceIds
    );
    const contradictingEvidenceIds = cleanEvidenceIdArray(obj.contradictingEvidenceIds);

    const rawConf = typeof obj.confidence === 'string' ? obj.confidence.toLowerCase().trim() : '';
    const confidence = VALID_CONFIDENCE.has(rawConf as 'low' | 'medium' | 'high')
      ? (rawConf as 'low' | 'medium' | 'high')
      : undefined;

    const rawPrio = typeof obj.priority === 'string' ? obj.priority.toLowerCase().trim() : '';
    const priority = VALID_PRIORITIES.has(rawPrio as 'immediate' | 'high' | 'medium' | 'low')
      ? (rawPrio as 'immediate' | 'high' | 'medium' | 'low')
      : undefined;

    const verificationNote =
      typeof obj.verificationNote === 'string' && obj.verificationNote.trim()
        ? obj.verificationNote.trim().slice(0, 500)
        : typeof obj.confirmOrDisprove === 'string' && obj.confirmOrDisprove.trim()
          ? obj.confirmOrDisprove.trim().slice(0, 500)
          : undefined;

    out.push({
      id: `${idPrefix}_${out.length + 1}`,
      type,
      ...(rawTitle ? { title: rawTitle } : {}),
      text,
      supportingEvidenceIds,
      ...(contradictingEvidenceIds.length > 0 ? { contradictingEvidenceIds } : {}),
      ...(confidence ? { confidence } : {}),
      ...(priority ? { priority } : {}),
      ...(verificationNote ? { verificationNote } : {}),
    });
  }

  return out;
}

/**
 * Strictly validates and normalizes AI-generated investigation JSON, stripping all
 * unknown properties so untrusted fields never enter stored `InvestigationResult` records.
 */
export function validateModelInvestigationDraft(
  raw: unknown
): InvestigationDraftValidationResult {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return {
      valid: false,
      errors: ['Investigation output must be a non-null JSON object.'],
    };
  }

  const obj = raw as Record<string, unknown>;
  const errors: string[] = [];

  const title = typeof obj.title === 'string' ? obj.title.trim().slice(0, 280) : '';
  const summary = typeof obj.summary === 'string' ? obj.summary.trim().slice(0, 3000) : '';

  if (!title) errors.push('Missing or empty "title".');
  if (!summary) errors.push('Missing or empty "summary".');

  const rawStatus = typeof obj.status === 'string' ? obj.status.toLowerCase().trim() : 'complete';
  const status: InvestigationStatus = VALID_STATUSES.has(rawStatus as InvestigationStatus)
    ? (rawStatus as InvestigationStatus)
    : 'partial';

  const rawSeverity =
    typeof obj.severity === 'string' ? obj.severity.toLowerCase().trim() : 'unknown';
  const severity: InvestigationSeverity = VALID_SEVERITIES.has(rawSeverity as InvestigationSeverity)
    ? (rawSeverity as InvestigationSeverity)
    : 'unknown';

  const rawAiConf =
    typeof obj.aiConfidence === 'string' ? obj.aiConfidence.toLowerCase().trim() : '';
  const aiConfidence = VALID_CONFIDENCE.has(rawAiConf as 'low' | 'medium' | 'high')
    ? (rawAiConf as 'low' | 'medium' | 'high')
    : undefined;

  const observedFacts = normalizeClaimItems(obj.observedFacts, 'observed_fact', 'fact');
  const rootCauseHypotheses = normalizeClaimItems(
    obj.rootCauseHypotheses,
    'hypothesis',
    'hyp'
  );
  const recommendedActions = normalizeClaimItems(
    obj.recommendedActions,
    'recommendation',
    'act'
  );
  const missingContext = cleanStringArray(obj.missingContext, 20, 400);
  const caveats = cleanStringArray(obj.caveats, 20, 400);

  if (errors.length > 0) {
    return { valid: false, errors };
  }

  return {
    valid: true,
    errors: [],
    draft: {
      status,
      title,
      severity,
      summary,
      ...(aiConfidence ? { aiConfidence } : {}),
      observedFacts,
      rootCauseHypotheses,
      recommendedActions,
      missingContext,
      caveats,
    },
  };
}

function mapInvestigationSeverityToLegacy(sev: InvestigationSeverity): SeverityLevel {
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
    case 'unknown':
    default:
      return SeverityLevel.INFO;
  }
}

function mapClaimConfidenceToLegacy(conf?: 'low' | 'medium' | 'high'): ConfidenceLevel {
  if (conf === 'high') return ConfidenceLevel.HIGH;
  if (conf === 'low') return ConfidenceLevel.LOW;
  return ConfidenceLevel.MEDIUM;
}

function mapClaimPriorityToLegacy(
  prio?: 'immediate' | 'high' | 'medium' | 'low'
): StepPriority {
  switch (prio) {
    case 'immediate':
      return StepPriority.IMMEDIATE;
    case 'high':
      return StepPriority.HIGH;
    case 'low':
      return StepPriority.LOW;
    default:
      return StepPriority.MEDIUM;
  }
}

/**
 * Converts a verified `InvestigationResult` into the legacy `StructuredDiagnosis`
 * contract so existing storage, Firestore sync, and history filters remain 100% compatible.
 */
export function investigationToStructuredDiagnosis(
  investigation: InvestigationResult,
  primaryCategory: ErrorCategory,
  securitySummary: SecurityFindingSummary[]
): StructuredDiagnosis {
  const evMap = new Map<string, EvidenceReference>();
  for (const ev of investigation.evidence) {
    evMap.set(ev.id, ev);
  }

  const probableCauses: ProbableCause[] = [
    ...investigation.rootCauseHypotheses.map((h) => {
      const lines = h.supportingEvidenceIds
        .map((id) => evMap.get(id)?.lineStart)
        .filter((n): n is number => typeof n === 'number');
      return {
        title: h.title || h.text.slice(0, 90),
        explanation: h.text,
        confidence: mapClaimConfidenceToLegacy(h.confidence),
        isHypothesis: true,
        ...(lines.length > 0 ? { evidenceLines: lines } : {}),
      };
    }),
  ];

  if (probableCauses.length === 0 && investigation.observedFacts.length > 0) {
    for (const f of investigation.observedFacts.slice(0, 2)) {
      const lines = f.supportingEvidenceIds
        .map((id) => evMap.get(id)?.lineStart)
        .filter((n): n is number => typeof n === 'number');
      probableCauses.push({
        title: f.title || 'Observed log event',
        explanation: f.text,
        confidence: mapClaimConfidenceToLegacy(f.confidence ?? 'high'),
        isHypothesis: false,
        ...(lines.length > 0 ? { evidenceLines: lines } : {}),
      });
    }
  }

  const recommendedSteps: RecommendedStep[] = investigation.recommendedActions.map((a) => ({
    title: a.title || a.text.slice(0, 80),
    explanation: a.text,
    priority: mapClaimPriorityToLegacy(a.priority),
  }));

  const validEvidence = investigation.evidence
    .filter((ev) => ev.verificationStatus !== 'invalid')
    .map((ev) => ({
      startLine: ev.lineStart,
      endLine: ev.lineEnd,
      explanation: `${ev.id} (${ev.category}) — ${ev.sourceName}`,
      excerpt: ev.excerpt,
    }));

  return {
    title: investigation.title,
    summary: investigation.summary,
    severity: mapInvestigationSeverityToLegacy(investigation.severity),
    category: primaryCategory,
    probableCauses,
    evidence: validEvidence,
    recommendedSteps,
    missingContext: [...investigation.missingContext],
    securityFindings: securitySummary,
    caveats: [...investigation.caveats],
    undeterminedRootCause:
      investigation.status === 'insufficient_evidence' ||
      investigation.rootCauseHypotheses.length === 0,
  };
}

/**
 * Upgrades a single-pass `StructuredDiagnosis` (from on-device Gemini Nano, Gemma 3,
 * deterministic local rules, or a legacy saved record) into a full verified `InvestigationResult`
 * with canonical application-generated EvidenceReference IDs, separated Observed Facts vs
 * Hypotheses, operational trace, and deterministic code-based VerificationReport.
 */
export function structuredDiagnosisToInvestigation(params: {
  id?: string;
  createdAt?: string;
  diagnosis: StructuredDiagnosis;
  sanitizedLog: string;
  sourceId?: string;
  sourceName?: string;
  inferenceSource: InferenceSource;
  localEngine?: LocalAiEngine;
  modeUsed: InferenceMode;
  modelName: string | null;
  elapsedMs: number;
  requestedAt?: string;
  caveatNotice?: string | null;
  omittedMaterialNote?: string;
  secretFindings?: SecretFinding[];
  customPatterns?: CustomRedactionPattern[];
}): InvestigationResult {
  const createdAt = params.createdAt || new Date().toISOString();
  const id = params.id || `inv_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;

  const workspace = buildEvidenceWorkspace({
    sourceId: params.sourceId || 'src_primary',
    sourceName: params.sourceName || 'pasted-log.txt',
    sanitizedLog: params.sanitizedLog,
  });

  const primary = workspace.sources.get(workspace.primarySourceId)!;
  const allowedEvidenceMap = new Map<string, EvidenceReference>();

  for (const ev of workspace.initialEvidence) {
    allowedEvidenceMap.set(ev.id, { ...ev });
  }

  let nextSeq = allowedEvidenceMap.size + 1;
  const findOrMintForRange = (startLine: number, endLine: number): string | null => {
    if (primary.isEmpty || primary.totalLines === 0) return null;
    const s = Math.max(1, Math.min(primary.totalLines, Math.floor(startLine)));
    const e = Math.max(s, Math.min(primary.totalLines, Math.floor(endLine)));

    for (const existing of allowedEvidenceMap.values()) {
      if (existing.lineStart === s && existing.lineEnd === e) {
        return existing.id;
      }
    }

    // Also match overlapping existing evidence if startLine falls inside it
    for (const existing of allowedEvidenceMap.values()) {
      if (s >= existing.lineStart && e <= existing.lineEnd) {
        return existing.id;
      }
    }

    const evId = `ev_${String(nextSeq).padStart(3, '0')}`;
    nextSeq += 1;
    const excerpt = primary.lines
      .slice(s - 1, e)
      .map((l) => l.redactedText)
      .join('\n');

    const ref: EvidenceReference = {
      id: evId,
      sourceId: primary.sourceId,
      sourceName: primary.sourceName,
      lineStart: s,
      lineEnd: e,
      excerpt,
      category: 'error',
      collectedBy: 'parser',
      verificationStatus: 'valid',
    };
    allowedEvidenceMap.set(evId, ref);
    return evId;
  };

  for (const diagEv of params.diagnosis.evidence) {
    findOrMintForRange(diagEv.startLine, diagEv.endLine);
  }

  const allAllowedIds = Array.from(allowedEvidenceMap.keys());
  const defaultSupportIds = allAllowedIds.length > 0 ? [allAllowedIds[0]] : [];

  const observedFacts: InvestigationClaim[] = [];
  const rootCauseHypotheses: InvestigationClaim[] = [];

  // Derive deterministic observed facts from extracted log events paired with evidence IDs
  for (const evt of workspace.events.slice(0, 4)) {
    const evId = findOrMintForRange(evt.lineStart, Math.min(evt.lineEnd, evt.lineStart + 6));
    if (evId) {
      observedFacts.push({
        id: `fact_${observedFacts.length + 1}`,
        type: 'observed_fact',
        title: evt.exceptionType || `${evt.kind.replace(/_/g, ' ')} at L${evt.lineStart}`,
        text: `Line ${evt.lineStart}${
          evt.lineEnd > evt.lineStart ? `–${evt.lineEnd}` : ''
        } records ${evt.kind.replace(/_/g, ' ')}${
          evt.occurrences > 1 ? ` (${evt.occurrences} occurrences)` : ''
        }: ${evt.summary}`,
        supportingEvidenceIds: [evId],
        confidence: 'high',
      });
    }
  }

  for (const cause of params.diagnosis.probableCauses) {
    const mappedIds: string[] = [];
    if (cause.evidenceLines && cause.evidenceLines.length > 0) {
      for (const ln of cause.evidenceLines) {
        const idForLine = findOrMintForRange(ln, ln);
        if (idForLine && !mappedIds.includes(idForLine)) {
          mappedIds.push(idForLine);
        }
      }
    }
    const supportIds = mappedIds.length > 0 ? mappedIds : defaultSupportIds;

    if (!cause.isHypothesis && observedFacts.length === 0) {
      observedFacts.push({
        id: `fact_${observedFacts.length + 1}`,
        type: 'observed_fact',
        title: collapseRepetitiveProse(cause.title, 180),
        text: collapseRepetitiveProse(cause.explanation, 520),
        supportingEvidenceIds: supportIds,
        confidence: cause.confidence,
      });
    } else {
      rootCauseHypotheses.push({
        id: `hyp_${rootCauseHypotheses.length + 1}`,
        type: 'hypothesis',
        title: collapseRepetitiveProse(cause.title, 180),
        text: collapseRepetitiveProse(cause.explanation, 520),
        supportingEvidenceIds: supportIds,
        confidence: cause.confidence,
        verificationNote:
          collapseRepetitiveProse(params.diagnosis.recommendedSteps[0]?.explanation || '', 360) ||
          'Corroborate against surrounding service logs, configuration, and upstream metrics.',
      });
    }
  }

  const recommendedActions: InvestigationClaim[] = params.diagnosis.recommendedSteps.map(
    (step, idx) => ({
      id: `act_${idx + 1}`,
      type: 'recommendation',
      title: collapseRepetitiveProse(step.title, 180),
      text: collapseRepetitiveProse(step.explanation, 520),
      supportingEvidenceIds: defaultSupportIds,
      priority: step.priority,
    })
  );

  const caveats = [...params.diagnosis.caveats];
  if (params.caveatNotice && !caveats.includes(params.caveatNotice)) {
    caveats.unshift(params.caveatNotice);
  }

  const isCloud = params.inferenceSource === InferenceSource.IN_CLOUD;
  const provider =
    params.inferenceSource === InferenceSource.LOCAL_RULES
      ? 'logan-deterministic'
      : params.localEngine === 'AICORE_GEMINI_NANO'
        ? 'android-aicore-mlkit'
        : params.localEngine === 'MEDIAPIPE_GEMMA'
          ? 'mediapipe-genai'
          : 'firebase-ai-logic';

  const status: InvestigationStatus = primary.isEmpty
    ? 'insufficient_evidence'
    : params.diagnosis.undeterminedRootCause
      ? 'insufficient_evidence'
      : 'complete';

  const trace: InvestigationTraceStep[] = [
    {
      id: 'step_0',
      stepNumber: 0,
      action: 'initial_triage',
      shortReason: `Parsed ${primary.totalLines} sanitized line(s) and indexed ${workspace.events.length} deterministic event(s).`,
      returnedEvidenceIds: Array.from(allowedEvidenceMap.keys()),
      completedAt: createdAt,
    },
    {
      id: 'step_1',
      stepNumber: 1,
      action: 'finish',
      shortReason: isCloud
        ? 'Completed cloud structured diagnosis.'
        : params.inferenceSource === InferenceSource.ON_DEVICE
          ? 'Completed single-pass on-device structured diagnosis.'
          : 'Completed offline deterministic rule-based triage.',
      returnedEvidenceIds: [],
      completedAt: createdAt,
    },
  ];

  const highestConfidence = rootCauseHypotheses[0]?.confidence ??
    (status === 'insufficient_evidence' ? 'low' : 'medium');

  return verifyInvestigationResult({
    draft: {
      schemaVersion: INVESTIGATION_SCHEMA_VERSION,
      id,
      createdAt,
      status,
      title: collapseRepetitiveProse(params.diagnosis.title, 180),
      severity: params.diagnosis.severity,
      summary: collapseRepetitiveProse(params.diagnosis.summary, 600),
      aiConfidence: highestConfidence,
      observedFacts,
      rootCauseHypotheses,
      recommendedActions,
      evidence: Array.from(allowedEvidenceMap.values()),
      missingContext: [...params.diagnosis.missingContext],
      caveats,
      omittedMaterialNote: params.omittedMaterialNote,
      inference: {
        provider,
        modelId: params.modelName || 'logan-deterministic-rules-v1',
        inferenceSource: isCloud ? 'cloud' : 'on_device',
        localEngine: params.localEngine,
        analysisMode: isCloud ? 'cloud' : 'local',
        requestedAt: params.requestedAt || createdAt,
        elapsedMs: params.elapsedMs,
      },
      trace,
    },
    workspace,
    allowedEvidenceMap,
    secretFindings: params.secretFindings,
    customPatterns: params.customPatterns,
  });
}
