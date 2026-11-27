import type {
  AnalysisRequest,
  AnalysisResult,
  AppSettings,
  RedactionRecord,
  RuntimeStatus,
  SavedAnalysis,
} from '../../core/domain/types';
import type { HistoryQuery, StorageStats } from '../../core/interfaces/storage';

/**
 * Contract for the custom Kotlin Capacitor plugin (`LoganAiPlugin`)
 * wrapping Android AICore (Gemini Nano), Firebase AI Logic (hybrid/cloud),
 * and SQLCipher + Android Keystore local encrypted persistence.
 *
 * This interface is implemented natively in Kotlin on Android and bridged via
 * Capacitor `registerPlugin<LoganAiNativePlugin>('LoganAi')`.
 */
export interface LocalModelDownloadProgress {
  percent: number;
  downloadedMb: number;
  totalMb: number;
  status: string;
}

export interface LoganAiNativePlugin {
  getRuntimeStatus(): Promise<RuntimeStatus>;
  downloadModel(): Promise<RuntimeStatus>;
  downloadLocalModel?(payload?: { url?: string }): Promise<RuntimeStatus>;
  importLocalModel?(): Promise<RuntimeStatus>;
  deleteLocalModel?(): Promise<RuntimeStatus>;
  warmUp(): Promise<{ warmedUp: boolean; latencyMs: number; message: string }>;
  openAiCorePlayStore?(): Promise<void>;
  analyze(payload: {
    sanitizedLog: string;
    mode: AnalysisRequest['mode'];
    userQuestion?: string;
    preprocessingSummary: {
      lineCount: number;
      errorLineCount: number;
      primaryCategory: string;
      exceptions: string[];
    };
    explicitCloudConsent: boolean;
  }): Promise<AnalysisResult>;
  addListener?(
    eventName: 'modelDownloadProgress',
    listenerFunc: (event: { percent: number; status: string }) => void
  ): Promise<{ remove: () => Promise<void> }>;
  addListener?(
    eventName: 'localModelDownloadProgress',
    listenerFunc: (event: LocalModelDownloadProgress) => void
  ): Promise<{ remove: () => Promise<void> }>;

  // Native encrypted SQLCipher persistence
  storageSaveAnalysis?(payload: {
    analysis: SavedAnalysis;
    redactions: RedactionRecord[];
  }): Promise<void>;
  storageGetAnalysisById?(payload: { id: string }): Promise<{
    record: { analysis: SavedAnalysis; redactions: RedactionRecord[] } | null;
  }>;
  storageListAnalyses?(payload: { query?: HistoryQuery }): Promise<{
    items: SavedAnalysis[];
  }>;
  storageDeleteAnalysis?(payload: { id: string }): Promise<void>;
  storageClearAnalyses?(): Promise<void>;
  storageGetSettings?(): Promise<{ settings: Partial<AppSettings> | null }>;
  storageSaveSettings?(payload: { settings: AppSettings }): Promise<void>;
  storageDeleteAllLocalData?(): Promise<void>;
  storageGetStorageStats?(): Promise<StorageStats>;
  storageApplyRetentionPolicy?(payload: { retentionDays: number }): Promise<{
    deletedCount: number;
  }>;
}

export interface PlatformAdapter {
  readonly isNativeAndroid: boolean;
  getRuntimeStatus(): Promise<RuntimeStatus>;
  downloadModel(onProgress?: (percent: number) => void): Promise<RuntimeStatus>;
  warmUp(): Promise<{ warmedUp: boolean; latencyMs: number; message: string }>;
  analyze(request: AnalysisRequest): Promise<AnalysisResult>;
}
