export const LOGAN_DB_NAME = 'logan_local_db';
export const LOGAN_DB_VERSION = 1;

export const STORE_ANALYSES = 'analyses';
export const STORE_REDACTIONS = 'redactions';
export const STORE_SETTINGS = 'settings';

export function upgradeIndexedDbSchema(db: IDBDatabase, oldVersion: number): void {
  if (oldVersion < 1) {
    if (!db.objectStoreNames.contains(STORE_ANALYSES)) {
      const analyses = db.createObjectStore(STORE_ANALYSES, { keyPath: 'id' });
      analyses.createIndex('createdAt', 'createdAt', { unique: false });
      analyses.createIndex('severity', 'severity', { unique: false });
      analyses.createIndex('category', 'category', { unique: false });
    }
    if (!db.objectStoreNames.contains(STORE_REDACTIONS)) {
      const redactions = db.createObjectStore(STORE_REDACTIONS, { keyPath: 'id' });
      redactions.createIndex('analysisId', 'analysisId', { unique: false });
    }
    if (!db.objectStoreNames.contains(STORE_SETTINGS)) {
      db.createObjectStore(STORE_SETTINGS, { keyPath: 'id' });
    }
  }
}
