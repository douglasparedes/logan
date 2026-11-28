import {
  InferenceMode,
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
    if (request.mode !== InferenceMode.LOCAL_ONLY) {
      if (!request.explicitCloudConsent) {
        throw new LoganAIError(
          'CLOUD_CONSENT_REQUIRED',
          'Explicit user permission is required before sending sanitized logs to Gemini.'
        );
      }

      // Prefer Firebase AI Logic (with App Check + Remote Config + Hybrid Gemini Nano) when configured,
      // unless the user explicitly supplied a standalone Gemini API key and Firebase Web is unconfigured.
      const preferDirectApiKey =
        Boolean(request.geminiApiKey?.trim()) &&
        !this.adapter.isNativeAndroid &&
        !isFirebaseWebConfigured();

      if (preferDirectApiKey && request.geminiApiKey?.trim()) {
        const remoteCfg = getActiveRemoteAiConfig();
        return analyzeWithGeminiApiKey(request, request.geminiApiKey, {
          modelName: remoteCfg.cloudModelName,
          temperature: remoteCfg.temperature,
          maxLogChars: remoteCfg.maxCloudLogChars,
          extraGuidance: remoteCfg.promptGuidance,
        });
      }

      try {
        return await this.adapter.analyze(request);
      } catch (err) {
        // On Android or Web, if Firebase project config isn't present yet but user saved a Gemini API key, fall back cleanly
        if (
          request.geminiApiKey?.trim() &&
          err instanceof LoganAIError &&
          (err.code === 'MODEL_UNAVAILABLE' || err.code === 'NATIVE_PLUGIN_UNAVAILABLE')
        ) {
          const remoteCfg = getActiveRemoteAiConfig();
          return analyzeWithGeminiApiKey(request, request.geminiApiKey, {
            modelName: remoteCfg.cloudModelName,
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
