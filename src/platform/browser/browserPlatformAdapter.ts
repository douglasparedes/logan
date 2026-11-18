import {
  InferenceMode,
  InferenceSource,
  RuntimeAvailabilityStatus,
  type AnalysisRequest,
  type AnalysisResult,
  type RuntimeStatus,
} from '../../core/domain/types';
import { LoganAIError } from '../../core/interfaces/ai';
import { parseLogContent, runDeterministicDiagnosis } from '../../processing';
import type { PlatformAdapter } from '../native-ai/nativeContract';

export class BrowserPlatformAdapter implements PlatformAdapter {
  public readonly isNativeAndroid = false;

  async getRuntimeStatus(): Promise<RuntimeStatus> {
    return {
      availability: RuntimeAvailabilityStatus.DETERMINISTIC_ONLY,
      platform: 'browser-preview',
      geminiNanoSupported: false,
      hybridAvailable: false,
      modelName: null,
      modelVersion: null,
      downloadProgressPercent: null,
      statusMessage:
        'Browser preview environment. Gemini Nano on-device inference requires a supported Android device; deterministic local analysis is active.',
      lastCheckedAt: new Date().toISOString(),
    };
  }

  async downloadModel(): Promise<RuntimeStatus> {
    throw new LoganAIError(
      'NATIVE_PLUGIN_UNAVAILABLE',
      'Gemini Nano model downloads are only supported on physical Android devices via AICore and the native Capacitor plugin.'
    );
  }

  async warmUp(): Promise<{ warmedUp: boolean; latencyMs: number; message: string }> {
    throw new LoganAIError(
      'NATIVE_PLUGIN_UNAVAILABLE',
      'Model warm-up is unavailable in browser preview because native Gemini Nano is not present.'
    );
  }

  async analyze(request: AnalysisRequest): Promise<AnalysisResult> {
    if (request.signal?.aborted) {
      throw new LoganAIError('ABORTED', 'Analysis was cancelled by the user.');
    }

    if (request.mode !== InferenceMode.LOCAL_ONLY) {
      if (!request.explicitCloudConsent) {
        throw new LoganAIError(
          'CLOUD_CONSENT_REQUIRED',
          'Explicit user consent is required for hybrid or cloud inference.'
        );
      }
      throw new LoganAIError(
        'NATIVE_PLUGIN_UNAVAILABLE',
        'Firebase AI Logic hybrid inference is only available in the native Android Capacitor build. In browser preview, use Local deterministic analysis.'
      );
    }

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

    return {
      diagnosis,
      inferenceSource: InferenceSource.LOCAL_RULES,
      modeUsed: InferenceMode.LOCAL_ONLY,
      elapsedMs,
      modelName: 'logan-deterministic-rules-v1',
      isSampleData: false,
      caveatNotice:
        'Gemini Nano is unavailable in browser preview. Result produced strictly by logan deterministic local rules.',
    };
  }
}
