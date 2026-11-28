import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ConfidenceLevel,
  DEFAULT_APP_SETTINGS,
  ErrorCategory,
  InferenceMode,
  InferenceSource,
  RuntimeAvailabilityStatus,
  SecretCategory,
  SeverityLevel,
  StepPriority,
  isAiConfigured,
  type AnalysisRequest,
  type SavedAnalysis,
} from '../core/domain/types';
import { LoganAIError } from '../core/interfaces/ai';
import {
  buildSavedAnalysisBundle,
  hydrateSavedAnalysisRecord,
} from '../core/services/analysisWorkflowService';
import { LoganAIService } from '../ai/orchestration/loganAIService';
import { formatInferenceSource } from '../components/ui/SeverityLabel';
import { describeLocalRuntime } from '../components/ui/StatusIndicator';
import { parseFirebaseConfigInput } from '../firebase/firebaseClient';
import { CapacitorNativeAdapter } from '../platform/capacitor/capacitorNativeAdapter';
import type { LoganAiNativePlugin } from '../platform/native-ai/nativeContract';
import { CapacitorSqlCipherRepository } from '../storage/repositories/capacitorSqlCipherRepository';
import { applyRedactions, buildCloudSafeLog, detectSensitiveData, parseLogContent } from '../processing';

function makeRequest(
  mode: InferenceMode,
  explicitCloudConsent: boolean,
  signal?: AbortSignal
): AnalysisRequest {
  const sanitizedLog =
    '2026-11-18T12:00:00Z ERROR Connection refused calling [REDACTED_INTERNAL_URL_001]';
  const parsed = parseLogContent(sanitizedLog);
  return {
    sanitizedLog,
    mode,
    preprocessing: parsed.metadata,
    securitySummary: [{ category: SecretCategory.INTERNAL_URL, count: 1, redactedCount: 1 }],
    explicitCloudConsent,
    signal,
  };
}

test('CapacitorNativeAdapter enforces explicit cloud consent before invoking native bridge', async () => {
  let called = false;
  const mockPlugin: LoganAiNativePlugin = {
    getRuntimeStatus: async () => ({
      availability: RuntimeAvailabilityStatus.AVAILABLE,
      platform: 'android-capacitor',
      localEngine: 'AICORE_GEMINI_NANO',
      geminiNanoSupported: true,
      hybridAvailable: true,
      modelName: 'gemini-nano',
      modelVersion: 'AICore',
      downloadProgressPercent: 100,
      statusMessage: 'Ready',
      lastCheckedAt: new Date().toISOString(),
    }),
    downloadModel: async () => {
      throw new Error('not needed');
    },
    warmUp: async () => ({ warmedUp: true, latencyMs: 5, message: 'ok' }),
    analyze: async () => {
      called = true;
      throw new Error('should not reach native plugin');
    },
  };

  const adapter = new CapacitorNativeAdapter({ isNativeAndroid: true, plugin: mockPlugin });
  await assert.rejects(
    () => adapter.analyze(makeRequest(InferenceMode.HYBRID_ALLOWED, false)),
    (err: unknown) => err instanceof LoganAIError && err.code === 'CLOUD_CONSENT_REQUIRED'
  );
  assert.equal(called, false);
});

test('CapacitorNativeAdapter sends cloudSafeLog (re-masking locally inspected secrets) in HYBRID_ALLOWED mode', async () => {
  const raw = '2026-11-18T12:00:00Z ERROR Auth failed password=SuperSecretPassword99';
  const findings = detectSensitiveData(raw).map((f) => ({ ...f, isRedacted: false }));
  const localPreview = applyRedactions(raw, findings);
  const cloudSafe = buildCloudSafeLog(raw, findings);

  let receivedNativeLog = '';
  const mockPlugin: LoganAiNativePlugin = {
    getRuntimeStatus: async () => {
      throw new Error('unused');
    },
    downloadModel: async () => {
      throw new Error('unused');
    },
    warmUp: async () => ({ warmedUp: true, latencyMs: 5, message: 'ok' }),
    analyze: async (payload) => {
      receivedNativeLog = payload.sanitizedLog;
      return {
        diagnosis: {
          title: 'Auth failed',
          summary: 'Authentication failed.',
          severity: SeverityLevel.HIGH,
          category: ErrorCategory.AUTHENTICATION,
          probableCauses: [],
          evidence: [],
          recommendedSteps: [],
          missingContext: [],
          securityFindings: [],
          caveats: [],
          undeterminedRootCause: false,
        },
        inferenceSource: InferenceSource.IN_CLOUD,
        modeUsed: InferenceMode.HYBRID_ALLOWED,
        elapsedMs: 90,
        modelName: 'gemini-3-flash-preview',
        isSampleData: false,
        caveatNotice: null,
      };
    },
  };

  const adapter = new CapacitorNativeAdapter({ isNativeAndroid: true, plugin: mockPlugin });
  const parsed = parseLogContent(raw);
  await adapter.analyze({
    sanitizedLog: localPreview.sanitizedLog,
    cloudSafeLog: cloudSafe,
    mode: InferenceMode.HYBRID_ALLOWED,
    preprocessing: parsed.metadata,
    securitySummary: [],
    explicitCloudConsent: true,
  });

  assert.equal(receivedNativeLog.includes('SuperSecretPassword99'), false);
  assert.ok(receivedNativeLog.includes('[REDACTED_PASSWORD_001]'));
});

test('never conflates MediaPipe Gemma 3 fallback with AICore Gemini Nano in runtime status or badges', () => {
  const gemmaStatus = describeLocalRuntime({
    availability: RuntimeAvailabilityStatus.FALLBACK_MODEL_READY,
    platform: 'android-capacitor',
    localEngine: 'MEDIAPIPE_GEMMA',
    geminiNanoSupported: false,
    localMediaPipeReady: true,
    localMediaPipeBackend: 'GPU',
    localMediaPipeSizeMb: 529,
    hybridAvailable: false,
    modelName: 'gemma-3-1b-it-int4',
    modelVersion: 'MediaPipe GPU (529 MB)',
    downloadProgressPercent: 100,
    statusMessage: 'Running Gemma 3 1B',
    lastCheckedAt: new Date().toISOString(),
  });

  assert.ok(gemmaStatus.stateLabel.includes('Device not supported for Gemini Nano'));
  assert.ok(gemmaStatus.stateLabel.includes('Gemma 3 fallback ready'));

  assert.equal(
    formatInferenceSource(InferenceSource.ON_DEVICE, 'MEDIAPIPE_GEMMA', 'gemma-3-1b-it-int4'),
    'On-device · Gemma 3'
  );
  assert.equal(
    formatInferenceSource(InferenceSource.ON_DEVICE, 'AICORE_GEMINI_NANO', 'gemini-nano'),
    'On-device · Gemini Nano'
  );
});

test('CapacitorNativeAdapter attaches securitySummary and grounds evidence on successful native AI diagnosis', async () => {
  let receivedWindowedLog = '';
  const mockPlugin: LoganAiNativePlugin = {
    getRuntimeStatus: async () => {
      throw new Error('unused');
    },
    downloadModel: async () => {
      throw new Error('unused');
    },
    warmUp: async () => ({ warmedUp: true, latencyMs: 5, message: 'ok' }),
    analyze: async (payload) => {
      receivedWindowedLog = payload.windowedLog || '';
      return {
        diagnosis: {
          title: 'Connection refused',
          summary: 'Target endpoint refused connection.',
          severity: SeverityLevel.HIGH,
          category: ErrorCategory.NETWORK,
          probableCauses: [
            {
              title: 'Service offline',
              explanation: 'Listener down.',
              confidence: ConfidenceLevel.HIGH,
              isHypothesis: false,
            },
          ],
          evidence: [
            {
              startLine: 1,
              endLine: 1,
              explanation: 'Error log line',
              excerpt: '',
            },
          ],
          recommendedSteps: [
            {
              title: 'Check upstream listener',
              explanation: 'Verify service port.',
              priority: StepPriority.IMMEDIATE,
            },
          ],
          missingContext: [],
          securityFindings: [],
          caveats: [],
          undeterminedRootCause: false,
        },
        inferenceSource: InferenceSource.ON_DEVICE,
        localEngine: 'AICORE_GEMINI_NANO',
        modeUsed: InferenceMode.LOCAL_ONLY,
        elapsedMs: 42,
        modelName: 'gemini-nano',
        isSampleData: false,
        caveatNotice: null,
      };
    },
  };

  const adapter = new CapacitorNativeAdapter({ isNativeAndroid: true, plugin: mockPlugin });
  const req = makeRequest(InferenceMode.LOCAL_ONLY, false);
  const res = await adapter.analyze(req);

  assert.ok(receivedWindowedLog.startsWith('[L1] '));
  assert.equal(res.localEngine, 'AICORE_GEMINI_NANO');
  assert.equal(res.diagnosis.securityFindings.length, 1);
  assert.equal(res.diagnosis.securityFindings[0].category, SecretCategory.INTERNAL_URL);
  assert.equal(res.diagnosis.evidence[0].excerpt, req.sanitizedLog);
});

test('CapacitorNativeAdapter falls back cleanly to deterministic LOCAL_RULES when Gemini Nano reports MODEL_UNAVAILABLE', async () => {
  const mockPlugin: LoganAiNativePlugin = {
    getRuntimeStatus: async () => {
      throw new Error('unused');
    },
    downloadModel: async () => {
      throw new Error('unused');
    },
    warmUp: async () => ({ warmedUp: false, latencyMs: 1, message: 'unavailable' }),
    analyze: async () => {
      const nativeErr = Object.assign(new Error('Gemini Nano weights missing.'), {
        code: 'MODEL_UNAVAILABLE',
      });
      throw nativeErr;
    },
  };

  const adapter = new CapacitorNativeAdapter({ isNativeAndroid: true, plugin: mockPlugin });
  const result = await adapter.analyze(makeRequest(InferenceMode.LOCAL_ONLY, false));
  assert.equal(result.inferenceSource, InferenceSource.LOCAL_RULES);
  assert.equal(result.localEngine, 'DETERMINISTIC_RULES');
  assert.equal(result.modeUsed, InferenceMode.LOCAL_ONLY);
  assert.ok(result.caveatNotice?.includes('Deterministic local analysis'));
});

test('CapacitorNativeAdapter preserves native error codes in HYBRID_ALLOWED mode and invokes cancelAnalysis on abort', async () => {
  let cancelCalled = false;
  const mockPlugin: LoganAiNativePlugin = {
    getRuntimeStatus: async () => {
      throw new Error('unused');
    },
    downloadModel: async () => {
      throw new Error('unused');
    },
    warmUp: async () => ({ warmedUp: false, latencyMs: 1, message: 'unavailable' }),
    cancelAnalysis: async () => {
      cancelCalled = true;
    },
    analyze: async () => {
      const nativeErr = Object.assign(new Error('Device offline.'), {
        code: 'OFFLINE_STATE',
      });
      throw nativeErr;
    },
  };

  const adapter = new CapacitorNativeAdapter({ isNativeAndroid: true, plugin: mockPlugin });
  await assert.rejects(
    () => adapter.analyze(makeRequest(InferenceMode.HYBRID_ALLOWED, true)),
    (err: unknown) => err instanceof LoganAIError && err.code === 'OFFLINE_STATE'
  );

  const slowPlugin: LoganAiNativePlugin = {
    ...mockPlugin,
    analyze: () => new Promise(() => undefined),
  };
  const cancelAdapter = new CapacitorNativeAdapter({ isNativeAndroid: true, plugin: slowPlugin });
  const controller = new AbortController();
  const pending = cancelAdapter.analyze(
    makeRequest(InferenceMode.LOCAL_ONLY, false, controller.signal)
  );
  controller.abort();

  await assert.rejects(
    () => pending,
    (err: unknown) => err instanceof LoganAIError && err.code === 'ABORTED'
  );
  assert.equal(cancelCalled, true);
});

test('CapacitorSqlCipherRepository and analysisWorkflowService preserve redaction records and strip unstored raw logs', async () => {
  const savedItems = new Map<string, SavedAnalysis>();
  const mockPlugin: LoganAiNativePlugin = {
    getRuntimeStatus: async () => {
      throw new Error('unused');
    },
    downloadModel: async () => {
      throw new Error('unused');
    },
    warmUp: async () => ({ warmedUp: true, latencyMs: 1, message: 'ok' }),
    analyze: async () => {
      throw new Error('unused');
    },
    storageSaveAnalysis: async ({ analysis }) => {
      savedItems.set(analysis.id, analysis);
    },
    storageGetAnalysisById: async ({ id }) => {
      const found = savedItems.get(id);
      return {
        record: found
          ? {
              analysis: found,
              redactions: [
                {
                  id: 'r1',
                  analysisId: found.id,
                  category: SecretCategory.API_KEY,
                  placeholder: '[REDACTED_API_KEY_001]',
                  originalValue: '[NOT_STORED]',
                  lineNumber: 1,
                },
              ],
            }
          : null,
      };
    },
    storageListAnalyses: async () => ({ items: Array.from(savedItems.values()) }),
    storageGetSettings: async () => ({ settings: { retentionDays: 7 } }),
    storageGetStorageStats: async () => ({
      engine: 'SQLCipher (Android)',
      analysisCount: savedItems.size,
      redactionCount: 1,
      estimatedBytes: 4096,
      encryptedAtRest: true,
    }),
  };

  const repo = new CapacitorSqlCipherRepository(mockPlugin);
  const raw = 'ERROR api_key=synth_secret_key_123456';
  const findings = detectSensitiveData(raw);
  const redactionResult = applyRedactions(raw, findings);

  const bundle = buildSavedAnalysisBundle({
    existingId: 'an_test',
    createdAt: '2026-11-18T00:00:00Z',
    rawLog: raw,
    findings,
    redactionResult,
    activeResult: {
      diagnosis: {
        title: 'Sample native record',
        summary: 'Summary',
        severity: SeverityLevel.HIGH,
        category: ErrorCategory.NETWORK,
        probableCauses: [],
        evidence: [],
        recommendedSteps: [],
        missingContext: [],
        securityFindings: [],
        caveats: [],
        undeterminedRootCause: false,
      },
      inferenceSource: InferenceSource.ON_DEVICE,
      localEngine: 'AICORE_GEMINI_NANO',
      modeUsed: InferenceMode.LOCAL_ONLY,
      elapsedMs: 120,
      modelName: 'gemini-nano',
      isSampleData: false,
      caveatNotice: null,
    },
    userQuestion: '',
    saveOriginalLogsLocally: false,
  });

  assert.equal(bundle.saved.originalLog, undefined);
  assert.equal(bundle.redactionRecords[0].originalValue, '[NOT_STORED]');

  await repo.saveAnalysis(bundle.saved, bundle.redactionRecords);
  const loaded = await repo.getAnalysisById('an_test');
  const hydrated = hydrateSavedAnalysisRecord(bundle.saved, loaded);
  assert.equal(hydrated.resolved.title, 'Sample native record');
  assert.equal(hydrated.redactions.length, 1);
  assert.equal(hydrated.result.localEngine, 'AICORE_GEMINI_NANO');

  const settings = await repo.getSettings();
  assert.equal(settings.retentionDays, 7);
  assert.equal(settings.theme, DEFAULT_APP_SETTINGS.theme);

  const stats = await repo.getStorageStats();
  assert.equal(stats.engine, 'SQLCipher (Android)');
  assert.equal(stats.encryptedAtRest, true);
});

test('isAiConfigured recognizes Gemini Nano AVAILABLE, Gemma 3 FALLBACK_MODEL_READY, API key, or Firebase Hybrid', () => {
  assert.equal(isAiConfigured(DEFAULT_APP_SETTINGS, null), false);
  assert.equal(
    isAiConfigured(DEFAULT_APP_SETTINGS, {
      availability: RuntimeAvailabilityStatus.UNSUPPORTED_DEVICE,
      platform: 'android-capacitor',
      localEngine: 'DETERMINISTIC_RULES',
      geminiNanoSupported: false,
      hybridAvailable: false,
      modelName: null,
      modelVersion: null,
      downloadProgressPercent: null,
      statusMessage: 'Unsupported',
      lastCheckedAt: new Date().toISOString(),
    }),
    false
  );
  assert.equal(
    isAiConfigured(DEFAULT_APP_SETTINGS, {
      availability: RuntimeAvailabilityStatus.FALLBACK_MODEL_READY,
      platform: 'android-capacitor',
      localEngine: 'MEDIAPIPE_GEMMA',
      geminiNanoSupported: false,
      localMediaPipeReady: true,
      hybridAvailable: false,
      modelName: 'gemma-3-1b-it-int4',
      modelVersion: 'MediaPipe GPU',
      downloadProgressPercent: 100,
      statusMessage: 'Gemma 3 Ready',
      lastCheckedAt: new Date().toISOString(),
    }),
    true
  );
});

test('parseFirebaseConfigInput accepts both JSON and JS Firebase Console snippet formats', () => {
  const fromJson = parseFirebaseConfigInput(
    '{"apiKey":"AIzaSyTest","projectId":"logan-demo","appId":"1:123:web:abc"}'
  );
  assert.equal(fromJson?.projectId, 'logan-demo');

  const fromSnippet = parseFirebaseConfigInput(`
    const firebaseConfig = {
      apiKey: "AIzaSySnippet",
      authDomain: "logan-demo.firebaseapp.com",
      projectId: "logan-demo",
      appId: "1:123:web:abc"
    };
  `);
  assert.equal(fromSnippet?.apiKey, 'AIzaSySnippet');
  assert.equal(fromSnippet?.authDomain, 'logan-demo.firebaseapp.com');
});

test('LoganAIService enforces explicit cloud consent even when geminiApiKey is provided', async () => {
  const service = new LoganAIService();
  const req = makeRequest(InferenceMode.HYBRID_ALLOWED, false);
  req.geminiApiKey = 'AIza-test-key';
  await assert.rejects(
    () => service.analyze(req),
    (err: unknown) => err instanceof LoganAIError && err.code === 'CLOUD_CONSENT_REQUIRED'
  );
});
