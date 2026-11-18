import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ErrorCategory,
  InferenceSource,
  SecretCategory,
  SeverityLevel,
  type SavedAnalysis,
} from '../core/domain/types';
import { MemoryRepository } from '../storage/repositories/memoryRepository';
import { runDeterministicDiagnosis, parseLogContent } from '../processing';

function makeSavedAnalysis(id: string, title: string, severity: SeverityLevel, category: ErrorCategory, createdAt: string): SavedAnalysis {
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
    modelName: 'logan-deterministic-rules-v1',
    elapsedMs: 4,
    redactionCount: 1,
    createdAt,
    updatedAt: createdAt,
  };
}

test('repository saves, retrieves, searches, filters, and deletes analyses', async () => {
  const repo = new MemoryRepository();
  const a1 = makeSavedAnalysis('a1', 'PostgreSQL timeout', SeverityLevel.HIGH, ErrorCategory.DATABASE, '2026-11-18T10:00:00Z');
  const a2 = makeSavedAnalysis('a2', 'JWT expired', SeverityLevel.MEDIUM, ErrorCategory.AUTHENTICATION, '2026-11-18T11:00:00Z');

  await repo.saveAnalysis(a1, [
    {
      id: 'r1',
      analysisId: 'a1',
      category: SecretCategory.DATABASE_URL,
      placeholder: '[REDACTED_DB_URL_001]',
      originalValue: 'postgresql://u:p@host/db',
      lineNumber: 1,
    },
  ]);
  await repo.saveAnalysis(a2);

  const loaded = await repo.getAnalysisById('a1');
  assert.ok(loaded);
  assert.equal(loaded.analysis.title, 'PostgreSQL timeout');
  assert.equal(loaded.redactions.length, 1);

  const filtered = await repo.listAnalyses({ severity: SeverityLevel.MEDIUM });
  assert.equal(filtered.length, 1);
  assert.equal(filtered[0].id, 'a2');

  const searched = await repo.listAnalyses({ search: 'postgresql' });
  assert.equal(searched.length, 1);
  assert.equal(searched[0].id, 'a1');

  await repo.deleteAnalysis('a1');
  assert.equal(await repo.getAnalysisById('a1'), null);

  await repo.deleteAllLocalData();
  const afterClear = await repo.listAnalyses();
  assert.equal(afterClear.length, 0);
});
