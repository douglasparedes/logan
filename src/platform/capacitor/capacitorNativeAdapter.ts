import { Capacitor, registerPlugin } from '@capacitor/core';
import {
  DEFAULT_REMOTE_AI_CONFIG,
  InferenceMode,
  InferenceSource,
  RuntimeAvailabilityStatus,
  type AnalysisRequest,
  type AnalysisResult,
  type LocalAiEngine,
  type RemoteAiConfig,
  type RuntimeStatus,
} from '../../core/domain/types';
import { LoganAIError, type AIErrorCode } from '../../core/interfaces/ai';
import { structuredDiagnosisToInvestigation } from '../../ai/schemas/investigationSchema';
import {
  buildNumberedLogWindow,
  groundDiagnosisEvidence,
  parseLogContent,
  runDeterministicDiagnosis,
} from '../../processing';
import type {
  LocalModelDownloadProgress,
  LoganAiNativePlugin,
  PlatformAdapter,
} from '../native-ai/nativeContract';

export const LoganAiPlugin = registerPlugin<LoganAiNativePlugin>('LoganAi');

const KNOWN_ERROR_CODES = new Set<AIErrorCode>([
  'MODEL_UNAVAILABLE',
  'MODEL_DOWNLOADING',
  'MODEL_BUSY',
  'QUOTA_EXCEEDED',
  'REQUEST_TIMEOUT',
  'OFFLINE_STATE',
  'INVALID_RESPONSE',
  'NATIVE_PLUGIN_UNAVAILABLE',
  'CLOUD_CONSENT_REQUIRED',
  'APP_CHECK_REJECTED',
  'ABORTED',
]);

function mapNativeError(err: unknown, fallbackCode: AIErrorCode = 'INVALID_RESPONSE'): LoganAIError {
  if (err instanceof LoganAIError) return err;
  const candidate = err as { code?: unknown; message?: unknown } | null;
  const rawCode = typeof candidate?.code === 'string' ? candidate.code : '';
  const code = KNOWN_ERROR_CODES.has(rawCode as AIErrorCode)
    ? (rawCode as AIErrorCode)
    : fallbackCode;
  const message =
    typeof candidate?.message === 'string' && candidate.message.trim().length > 0
      ? candidate.message
      : 'Native inference failed.';
  return new LoganAIError(code, message);
}

function runDeterministicFallback(
  request: AnalysisRequest,
  caveatNotice: string
): AnalysisResult {
  const started = performance.now();
  const parsed = parseLogContent(request.sanitizedLog);
  const diagnosis = runDeterministicDiagnosis(
    request.sanitizedLog,
    parsed.lines,
    request.preprocessing,
    request.securitySummary,
    request.userQuestion
  );
  const elapsedMs = Math.max(1, Math.round(performance.now() - started));
  const investigation = structuredDiagnosisToInvestigation({
    diagnosis,
    sanitizedLog: request.sanitizedLog,
    sourceId: request.sourceId,
    sourceName: request.sourceName,
    inferenceSource: InferenceSource.LOCAL_RULES,
    localEngine: 'DETERMINISTIC_RULES',
    modeUsed: InferenceMode.LOCAL_ONLY,
    modelName: 'logan-deterministic-rules-v1',
    elapsedMs,
    caveatNotice,
    secretFindings: request.secretFindings,
    customPatterns: request.customPatterns,
  });

  return {
    diagnosis,
    investigation,
    sourceName: request.sourceName,
    inferenceSource: InferenceSource.LOCAL_RULES,
    localEngine: 'DETERMINISTIC_RULES',
    modeUsed: InferenceMode.LOCAL_ONLY,
    elapsedMs,
    modelName: 'logan-deterministic-rules-v1',
    isSampleData: false,
    caveatNotice,
  };
}

export interface CapacitorNativeAdapterOptions {
  isNativeAndroid?: boolean;
  plugin?: LoganAiNativePlugin | null;
}

export class CapacitorNativeAdapter implements PlatformAdapter {
  public readonly isNativeAndroid: boolean;
  private readonly overridePlugin?: LoganAiNativePlugin | null;

  constructor(options?: CapacitorNativeAdapterOptions) {
    this.isNativeAndroid =
      options?.isNativeAndroid ??
      (Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android');
    this.overridePlugin = options?.plugin;
  }

  public getNativePlugin(): LoganAiNativePlugin | null {
    if (this.overridePlugin !== undefined) {
      return this.overridePlugin;
    }
    if (!this.isNativeAndroid || !Capacitor.isPluginAvailable('LoganAi')) {
      return null;
    }
    return LoganAiPlugin;
  }

  async getRuntimeStatus(): Promise<RuntimeStatus> {
    const plugin = this.getNativePlugin();
    if (!plugin) {
      return {
        availability: RuntimeAvailabilityStatus.DETERMINISTIC_ONLY,
        platform: 'android-capacitor',
        provider: 'logan-deterministic',
        localEngine: 'DETERMINISTIC_RULES',
        geminiNanoSupported: false,
        modelReady: false,
        warmedUp: false,
        inferenceAvailable: false,
        hybridAvailable: false,
        modelName: null,
        modelVersion: null,
        downloadProgressPercent: null,
        statusMessage:
          'Native LoganAi Capacitor plugin is not registered. Falling back to deterministic local rules.',
        lastCheckedAt: new Date().toISOString(),
      };
    }

    try {
      const status = await plugin.getRuntimeStatus();
      const modelReady =
        status.modelReady ??
        (status.availability === RuntimeAvailabilityStatus.AVAILABLE ||
          status.availability === RuntimeAvailabilityStatus.FALLBACK_MODEL_READY ||
          Boolean(status.localMediaPipeReady));
      return {
        ...status,
        modelReady,
        inferenceAvailable: status.inferenceAvailable ?? (modelReady || status.hybridAvailable),
      };
    } catch (err) {
      throw mapNativeError(err, 'NATIVE_PLUGIN_UNAVAILABLE');
    }
  }

  async refreshRemoteConfig(): Promise<RemoteAiConfig> {
    const plugin = this.getNativePlugin();
    if (!plugin?.refreshRemoteConfig) {
      return { ...DEFAULT_REMOTE_AI_CONFIG };
    }
    try {
      return await plugin.refreshRemoteConfig();
    } catch {
      return { ...DEFAULT_REMOTE_AI_CONFIG };
    }
  }

  async getNativeFirebaseConfig(): Promise<{
    apiKey: string;
    projectId: string;
    appId: string;
    authDomain?: string;
    storageBucket?: string;
    messagingSenderId?: string;
  } | null> {
    const plugin = this.getNativePlugin();
    if (!plugin?.getFirebaseConfig) {
      return null;
    }
    try {
      const res = await plugin.getFirebaseConfig();
      return res.config ?? null;
    } catch {
      return null;
    }
  }

  async getNativeAuthUser(): Promise<{
    uid: string;
    isAnonymous: boolean;
    email: string | null;
    displayName: string | null;
  } | null> {
    const plugin = this.getNativePlugin();
    if (!plugin?.authGetCurrentUser) {
      return null;
    }
    try {
      const res = await plugin.authGetCurrentUser();
      if (!res.user) return null;
      return {
        uid: res.user.uid,
        isAnonymous: Boolean(res.user.isAnonymous),
        email: res.user.email ?? null,
        displayName: res.user.displayName ?? null,
      };
    } catch {
      return null;
    }
  }

  async signInNativeAuth(
    email: string,
    password: string
  ): Promise<{
    uid: string;
    isAnonymous: boolean;
    email: string | null;
    displayName: string | null;
  } | null> {
    const plugin = this.getNativePlugin();
    if (!plugin?.authSignInEmailPassword) {
      return null;
    }
    const res = await plugin.authSignInEmailPassword({ email, password });
    return {
      uid: res.user.uid,
      isAnonymous: Boolean(res.user.isAnonymous),
      email: res.user.email ?? null,
      displayName: res.user.displayName ?? null,
    };
  }

  async signOutNativeAuth(): Promise<void> {
    const plugin = this.getNativePlugin();
    if (!plugin?.authSignOut) return;
    try {
      await plugin.authSignOut();
    } catch {
      // Ignore native sign-out cleanup errors
    }
  }

  async consumeSharedLogIntent(): Promise<{ content: string; sourceName: string } | null> {
    const plugin = this.getNativePlugin();
    if (!plugin?.consumeSharedIntent) {
      return null;
    }
    try {
      const res = await plugin.consumeSharedIntent();
      return res.shared ?? null;
    } catch {
      return null;
    }
  }

  async downloadModel(onProgress?: (percent: number) => void): Promise<RuntimeStatus> {
    const plugin = this.getNativePlugin();
    if (!plugin) {
      throw new LoganAIError(
        'NATIVE_PLUGIN_UNAVAILABLE',
        'Cannot download Gemini Nano model: native LoganAi Capacitor plugin is unavailable.'
      );
    }

    let handle: { remove: () => Promise<void> } | undefined;
    if (plugin.addListener && onProgress) {
      handle = await plugin.addListener('modelDownloadProgress', (ev) => {
        onProgress(ev.percent);
      });
    }

    try {
      return await plugin.downloadModel();
    } catch (err) {
      throw mapNativeError(err, 'MODEL_UNAVAILABLE');
    } finally {
      if (handle) {
        await handle.remove();
      }
    }
  }

  async warmUp(): Promise<{ warmedUp: boolean; latencyMs: number; message: string }> {
    const plugin = this.getNativePlugin();
    if (!plugin) {
      throw new LoganAIError(
        'NATIVE_PLUGIN_UNAVAILABLE',
        'Cannot warm up local AI runtime: native LoganAi Capacitor plugin is unavailable.'
      );
    }
    try {
      return await plugin.warmUp();
    } catch (err) {
      throw mapNativeError(err, 'MODEL_UNAVAILABLE');
    }
  }

  async openAiCorePlayStore(): Promise<void> {
    const plugin = this.getNativePlugin();
    if (plugin?.openAiCorePlayStore) {
      await plugin.openAiCorePlayStore();
    }
  }

  async openExternalUrl(url: string): Promise<void> {
    const plugin = this.getNativePlugin();
    if (plugin?.openExternalUrl) {
      await plugin.openExternalUrl({ url });
      return;
    }
    if (typeof window !== 'undefined') {
      window.open(url, '_blank', 'noopener,noreferrer');
    }
  }

  async setSystemBarsTheme(dark: boolean): Promise<void> {
    const plugin = this.getNativePlugin();
    if (plugin?.setSystemBarsTheme) {
      try {
        await plugin.setSystemBarsTheme({ dark });
      } catch {
        // Ignore non-critical UI bar styling errors
      }
    }
  }

  async writeTempShareFile(
    filename: string,
    content: string
  ): Promise<{ uri: string; filename: string } | null> {
    const plugin = this.getNativePlugin();
    if (!plugin?.writeTempShareFile) {
      return null;
    }
    return plugin.writeTempShareFile({ filename, content });
  }

  async downloadLocalModel(
    onProgress?: (progress: LocalModelDownloadProgress) => void,
    hfToken?: string
  ): Promise<RuntimeStatus> {
    const plugin = this.getNativePlugin();
    if (!plugin?.downloadLocalModel) {
      throw new LoganAIError(
        'NATIVE_PLUGIN_UNAVAILABLE',
        'Offline Gemma 3 MediaPipe model download requires the native Android build.'
      );
    }

    let handle: { remove: () => Promise<void> } | undefined;
    if (plugin.addListener && onProgress) {
      handle = await plugin.addListener('localModelDownloadProgress', (ev) => {
        onProgress(ev);
      });
    }

    try {
      const trimmedToken = hfToken?.trim();
      return await plugin.downloadLocalModel(
        trimmedToken ? { hfToken: trimmedToken } : undefined
      );
    } catch (err) {
      throw mapNativeError(err, 'MODEL_UNAVAILABLE');
    } finally {
      if (handle) {
        await handle.remove();
      }
    }
  }

  async importLocalModel(): Promise<RuntimeStatus> {
    const plugin = this.getNativePlugin();
    if (!plugin?.importLocalModel) {
      throw new LoganAIError(
        'NATIVE_PLUGIN_UNAVAILABLE',
        'Importing a local .task / .litertlm model requires the native Android build.'
      );
    }
    try {
      return await plugin.importLocalModel();
    } catch (err) {
      throw mapNativeError(err, 'MODEL_UNAVAILABLE');
    }
  }

  async deleteLocalModel(): Promise<RuntimeStatus> {
    const plugin = this.getNativePlugin();
    if (!plugin?.deleteLocalModel) {
      throw new LoganAIError(
        'NATIVE_PLUGIN_UNAVAILABLE',
        'Removing the offline Gemma 3 model requires the native Android build.'
      );
    }
    try {
      return await plugin.deleteLocalModel();
    } catch (err) {
      throw mapNativeError(err, 'MODEL_UNAVAILABLE');
    }
  }

  async analyze(request: AnalysisRequest): Promise<AnalysisResult> {
    if (request.signal?.aborted) {
      throw new LoganAIError('ABORTED', 'Analysis was cancelled by the user.');
    }

    if (request.mode !== InferenceMode.LOCAL_ONLY && !request.explicitCloudConsent) {
      throw new LoganAIError(
        'CLOUD_CONSENT_REQUIRED',
        'Explicit user permission is required before running hybrid or cloud analysis.'
      );
    }

    const plugin = this.getNativePlugin();
    if (!plugin) {
      if (request.mode === InferenceMode.LOCAL_ONLY) {
        return runDeterministicFallback(
          request,
          'Native Gemini Nano plugin not connected; deterministic local analysis was used.'
        );
      }

      throw new LoganAIError(
        'NATIVE_PLUGIN_UNAVAILABLE',
        'Firebase AI Logic hybrid inference requires the native Android Capacitor plugin.'
      );
    }

    const effectiveLog =
      request.mode === InferenceMode.LOCAL_ONLY
        ? request.sanitizedLog
        : request.cloudSafeLog || request.sanitizedLog;

    const maxBudget =
      request.mode === InferenceMode.LOCAL_ONLY
        ? DEFAULT_REMOTE_AI_CONFIG.maxOnDeviceLogChars
        : DEFAULT_REMOTE_AI_CONFIG.maxCloudLogChars;
    const windowed = buildNumberedLogWindow(
      effectiveLog,
      request.preprocessing,
      maxBudget
    );

    const nativePromise = plugin.analyze({
      sanitizedLog: effectiveLog,
      windowedLog: windowed.windowedLog,
      wasTruncated: windowed.wasTruncated,
      includedLineCount: windowed.includedLineCount,
      mode: request.mode,
      userQuestion: request.userQuestion,
      ...(request.preferredModelId ? { preferredModelId: request.preferredModelId } : {}),
      preprocessingSummary: {
        lineCount: request.preprocessing.lineCount,
        errorLineCount: request.preprocessing.errorLineCount,
        primaryCategory: request.preprocessing.primaryCategory,
        exceptions: request.preprocessing.exceptions,
      },
      explicitCloudConsent: request.explicitCloudConsent,
    });

    const raceWithAbort = (): Promise<AnalysisResult> => {
      if (!request.signal) return nativePromise;
      return new Promise<AnalysisResult>((resolve, reject) => {
        const onAbort = () => {
          void plugin.cancelAnalysis?.().catch(() => undefined);
          reject(new LoganAIError('ABORTED', 'Analysis was cancelled by the user.'));
        };
        if (request.signal?.aborted) {
          onAbort();
          return;
        }
        request.signal?.addEventListener('abort', onAbort, { once: true });
        nativePromise.then(
          (res) => {
            request.signal?.removeEventListener('abort', onAbort);
            resolve(res);
          },
          (err) => {
            request.signal?.removeEventListener('abort', onAbort);
            reject(err);
          }
        );
      });
    };

    try {
      const nativeResult = await raceWithAbort();
      const grounded = groundDiagnosisEvidence(nativeResult.diagnosis, effectiveLog);
      grounded.securityFindings = request.securitySummary;

      let resolvedLocalEngine: LocalAiEngine | undefined = nativeResult.localEngine;
      if (!resolvedLocalEngine && nativeResult.inferenceSource === InferenceSource.ON_DEVICE) {
        resolvedLocalEngine = nativeResult.modelName?.toLowerCase().includes('gemma')
          ? 'MEDIAPIPE_GEMMA'
          : 'AICORE_GEMINI_NANO';
      }

      const omittedNote = windowed.wasTruncated
        ? `Prioritized ${windowed.includedLineCount} of ${windowed.totalLineCount} lines to fit model context budget.`
        : undefined;

      const investigation = structuredDiagnosisToInvestigation({
        diagnosis: grounded,
        sanitizedLog: effectiveLog,
        sourceId: request.sourceId,
        sourceName: request.sourceName,
        inferenceSource: nativeResult.inferenceSource,
        localEngine: resolvedLocalEngine,
        modeUsed: nativeResult.modeUsed,
        modelName: nativeResult.modelName,
        elapsedMs: nativeResult.elapsedMs,
        caveatNotice: nativeResult.caveatNotice,
        omittedMaterialNote: omittedNote,
        secretFindings: request.secretFindings,
        customPatterns: request.customPatterns,
      });

      return {
        ...nativeResult,
        sourceName: request.sourceName,
        localEngine: resolvedLocalEngine,
        diagnosis: grounded,
        investigation,
      };
    } catch (err) {
      const mapped = mapNativeError(err);
      if (mapped.code === 'ABORTED') {
        throw mapped;
      }

      if (
        request.mode === InferenceMode.LOCAL_ONLY &&
        (mapped.code === 'MODEL_UNAVAILABLE' ||
          mapped.code === 'MODEL_DOWNLOADING' ||
          mapped.code === 'MODEL_BUSY' ||
          mapped.code === 'NATIVE_PLUGIN_UNAVAILABLE')
      ) {
        return runDeterministicFallback(
          request,
          `${mapped.message} Deterministic local analysis was used.`
        );
      }

      throw mapped;
    }
  }
}
