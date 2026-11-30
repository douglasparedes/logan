import {
  INVESTIGATION_SCHEMA_VERSION,
  type AIAnalysisResponse,
  type InvestigationResult,
  type LocalAnalysisRequest,
} from '../../core/domain/investigationTypes';
import {
  InferenceMode,
  InferenceSource,
  RuntimeAvailabilityStatus,
} from '../../core/domain/types';
import { LoganAIError } from '../../core/interfaces/ai';
import type { PlatformAdapter } from '../../platform/native-ai/nativeContract';
import {
  buildEvidenceWorkspace,
  buildLocalEvidenceBundle,
  parseLogContent,
  runDeterministicDiagnosis,
} from '../../processing';
import { verifyInvestigationResult } from '../../verification/verificationEngine';
import {
  structuredDiagnosisToInvestigation,
  validateModelInvestigationDraft,
} from '../schemas/investigationSchema';
import { parseDiagnosisJsonResiliently } from '../gemini/geminiApiClient';

/**
 * Builds a deterministic, verified `InvestigationResult` without invoking any AI model.
 * Used when the log is empty or when the user explicitly opts into offline rule-based triage.
 */
export function runDeterministicLocalInvestigation(
  request: LocalAnalysisRequest,
  caveatReason?: string
): AIAnalysisResponse {
  const requestedAt = new Date().toISOString();
  const started = performance.now();

  const workspace = buildEvidenceWorkspace({
    sourceId: request.sourceId || 'src_primary',
    sourceName: request.sourceName || 'pasted-log.txt',
    sanitizedLog: request.sanitizedLog,
    comparison: request.comparisonLog
      ? {
          sourceId: request.comparisonLog.sourceId,
          sourceName: request.comparisonLog.sourceName,
          sanitizedLog: request.comparisonLog.cloudSafeLog,
        }
      : undefined,
  });

  const primary = workspace.sources.get(workspace.primarySourceId)!;
  if (primary.isEmpty) {
    const emptyAllowed = new Map();
    const elapsedMs = Math.max(1, Math.round(performance.now() - started));
    const emptyResult = verifyInvestigationResult({
      draft: {
        schemaVersion: INVESTIGATION_SCHEMA_VERSION,
        id: `inv_${Date.now()}_empty`,
        createdAt: requestedAt,
        status: 'insufficient_evidence',
        title: 'Empty log input',
        severity: 'unknown',
        summary: 'No log lines were provided to inspect.',
        aiConfidence: 'low',
        observedFacts: [],
        rootCauseHypotheses: [],
        recommendedActions: [
          {
            id: 'act_1',
            type: 'recommendation',
            title: 'Import or paste application log lines',
            text: 'Provide non-empty application log output surrounding the failure timestamp.',
            supportingEvidenceIds: [],
            priority: 'immediate',
          },
        ],
        evidence: [],
        missingContext: ['Application log lines and error or stack trace output'],
        caveats: ['Empty log input cannot support a diagnosis.'],
        inference: {
          provider: 'logan-deterministic',
          modelId: 'logan-deterministic-rules-v1',
          inferenceSource: 'on_device',
          localEngine: 'DETERMINISTIC_RULES',
          analysisMode: 'local',
          requestedAt,
          elapsedMs,
        },
        trace: [
          {
            id: 'step_0',
            stepNumber: 0,
            action: 'initial_triage',
            shortReason: 'Checked imported log input (0 lines found).',
            returnedEvidenceIds: [],
            completedAt: requestedAt,
          },
          {
            id: 'step_1',
            stepNumber: 1,
            action: 'finish',
            shortReason: 'Finished with insufficient evidence due to empty log.',
            returnedEvidenceIds: [],
            completedAt: requestedAt,
          },
        ],
      },
      workspace,
      allowedEvidenceMap: emptyAllowed,
      secretFindings: request.secretFindings,
      customPatterns: request.customPatterns,
    });

    return {
      provider: 'logan-deterministic',
      modelId: 'logan-deterministic-rules-v1',
      inferenceSource: 'on_device',
      localEngine: 'DETERMINISTIC_RULES',
      analysisMode: 'local',
      requestedAt,
      elapsedMs,
      result: emptyResult,
    };
  }

  const parsed = parseLogContent(request.sanitizedLog);
  const diagnosis = runDeterministicDiagnosis(
    request.sanitizedLog,
    parsed.lines,
    request.preprocessing,
    request.securitySummary,
    request.userQuestion
  );

  const elapsedMs = Math.max(1, Math.round(performance.now() - started));
  const baseResult = structuredDiagnosisToInvestigation({
    createdAt: requestedAt,
    requestedAt,
    diagnosis,
    sanitizedLog: request.sanitizedLog,
    sourceId: request.sourceId,
    sourceName: request.sourceName,
    inferenceSource: InferenceSource.LOCAL_RULES,
    localEngine: 'DETERMINISTIC_RULES',
    modeUsed: InferenceMode.LOCAL_ONLY,
    modelName: 'logan-deterministic-rules-v1',
    elapsedMs,
    caveatNotice:
      caveatReason ||
      'Generated locally by logan deterministic rules without on-device LLM or cloud inference.',
    secretFindings: request.secretFindings,
    customPatterns: request.customPatterns,
  });
  const result = workspace.comparison
    ? { ...baseResult, comparison: workspace.comparison }
    : baseResult;

  return {
    provider: 'logan-deterministic',
    modelId: 'logan-deterministic-rules-v1',
    inferenceSource: 'on_device',
    localEngine: 'DETERMINISTIC_RULES',
    analysisMode: 'local',
    requestedAt,
    elapsedMs,
    result,
  };
}

/**
 * Parses raw JSON text from an on-device LLM into a verified `InvestigationResult`
 * when the model directly follows the `InvestigationResult` draft format.
 */
export function buildVerifiedLocalModelInvestigation(params: {
  rawJsonText: string;
  request: LocalAnalysisRequest;
  provider: string;
  modelId: string;
  localEngine: 'AICORE_GEMINI_NANO' | 'CHROME_GEMINI_NANO' | 'MEDIAPIPE_GEMMA';
  requestedAt: string;
  elapsedMs: number;
}): InvestigationResult | null {
  const { rawJsonText, request, provider, modelId, localEngine, requestedAt, elapsedMs } = params;

  const workspace = buildEvidenceWorkspace({
    sourceId: request.sourceId || 'src_primary',
    sourceName: request.sourceName || 'pasted-log.txt',
    sanitizedLog: request.sanitizedLog,
    comparison: request.comparisonLog
      ? {
          sourceId: request.comparisonLog.sourceId,
          sourceName: request.comparisonLog.sourceName,
          sanitizedLog: request.comparisonLog.cloudSafeLog,
        }
      : undefined,
  });
  const bundle = buildLocalEvidenceBundle(workspace, request.maxLocalChars ?? 2600);

  let parsedObj: Record<string, unknown>;
  try {
    parsedObj = parseDiagnosisJsonResiliently(rawJsonText);
  } catch {
    return null;
  }

  const validated = validateModelInvestigationDraft(parsedObj);
  if (!validated.valid || !validated.draft) {
    return null;
  }

  const allowedEvidenceMap = new Map(bundle.includedEvidence.map((e) => [e.id, e]));
  const caveats = [...validated.draft.caveats];
  if (bundle.omittedMaterialNote) {
    caveats.push(bundle.omittedMaterialNote);
  }

  const verified = verifyInvestigationResult({
    draft: {
      schemaVersion: INVESTIGATION_SCHEMA_VERSION,
      id: `inv_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      createdAt: requestedAt,
      status: validated.draft.status,
      title: validated.draft.title,
      severity: validated.draft.severity,
      summary: validated.draft.summary,
      aiConfidence: validated.draft.aiConfidence,
      observedFacts: validated.draft.observedFacts,
      rootCauseHypotheses: validated.draft.rootCauseHypotheses,
      recommendedActions: validated.draft.recommendedActions,
      evidence: [...bundle.includedEvidence],
      missingContext: validated.draft.missingContext,
      caveats,
      omittedMaterialNote: bundle.omittedMaterialNote,
      inference: {
        provider,
        modelId,
        inferenceSource: 'on_device',
        localEngine,
        analysisMode: 'local',
        requestedAt,
        elapsedMs,
      },
      trace: [
        {
          id: 'step_0',
          stepNumber: 0,
          action: 'initial_triage',
          shortReason: `Prepared compact on-device evidence bundle (${bundle.includedLineCount}/${bundle.totalLineCount} lines, ${bundle.includedEvidence.length} excerpt(s)).`,
          returnedEvidenceIds: bundle.includedEvidence.map((e) => e.id),
          completedAt: requestedAt,
        },
        {
          id: 'step_1',
          stepNumber: 1,
          action: 'finish',
          shortReason: `Completed single-pass on-device diagnosis via ${modelId}.`,
          returnedEvidenceIds: [],
          completedAt: new Date().toISOString(),
        },
      ],
    },
    workspace,
    allowedEvidenceMap,
    secretFindings: request.secretFindings,
    customPatterns: request.customPatterns,
  });

  return workspace.comparison ? { ...verified, comparison: workspace.comparison } : verified;
}

/**
 * Mode A: Private local investigation (`ONLY_ON_DEVICE`).
 * Never invokes cloud inference and never relabels cloud or simulated models as on-device AI.
 */
export async function executeLocalInvestigation(
  request: LocalAnalysisRequest,
  adapter: PlatformAdapter
): Promise<AIAnalysisResponse> {
  if (request.signal?.aborted) {
    throw new LoganAIError('ABORTED', 'Local investigation was cancelled by the user.');
  }

  if (!request.sanitizedLog.trim()) {
    return runDeterministicLocalInvestigation(request);
  }

  const requestedAt = new Date().toISOString();
  const started = performance.now();

  const workspace = buildEvidenceWorkspace({
    sourceId: request.sourceId || 'src_primary',
    sourceName: request.sourceName || 'pasted-log.txt',
    sanitizedLog: request.sanitizedLog,
    comparison: request.comparisonLog
      ? {
          sourceId: request.comparisonLog.sourceId,
          sourceName: request.comparisonLog.sourceName,
          sanitizedLog: request.comparisonLog.cloudSafeLog,
        }
      : undefined,
  });
  const bundle = buildLocalEvidenceBundle(workspace, request.maxLocalChars ?? 2600);

  request.onProgressStep?.({
    id: 'step_0',
    stepNumber: 0,
    action: 'initial_triage',
    shortReason: `Prepared local evidence bundle (${bundle.includedLineCount}/${bundle.totalLineCount} lines).`,
    returnedEvidenceIds: bundle.includedEvidence.map((e) => e.id),
    completedAt: requestedAt,
  });

  // Check actual runtime availability before claiming on-device LLM support
  const status = await adapter.getRuntimeStatus();
  const hasRealOnDeviceModel =
    status.availability === RuntimeAvailabilityStatus.AVAILABLE ||
    status.availability === RuntimeAvailabilityStatus.FALLBACK_MODEL_READY ||
    Boolean(status.localMediaPipeReady);

  if (!hasRealOnDeviceModel) {
    if (request.allowDeterministicFallback) {
      return runDeterministicLocalInvestigation(
        request,
        status.statusMessage ||
          'On-device AI model is unavailable on this device/browser; generated offline deterministic triage.'
      );
    }

    const code =
      status.availability === RuntimeAvailabilityStatus.DOWNLOADING ||
      status.availability === RuntimeAvailabilityStatus.FALLBACK_MODEL_DOWNLOADING
        ? 'MODEL_DOWNLOADING'
        : 'MODEL_UNAVAILABLE';
    throw new LoganAIError(
      code,
      status.statusMessage ||
        'On-device AI inference is unavailable on this device/browser. Prepare a supported local model or choose another mode.'
    );
  }

  // Invoke adapter strictly in LOCAL_ONLY (`ONLY_ON_DEVICE`) mode
  const legacyResult = await adapter.analyze({
    sourceId: request.sourceId,
    sourceName: request.sourceName,
    sanitizedLog: request.sanitizedLog,
    mode: InferenceMode.LOCAL_ONLY,
    userQuestion: request.userQuestion,
    preprocessing: request.preprocessing,
    securitySummary: request.securitySummary,
    secretFindings: request.secretFindings,
    customPatterns: request.customPatterns,
    explicitCloudConsent: false,
    signal: request.signal,
  });

  // Guard: strictly reject any accidental cloud execution in local mode
  if (legacyResult.inferenceSource === InferenceSource.IN_CLOUD) {
    throw new LoganAIError(
      'MODEL_UNAVAILABLE',
      'Strict ONLY_ON_DEVICE policy violated: rejected non-local inference result.'
    );
  }

  // If the adapter had to fall back to LOCAL_RULES while strict on-device AI was requested, honor `allowDeterministicFallback`
  if (
    legacyResult.inferenceSource === InferenceSource.LOCAL_RULES &&
    !request.allowDeterministicFallback
  ) {
    throw new LoganAIError(
      'MODEL_UNAVAILABLE',
      legacyResult.caveatNotice || 'On-device AI model could not complete this request.'
    );
  }

  const elapsedMs = Math.max(1, Math.round(performance.now() - started));
  const baseVerified =
    legacyResult.investigation ??
    structuredDiagnosisToInvestigation({
      createdAt: requestedAt,
      requestedAt,
      diagnosis: legacyResult.diagnosis,
      sanitizedLog: request.sanitizedLog,
      sourceId: request.sourceId,
      sourceName: request.sourceName,
      inferenceSource: legacyResult.inferenceSource,
      localEngine: legacyResult.localEngine,
      modeUsed: InferenceMode.LOCAL_ONLY,
      modelName: legacyResult.modelName,
      elapsedMs,
      caveatNotice: legacyResult.caveatNotice,
      omittedMaterialNote: bundle.omittedMaterialNote,
      secretFindings: request.secretFindings,
      customPatterns: request.customPatterns,
    });

  const verified = workspace.comparison
    ? { ...baseVerified, comparison: workspace.comparison }
    : baseVerified;

  const finishStep = verified.trace[verified.trace.length - 1];
  if (finishStep && finishStep.stepNumber > 0) {
    request.onProgressStep?.(finishStep);
  }

  return {
    provider: verified.inference.provider,
    modelId: verified.inference.modelId,
    inferenceSource: 'on_device',
    localEngine: legacyResult.localEngine,
    analysisMode: 'local',
    requestedAt,
    elapsedMs,
    result: verified,
  };
}
