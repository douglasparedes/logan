import {
  InferenceMode,
  type AnalysisRequest,
  type AnalysisResult,
  type RuntimeStatus,
} from '../../core/domain/types';
import { LoganAIError, type LoganAI } from '../../core/interfaces/ai';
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

  openAiCorePlayStore(): Promise<void> {
    if (this.adapter instanceof CapacitorNativeAdapter) {
      return this.adapter.openAiCorePlayStore();
    }
    return Promise.resolve();
  }

  downloadLocalModel(
    onProgress?: (progress: LocalModelDownloadProgress) => void,
    url?: string
  ): Promise<RuntimeStatus> {
    if (this.adapter instanceof CapacitorNativeAdapter) {
      return this.adapter.downloadLocalModel(onProgress, url);
    }
    return Promise.reject(
      new LoganAIError(
        'NATIVE_PLUGIN_UNAVAILABLE',
        'Offline MediaPipe model download is only available on Android.'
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
    if (request.mode !== InferenceMode.LOCAL_ONLY && request.geminiApiKey?.trim()) {
      if (!request.explicitCloudConsent) {
        throw new LoganAIError(
          'CLOUD_CONSENT_REQUIRED',
          'Explicit user permission is required before sending sanitized logs to Gemini.'
        );
      }
      return analyzeWithGeminiApiKey(request, request.geminiApiKey);
    }
    return this.adapter.analyze(request);
  }
}

export const loganAI = new LoganAIService();
