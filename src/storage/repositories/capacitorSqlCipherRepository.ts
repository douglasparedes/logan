import {
  DEFAULT_APP_SETTINGS,
  type AppSettings,
  type RedactionRecord,
  type SavedAnalysis,
} from '../../core/domain/types';
import type { AnalysisRepository, HistoryQuery, StorageStats } from '../../core/interfaces/storage';
import { LoganAiPlugin } from '../../platform/capacitor/capacitorNativeAdapter';
import type { LoganAiNativePlugin } from '../../platform/native-ai/nativeContract';

export class CapacitorSqlCipherRepository implements AnalysisRepository {
  private readonly plugin: LoganAiNativePlugin;

  constructor(plugin: LoganAiNativePlugin = LoganAiPlugin) {
    this.plugin = plugin;
  }

  async saveAnalysis(analysis: SavedAnalysis, redactions: RedactionRecord[] = []): Promise<void> {
    if (!this.plugin.storageSaveAnalysis) {
      throw new Error('Native encrypted storage bridge is unavailable.');
    }
    await this.plugin.storageSaveAnalysis({ analysis, redactions });
  }

  async getAnalysisById(
    id: string
  ): Promise<{ analysis: SavedAnalysis; redactions: RedactionRecord[] } | null> {
    if (!this.plugin.storageGetAnalysisById) {
      throw new Error('Native encrypted storage bridge is unavailable.');
    }
    const res = await this.plugin.storageGetAnalysisById({ id });
    return res?.record ?? null;
  }

  async listAnalyses(query?: HistoryQuery): Promise<SavedAnalysis[]> {
    if (!this.plugin.storageListAnalyses) {
      throw new Error('Native encrypted storage bridge is unavailable.');
    }
    const res = await this.plugin.storageListAnalyses({ query });
    return Array.isArray(res?.items) ? res.items : [];
  }

  async deleteAnalysis(id: string): Promise<void> {
    if (!this.plugin.storageDeleteAnalysis) {
      throw new Error('Native encrypted storage bridge is unavailable.');
    }
    await this.plugin.storageDeleteAnalysis({ id });
  }

  async clearAnalyses(): Promise<void> {
    if (!this.plugin.storageClearAnalyses) {
      throw new Error('Native encrypted storage bridge is unavailable.');
    }
    await this.plugin.storageClearAnalyses();
  }

  async getSettings(): Promise<AppSettings> {
    if (!this.plugin.storageGetSettings) {
      throw new Error('Native encrypted storage bridge is unavailable.');
    }
    const res = await this.plugin.storageGetSettings();
    if (!res?.settings) {
      return { ...DEFAULT_APP_SETTINGS };
    }
    return { ...DEFAULT_APP_SETTINGS, ...res.settings };
  }

  async saveSettings(settings: AppSettings): Promise<void> {
    if (!this.plugin.storageSaveSettings) {
      throw new Error('Native encrypted storage bridge is unavailable.');
    }
    await this.plugin.storageSaveSettings({ settings });
  }

  async deleteAllLocalData(): Promise<void> {
    if (!this.plugin.storageDeleteAllLocalData) {
      throw new Error('Native encrypted storage bridge is unavailable.');
    }
    await this.plugin.storageDeleteAllLocalData();
  }

  async getStorageStats(): Promise<StorageStats> {
    if (!this.plugin.storageGetStorageStats) {
      throw new Error('Native encrypted storage bridge is unavailable.');
    }
    return this.plugin.storageGetStorageStats();
  }

  async applyRetentionPolicy(retentionDays: number): Promise<number> {
    if (!this.plugin.storageApplyRetentionPolicy) {
      throw new Error('Native encrypted storage bridge is unavailable.');
    }
    const res = await this.plugin.storageApplyRetentionPolicy({ retentionDays });
    return typeof res?.deletedCount === 'number' ? res.deletedCount : 0;
  }
}
