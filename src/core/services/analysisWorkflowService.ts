import {
  InferenceMode,
  InferenceSource,
  type AnalysisResult,
  type AppSettings,
  type CustomRedactionPattern,
  type RedactionRecord,
  type RedactionResult,
  type SavedAnalysis,
  type SecretFinding,
} from '../domain/types';
import type { AnalysisRepository } from '../interfaces/storage';
import { structuredDiagnosisToInvestigation } from '../../ai/schemas/investigationSchema';
import {
  addManualRedactionFindings,
  applyRedactions,
  buildCloudSafeLog,
  redactionRecordsToSecretFindings,
  sanitizeGeneratedText,
  sanitizeSourceName,
  sanitizeStructuredDiagnosis,
} from '../../processing';

export function updateFindingAndRecompute(
  rawLog: string,
  currentFindings: SecretFinding[],
  findingId: string,
  patch: Partial<SecretFinding>
): { findings: SecretFinding[]; redactionResult: RedactionResult } {
  const updated = currentFindings.map((f) => (f.id === findingId ? { ...f, ...patch } : f));
  const redactionResult = applyRedactions(rawLog.replace(/\r\n/g, '\n'), updated);
  return { findings: updated, redactionResult };
}

export function appendManualRedactionAndRecompute(
  rawLog: string,
  currentFindings: SecretFinding[],
  targetValue: string
): { findings: SecretFinding[]; redactionResult: RedactionResult; addedCount: number } {
  const updated = addManualRedactionFindings(rawLog, currentFindings, targetValue);
  const addedCount = Math.max(0, updated.length - currentFindings.length);
  const redactionResult = applyRedactions(rawLog.replace(/\r\n/g, '\n'), updated);
  return { findings: updated, redactionResult, addedCount };
}

export function buildSavedAnalysisBundle(params: {
  existingId: string | null;
  createdAt?: string;
  sourceName?: string;
  rawLog: string;
  findings: SecretFinding[];
  customPatterns?: CustomRedactionPattern[];
  redactionResult: RedactionResult;
  activeResult: AnalysisResult;
  userQuestion: string;
  saveOriginalLogsLocally: boolean;
}): { saved: SavedAnalysis; redactionRecords: RedactionRecord[] } {
  const now = params.createdAt || new Date().toISOString();
  const id = params.existingId || `an_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  const customPatterns = params.customPatterns ?? [];

  // Ensure stored sanitizedLog never contains unapproved raw secrets even if restored locally
  const rawCloudSafe = params.rawLog
    ? buildCloudSafeLog(params.rawLog, params.findings)
    : params.redactionResult.sanitizedLog;
  const safeSanitizedLog = sanitizeGeneratedText(
    rawCloudSafe,
    params.findings,
    customPatterns
  ).sanitizedText;
  const cleanSourceName = sanitizeSourceName(
    params.sourceName || params.activeResult.sourceName
  );
  const safeDiagnosis = sanitizeStructuredDiagnosis(
    params.activeResult.diagnosis,
    params.findings,
    customPatterns
  );

  // Ensure persisted investigation carries zero raw secrets (including locally restored items)
  const rawInv =
    params.activeResult.investigation ??
    structuredDiagnosisToInvestigation({
      id,
      createdAt: now,
      diagnosis: safeDiagnosis,
      sanitizedLog: safeSanitizedLog,
      sourceName: cleanSourceName,
      inferenceSource: params.activeResult.inferenceSource,
      localEngine: params.activeResult.localEngine,
      modeUsed: params.activeResult.modeUsed,
      modelName: params.activeResult.modelName,
      elapsedMs: params.activeResult.elapsedMs,
      caveatNotice: params.activeResult.caveatNotice,
      secretFindings: params.findings,
      customPatterns,
    });

  const scrubText = (val: string): string =>
    sanitizeGeneratedText(val, params.findings, customPatterns).sanitizedText;

  const investigation = {
    ...rawInv,
    title: scrubText(rawInv.title),
    summary: scrubText(rawInv.summary),
    observedFacts: rawInv.observedFacts.map((c) => ({
      ...c,
      ...(c.title ? { title: scrubText(c.title) } : {}),
      text: scrubText(c.text),
      ...(c.verificationNote ? { verificationNote: scrubText(c.verificationNote) } : {}),
    })),
    rootCauseHypotheses: rawInv.rootCauseHypotheses.map((c) => ({
      ...c,
      ...(c.title ? { title: scrubText(c.title) } : {}),
      text: scrubText(c.text),
      ...(c.verificationNote ? { verificationNote: scrubText(c.verificationNote) } : {}),
    })),
    recommendedActions: rawInv.recommendedActions.map((c) => ({
      ...c,
      ...(c.title ? { title: scrubText(c.title) } : {}),
      text: scrubText(c.text),
      ...(c.verificationNote ? { verificationNote: scrubText(c.verificationNote) } : {}),
    })),
    evidence: rawInv.evidence.map((ev) => ({
      ...ev,
      excerpt: scrubText(ev.excerpt),
    })),
    missingContext: rawInv.missingContext.map(scrubText),
    caveats: rawInv.caveats.map(scrubText),
  };

  const nonFalsePositiveCount = params.findings.filter((f) => !f.isFalsePositive).length;

  const saved: SavedAnalysis = {
    id,
    title: safeDiagnosis.title,
    sourceName: cleanSourceName,
    originalLog: params.saveOriginalLogsLocally ? params.rawLog : undefined,
    sanitizedLog: safeSanitizedLog,
    diagnosis: safeDiagnosis,
    investigation,
    severity: safeDiagnosis.severity,
    category: safeDiagnosis.category,
    inferenceSource: params.activeResult.inferenceSource,
    localEngine: params.activeResult.localEngine,
    modeUsed: params.activeResult.modeUsed,
    modelName: params.activeResult.modelName,
    elapsedMs: params.activeResult.elapsedMs,
    redactionCount: Math.max(params.redactionResult.activeRedactionCount, nonFalsePositiveCount),
    userQuestion: params.userQuestion.trim()
      ? scrubText(params.userQuestion.trim())
      : undefined,
    createdAt: now,
    updatedAt: new Date().toISOString(),
  };

  const redactionRecords: RedactionRecord[] = params.findings
    .filter((f) => !f.isFalsePositive)
    .map((f) => ({
      id: `${id}_${f.id}`,
      analysisId: id,
      category: f.category,
      placeholder: f.customPlaceholder || f.placeholder,
      originalValue: params.saveOriginalLogsLocally ? f.originalValue : '[NOT_STORED]',
      lineNumber: f.lineNumber,
    }));

  return { saved, redactionRecords };
}

export function hydrateSavedAnalysisRecord(
  fallback: SavedAnalysis,
  fullRecord: { analysis: SavedAnalysis; redactions: RedactionRecord[] } | null
): {
  resolved: SavedAnalysis;
  redactions: RedactionRecord[];
  reconstructedFindings: SecretFinding[];
  redactionResult: RedactionResult;
  result: AnalysisResult;
} {
  const resolved = fullRecord?.analysis ?? fallback;
  const redactions = fullRecord?.redactions ?? [];
  const reconstructedFindings = redactionRecordsToSecretFindings(redactions);

  const redactionResult: RedactionResult = {
    sanitizedLog: resolved.sanitizedLog,
    findings: [],
    activeRedactionCount: resolved.redactionCount,
    restoredCount: 0,
    falsePositiveCount: 0,
  };

  const modeUsed =
    resolved.modeUsed ??
    (resolved.inferenceSource === InferenceSource.IN_CLOUD
      ? InferenceMode.CLOUD_ONLY
      : InferenceMode.LOCAL_ONLY);

  const investigation =
    resolved.investigation ??
    structuredDiagnosisToInvestigation({
      id: resolved.id,
      createdAt: resolved.createdAt,
      diagnosis: resolved.diagnosis,
      sanitizedLog: resolved.sanitizedLog,
      sourceName: resolved.sourceName,
      inferenceSource: resolved.inferenceSource,
      localEngine: resolved.localEngine,
      modeUsed,
      modelName: resolved.modelName,
      elapsedMs: resolved.elapsedMs,
      secretFindings: reconstructedFindings,
    });

  const result: AnalysisResult = {
    diagnosis: resolved.diagnosis,
    investigation,
    sourceName: resolved.sourceName,
    inferenceSource: resolved.inferenceSource,
    localEngine: resolved.localEngine,
    modeUsed,
    elapsedMs: resolved.elapsedMs,
    modelName: resolved.modelName,
    isSampleData: false,
    caveatNotice: null,
  };

  return { resolved, redactions, reconstructedFindings, redactionResult, result };
}

export async function mergePulledCloudHistory(params: {
  repo: AnalysisRepository;
  currentSettings: AppSettings;
  cloudAnalyses: SavedAnalysis[];
  cloudPrefs: Partial<AppSettings> | null;
}): Promise<AppSettings | null> {
  const { repo, currentSettings, cloudAnalyses, cloudPrefs } = params;
  for (const item of cloudAnalyses) {
    await repo.saveAnalysis(item, []);
  }

  if (cloudPrefs && (cloudPrefs.customPatterns || cloudPrefs.preferredCloudModel)) {
    const mergedPatterns = [...currentSettings.customPatterns];
    const seen = new Set(mergedPatterns.map((p) => p.id));
    for (const p of cloudPrefs.customPatterns ?? []) {
      if (!seen.has(p.id)) {
        mergedPatterns.push(p);
      }
    }
    const nextSettings: AppSettings = {
      ...currentSettings,
      customPatterns: mergedPatterns,
      ...(cloudPrefs.preferredCloudModel
        ? { preferredCloudModel: cloudPrefs.preferredCloudModel }
        : {}),
    };
    await repo.saveSettings(nextSettings);
    return nextSettings;
  }

  return null;
}
