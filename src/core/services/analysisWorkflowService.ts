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
import {
  addManualRedactionFindings,
  applyRedactions,
  buildCloudSafeLog,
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

  const saved: SavedAnalysis = {
    id,
    title: params.activeResult.diagnosis.title,
    originalLog: params.saveOriginalLogsLocally ? params.rawLog : undefined,
    sanitizedLog: safeSanitizedLog,
    diagnosis: params.activeResult.diagnosis,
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

  const result: AnalysisResult = {
    diagnosis: resolved.diagnosis,
    inferenceSource: resolved.inferenceSource,
    localEngine: resolved.localEngine,
    modeUsed:
      resolved.modeUsed ??
      (resolved.inferenceSource === InferenceSource.IN_CLOUD
        ? InferenceMode.HYBRID_ALLOWED
        : InferenceMode.LOCAL_ONLY),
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

  if (cloudPrefs && cloudPrefs.customPatterns) {
    const mergedPatterns = [...currentSettings.customPatterns];
    const seen = new Set(mergedPatterns.map((p) => p.id));
    for (const p of cloudPrefs.customPatterns) {
      if (!seen.has(p.id)) {
        mergedPatterns.push(p);
      }
    }
    const nextSettings: AppSettings = { ...currentSettings, customPatterns: mergedPatterns };
    await repo.saveSettings(nextSettings);
    return nextSettings;
  }

  return null;
}
