import type {
  AnalysisRequest,
  AnalysisResult,
  AppSettings,
  RedactionRecord,
  RemoteAiConfig,
  RuntimeStatus,
  SavedAnalysis,
} from '../../core/domain/types';
import type { HistoryQuery, StorageStats } from '../../core/interfaces/storage';

/**
 * Contract for the custom Kotlin Capacitor plugin (`LoganAiPlugin`)
 * wrapping Android AICore (Gemini Nano via ML Kit GenAI & Firebase AI Logic),
 * separate optional Gemma 3 1B IT (`int4`, GPU/CPU) MediaPipe fallback,
 * App Check, Remote Config, and SQLCipher + Android Keystore local encrypted persistence.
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
  downloadLocalModel?(payload?: { hfToken?: string }): Promise<RuntimeStatus>;
  importLocalModel?(): Promise<RuntimeStatus>;
  deleteLocalModel?(): Promise<RuntimeStatus>;
  warmUp(): Promise<{ warmedUp: boolean; latencyMs: number; message: string }>;
  cancelAnalysis?(): Promise<void>;
  refreshRemoteConfig?(): Promise<RemoteAiConfig>;
  openAiCorePlayStore?(): Promise<void>;
  openExternalUrl?(payload: { url: string }): Promise<void>;
  setSystemBarsTheme?(payload: { dark: boolean }): Promise<void>;
  analyze(payload: {
    sanitizedLog: string;
    windowedLog?: string;
    wasTruncated?: boolean;
    includedLineCount?: number;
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
