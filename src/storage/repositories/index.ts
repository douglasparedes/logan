import { Capacitor } from '@capacitor/core';
import { IndexedDbRepository } from './indexedDbRepository';
import { MemoryRepository } from './memoryRepository';
import { CapacitorSqlCipherRepository } from './capacitorSqlCipherRepository';
import type { AnalysisRepository } from '../../core/interfaces/storage';

let repoInstance: AnalysisRepository | null = null;

export function getAnalysisRepository(): AnalysisRepository {
  if (repoInstance) return repoInstance;
  if (
    Capacitor.isNativePlatform() &&
    Capacitor.getPlatform() === 'android' &&
    Capacitor.isPluginAvailable('LoganAi')
  ) {
    repoInstance = new CapacitorSqlCipherRepository();
  } else if (typeof indexedDB !== 'undefined') {
    repoInstance = new IndexedDbRepository();
  } else {
    repoInstance = new MemoryRepository();
  }
  return repoInstance;
}
