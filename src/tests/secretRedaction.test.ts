import test from 'node:test';
import assert from 'node:assert/strict';
import { SecretCategory } from '../core/domain/types';
import { detectSensitiveData } from '../processing/detection/secretDetector';
import { applyRedactions, summarizeSecurityFindings } from '../processing/redaction/redactionEngine';

test('detects JWT, DB URL, API key, email, and private IP without leaking in sanitized output', () => {
  const syntheticJwt =
    'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiJzeW50aGV0aWNfdXNlciJ9.synthetic_sig_123456';
  const log = [
    `Authorization: Bearer ${syntheticJwt}`,
    'DATABASE_URL=postgresql://admin:SynthPass123@db.internal:5432/app',
    'x-api-key=synthetic_key_abcdef123456',
    'User: dev.tester@example.com from 192.168.1.44',
  ].join('\n');

  const findings = detectSensitiveData(log);
  assert.ok(findings.length >= 4);
  assert.ok(findings.some((f) => f.category === SecretCategory.JWT));
  assert.ok(findings.some((f) => f.category === SecretCategory.DATABASE_URL));
  assert.ok(findings.some((f) => f.category === SecretCategory.EMAIL));
  assert.ok(findings.some((f) => f.category === SecretCategory.PRIVATE_IP));

  const redacted = applyRedactions(log, findings);
  assert.equal(redacted.sanitizedLog.includes(syntheticJwt), false);
  assert.equal(redacted.sanitizedLog.includes('SynthPass123'), false);
  assert.equal(redacted.sanitizedLog.includes('synthetic_key_abcdef123456'), false);
  assert.equal(redacted.sanitizedLog.includes('dev.tester@example.com'), false);
  assert.equal(redacted.sanitizedLog.includes('192.168.1.44'), false);
  assert.equal(redacted.sanitizedLog.split('\n').length, 4);
});

test('supports restoring a single finding and custom placeholder edits', () => {
  const log = 'Connecting to 10.0.0.5 with password=SyntheticSecretValue';
  const findings = detectSensitiveData(log);
  assert.equal(findings.length, 2);

  const edited = findings.map((f) =>
    f.category === SecretCategory.PRIVATE_IP
      ? { ...f, isRedacted: false }
      : { ...f, customPlaceholder: '[DB_PASS_REDACTED]' }
  );

  const result = applyRedactions(log, edited);
  assert.ok(result.sanitizedLog.includes('10.0.0.5'));
  assert.ok(result.sanitizedLog.includes('[DB_PASS_REDACTED]'));
  assert.equal(result.sanitizedLog.includes('SyntheticSecretValue'), false);
  assert.equal(result.activeRedactionCount, 1);
  assert.equal(result.restoredCount, 1);

  const summary = summarizeSecurityFindings(edited);
  assert.equal(summary.length, 2);
});

test('supports custom user regex patterns and survives invalid regex safely', () => {
  const log = 'Tenant token TN-998877 failed validation';
  const findings = detectSensitiveData(log, [
    { id: 'c1', label: 'Tenant ID', pattern: 'TN-\\d{6}', enabled: true },
    { id: 'c2', label: 'Broken', pattern: '([unclosed', enabled: true },
  ]);

  assert.equal(findings.length, 1);
  assert.equal(findings[0].category, SecretCategory.CUSTOM_PATTERN);
  assert.equal(findings[0].originalValue, 'TN-998877');
});
