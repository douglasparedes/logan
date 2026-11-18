import type {
  AppSettings,
  RedactionRecord,
  SavedAnalysis,
  SeverityLevel,
  ErrorCategory,
} from '../domain/types';

export interface HistoryQuery {
  search?: string;
  severity?: SeverityLevel | 'all';
  category?: ErrorCategory | 'all';
  sortOrder?: 'newest' | 'oldest';
}

export interface StorageStats {
  engine: 'IndexedDB' | 'SQLCipher (Android)' | 'Memory';
  analysisCount: number;
  redactionCount: number;
  estimatedBytes: number;
  encryptedAtRest: boolean;
}

export interface AnalysisRepository {
  saveAnalysis(analysis: SavedAnalysis, redactions?: RedactionRecord[]): Promise<void>;
  getAnalysisById(id: string): Promise<{ analysis: SavedAnalysis; redactions: RedactionRecord[] } | null>;
  listAnalyses(query?: HistoryQuery): Promise<SavedAnalysis[]>;
  deleteAnalysis(id: string): Promise<void>;
  clearAnalyses(): Promise<void>;
  getSettings(): Promise<AppSettings>;
  saveSettings(settings: AppSettings): Promise<void>;
  deleteAllLocalData(): Promise<void>;
  getStorageStats(): Promise<StorageStats>;
  applyRetentionPolicy(retentionDays: number): Promise<number>;
}
