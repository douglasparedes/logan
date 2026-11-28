import type {
  AIAnalysisResponse,
  CloudInvestigationRequest,
  CloudInvestigationResponse,
  LocalAnalysisRequest,
  ModelPreparationResult,
} from '../../core/domain/investigationTypes';
import {
  DEFAULT_REMOTE_AI_CONFIG,
  InferenceMode,
  InferenceSource,
  RuntimeAvailabilityStatus,
  type AnalysisRequest,
  type AnalysisResult,
  type RemoteAiConfig,
  type RuntimeStatus,
} from '../../core/domain/types';
import { LoganAIError, type LoganAI } from '../../core/interfaces/ai';
import {
  getActiveRemoteAiConfig,
  isFirebaseWebConfigured,
  refreshFirebaseRemoteConfig,
} from '../../firebase/firebaseClient';
import { BrowserPlatformAdapter } from '../../platform/browser/browserPlatformAdapter';
import { CapacitorNativeAdapter } from '../../platform/capacitor/capacitorNativeAdapter';
import type {
  LocalModelDownloadProgress,
  PlatformAdapter,
} from '../../platform/native-ai/nativeContract';
import { analyzeWithGeminiApiKey } from '../gemini/geminiApiClient';
import {
  createAndroidNativeCloudSession,
  createFirebaseWebCloudSession,
  createGeminiApiCloudSession,
  runCloudInvestigationLoop,
} from '../investigator/cloudInvestigator';
import { executeLocalInvestigation } from '../investigator/localInvestigator';
import { investigationToStructuredDiagnosis } from '../schemas/investigationSchema';

export class LoganAIService implements LoganAI {
  private readonly adapter: PlatformAdapter;

  constructor(adapter?: PlatformAdapter) {
    if (adapter) {
      this.adapter = adapter;
    } else {
      const nativeAdapter = new CapacitorNativeAdapter();
      this.adapter = nativeAdapter.isNativeAndroid ? nativeAdapter : new BrowserPlatformAdapter();
    }
  }

  getRuntimeStatus(): Promise<RuntimeStatus> {
    return this.adapter.getRuntimeStatus();
  }

  downloadModel(onProgress?: (percent: number) => void): Promise<RuntimeStatus> {
    return this.adapter.downloadModel(onProgress);
  }

  warmUp(): Promise<{ warmedUp: boolean; latencyMs: number; message: string }> {
    return this.adapter.warmUp();
  }

  async prepareOnDeviceModel(
    onProgress?: (percent: number) => void
  ): Promise<ModelPreparationResult> {
    const started = performance.now();
    let status = await this.adapter.getRuntimeStatus();

    if (status.availability === RuntimeAvailabilityStatus.DOWNLOAD_REQUIRED) {
      status = await this.adapter.downloadModel(onProgress);
    }

    const canWarmUp =
      status.availability === RuntimeAvailabilityStatus.AVAILABLE ||
      status.availability === RuntimeAvailabilityStatus.FALLBACK_MODEL_READY ||
      Boolean(status.localMediaPipeReady);

    if (canWarmUp) {
      const warm = await this.adapter.warmUp();
      const updated = await this.adapter.getRuntimeStatus();
      return {
        ready: true,
        warmedUp: warm.warmedUp,
        latencyMs: Math.max(1, Math.round(performance.now() - started)),
        status: updated,
        message: warm.message,
      };
    }

    return {
      ready: false,
      warmedUp: false,
      latencyMs: Math.max(1, Math.round(performance.now() - started)),
      status,
      message: status.statusMessage,
    };
  }

  async analyzeLocally(request: LocalAnalysisRequest): Promise<AIAnalysisResponse> {
    return executeLocalInvestigation(request, this.adapter);
  }

  async investigateInCloud(
    request: CloudInvestigationRequest
  ): Promise<CloudInvestigationResponse> {
    if (!request.explicitCloudConsent) {
      throw new LoganAIError(
        'CLOUD_CONSENT_REQUIRED',
        'Explicit user confirmation is required before sending sanitized evidence to the cloud investigator.'
      );
    }

    const remoteCfg = getActiveRemoteAiConfig();
    if (!remoteCfg.hybridModeEnabled) {
      throw new LoganAIError(
        'MODEL_UNAVAILABLE',
        'Cloud investigation is currently disabled via Firebase Remote Config.'
      );
    }

    const modelId =
      request.preferredModelId?.trim() ||
      remoteCfg.cloudModelName ||
      DEFAULT_REMOTE_AI_CONFIG.cloudModelName;

    // 1. Prefer native Android Firebase AI Logic (`ONLY_IN_CLOUD` + Play Integrity App Check) when running on Android
    if (this.adapter instanceof CapacitorNativeAdapter && this.adapter.isNativeAndroid) {
      const nativePlugin = this.adapter.getNativePlugin();
      const status = await this.adapter.getRuntimeStatus().catch(() => null);
      if (nativePlugin?.cloudStartSession && status?.hybridAvailable) {
        try {
          return await runCloudInvestigationLoop(request, () =>
            createAndroidNativeCloudSession(nativePlugin, modelId)
          );
        } catch (err) {
          if (
            request.geminiApiKey?.trim() &&
            err instanceof LoganAIError &&
            (err.code === 'APP_CHECK_REJECTED' ||
              err.code === 'MODEL_UNAVAILABLE' ||
              err.code === 'NATIVE_PLUGIN_UNAVAILABLE')
          ) {
            return runCloudInvestigationLoop(request, () =>
              createGeminiApiCloudSession(request.geminiApiKey!, modelId)
            );
          }
          throw err;
        }
      }
    }

    // 2. Use Web Firebase AI Logic (`ONLY_IN_CLOUD` + limited-use App Check tokens) when configured
    if (isFirebaseWebConfigured()) {
      try {
        return await runCloudInvestigationLoop(request, () =>
          createFirebaseWebCloudSession(modelId)
        );
      } catch (err) {
        if (
          request.geminiApiKey?.trim() &&
          err instanceof LoganAIError &&
          (err.code === 'APP_CHECK_REJECTED' || err.code === 'MODEL_UNAVAILABLE')
        ) {
          return runCloudInvestigationLoop(request, () =>
            createGeminiApiCloudSession(request.geminiApiKey!, modelId)
          );
        }
        throw err;
      }
    }

    // 3. Clean fallback to standalone Gemini API key if user configured one without Firebase
    if (request.geminiApiKey?.trim()) {
      return runCloudInvestigationLoop(request, () =>
        createGeminiApiCloudSession(request.geminiApiKey!, modelId)
      );
    }

    throw new LoganAIError(
      'MODEL_UNAVAILABLE',
      'Configure Firebase AI Logic (with App Check) or a Gemini API key in AI Options to run Deep Cloud Investigation.'
    );
  }

  async refreshRemoteConfig(): Promise<RemoteAiConfig> {
    if (this.adapter instanceof CapacitorNativeAdapter) {
      return this.adapter.refreshRemoteConfig();
    }
    return refreshFirebaseRemoteConfig();
  }

  openAiCorePlayStore(): Promise<void> {
    if (this.adapter instanceof CapacitorNativeAdapter) {
      return this.adapter.openAiCorePlayStore();
    }
    return Promise.resolve();
  }

  openExternalUrl(url: string): Promise<void> {
    if (this.adapter instanceof CapacitorNativeAdapter) {
      return this.adapter.openExternalUrl(url);
    }
    if (typeof window !== 'undefined') {
      window.open(url, '_blank', 'noopener,noreferrer');
    }
    return Promise.resolve();
  }

  setSystemBarsTheme(dark: boolean): Promise<void> {
    if (this.adapter instanceof CapacitorNativeAdapter) {
      return this.adapter.setSystemBarsTheme(dark);
    }
    return Promise.resolve();
  }

  writeTempShareFile(
    filename: string,
    content: string
  ): Promise<{ uri: string; filename: string } | null> {
    if (this.adapter instanceof CapacitorNativeAdapter) {
      return this.adapter.writeTempShareFile(filename, content);
    }
    return Promise.resolve(null);
  }

  downloadLocalModel(
    onProgress?: (progress: LocalModelDownloadProgress) => void,
    hfToken?: string
  ): Promise<RuntimeStatus> {
    if (this.adapter instanceof CapacitorNativeAdapter) {
      return this.adapter.downloadLocalModel(onProgress, hfToken);
    }
    return Promise.reject(
      new LoganAIError(
        'NATIVE_PLUGIN_UNAVAILABLE',
        'Offline Gemma 3 MediaPipe model download is only available on Android.'
      )
    );
  }

  importLocalModel(): Promise<RuntimeStatus> {
    if (this.adapter instanceof CapacitorNativeAdapter) {
      return this.adapter.importLocalModel();
    }
    return Promise.reject(
      new LoganAIError(
        'NATIVE_PLUGIN_UNAVAILABLE',
        'Importing a local .task model is only available on Android.'
      )
    );
  }

  deleteLocalModel(): Promise<RuntimeStatus> {
    if (this.adapter instanceof CapacitorNativeAdapter) {
      return this.adapter.deleteLocalModel();
    }
    return Promise.reject(
      new LoganAIError(
        'NATIVE_PLUGIN_UNAVAILABLE',
        'Deleting the offline model is only available on Android.'
      )
    );
  }

  async analyze(request: AnalysisRequest): Promise<AnalysisResult> {
    if (request.mode === InferenceMode.CLOUD_ONLY) {
      if (!request.explicitCloudConsent) {
        throw new LoganAIError(
          'CLOUD_CONSENT_REQUIRED',
          'Explicit user permission is required before sending sanitized evidence for cloud investigation.'
        );
      }

      const cloudResponse = await this.investigateInCloud({
        sourceId: request.sourceId,
        sourceName: request.sourceName,
        sanitizedLog: request.sanitizedLog,
        cloudSafeLog: request.cloudSafeLog || request.sanitizedLog,
        userQuestion: request.userQuestion,
        preprocessing: request.preprocessing,
        securitySummary: request.securitySummary,
        secretFindings: request.secretFindings,
        customPatterns: request.customPatterns,
        explicitCloudConsent: request.explicitCloudConsent,
        preferredModelId: request.preferredModelId,
        geminiApiKey: request.geminiApiKey,
        maxSteps: request.maxInvestigationSteps,
        onProgressStep: request.onTraceStep,
        signal: request.signal,
      });

      const diagnosis = investigationToStructuredDiagnosis(
        cloudResponse.result,
        request.preprocessing.primaryCategory,
        request.securitySummary
      );

      return {
        diagnosis,
        investigation: cloudResponse.result,
        sourceName: request.sourceName,
        inferenceSource:
          cloudResponse.inferenceSource === 'on_device'
            ? InferenceSource.ON_DEVICE
            : InferenceSource.IN_CLOUD,
        modeUsed: InferenceMode.CLOUD_ONLY,
        elapsedMs: cloudResponse.elapsedMs,
        modelName: cloudResponse.modelId || null,
        isSampleData: false,
        caveatNotice:
          cloudResponse.result.caveats[0] ||
          `Investigated via ${cloudResponse.provider} (${cloudResponse.modelId || 'cloud'}) using controlled read-only evidence tools.`,
      };
    }

    if (request.mode !== InferenceMode.LOCAL_ONLY) {
      if (!request.explicitCloudConsent) {
        throw new LoganAIError(
          'CLOUD_CONSENT_REQUIRED',
          'Explicit user permission is required before sending sanitized logs to Gemini.'
        );
      }

      const preferDirectApiKey =
        Boolean(request.geminiApiKey?.trim()) &&
        !this.adapter.isNativeAndroid &&
        !isFirebaseWebConfigured();

      if (preferDirectApiKey && request.geminiApiKey?.trim()) {
        const remoteCfg = getActiveRemoteAiConfig();
        return analyzeWithGeminiApiKey(request, request.geminiApiKey, {
          modelName: request.preferredModelId?.trim() || remoteCfg.cloudModelName,
          temperature: remoteCfg.temperature,
          maxLogChars: remoteCfg.maxCloudLogChars,
          extraGuidance: remoteCfg.promptGuidance,
        });
      }

      try {
        return await this.adapter.analyze(request);
      } catch (err) {
        if (
          request.geminiApiKey?.trim() &&
          err instanceof LoganAIError &&
          (err.code === 'MODEL_UNAVAILABLE' || err.code === 'NATIVE_PLUGIN_UNAVAILABLE')
        ) {
          const remoteCfg = getActiveRemoteAiConfig();
          return analyzeWithGeminiApiKey(request, request.geminiApiKey, {
            modelName: request.preferredModelId?.trim() || remoteCfg.cloudModelName,
            temperature: remoteCfg.temperature,
            maxLogChars: remoteCfg.maxCloudLogChars,
            extraGuidance: remoteCfg.promptGuidance,
          });
        }
        throw err;
      }
    }

    return this.adapter.analyze(request);
  }
}

export const loganAI = new LoganAIService();
