import test from 'node:test';
import assert from 'node:assert/strict';
import { ErrorCategory, SeverityLevel } from '../core/domain/types';
import { parseLogContent } from '../processing/parser/logParser';
import { tokenizeEvidenceLine } from '../processing/parser/evidenceHighlighter';

test('parses Node.js database connection error and preserves line numbers', () => {
  const log = [
    '2026-11-18T08:12:04.112Z INFO  Booting service',
    '2026-11-18T08:12:07.352Z ERROR Error: connect ECONNREFUSED 10.0.0.12:5432',
    '    at TCPConnectWrap.afterConnect (node:net:1607:16)',
  ].join('\n');

  const { lines, metadata } = parseLogContent(log);
  assert.equal(lines.length, 3);
  assert.equal(lines[0].lineNumber, 1);
  assert.equal(lines[1].level, 'ERROR');
  assert.equal(lines[2].isStackFrame, true);
  assert.equal(metadata.primaryCategory, ErrorCategory.DATABASE);
  assert.equal(metadata.errorLineCount, 1);
  assert.equal(metadata.stackFrameCount, 1);
  assert.equal(metadata.detectedTimestamps, 2);
});

test('parses Python traceback and HTTP 504 timeout', () => {
  const log = [
    '2026-11-18 09:04:41,210 ERROR HTTP/1.1 504 Gateway Timeout',
    'Traceback (most recent call last):',
    '  File "/srv/app/client.py", line 114, in submit_charge',
    'TimeoutError: upstream deadline exceeded',
  ].join('\n');

  const { metadata } = parseLogContent(log);
  assert.ok(metadata.httpStatusCodes.includes(504));
  assert.ok(metadata.exceptions.includes('TimeoutError'));
  assert.equal(metadata.estimatedSeverity, SeverityLevel.HIGH);
});

test('parses Java/Kotlin OutOfMemoryError and Docker OOMKilled', () => {
  const log = [
    '2026-11-18T10:21:18.902Z ERROR java.lang.OutOfMemoryError: Java heap space',
    '    at com.example.BatchAggregator.consume(BatchAggregator.kt:51)',
    '2026-11-18T10:21:19.010Z FATAL Container exited with exit code 137 (OOMKilled)',
  ].join('\n');

  const { metadata } = parseLogContent(log);
  assert.equal(metadata.estimatedSeverity, SeverityLevel.CRITICAL);
  assert.ok(metadata.exceptions.includes('OutOfMemoryError'));
  assert.equal(metadata.primaryCategory, ErrorCategory.DEPLOYMENT);
});

test('groups duplicate errors via deterministic fingerprinting', () => {
  const log = [
    '2026-11-18T10:00:01Z ERROR ECONNREFUSED 10.0.1.5:5432',
    '2026-11-18T10:00:02Z ERROR ECONNREFUSED 10.0.1.6:5432',
  ].join('\n');

  const { metadata } = parseLogContent(log);
  assert.equal(metadata.signals.length, 1);
  assert.equal(metadata.signals[0].occurrences, 2);
});

test('classifies authentication HTTP 401 errors', () => {
  const log = '2026-11-18T11:00:00Z ERROR AuthFilter status: 401 Unauthorized invalid JWT';
  const { metadata } = parseLogContent(log);
  assert.equal(metadata.primaryCategory, ErrorCategory.AUTHENTICATION);
  assert.ok(metadata.httpStatusCodes.includes(401));
});

test('does not promote DEBUG lines over ERROR/FATAL signals in suggestedTitle', () => {
  const log = [
    '2026-11-18T08:12:04.340Z DEBUG [db-pool] Connecting using postgresql://user:pass@db.internal:5432/orders',
    '2026-11-18T08:12:07.352Z ERROR [db-pool] Error: connect ECONNREFUSED 10.24.18.90:5432',
    '2026-11-18T08:12:07.489Z FATAL [server] Unhandled rejection: database pool exhausted',
  ].join('\n');

  const { metadata } = parseLogContent(log);
  assert.equal(metadata.primaryCategory, ErrorCategory.DATABASE);
  assert.equal(metadata.suggestedTitle.includes('DEBUG'), false);
  assert.ok(metadata.signals.some((s) => s.signature === 'ECONNREFUSED'));
});

test('tokenizes evidence lines with subtle error, warn, and redacted markers', () => {
  const line =
    '2026-11-18T08:12:07.352Z ERROR [db-pool] ECONNREFUSED [REDACTED_PRIVATE_IP_002]:5432 WARN 504';
  const tokens = tokenizeEvidenceLine(line);
  assert.ok(tokens.some((t) => t.kind === 'error' && t.text === 'ERROR'));
  assert.ok(tokens.some((t) => t.kind === 'error' && t.text === 'ECONNREFUSED'));
  assert.ok(tokens.some((t) => t.kind === 'redacted' && t.text === '[REDACTED_PRIVATE_IP_002]'));
  assert.ok(tokens.some((t) => t.kind === 'warn' && t.text === 'WARN'));
  assert.equal(tokens.map((t) => t.text).join(''), line);
});
