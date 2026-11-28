import {
  GoogleAIBackend,
  InferenceMode as FirebaseInferenceMode,
  InferenceSource as FirebaseInferenceSource,
  Schema,
  getAI,
  getGenerativeModel,
} from 'firebase/ai';
import {
  ConfidenceLevel,
  ErrorCategory,
  InferenceMode,
  InferenceSource,
  RuntimeAvailabilityStatus,
  SeverityLevel,
  StepPriority,
  type AnalysisRequest,
  type AnalysisResult,
} from '../../core/domain/types';
import { LoganAIError } from '../../core/interfaces/ai';
import {
  configureFirebaseRuntime,
  getActiveRemoteAiConfig,
  getConfiguredFirebaseApp,
} from '../../firebase/firebaseClient';
import { groundDiagnosisEvidence } from '../../processing/windowing/logWindowing';
import {
  mapGeminiError,
  normalizeDiagnosisPayload,
  parseDiagnosisJsonResiliently,
} from '../gemini/geminiApiClient';
import { buildDiagnosisPrompt } from '../prompts/diagnosisPrompt';

interface ChromePromptLanguageModelStatic {
  availability?: (options?: Record<string, unknown>) => Promise<string>;
  create?: (options?: {
    monitor?: (m: {
      addEventListener: (
        type: 'downloadprogress',
        cb: (e: { loaded: number }) => void
      ) => void;
    }) => void;
    signal?: AbortSignal;
  }) => Promise<{
    prompt: (input: string, options?: { signal?: AbortSignal; responseConstraint?: object }) => Promise<string>;
    destroy?: () => void;
  }>;
}

function getChromeLanguageModelApi(): ChromePromptLanguageModelStatic | null {
  const g = globalThis as unknown as {
    LanguageModel?: ChromePromptLanguageModelStatic;
    ai?: { languageModel?: ChromePromptLanguageModelStatic & { capabilities?: () => Promise<{ available?: string }> } };
  };
  if (g.LanguageModel) return g.LanguageModel;
  if (g.ai?.languageModel) return g.ai.languageModel;
  return null;
}

export async function detectChromeGeminiNanoStatus(): Promise<{
  availability: RuntimeAvailabilityStatus;
  supported: boolean;
  message: string;
}> {
  const lm = getChromeLanguageModelApi() as
    | (ChromePromptLanguageModelStatic & {
        capabilities?: () => Promise<{ available?: string }>;
      })
    | null;

  if (!lm) {
    return {
      availability: RuntimeAvailabilityStatus.UNSUPPORTED_DEVICE,
      supported: false,
      message:
        'Chrome Built-in AI (Gemini Nano) is not exposed in this browser. Enable Chrome Prompt API or use Firebase AI Logic Hybrid / Cloud.',
    };
  }

  try {
    if (typeof lm.availability === 'function') {
      const state = await lm.availability({
        expectedInputs: [{ type: 'text', languages: ['en'] }],
        expectedOutputs: [{ type: 'text', languages: ['en'] }],
      });
      if (state === 'available' || state === 'readily') {
        return {
          availability: RuntimeAvailabilityStatus.AVAILABLE,
          supported: true,
          message: 'Chrome Gemini Nano on-device model is ready via Firebase AI Logic.',
        };
      }
      if (state === 'downloadable' || state === 'after-download') {
        return {
          availability: RuntimeAvailabilityStatus.DOWNLOAD_REQUIRED,
          supported: true,
          message: 'Chrome Gemini Nano is supported and ready to download for on-device Firebase AI Logic.',
        };
      }
      if (state === 'downloading') {
        return {
          availability: RuntimeAvailabilityStatus.DOWNLOADING,
          supported: true,
          message: 'Chrome Gemini Nano weights are downloading in the background.',
        };
      }
    } else if (typeof lm.capabilities === 'function') {
      const caps = await lm.capabilities();
      if (caps?.available === 'readily') {
        return {
          availability: RuntimeAvailabilityStatus.AVAILABLE,
          supported: true,
          message: 'Chrome Gemini Nano on-device model is ready.',
        };
      }
      if (caps?.available === 'after-download') {
        return {
          availability: RuntimeAvailabilityStatus.DOWNLOAD_REQUIRED,
          supported: true,
          message: 'Chrome Gemini Nano is supported and ready to download.',
        };
      }
    }
  } catch {
    // Fall through to unsupported
  }

  return {
    availability: RuntimeAvailabilityStatus.UNSUPPORTED_DEVICE,
    supported: false,
    message:
      'Gemini Nano is unavailable on this browser/hardware. Connect Firebase AI Logic Cloud or use deterministic local rules.',
  };
}

/**
 * Formal Firebase AI Logic response schema enforcing StructuredDiagnosis JSON output.
 */
export const DIAGNOSIS_RESPONSE_SCHEMA = Schema.object({
  properties: {
    title: Schema.string({ description: 'Short descriptive diagnosis title' }),
    summary: Schema.string({ description: 'Concise 1-2 sentence executive summary' }),
    severity: Schema.enumString({ enum: Object.values(SeverityLevel) }),
    category: Schema.enumString({ enum: Object.values(ErrorCategory) }),
    probableCauses: Schema.array({
      items: Schema.object({
        properties: {
          title: Schema.string(),
          explanation: Schema.string(),
          confidence: Schema.enumString({ enum: Object.values(ConfidenceLevel) }),
          isHypothesis: Schema.boolean(),
        },
      }),
    }),
    evidence: Schema.array({
      items: Schema.object({
        properties: {
          startLine: Schema.integer(),
          endLine: Schema.integer(),
          explanation: Schema.string(),
        },
      }),
    }),
    recommendedSteps: Schema.array({
      items: Schema.object({
        properties: {
          title: Schema.string(),
          explanation: Schema.string(),
          priority: Schema.enumString({ enum: Object.values(StepPriority) }),
        },
      }),
    }),
    missingContext: Schema.array({ items: Schema.string() }),
    caveats: Schema.array({ items: Schema.string() }),
    undeterminedRootCause: Schema.boolean(),
  },
});

const ON_DEVICE_JSON_CONSTRAINT = {
  type: 'object',
  required: [
    'title',
    'summary',
    'severity',
    'category',
    'probableCauses',
    'evidence',
    'recommendedSteps',
    'missingContext',
    'caveats',
    'undeterminedRootCause',
  ],
  properties: {
    title: { type: 'string' },
    summary: { type: 'string' },
    severity: { type: 'string', enum: Object.values(SeverityLevel) },
    category: { type: 'string', enum: Object.values(ErrorCategory) },
    probableCauses: {
      type: 'array',
      items: {
        type: 'object',
        required: ['title', 'explanation', 'confidence', 'isHypothesis'],
        properties: {
          title: { type: 'string' },
          explanation: { type: 'string' },
          confidence: { type: 'string', enum: Object.values(ConfidenceLevel) },
          isHypothesis: { type: 'boolean' },
        },
      },
    },
    evidence: {
      type: 'array',
      items: {
        type: 'object',
        required: ['startLine', 'endLine', 'explanation'],
        properties: {
          startLine: { type: 'integer' },
          endLine: { type: 'integer' },
          explanation: { type: 'string' },
        },
      },
    },
    recommendedSteps: {
      type: 'array',
      items: {
        type: 'object',
        required: ['title', 'explanation', 'priority'],
        properties: {
          title: { type: 'string' },
          explanation: { type: 'string' },
          priority: { type: 'string', enum: Object.values(StepPriority) },
        },
      },
    },
    missingContext: { type: 'array', items: { type: 'string' } },
    caveats: { type: 'array', items: { type: 'string' } },
    undeterminedRootCause: { type: 'boolean' },
  },
};

export async function downloadChromeGeminiNanoModel(
  onProgress?: (percent: number) => void
): Promise<void> {
  const app = getConfiguredFirebaseApp() ?? (await configureFirebaseRuntime());
  if (app) {
    const ai = getAI(app, {
      backend: new GoogleAIBackend(),
      useLimitedUseAppCheckTokens: true,
    });
    const model = getGenerativeModel(ai, {
      mode: FirebaseInferenceMode.ONLY_ON_DEVICE,
    });
    await model.initializeDeviceModel((progressValue) => {
      onProgress?.(Math.min(100, Math.max(0, Math.round(progressValue * 100))));
    });
    onProgress?.(100);
    return;
  }

  const lm = getChromeLanguageModelApi();
  if (!lm?.create) {
    throw new LoganAIError(
      'MODEL_UNAVAILABLE',
      'Chrome Built-in AI (Gemini Nano) is not available in this browser.'
    );
  }
  const session = await lm.create({
    monitor: (m) => {
      m.addEventListener('downloadprogress', (ev) => {
        onProgress?.(Math.min(100, Math.max(0, Math.round((ev.loaded ?? 0) * 100))));
      });
    },
  });
  session.destroy?.();
  onProgress?.(100);
}

export async function warmUpChromeGeminiNanoModel(): Promise<{
  warmedUp: boolean;
  latencyMs: number;
  message: string;
}> {
  const started = performance.now();
  await downloadChromeGeminiNanoModel();
  const latencyMs = Math.max(1, Math.round(performance.now() - started));
  return {
    warmedUp: true,
    latencyMs,
    message: `Chrome Gemini Nano on-device runtime warmed up in ${latencyMs}ms.`,
  };
}

export async function analyzeWithFirebaseWebAiLogic(
  request: AnalysisRequest
): Promise<AnalysisResult> {
  if (request.signal?.aborted) {
    throw new LoganAIError('ABORTED', 'Analysis was cancelled by the user.');
  }

  if (request.mode !== InferenceMode.LOCAL_ONLY && !request.explicitCloudConsent) {
    throw new LoganAIError(
      'CLOUD_CONSENT_REQUIRED',
      'Explicit user consent is required before invoking hybrid or cloud inference.'
    );
  }

  const remoteCfg = getActiveRemoteAiConfig();
  if (request.mode !== InferenceMode.LOCAL_ONLY && !remoteCfg.hybridModeEnabled) {
    throw new LoganAIError(
      'MODEL_UNAVAILABLE',
      'Cloud/hybrid inference is currently disabled via Firebase Remote Config.'
    );
  }

  const app = getConfiguredFirebaseApp() ?? (await configureFirebaseRuntime());
  const maxLogChars =
    request.mode === InferenceMode.LOCAL_ONLY
      ? remoteCfg.maxOnDeviceLogChars
      : remoteCfg.maxCloudLogChars;

  const prompt = buildDiagnosisPrompt(request, {
    maxLogChars,
    extraGuidance: remoteCfg.promptGuidance,
  });

  const started = performance.now();

  // If Firebase App is not configured yet, still support 100% offline Chrome Gemini Nano in LOCAL_ONLY mode
  if (!app) {
    if (request.mode !== InferenceMode.LOCAL_ONLY) {
      throw new LoganAIError(
        'MODEL_UNAVAILABLE',
        'Firebase Web configuration is required for Firebase AI Logic hybrid/cloud inference.'
      );
    }

    const lm = getChromeLanguageModelApi();
    if (!lm?.create) {
      throw new LoganAIError(
        'MODEL_UNAVAILABLE',
        'Chrome Gemini Nano is unavailable on this browser.'
      );
    }

    try {
      const session = await lm.create({ signal: request.signal });
      try {
        const rawText = await session.prompt(prompt, {
          signal: request.signal,
          responseConstraint: ON_DEVICE_JSON_CONSTRAINT,
        });
        const parsed = parseDiagnosisJsonResiliently(rawText);
        const normalized = normalizeDiagnosisPayload(parsed, request.preprocessing.primaryCategory);
        const diagnosis = groundDiagnosisEvidence(normalized, request.sanitizedLog);
        diagnosis.securityFindings = request.securitySummary;

        return {
          diagnosis,
          inferenceSource: InferenceSource.ON_DEVICE,
          localEngine: 'CHROME_GEMINI_NANO',
          modeUsed: InferenceMode.LOCAL_ONLY,
          elapsedMs: Math.max(1, Math.round(performance.now() - started)),
          modelName: 'gemini-nano-chrome',
          isSampleData: false,
          caveatNotice: 'Analyzed 100% locally in Chrome using built-in Gemini Nano.',
        };
      } finally {
        session.destroy?.();
      }
    } catch (err) {
      throw mapGeminiError(err);
    }
  }

  // Official Firebase AI Logic SDK path (with App Check limited-use token replay protection)
  try {
    const ai = getAI(app, {
      backend: new GoogleAIBackend(),
      useLimitedUseAppCheckTokens: true,
    });

    const fbMode =
      request.mode === InferenceMode.LOCAL_ONLY
        ? FirebaseInferenceMode.ONLY_ON_DEVICE
        : request.mode === InferenceMode.CLOUD_ONLY
          ? FirebaseInferenceMode.ONLY_IN_CLOUD
          : FirebaseInferenceMode.PREFER_ON_DEVICE;

    const model = getGenerativeModel(ai, {
      mode: fbMode,
      onDeviceParams: {
        createOptions: {
          expectedInputs: [{ type: 'text', languages: ['en'] }],
          expectedOutputs: [{ type: 'text', languages: ['en'] }],
        },
        promptOptions: {
          responseConstraint: ON_DEVICE_JSON_CONSTRAINT,
        },
      },
      inCloudParams: {
        model: remoteCfg.cloudModelName,
        generationConfig: {
          temperature: remoteCfg.temperature,
          responseMimeType: 'application/json',
          responseSchema: DIAGNOSIS_RESPONSE_SCHEMA,
        },
      },
    });

    const result = await model.generateContent(prompt, {
      signal: request.signal,
    });

    const rawText = result.response.text();
    if (!rawText || !rawText.trim()) {
      throw new LoganAIError(
        'INVALID_RESPONSE',
        'Firebase AI Logic returned an empty diagnosis response.'
      );
    }

    const actualSource =
      result.response.inferenceSource === FirebaseInferenceSource.ON_DEVICE
        ? InferenceSource.ON_DEVICE
        : result.response.inferenceSource === FirebaseInferenceSource.IN_CLOUD
          ? InferenceSource.IN_CLOUD
          : fbMode === FirebaseInferenceMode.ONLY_IN_CLOUD
            ? InferenceSource.IN_CLOUD
            : InferenceSource.ON_DEVICE;

    if (request.mode === InferenceMode.LOCAL_ONLY && actualSource === InferenceSource.IN_CLOUD) {
      throw new LoganAIError(
        'MODEL_UNAVAILABLE',
        'Local-only constraint violated; rejected non-local execution.'
      );
    }

    const parsed = parseDiagnosisJsonResiliently(rawText);
    const normalized = normalizeDiagnosisPayload(parsed, request.preprocessing.primaryCategory);
    const groundingSource =
      request.mode === InferenceMode.LOCAL_ONLY
        ? request.sanitizedLog
        : request.cloudSafeLog || request.sanitizedLog;
    const diagnosis = groundDiagnosisEvidence(normalized, groundingSource);
    diagnosis.securityFindings = request.securitySummary;

    const modelUsed =
      actualSource === InferenceSource.ON_DEVICE ? 'gemini-nano-chrome' : remoteCfg.cloudModelName;
    const caveatNotice =
      actualSource === InferenceSource.ON_DEVICE
        ? 'Analyzed 100% locally in Chrome using Gemini Nano via Firebase AI Logic.'
        : request.mode === InferenceMode.HYBRID_ALLOWED
          ? `On-device Gemini Nano unavailable; sanitized log analyzed via Firebase AI Logic (${remoteCfg.cloudModelName}) with App Check protection.`
          : `Analyzed via Firebase AI Logic (${remoteCfg.cloudModelName}) with App Check protection.`;

    return {
      diagnosis,
      inferenceSource: actualSource,
      localEngine: actualSource === InferenceSource.ON_DEVICE ? 'CHROME_GEMINI_NANO' : undefined,
      modeUsed: request.mode,
      elapsedMs: Math.max(1, Math.round(performance.now() - started)),
      modelName: modelUsed,
      isSampleData: false,
      caveatNotice,
    };
  } catch (err) {
    throw mapGeminiError(err);
  }
}
