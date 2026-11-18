import {
  DEFAULT_APP_SETTINGS,
  type AppSettings,
  type RedactionRecord,
  type SavedAnalysis,
} from '../../core/domain/types';
import type { AnalysisRepository, HistoryQuery, StorageStats } from '../../core/interfaces/storage';
import {
  LOGAN_DB_NAME,
  LOGAN_DB_VERSION,
  STORE_ANALYSES,
  STORE_REDACTIONS,
  STORE_SETTINGS,
  upgradeIndexedDbSchema,
} from '../migrations/schema';

const SETTINGS_RECORD_ID = 'app_settings';

interface SettingsRecord {
  id: string;
  key: string;
  value: AppSettings;
}

function requestToPromise<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('IndexedDB request failed'));
  });
}

function transactionDone(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error || new Error('IndexedDB transaction failed'));
    tx.onabort = () => reject(tx.error || new Error('IndexedDB transaction aborted'));
  });
}

export function filterAndSortAnalyses(items: SavedAnalysis[], query?: HistoryQuery): SavedAnalysis[] {
  let result = [...items];

  if (query?.severity && query.severity !== 'all') {
    result = result.filter((item) => item.severity === query.severity);
  }
  if (query?.category && query.category !== 'all') {
    result = result.filter((item) => item.category === query.category);
  }
  if (query?.search && query.search.trim().length > 0) {
    const q = query.search.trim().toLowerCase();
    result = result.filter(
      (item) =>
        item.title.toLowerCase().includes(q) ||
        item.diagnosis.summary.toLowerCase().includes(q) ||
        item.category.toLowerCase().includes(q) ||
        item.sanitizedLog.toLowerCase().includes(q)
    );
  }

  result.sort((a, b) => {
    const tA = new Date(a.createdAt).getTime();
    const tB = new Date(b.createdAt).getTime();
    return query?.sortOrder === 'oldest' ? tA - tB : tB - tA;
  });

  return result;
}

export class IndexedDbRepository implements AnalysisRepository {
  private dbPromise: Promise<IDBDatabase> | null = null;

  private openDb(): Promise<IDBDatabase> {
    if (this.dbPromise) return this.dbPromise;
    if (typeof indexedDB === 'undefined') {
      return Promise.reject(new Error('IndexedDB is not available in this environment.'));
    }

    this.dbPromise = new Promise((resolve, reject) => {
      const req = indexedDB.open(LOGAN_DB_NAME, LOGAN_DB_VERSION);
      req.onupgradeneeded = (event) => {
        const db = req.result;
        upgradeIndexedDbSchema(db, event.oldVersion);
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error || new Error('Failed to open IndexedDB'));
    });

    return this.dbPromise;
  }

  async saveAnalysis(analysis: SavedAnalysis, redactions: RedactionRecord[] = []): Promise<void> {
    const db = await this.openDb();
    const tx = db.transaction([STORE_ANALYSES, STORE_REDACTIONS], 'readwrite');
    tx.objectStore(STORE_ANALYSES).put(analysis);

    const redactionStore = tx.objectStore(STORE_REDACTIONS);
    for (const r of redactions) {
      redactionStore.put(r);
    }

    await transactionDone(tx);
  }

  async getAnalysisById(id: string): Promise<{ analysis: SavedAnalysis; redactions: RedactionRecord[] } | null> {
    const db = await this.openDb();
    const tx = db.transaction([STORE_ANALYSES, STORE_REDACTIONS], 'readonly');
    const analysis = await requestToPromise<SavedAnalysis | undefined>(
      tx.objectStore(STORE_ANALYSES).get(id)
    );
    if (!analysis) return null;

    const index = tx.objectStore(STORE_REDACTIONS).index('analysisId');
    const redactions = await requestToPromise<RedactionRecord[]>(index.getAll(id));
    return { analysis, redactions };
  }

  async listAnalyses(query?: HistoryQuery): Promise<SavedAnalysis[]> {
    const db = await this.openDb();
    const tx = db.transaction(STORE_ANALYSES, 'readonly');
    const all = await requestToPromise<SavedAnalysis[]>(tx.objectStore(STORE_ANALYSES).getAll());
    return filterAndSortAnalyses(all, query);
  }

  async deleteAnalysis(id: string): Promise<void> {
    const db = await this.openDb();
    const tx = db.transaction([STORE_ANALYSES, STORE_REDACTIONS], 'readwrite');
    tx.objectStore(STORE_ANALYSES).delete(id);

    const redactionStore = tx.objectStore(STORE_REDACTIONS);
    const index = redactionStore.index('analysisId');
    const keys = await requestToPromise<IDBValidKey[]>(index.getAllKeys(id));
    for (const k of keys) {
      redactionStore.delete(k);
    }

    await transactionDone(tx);
  }

  async clearAnalyses(): Promise<void> {
    const db = await this.openDb();
    const tx = db.transaction([STORE_ANALYSES, STORE_REDACTIONS], 'readwrite');
    tx.objectStore(STORE_ANALYSES).clear();
    tx.objectStore(STORE_REDACTIONS).clear();
    await transactionDone(tx);
  }

  async getSettings(): Promise<AppSettings> {
    const db = await this.openDb();
    const tx = db.transaction(STORE_SETTINGS, 'readonly');
    const record = await requestToPromise<SettingsRecord | undefined>(
      tx.objectStore(STORE_SETTINGS).get(SETTINGS_RECORD_ID)
    );
    if (!record) return { ...DEFAULT_APP_SETTINGS };
    return { ...DEFAULT_APP_SETTINGS, ...record.value };
  }

  async saveSettings(settings: AppSettings): Promise<void> {
    const db = await this.openDb();
    const tx = db.transaction(STORE_SETTINGS, 'readwrite');
    const record: SettingsRecord = {
      id: SETTINGS_RECORD_ID,
      key: SETTINGS_RECORD_ID,
      value: settings,
    };
    tx.objectStore(STORE_SETTINGS).put(record);
    await transactionDone(tx);
  }

  async deleteAllLocalData(): Promise<void> {
    const db = await this.openDb();
    const tx = db.transaction([STORE_ANALYSES, STORE_REDACTIONS, STORE_SETTINGS], 'readwrite');
    tx.objectStore(STORE_ANALYSES).clear();
    tx.objectStore(STORE_REDACTIONS).clear();
    tx.objectStore(STORE_SETTINGS).clear();
    await transactionDone(tx);
  }

  async getStorageStats(): Promise<StorageStats> {
    const db = await this.openDb();
    const tx = db.transaction([STORE_ANALYSES, STORE_REDACTIONS], 'readonly');
    const analyses = await requestToPromise<SavedAnalysis[]>(tx.objectStore(STORE_ANALYSES).getAll());
    const redactions = await requestToPromise<RedactionRecord[]>(tx.objectStore(STORE_REDACTIONS).getAll());
    const serialized = JSON.stringify({ analyses, redactions });
    const estimatedBytes = new Blob([serialized]).size;

    return {
      engine: 'IndexedDB',
      analysisCount: analyses.length,
      redactionCount: redactions.length,
      estimatedBytes,
      encryptedAtRest: false,
    };
  }

  async applyRetentionPolicy(retentionDays: number): Promise<number> {
    if (retentionDays <= 0) return 0;
    const cutoff = Date.now() - retentionDays * 24 * 60 * 60 * 1000;
    const all = await this.listAnalyses();
    let deleted = 0;
    for (const item of all) {
      if (new Date(item.createdAt).getTime() < cutoff) {
        await this.deleteAnalysis(item.id);
        deleted += 1;
      }
    }
    return deleted;
  }
}
