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
  return {
    diagnosis,
    inferenceSource: InferenceSource.LOCAL_RULES,
    localEngine: 'DETERMINISTIC_RULES',
    modeUsed: InferenceMode.LOCAL_ONLY,
    elapsedMs: Math.max(1, Math.round(performance.now() - started)),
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

  private getPlugin(): LoganAiNativePlugin | null {
    if (this.overridePlugin !== undefined) {
      return this.overridePlugin;
    }
    if (!this.isNativeAndroid || !Capacitor.isPluginAvailable('LoganAi')) {
      return null;
    }
    return LoganAiPlugin;
  }

  async getRuntimeStatus(): Promise<RuntimeStatus> {
    const plugin = this.getPlugin();
    if (!plugin) {
      return {
        availability: RuntimeAvailabilityStatus.DETERMINISTIC_ONLY,
        platform: 'android-capacitor',
        localEngine: 'DETERMINISTIC_RULES',
        geminiNanoSupported: false,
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
      return await plugin.getRuntimeStatus();
    } catch (err) {
      throw mapNativeError(err, 'NATIVE_PLUGIN_UNAVAILABLE');
    }
  }

  async refreshRemoteConfig(): Promise<RemoteAiConfig> {
    const plugin = this.getPlugin();
    if (!plugin?.refreshRemoteConfig) {
      return { ...DEFAULT_REMOTE_AI_CONFIG };
    }
    try {
      return await plugin.refreshRemoteConfig();
    } catch {
      return { ...DEFAULT_REMOTE_AI_CONFIG };
    }
  }

  async downloadModel(onProgress?: (percent: number) => void): Promise<RuntimeStatus> {
    const plugin = this.getPlugin();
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
    const plugin = this.getPlugin();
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
    const plugin = this.getPlugin();
    if (plugin?.openAiCorePlayStore) {
      await plugin.openAiCorePlayStore();
    }
  }

  async openExternalUrl(url: string): Promise<void> {
    const plugin = this.getPlugin();
    if (plugin?.openExternalUrl) {
      await plugin.openExternalUrl({ url });
      return;
    }
    if (typeof window !== 'undefined') {
      window.open(url, '_blank', 'noopener,noreferrer');
    }
  }

  async setSystemBarsTheme(dark: boolean): Promise<void> {
    const plugin = this.getPlugin();
    if (plugin?.setSystemBarsTheme) {
      try {
        await plugin.setSystemBarsTheme({ dark });
      } catch {
        // Ignore non-critical UI bar styling errors
      }
    }
  }

  async downloadLocalModel(
    onProgress?: (progress: LocalModelDownloadProgress) => void,
    hfToken?: string
  ): Promise<RuntimeStatus> {
    const plugin = this.getPlugin();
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
    const plugin = this.getPlugin();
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
    const plugin = this.getPlugin();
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

    const plugin = this.getPlugin();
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

      return {
        ...nativeResult,
        localEngine: resolvedLocalEngine,
        diagnosis: grounded,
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
