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
import { LoganAIService } from '../ai/orchestration/loganAIService';
import { CapacitorNativeAdapter } from '../platform/capacitor/capacitorNativeAdapter';
import type { LoganAiNativePlugin } from '../platform/native-ai/nativeContract';
import { CapacitorSqlCipherRepository } from '../storage/repositories/capacitorSqlCipherRepository';
import { parseLogContent } from '../processing';

function makeRequest(mode: InferenceMode, explicitCloudConsent: boolean, signal?: AbortSignal): AnalysisRequest {
  const sanitizedLog = '2026-11-18T12:00:00Z ERROR Connection refused calling [REDACTED_INTERNAL_URL_001]';
  const parsed = parseLogContent(sanitizedLog);
  return {
    sanitizedLog,
    mode,
    preprocessing: parsed.metadata,
    securitySummary: [],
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
  assert.equal(result.modeUsed, InferenceMode.LOCAL_ONLY);
  assert.ok(result.caveatNotice?.includes('Deterministic local analysis'));
});

test('CapacitorNativeAdapter preserves native error codes in HYBRID_ALLOWED mode and honors abort signal', async () => {
  const mockPlugin: LoganAiNativePlugin = {
    getRuntimeStatus: async () => {
      throw new Error('unused');
    },
    downloadModel: async () => {
      throw new Error('unused');
    },
    warmUp: async () => ({ warmedUp: false, latencyMs: 1, message: 'unavailable' }),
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

  const controller = new AbortController();
  controller.abort();
  await assert.rejects(
    () => adapter.analyze(makeRequest(InferenceMode.LOCAL_ONLY, false, controller.signal)),
    (err: unknown) => err instanceof LoganAIError && err.code === 'ABORTED'
  );
});

test('CapacitorSqlCipherRepository delegates CRUD and merges default settings', async () => {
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
      return { record: found ? { analysis: found, redactions: [] } : null };
    },
    storageListAnalyses: async () => ({ items: Array.from(savedItems.values()) }),
    storageGetSettings: async () => ({ settings: { retentionDays: 7 } }),
    storageGetStorageStats: async () => ({
      engine: 'SQLCipher (Android)',
      analysisCount: savedItems.size,
      redactionCount: 0,
      estimatedBytes: 4096,
      encryptedAtRest: true,
    }),
  };

  const repo = new CapacitorSqlCipherRepository(mockPlugin);
  const analysis: SavedAnalysis = {
    id: 'an_test',
    title: 'Sample native record',
    sanitizedLog: 'ERROR [REDACTED_API_KEY_001]',
    diagnosis: {
      title: 'Sample native record',
      summary: 'Summary',
      severity: SeverityLevel.HIGH,
      category: ErrorCategory.NETWORK,
      probableCauses: [
        {
          title: 'Connection refused',
          explanation: 'Target refused TCP connection.',
          confidence: ConfidenceLevel.HIGH,
          isHypothesis: false,
        },
      ],
      evidence: [
        {
          startLine: 1,
          endLine: 1,
          explanation: 'Error log line',
          excerpt: 'ERROR [REDACTED_API_KEY_001]',
        },
      ],
      recommendedSteps: [
        {
          title: 'Verify upstream host',
          explanation: 'Check target listener.',
          priority: StepPriority.IMMEDIATE,
        },
      ],
      missingContext: [],
      securityFindings: [
        { category: SecretCategory.API_KEY, count: 1, redactedCount: 1 },
      ],
      caveats: [],
      undeterminedRootCause: false,
    },
    severity: SeverityLevel.HIGH,
    category: ErrorCategory.NETWORK,
    inferenceSource: InferenceSource.ON_DEVICE,
    modelName: 'gemini-nano',
    elapsedMs: 120,
    redactionCount: 1,
    createdAt: '2026-11-18T00:00:00Z',
    updatedAt: '2026-11-18T00:00:00Z',
  };

  await repo.saveAnalysis(analysis, []);
  const loaded = await repo.getAnalysisById('an_test');
  assert.equal(loaded?.analysis.title, 'Sample native record');

  const settings = await repo.getSettings();
  assert.equal(settings.retentionDays, 7);
  assert.equal(settings.theme, DEFAULT_APP_SETTINGS.theme);

  const stats = await repo.getStorageStats();
  assert.equal(stats.engine, 'SQLCipher (Android)');
  assert.equal(stats.encryptedAtRest, true);
});

test('isAiConfigured requires Gemini Nano AVAILABLE, Gemini API key, or permitted Firebase Hybrid', () => {
  assert.equal(isAiConfigured(DEFAULT_APP_SETTINGS, null), false);
  assert.equal(
    isAiConfigured(DEFAULT_APP_SETTINGS, {
      availability: RuntimeAvailabilityStatus.UNSUPPORTED_DEVICE,
      platform: 'android-capacitor',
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
    isAiConfigured(
      { ...DEFAULT_APP_SETTINGS, geminiApiKey: 'AIza-test-key' },
      null
    ),
    true
  );
  assert.equal(
    isAiConfigured(DEFAULT_APP_SETTINGS, {
      availability: RuntimeAvailabilityStatus.AVAILABLE,
      platform: 'android-capacitor',
      geminiNanoSupported: true,
      hybridAvailable: false,
      modelName: 'gemini-nano',
      modelVersion: 'AICore',
      downloadProgressPercent: 100,
      statusMessage: 'Ready',
      lastCheckedAt: new Date().toISOString(),
    }),
    true
  );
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
