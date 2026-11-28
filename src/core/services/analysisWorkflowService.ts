import {
  InferenceMode,
  InferenceSource,
  type AnalysisResult,
  type AppSettings,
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
  sanitizeSourceName,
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
  redactionResult: RedactionResult;
  activeResult: AnalysisResult;
  userQuestion: string;
  saveOriginalLogsLocally: boolean;
}): { saved: SavedAnalysis; redactionRecords: RedactionRecord[] } {
  const now = params.createdAt || new Date().toISOString();
  const id = params.existingId || `an_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;

  // Ensure stored sanitizedLog never contains unapproved raw secrets even if inspected locally
  const safeSanitizedLog = buildCloudSafeLog(params.rawLog, params.findings);
  const cleanSourceName = sanitizeSourceName(
    params.sourceName || params.activeResult.sourceName
  );

  // Ensure persisted investigation carries zero raw secrets
  const investigation =
    params.activeResult.investigation ??
    structuredDiagnosisToInvestigation({
      id,
      createdAt: now,
      diagnosis: params.activeResult.diagnosis,
      sanitizedLog: safeSanitizedLog,
      sourceName: cleanSourceName,
      inferenceSource: params.activeResult.inferenceSource,
      localEngine: params.activeResult.localEngine,
      modeUsed: params.activeResult.modeUsed,
      modelName: params.activeResult.modelName,
      elapsedMs: params.activeResult.elapsedMs,
      caveatNotice: params.activeResult.caveatNotice,
      secretFindings: params.findings,
    });

  const saved: SavedAnalysis = {
    id,
    title: params.activeResult.diagnosis.title,
    sourceName: cleanSourceName,
    originalLog: params.saveOriginalLogsLocally ? params.rawLog : undefined,
    sanitizedLog: safeSanitizedLog,
    diagnosis: params.activeResult.diagnosis,
    investigation,
    severity: params.activeResult.diagnosis.severity,
    category: params.activeResult.diagnosis.category,
    inferenceSource: params.activeResult.inferenceSource,
    localEngine: params.activeResult.localEngine,
    modeUsed: params.activeResult.modeUsed,
    modelName: params.activeResult.modelName,
    elapsedMs: params.activeResult.elapsedMs,
    redactionCount: params.redactionResult.activeRedactionCount,
    userQuestion: params.userQuestion.trim() || undefined,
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
  redactionResult: RedactionResult;
  result: AnalysisResult;
} {
  const resolved = fullRecord?.analysis ?? fallback;
  const redactions = fullRecord?.redactions ?? [];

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

  return { resolved, redactions, redactionResult, result };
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
