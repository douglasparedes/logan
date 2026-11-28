import type {
  AIAnalysisResponse,
  CloudInvestigationRequest,
  CloudInvestigationResponse,
  LocalAnalysisRequest,
  ModelPreparationResult,
} from '../domain/investigationTypes';
import type { AnalysisRequest, AnalysisResult, RuntimeStatus } from '../domain/types';

export type AIErrorCode =
  | 'MODEL_UNAVAILABLE'
  | 'MODEL_DOWNLOADING'
  | 'MODEL_BUSY'
  | 'QUOTA_EXCEEDED'
  | 'REQUEST_TIMEOUT'
  | 'OFFLINE_STATE'
  | 'INVALID_RESPONSE'
  | 'NATIVE_PLUGIN_UNAVAILABLE'
  | 'CLOUD_CONSENT_REQUIRED'
  | 'APP_CHECK_REJECTED'
  | 'ABORTED';

export class LoganAIError extends Error {
  public readonly code: AIErrorCode;
  public readonly recoverable: boolean;

  constructor(code: AIErrorCode, message: string, recoverable = true) {
    super(message);
    this.name = 'LoganAIError';
    this.code = code;
    this.recoverable = recoverable;
  }
}

export interface LoganAI {
  getRuntimeStatus(): Promise<RuntimeStatus>;
  prepareOnDeviceModel(onProgress?: (percent: number) => void): Promise<ModelPreparationResult>;
  analyzeLocally(request: LocalAnalysisRequest): Promise<AIAnalysisResponse>;
  investigateInCloud(request: CloudInvestigationRequest): Promise<CloudInvestigationResponse>;
  downloadModel(onProgress?: (percent: number) => void): Promise<RuntimeStatus>;
  warmUp(): Promise<{ warmedUp: boolean; latencyMs: number; message: string }>;
  analyze(request: AnalysisRequest): Promise<AnalysisResult>;
}
