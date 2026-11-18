import {
  DEFAULT_APP_SETTINGS,
  type AppSettings,
  type RedactionRecord,
  type SavedAnalysis,
} from '../../core/domain/types';
import type { AnalysisRepository, HistoryQuery, StorageStats } from '../../core/interfaces/storage';
import { filterAndSortAnalyses } from './indexedDbRepository';

export class MemoryRepository implements AnalysisRepository {
  private analyses = new Map<string, SavedAnalysis>();
  private redactions = new Map<string, RedactionRecord[]>();
  private settings: AppSettings = { ...DEFAULT_APP_SETTINGS };

  async saveAnalysis(analysis: SavedAnalysis, redactions: RedactionRecord[] = []): Promise<void> {
    this.analyses.set(analysis.id, structuredClone(analysis));
    this.redactions.set(analysis.id, structuredClone(redactions));
  }

  async getAnalysisById(id: string): Promise<{ analysis: SavedAnalysis; redactions: RedactionRecord[] } | null> {
    const analysis = this.analyses.get(id);
    if (!analysis) return null;
    return {
      analysis: structuredClone(analysis),
      redactions: structuredClone(this.redactions.get(id) || []),
    };
  }

  async listAnalyses(query?: HistoryQuery): Promise<SavedAnalysis[]> {
    return filterAndSortAnalyses(Array.from(this.analyses.values()), query);
  }

  async deleteAnalysis(id: string): Promise<void> {
    this.analyses.delete(id);
    this.redactions.delete(id);
  }

  async clearAnalyses(): Promise<void> {
    this.analyses.clear();
    this.redactions.clear();
  }

  async getSettings(): Promise<AppSettings> {
    return structuredClone(this.settings);
  }

  async saveSettings(settings: AppSettings): Promise<void> {
    this.settings = structuredClone(settings);
  }

  async deleteAllLocalData(): Promise<void> {
    this.analyses.clear();
    this.redactions.clear();
    this.settings = { ...DEFAULT_APP_SETTINGS };
  }

  async getStorageStats(): Promise<StorageStats> {
    const analyses = Array.from(this.analyses.values());
    const redactions = Array.from(this.redactions.values()).flat();
    const estimatedBytes = new TextEncoder().encode(JSON.stringify({ analyses, redactions })).length;
    return {
      engine: 'Memory',
      analysisCount: analyses.length,
      redactionCount: redactions.length,
      estimatedBytes,
      encryptedAtRest: false,
    };
  }

  async applyRetentionPolicy(retentionDays: number): Promise<number> {
    if (retentionDays <= 0) return 0;
    const cutoff = Date.now() - retentionDays * 24 * 60 * 60 * 1000;
    let deleted = 0;
    for (const [id, item] of this.analyses.entries()) {
      if (new Date(item.createdAt).getTime() < cutoff) {
        this.analyses.delete(id);
        this.redactions.delete(id);
        deleted += 1;
      }
    }
    return deleted;
  }
}
