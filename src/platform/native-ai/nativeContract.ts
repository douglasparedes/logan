import type {
  CloudFunctionCall,
  CloudFunctionResponseInput,
} from '../../ai/investigator/cloudInvestigator';
import type { InvestigationUsageMetadata } from '../../core/domain/investigationTypes';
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
 * App Check, Remote Config, controlled cloud investigation turns, temp share file creation,
 * and SQLCipher + Android Keystore local encrypted persistence.
 */
export interface LocalModelDownloadProgress {
  percent: number;
  downloadedMb: number;
  totalMb: number;
  status: string;
}

export interface NativeCloudTurnResult {
  sessionId: string;
  text?: string;
  functionCalls?: CloudFunctionCall[];
  inferenceSource: 'ON_DEVICE' | 'IN_CLOUD';
  modelName?: string;
  usageMetadata?: InvestigationUsageMetadata;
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
  getFirebaseConfig?(): Promise<{
    config: {
      apiKey: string;
      projectId: string;
      appId: string;
      authDomain?: string;
      storageBucket?: string;
      messagingSenderId?: string;
    } | null;
  }>;
  authGetCurrentUser?(): Promise<{
    user: {
      uid: string;
      isAnonymous: boolean;
      email?: string | null;
      displayName?: string | null;
    } | null;
  }>;
  authSignInEmailPassword?(payload: {
    email: string;
    password: string;
  }): Promise<{
    user: {
      uid: string;
      isAnonymous: boolean;
      email?: string | null;
      displayName?: string | null;
    };
  }>;
  authSignOut?(): Promise<void>;
  consumeSharedIntent?(): Promise<{
    shared: { content: string; sourceName: string } | null;
  }>;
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
    preferredModelId?: string;
    preprocessingSummary: {
      lineCount: number;
      errorLineCount: number;
      primaryCategory: string;
      exceptions: string[];
    };
    explicitCloudConsent: boolean;
  }): Promise<AnalysisResult>;

  // Multi-step ONLY_IN_CLOUD session methods via Android Firebase AI Logic + Play Integrity App Check
  cloudStartSession?(payload: {
    modelName: string;
    systemInstruction: string;
    userPrompt: string;
    explicitCloudConsent: boolean;
  }): Promise<NativeCloudTurnResult>;
  cloudSendToolResponses?(payload: {
    sessionId: string;
    toolResponses: CloudFunctionResponseInput[];
    forceFinishPrompt?: string;
  }): Promise<NativeCloudTurnResult>;
  cloudCloseSession?(payload: { sessionId: string }): Promise<void>;

  // Scoped cache export file creation for native Android FileProvider sharing
  writeTempShareFile?(payload: {
    filename: string;
    content: string;
  }): Promise<{ uri: string; filename: string }>;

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
