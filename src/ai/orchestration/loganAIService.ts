import type { AnalysisRequest, AnalysisResult, RuntimeStatus } from '../../core/domain/types';
import type { LoganAI } from '../../core/interfaces/ai';
import { BrowserPlatformAdapter } from '../../platform/browser/browserPlatformAdapter';
import { CapacitorNativeAdapter } from '../../platform/capacitor/capacitorNativeAdapter';
import type { PlatformAdapter } from '../../platform/native-ai/nativeContract';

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

  analyze(request: AnalysisRequest): Promise<AnalysisResult> {
    return this.adapter.analyze(request);
  }
}

export const loganAI = new LoganAIService();
