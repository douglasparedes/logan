import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ConfidenceLevel,
  ErrorCategory,
  InferenceMode,
  InferenceSource,
  SeverityLevel,
  StepPriority,
} from '../core/domain/types';
import { SAMPLE_LOG_FIXTURES } from '../data/sampleLogs';
import {
  parseLogContent,
  detectSensitiveData,
  applyRedactions,
  summarizeSecurityFindings,
  runDeterministicDiagnosis,
  runLocalScanJob,
} from '../processing';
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
  assert.ok(diagnosis.probableCauses[0].evidenceLines?.includes(1));
});

test('all 9 synthetic sample log fixtures scan, preserve line counts, and produce valid deterministic diagnoses', async () => {
  assert.equal(SAMPLE_LOG_FIXTURES.length, 9);
  for (const fixture of SAMPLE_LOG_FIXTURES) {
    const scan = await runLocalScanJob(fixture.content);
    const rawLineCount = fixture.content.replace(/\r\n/g, '\n').split('\n').length;
    const sanitizedLineCount = scan.redaction.sanitizedLog.split('\n').length;

    assert.equal(
      sanitizedLineCount,
      rawLineCount,
      `Fixture ${fixture.id} did not preserve exact line count`
    );
    assert.ok(
      scan.findings.length >= 1,
      `Fixture ${fixture.id} should contain synthetic sensitive data`
    );

    const parsedSanitized = parseLogContent(scan.redaction.sanitizedLog);
    const diagnosis = runDeterministicDiagnosis(
      scan.redaction.sanitizedLog,
      parsedSanitized.lines,
      scan.metadata,
      summarizeSecurityFindings(scan.findings)
    );
    const validation = validateStructuredDiagnosis(diagnosis);
    assert.equal(validation.valid, true, `${fixture.id}: ${validation.errors.join('; ')}`);
  }
});

test('validateStructuredDiagnosis rejects malformed payloads missing explanations or using non-string arrays', () => {
  const invalidPayload = {
    title: 'Broken payload',
    summary: 'Summary',
    severity: SeverityLevel.HIGH,
    category: ErrorCategory.DATABASE,
    probableCauses: [
      {
        title: 'Cause',
        explanation: 'Valid explanation',
        confidence: ConfidenceLevel.HIGH,
        isHypothesis: true,
        evidenceLines: ['not-a-number'],
      },
    ],
    evidence: [{ startLine: 1, endLine: 1, explanation: '', excerpt: 'ERROR line' }],
    recommendedSteps: [{ title: 'Step 1', explanation: '', priority: StepPriority.HIGH }],
    missingContext: [123],
    securityFindings: [],
    caveats: [null],
    undeterminedRootCause: false,
  };

  const result = validateStructuredDiagnosis(invalidPayload);
  assert.equal(result.valid, false);
  assert.ok(result.errors.some((e) => e.includes('evidenceLines')));
  assert.ok(result.errors.some((e) => e.includes('evidence[0].explanation')));
  assert.ok(result.errors.some((e) => e.includes('recommendedSteps[0].explanation')));
  assert.ok(result.errors.some((e) => e.includes('missingContext')));
  assert.ok(result.errors.some((e) => e.includes('caveats')));
});

test('marks undeterminedRootCause when log has insufficient failure markers', () => {
  const raw = 'Application started normally on port 3000';
  const parsed = parseLogContent(raw);
  const diagnosis = runDeterministicDiagnosis(raw, parsed.lines, parsed.metadata, []);
  assert.equal(diagnosis.undeterminedRootCause, true);
  assert.ok(diagnosis.missingContext.length > 0);
});

test('produces tailored deterministic insights for ErrorCategory.CONFIGURATION', () => {
  const raw =
    '2026-11-18T12:00:00Z ERROR [ConfigLoader] Invalid configuration: missing env STRIPE_WEBHOOK_SECRET (ENOENT /etc/app/config.yaml)';
  const parsed = parseLogContent(raw);
  assert.equal(parsed.metadata.primaryCategory, ErrorCategory.CONFIGURATION);
  const diagnosis = runDeterministicDiagnosis(raw, parsed.lines, parsed.metadata, []);
  assert.equal(diagnosis.category, ErrorCategory.CONFIGURATION);
  assert.equal(diagnosis.undeterminedRootCause, false);
  assert.ok(diagnosis.probableCauses.length >= 2);
  assert.ok(diagnosis.recommendedSteps.length >= 2);
});

test('browser adapter honestly reports DETERMINISTIC_RULES and blocks silent cloud usage', async () => {
  const adapter = new BrowserPlatformAdapter();
  const status = await adapter.getRuntimeStatus();
  assert.equal(status.geminiNanoSupported, false);
  assert.equal(status.localEngine, 'DETERMINISTIC_RULES');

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
  assert.equal(result.localEngine, 'DETERMINISTIC_RULES');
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
