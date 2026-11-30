import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ConfidenceLevel,
  ErrorCategory,
  SecretCategory,
  SeverityLevel,
  StepPriority,
  type StructuredDiagnosis,
} from '../core/domain/types';
import {
  detectSensitiveData,
  validateSafeCustomRegex,
} from '../processing/detection/secretDetector';
import { parseLogContent } from '../processing/parser/logParser';
import {
  addManualRedactionFindings,
  applyRedactions,
  buildCloudSafeLog,
  collapseRepetitiveProse,
  summarizeSecurityFindings,
} from '../processing/redaction/redactionEngine';
import {
  buildNumberedLogWindow,
  groundDiagnosisEvidence,
} from '../processing/windowing/logWindowing';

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

test('preserves exact line numbers when redacting multiline PEM private keys', () => {
  const log = [
    '2026-11-18T14:22:01.000Z INFO  [entrypoint] Loading TLS key',
    '-----BEGIN RSA PRIVATE KEY-----',
    'MIIEpAIBAAKCAQEAsyntheticKeyMaterialLineOne000000000000000000000',
    'SyntheticKeyMaterialLineTwo1111111111111111111111111111111111111',
    '-----END RSA PRIVATE KEY-----',
    '2026-11-18T14:22:01.210Z ERROR [server] Error: listen EADDRINUSE 0.0.0.0:8080',
  ].join('\n');

  const findings = detectSensitiveData(log);
  assert.ok(findings.some((f) => f.category === SecretCategory.PRIVATE_KEY));

  const redacted = applyRedactions(log, findings);
  const rawLines = log.split('\n');
  const sanitizedLines = redacted.sanitizedLog.split('\n');

  assert.equal(sanitizedLines.length, rawLines.length);
  assert.equal(redacted.sanitizedLog.includes('BEGIN RSA PRIVATE KEY'), false);
  assert.equal(redacted.sanitizedLog.includes('syntheticKeyMaterialLineOne'), false);
  assert.ok(sanitizedLines[1].includes('[REDACTED_PRIVATE_KEY_001]'));
  assert.ok(sanitizedLines[2].includes('[REDACTED_PRIVATE_KEY_001_CONT]'));
  assert.ok(sanitizedLines[5].includes('listen EADDRINUSE'));
});

test('redacts capture group value rather than key name when value matches key prefix (password=password)', () => {
  const log = 'Auth config failed: password=password and secret=secret_prod_9988';
  const findings = detectSensitiveData(log);
  const redacted = applyRedactions(log, findings);

  assert.ok(redacted.sanitizedLog.includes('password=[REDACTED_PASSWORD_001]'));
  assert.ok(redacted.sanitizedLog.includes('secret=[REDACTED_PASSWORD_002]'));
  assert.equal(redacted.sanitizedLog.includes('=password'), false);
  assert.equal(redacted.sanitizedLog.includes('secret_prod_9988'), false);
});

test('detects Firebase App Check debug tokens and URL query secrets while ignoring null/asterisk placeholders', () => {
  const debugUuid = '123a4567-b89c-12d3-e456-789012345678';
  const log = [
    `D DebugAppCheckProvider: AppCheck debug token: "${debugUuid}"`,
    'GET https://api.example.com/v1/items?access_token=tok_live_secret_987654321&limit=10',
    'Config check: password=null secret=********',
  ].join('\n');

  const findings = detectSensitiveData(log);
  const redacted = applyRedactions(log, findings);

  assert.equal(redacted.sanitizedLog.includes(debugUuid), false);
  assert.equal(redacted.sanitizedLog.includes('tok_live_secret_987654321'), false);
  assert.ok(redacted.sanitizedLog.includes('password=null'));
  assert.ok(redacted.sanitizedLog.includes('secret=********'));
});

test('auto-remasks locally restored secrets in buildCloudSafeLog unless explicitly marked isFalsePositive', () => {
  const log = 'Connecting to 10.0.0.5 with password=SyntheticSecretValue';
  const findings = detectSensitiveData(log);
  assert.equal(findings.length, 2);

  // Restore both locally, but mark ONLY the private IP as a benign false positive
  const edited = findings.map((f) =>
    f.category === SecretCategory.PRIVATE_IP
      ? { ...f, isRedacted: false, isFalsePositive: true }
      : { ...f, isRedacted: false, isFalsePositive: false, customPlaceholder: '[DB_PASS_REDACTED]' }
  );

  const localPreview = applyRedactions(log, edited);
  assert.ok(localPreview.sanitizedLog.includes('10.0.0.5'));
  assert.ok(localPreview.sanitizedLog.includes('SyntheticSecretValue'));
  assert.equal(localPreview.restoredCount, 1);
  assert.equal(localPreview.falsePositiveCount, 1);

  const cloudPayload = buildCloudSafeLog(log, edited);
  assert.ok(cloudPayload.includes('10.0.0.5'));
  assert.equal(cloudPayload.includes('SyntheticSecretValue'), false);
  assert.ok(cloudPayload.includes('[DB_PASS_REDACTED]'));

  const summary = summarizeSecurityFindings(edited);
  assert.equal(summary.length, 1);
  assert.equal(summary[0].category, SecretCategory.PASSWORD);
});

test('addManualRedactionFindings masks undetected custom strings with referential placeholders without breaking existing spans', () => {
  const log =
    'Tenant acme-corp-prod-99 failed auth with password=SyntheticPassValue for acme-corp-prod-99 (peer beta-corp-42)';
  const initial = detectSensitiveData(log);
  assert.equal(initial.length, 1);

  const step1 = addManualRedactionFindings(log, initial, 'acme-corp-prod-99');
  assert.equal(step1.length, 3);
  const withManual = addManualRedactionFindings(log, step1, 'beta-corp-42');
  assert.equal(withManual.length, 4);

  const redacted = applyRedactions(log, withManual);
  assert.equal(redacted.sanitizedLog.includes('acme-corp-prod-99'), false);
  assert.equal(redacted.sanitizedLog.includes('beta-corp-42'), false);
  assert.equal(redacted.sanitizedLog.includes('SyntheticPassValue'), false);
  // Both occurrences of acme-corp-prod-99 share _001; distinct beta-corp-42 gets _002
  const manual001Matches = redacted.sanitizedLog.match(/\[REDACTED_MANUAL_001\]/g) ?? [];
  assert.equal(manual001Matches.length, 2);
  assert.ok(redacted.sanitizedLog.includes('[REDACTED_MANUAL_002]'));
});

test('detectSensitiveData assigns referential placeholders so identical IPs/tokens correlate across lines while distinct values stay distinct', () => {
  const log = [
    '2026-11-28T10:00:01Z DEBUG Connecting to 10.24.8.14:5432',
    '2026-11-28T10:00:04Z ERROR ECONNREFUSED 10.24.8.14:5432',
    '2026-11-28T10:00:05Z INFO  Failover target 10.24.9.55:5432',
  ].join('\n');

  const findings = detectSensitiveData(log);
  const redacted = applyRedactions(log, findings);
  const lines = redacted.sanitizedLog.split('\n');

  assert.ok(lines[0].includes('[REDACTED_PRIVATE_IP_001]:5432'));
  assert.ok(lines[1].includes('[REDACTED_PRIVATE_IP_001]:5432'));
  assert.ok(lines[2].includes('[REDACTED_PRIVATE_IP_002]:5432'));
});

test('supports custom user regex patterns, survives invalid regex, and never hangs on zero-length matches', () => {
  const log = 'Tenant token TN-998877 failed validation';
  const findings = detectSensitiveData(log, [
    { id: 'c1', label: 'Tenant ID', pattern: 'TN-\\d{6}', enabled: true },
    { id: 'c2', label: 'Broken', pattern: '([unclosed', enabled: true },
    { id: 'c3', label: 'ZeroLength', pattern: 'z*', enabled: true },
    { id: 'c4', label: 'LineAnchor', pattern: '^', enabled: true },
  ]);

  assert.equal(findings.length, 1);
  assert.equal(findings[0].category, SecretCategory.CUSTOM_PATTERN);
  assert.equal(findings[0].originalValue, 'TN-998877');
});

test('buildNumberedLogWindow preserves exact [L<n>] line numbers and groundDiagnosisEvidence drops ungrounded out-of-bounds citations while re-anchoring real lines', () => {
  const lines: string[] = [];
  for (let i = 1; i <= 120; i += 1) {
    if (i === 60) {
      lines.push('2026-11-28T00:00:00Z FATAL DatabaseError: deadlock detected on orders table');
    } else if (i === 61) {
      lines.push('    at OrderRepository.commit (OrderRepository.ts:88:13)');
    } else {
      lines.push(`2026-11-28T00:00:00Z INFO Heartbeat tick ${i} ${'x'.repeat(40)}`);
    }
  }
  const bigLog = lines.join('\n');
  const parsed = parseLogContent(bigLog);
  const windowed = buildNumberedLogWindow(bigLog, parsed.metadata, 2200);

  assert.equal(windowed.wasTruncated, true);
  assert.ok(windowed.windowedLog.includes('[L60] 2026-11-28T00:00:00Z FATAL DatabaseError'));
  assert.ok(windowed.windowedLog.includes('[L61]     at OrderRepository.commit'));

  const rawDiagnosis: StructuredDiagnosis = {
    title: 'Database deadlock',
    summary: 'Deadlock detected.',
    severity: SeverityLevel.CRITICAL,
    category: ErrorCategory.DATABASE,
    probableCauses: [
      {
        title: 'Lock contention',
        explanation: 'Concurrent updates.',
        confidence: ConfidenceLevel.HIGH,
        isHypothesis: false,
      },
    ],
    evidence: [
      {
        startLine: 60,
        endLine: 61,
        explanation: 'In-range line with hallucinated text replaced by verbatim log lines',
        excerpt: '[L60] hallucinated text not in log',
      },
      {
        startLine: 999,
        endLine: 1005,
        explanation: 'Out-of-bounds line with real verbatim text re-anchored to L60',
        excerpt: 'FATAL DatabaseError: deadlock detected on orders table',
      },
      {
        startLine: 999,
        endLine: 1005,
        explanation: 'Out-of-bounds line with completely fabricated excerpt dropped',
        excerpt: 'Completely invented kernel panic that does not exist',
      },
    ],
    recommendedSteps: [
      {
        title: 'Order lock acquisition',
        explanation: 'Acquire locks consistently.',
        priority: StepPriority.IMMEDIATE,
      },
    ],
    missingContext: [],
    securityFindings: [],
    caveats: [],
    undeterminedRootCause: false,
  };

  const grounded = groundDiagnosisEvidence(rawDiagnosis, bigLog);
  assert.equal(grounded.evidence.length, 2);
  assert.equal(grounded.evidence[0].excerpt, `${lines[59]}\n${lines[60]}`);
  assert.equal(grounded.evidence[1].startLine, 60);
  assert.equal(grounded.evidence[1].excerpt, lines[59]);
});

test('detects Cookie headers, Google OAuth ya29, GitHub fine-grained PATs, and Azure AccountKey while ignoring non-secret status words', () => {
  const log = [
    'Cookie: session_id=synth_cookie_val_998877665544',
    'Authorization: Bearer ya29.a0SyntheticGoogleToken1122334455667788',
    'token=github_pat_11AAABBBCCC000111222333444555666',
    'DefaultEndpointsProtocol=https;AccountName=dev;AccountKey=SyntheticAzureAccountKeyBase64Value0011223344==;',
    'Auth status: password=missing secret=expired pwd=invalid real_pwd= RealSecretPass99!',
    'password=RealSecretPass99!',
  ].join('\n');

  const findings = detectSensitiveData(log);
  const redacted = applyRedactions(log, findings);

  assert.equal(redacted.sanitizedLog.includes('synth_cookie_val_998877665544'), false);
  assert.equal(redacted.sanitizedLog.includes('ya29.a0SyntheticGoogleToken'), false);
  assert.equal(redacted.sanitizedLog.includes('github_pat_11AAABBBCCC'), false);
  assert.equal(redacted.sanitizedLog.includes('SyntheticAzureAccountKeyBase64Value'), false);
  assert.equal(redacted.sanitizedLog.includes('RealSecretPass99!'), false);

  // Status words must stay readable for accurate diagnosis
  assert.ok(redacted.sanitizedLog.includes('password=missing'));
  assert.ok(redacted.sanitizedLog.includes('secret=expired'));
  assert.ok(redacted.sanitizedLog.includes('pwd=invalid'));
});

test('validateSafeCustomRegex blocks nested quantifier ReDoS patterns and oversized regexes', () => {
  assert.equal(validateSafeCustomRegex('ORG-\\d{6}').valid, true);
  assert.equal(validateSafeCustomRegex('').valid, false);
  assert.equal(validateSafeCustomRegex('(a+)+$').valid, false);
  assert.equal(validateSafeCustomRegex('([a-z]*)*').valid, false);
  assert.equal(validateSafeCustomRegex('x'.repeat(501)).valid, false);

  // Unsafe custom pattern is skipped cleanly during detectSensitiveData
  const safeFindings = detectSensitiveData('ORG-123456 aaaaaaaaaaaaa!', [
    { id: 'bad_redos', label: 'ReDoS', pattern: '(a+)+$', enabled: true },
    { id: 'good_org', label: 'Org', pattern: 'ORG-\\d{6}', enabled: true },
  ]);
  assert.equal(safeFindings.length, 1);
  assert.equal(safeFindings[0].originalValue, 'ORG-123456');
});

test('collapseRepetitiveProse eliminates quantized 1B LLM sentence repetition loops', () => {
  const repeatedLoop = Array(15)
    .fill('This could be due an error on an external server or an internal error.')
    .join(' ');
  const cleaned = collapseRepetitiveProse(repeatedLoop);
  assert.equal(cleaned, 'This could be due an error on an external server or an internal error.');
});
