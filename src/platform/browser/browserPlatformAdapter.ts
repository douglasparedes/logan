import {
  InferenceMode,
  InferenceSource,
  RuntimeAvailabilityStatus,
  type AnalysisRequest,
  type AnalysisResult,
  type RuntimeStatus,
} from '../../core/domain/types';
import { LoganAIError } from '../../core/interfaces/ai';
import {
  analyzeWithFirebaseWebAiLogic,
  detectChromeGeminiNanoStatus,
  downloadChromeGeminiNanoModel,
  warmUpChromeGeminiNanoModel,
} from '../../ai/firebase/firebaseAiLogicClient';
import {
  getActiveRemoteAiConfig,
  getFirebaseEcosystemStatus,
  isFirebaseWebConfigured,
} from '../../firebase/firebaseClient';
import { parseLogContent, runDeterministicDiagnosis } from '../../processing';
import type { PlatformAdapter } from '../native-ai/nativeContract';

function runDeterministicWebFallback(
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

  return {
    diagnosis,
    inferenceSource: InferenceSource.LOCAL_RULES,
    localEngine: 'DETERMINISTIC_RULES',
    modeUsed: InferenceMode.LOCAL_ONLY,
    elapsedMs,
    modelName: 'logan-deterministic-rules-v1',
    isSampleData: false,
    caveatNotice,
  };
}

export class BrowserPlatformAdapter implements PlatformAdapter {
  public readonly isNativeAndroid = false;

  async getRuntimeStatus(): Promise<RuntimeStatus> {
    const chromeNano = await detectChromeGeminiNanoStatus();
    const firebaseConfigured = isFirebaseWebConfigured();
    const ecosystem = getFirebaseEcosystemStatus();
    const remoteCfg = getActiveRemoteAiConfig();
    const hybridAvailable = firebaseConfigured && remoteCfg.hybridModeEnabled;

    const availability = chromeNano.supported
      ? chromeNano.availability
      : RuntimeAvailabilityStatus.DETERMINISTIC_ONLY;

    const localEngine =
      chromeNano.availability === RuntimeAvailabilityStatus.AVAILABLE
        ? 'CHROME_GEMINI_NANO'
        : 'DETERMINISTIC_RULES';

    let statusMessage = chromeNano.message;
    if (!chromeNano.supported && hybridAvailable) {
      statusMessage = `Native Android Gemini Nano is unavailable in browser preview. Deterministic local rules and Firebase AI Logic (${remoteCfg.cloudModelName}) are ready.`;
    } else if (!chromeNano.supported && !hybridAvailable) {
      statusMessage =
        'Browser preview active — native Android Gemini Nano is unavailable here. Deterministic local parsing, secret redaction, and rule-based diagnostics are ready.';
    }

    return {
      availability,
      platform: 'browser-preview',
      localEngine,
      geminiNanoSupported: chromeNano.supported,
      hybridAvailable,
      appCheckConfigured: ecosystem.appCheckReady,
      remoteModelName: firebaseConfigured ? remoteCfg.cloudModelName : null,
      modelName: chromeNano.supported
        ? 'gemini-nano-chrome'
        : hybridAvailable
          ? remoteCfg.cloudModelName
          : null,
      modelVersion: chromeNano.supported
        ? 'Chrome Prompt API'
        : firebaseConfigured
          ? 'Firebase AI Logic'
          : null,
      downloadProgressPercent:
        availability === RuntimeAvailabilityStatus.AVAILABLE ? 100 : null,
      statusMessage,
      lastCheckedAt: new Date().toISOString(),
    };
  }

  async downloadModel(onProgress?: (percent: number) => void): Promise<RuntimeStatus> {
    await downloadChromeGeminiNanoModel(onProgress);
    return this.getRuntimeStatus();
  }

  async warmUp(): Promise<{ warmedUp: boolean; latencyMs: number; message: string }> {
    return warmUpChromeGeminiNanoModel();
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
      if (!isFirebaseWebConfigured()) {
        throw new LoganAIError(
          'NATIVE_PLUGIN_UNAVAILABLE',
          'Connect a Firebase Web config (with App Check) or Gemini API key in AI Options to run hybrid/cloud inference in browser preview.'
        );
      }
      return analyzeWithFirebaseWebAiLogic(request);
    }

    // LOCAL_ONLY: attempt Chrome Gemini Nano only if available, otherwise run deterministic local rules
    const chromeNano = await detectChromeGeminiNanoStatus();
    if (chromeNano.availability === RuntimeAvailabilityStatus.AVAILABLE) {
      try {
        return await analyzeWithFirebaseWebAiLogic(request);
      } catch (err) {
        if (err instanceof LoganAIError && err.code === 'ABORTED') {
          throw err;
        }
        const reason = err instanceof Error ? err.message : 'Chrome Gemini Nano unavailable.';
        return runDeterministicWebFallback(
          request,
          `${reason} Result produced strictly by logan deterministic local rules.`
        );
      }
    }

    return runDeterministicWebFallback(
      request,
      'Gemini Nano is unavailable in this browser session. Result produced strictly by logan deterministic local rules.'
    );
  }
}
