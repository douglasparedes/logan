import test from 'node:test';
import assert from 'node:assert/strict';
import { ErrorCategory, InferenceMode, InferenceSource } from '../core/domain/types';
import { parseLogContent, detectSensitiveData, applyRedactions, summarizeSecurityFindings, runDeterministicDiagnosis } from '../processing';
import { validateStructuredDiagnosis } from '../ai/schemas/diagnosisSchema';
import { BrowserPlatformAdapter } from '../platform/browser/browserPlatformAdapter';

test('deterministic analyzer produces valid structured diagnosis without inventing evidence', () => {
  const raw = [
    '2026-11-18T12:00:00Z ERROR [pg] connect ECONNREFUSED 10.1.2.3:5432',
    '    at Pool.connect (/srv/db.js:12:9)',
  ].join('\n');

  const parsed = parseLogContent(raw);
  const findings = detectSensitiveData(raw);
  const redaction = applyRedactions(raw, findings);
  const securitySummary = summarizeSecurityFindings(findings);
  const diagnosis = runDeterministicDiagnosis(
    redaction.sanitizedLog,
    parseLogContent(redaction.sanitizedLog).lines,
    parsed.metadata,
    securitySummary
  );

  const validation = validateStructuredDiagnosis(diagnosis);
  assert.equal(validation.valid, true, validation.errors.join('; '));
  assert.equal(diagnosis.category, ErrorCategory.DATABASE);
  assert.ok(diagnosis.evidence.length >= 1);
  assert.equal(diagnosis.evidence[0].startLine, 1);
  assert.equal(diagnosis.evidence[0].excerpt.includes('10.1.2.3'), false);
});

test('marks undeterminedRootCause when log has insufficient failure markers', () => {
  const raw = 'Application started normally on port 3000';
  const parsed = parseLogContent(raw);
  const diagnosis = runDeterministicDiagnosis(raw, parsed.lines, parsed.metadata, []);
  assert.equal(diagnosis.undeterminedRootCause, true);
  assert.ok(diagnosis.missingContext.length > 0);
});

test('browser adapter honestly reports LOCAL_RULES and blocks silent cloud usage', async () => {
  const adapter = new BrowserPlatformAdapter();
  const status = await adapter.getRuntimeStatus();
  assert.equal(status.geminiNanoSupported, false);

  const raw = '2026-11-18T12:00:00Z ERROR NetworkError ETIMEDOUT';
  const parsed = parseLogContent(raw);
  const result = await adapter.analyze({
    sanitizedLog: raw,
    mode: InferenceMode.LOCAL_ONLY,
    preprocessing: parsed.metadata,
    securitySummary: [],
    explicitCloudConsent: false,
  });

  assert.equal(result.inferenceSource, InferenceSource.LOCAL_RULES);
  assert.equal(result.isSampleData, false);

  await assert.rejects(() =>
    adapter.analyze({
      sanitizedLog: raw,
      mode: InferenceMode.HYBRID_ALLOWED,
      preprocessing: parsed.metadata,
      securitySummary: [],
      explicitCloudConsent: false,
    })
  );
});
