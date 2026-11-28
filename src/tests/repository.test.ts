import 'fake-indexeddb/auto';
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ErrorCategory,
  InferenceSource,
  SecretCategory,
  SeverityLevel,
  type SavedAnalysis,
} from '../core/domain/types';
import type { AnalysisRepository } from '../core/interfaces/storage';
import { IndexedDbRepository } from '../storage/repositories/indexedDbRepository';
import { MemoryRepository } from '../storage/repositories/memoryRepository';
import { runDeterministicDiagnosis, parseLogContent } from '../processing';

function makeSavedAnalysis(
  id: string,
  title: string,
  severity: SeverityLevel,
  category: ErrorCategory,
  createdAt: string
): SavedAnalysis {
  const log = `2026-11-18T00:00:00Z ERROR ${title}`;
  const parsed = parseLogContent(log);
  const diagnosis = runDeterministicDiagnosis(log, parsed.lines, parsed.metadata, []);
  return {
    id,
    title,
    sanitizedLog: log,
    diagnosis: { ...diagnosis, severity, category },
    severity,
    category,
    inferenceSource: InferenceSource.LOCAL_RULES,
    localEngine: 'DETERMINISTIC_RULES',
    modelName: 'logan-deterministic-rules-v1',
    elapsedMs: 4,
    redactionCount: 1,
    createdAt,
    updatedAt: createdAt,
  };
}

async function runRepositoryContractSuite(name: string, repo: AnalysisRepository): Promise<void> {
  await repo.deleteAllLocalData();

  const oldIso = new Date(Date.now() - 40 * 24 * 60 * 60 * 1000).toISOString();
  const recentIso = new Date(Date.now() - 2 * 24 * 60 * 60 * 1000).toISOString();

  const a1 = makeSavedAnalysis(
    `${name}_a1`,
    'PostgreSQL timeout',
    SeverityLevel.HIGH,
    ErrorCategory.DATABASE,
    oldIso
  );
  const a2 = makeSavedAnalysis(
    `${name}_a2`,
    'JWT expired',
    SeverityLevel.MEDIUM,
    ErrorCategory.AUTHENTICATION,
    recentIso
  );

  await repo.saveAnalysis(a1, [
    {
      id: `${name}_r1`,
      analysisId: a1.id,
      category: SecretCategory.DATABASE_URL,
      placeholder: '[REDACTED_DB_URL_001]',
      originalValue: '[NOT_STORED]',
      lineNumber: 1,
    },
  ]);
  await repo.saveAnalysis(a2);

  const loaded = await repo.getAnalysisById(a1.id);
  assert.ok(loaded, `${name}: expected analysis ${a1.id}`);
  assert.equal(loaded.analysis.title, 'PostgreSQL timeout');
  assert.equal(loaded.redactions.length, 1);

  const filtered = await repo.listAnalyses({ severity: SeverityLevel.MEDIUM });
  assert.equal(filtered.length, 1);
  assert.equal(filtered[0].id, a2.id);

  const byCategory = await repo.listAnalyses({ category: ErrorCategory.DATABASE });
  assert.equal(byCategory.length, 1);
  assert.equal(byCategory[0].id, a1.id);

  const searched = await repo.listAnalyses({ search: 'postgresql' });
  assert.equal(searched.length, 1);
  assert.equal(searched[0].id, a1.id);

  const pruned = await repo.applyRetentionPolicy(30);
  assert.equal(pruned, 1);
  assert.equal(await repo.getAnalysisById(a1.id), null);

  const statsAfterPrune = await repo.getStorageStats();
  assert.equal(statsAfterPrune.analysisCount, 1);
  assert.equal(statsAfterPrune.redactionCount, 0);

  await repo.deleteAnalysis(a2.id);
  assert.equal(await repo.getAnalysisById(a2.id), null);

  await repo.deleteAllLocalData();
  const afterClear = await repo.listAnalyses();
  assert.equal(afterClear.length, 0);
}

test('MemoryRepository satisfies full CRUD, search, filter, retention, and deletion contract', async () => {
  await runRepositoryContractSuite('mem', new MemoryRepository());
});

test('IndexedDbRepository satisfies full CRUD, search, filter, cascade redaction delete, and retention contract', async () => {
  await runRepositoryContractSuite('idb', new IndexedDbRepository());
});
