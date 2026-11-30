import test from 'node:test';
import assert from 'node:assert/strict';
import type { InvestigationResult } from '../core/domain/investigationTypes';
import {
  executePreparedShare,
  extractCodebasePointersFromEvidence,
  isShareCancellationError,
  prepareAiFixPromptShare,
  prepareEvidenceShare,
  prepareInvestigationResultShare,
} from '../core/services/shareService';
import { detectSensitiveData } from '../processing';

function buildFixtureInvestigation(): InvestigationResult {
  return {
    schemaVersion: 1,
    id: 'inv_share_01',
    createdAt: '2026-11-22T14:00:00.000Z',
    status: 'complete',
    title: 'Database connection pool exhaustion in OrderService',
    severity: 'high',
    summary:
      'OrderService failed with ETIMEDOUT after 5000ms while waiting for an available PostgreSQL connection.',
    aiConfidence: 'medium',
    observedFacts: [
      {
        id: 'fact_1',
        type: 'observed_fact',
        title: 'Pool timeout at line 14',
        text: 'HikariPool-1 timed out after 5000ms with 20/20 active connections.',
        supportingEvidenceIds: ['ev_001'],
        verificationStatus: 'verified_evidence',
      },
    ],
    rootCauseHypotheses: [
      {
        id: 'hyp_1',
        type: 'hypothesis',
        title: 'Long-running unindexed query holding connections',
        text: 'Slow reporting queries may be holding pool connections open under peak load.',
        supportingEvidenceIds: ['ev_001'],
        confidence: 'medium',
        verificationStatus: 'hypothesis_supported',
        verificationNote: 'Check pg_stat_activity for queries running > 5s.',
      },
    ],
    recommendedActions: [
      {
        id: 'act_1',
        type: 'recommendation',
        title: 'Inspect active PostgreSQL queries',
        text: 'Query pg_stat_activity during saturation to identify connection holders.',
        supportingEvidenceIds: ['ev_001'],
        priority: 'immediate',
        verificationStatus: 'verified_evidence',
      },
    ],
    evidence: [
      {
        id: 'ev_001',
        sourceId: 'src_primary',
        sourceName: 'C:\\Users\\engineer\\private_logs\\orders-prod.log',
        lineStart: 14,
        lineEnd: 15,
        excerpt:
          '2026-11-22T13:59:10Z ERROR [OrderService] HikariPool-1 connection is not available, request timed out after 5000ms.\n2026-11-22T13:59:10Z WARN [OrderService] Pool stats total=20, active=20, idle=0, waiting=12',
        category: 'error',
        collectedBy: 'parser',
        verificationStatus: 'valid',
      },
      {
        id: 'ev_002',
        sourceId: 'src_primary',
        sourceName: '/var/log/orders-prod.log',
        lineStart: 42,
        lineEnd: 42,
        excerpt: '2026-11-22T13:59:12Z ERROR [Gateway] HTTP 503 Service Unavailable returned to client',
        category: 'error',
        collectedBy: 'investigator',
        verificationStatus: 'valid',
      },
    ],
    verification: {
      status: 'passed',
      checkedAt: '2026-11-22T14:00:01.000Z',
      checks: [
        {
          id: 'check_evidence_provenance',
          label: 'Evidence ID provenance',
          status: 'passed',
          message: 'All cited evidence IDs exist.',
        },
      ],
    },
    missingContext: ['PostgreSQL slow query log'],
    caveats: ['Evidence validation confirms log citations, not causal proof.'],
    inference: {
      provider: 'firebase-ai-logic-web',
      modelId: 'gemini-4-hydrogen',
      inferenceSource: 'cloud',
      analysisMode: 'cloud',
      requestedAt: '2026-11-22T14:00:00.000Z',
      elapsedMs: 640,
    },
    trace: [],
  };
}

test('prepareInvestigationResultShare excludes raw logs, distinguishes hypotheses from facts, and scrubs any residual secret', () => {
  const inv = buildFixtureInvestigation();
  const leakedRaw = 'password=AccidentalLeakedPassword999';
  inv.summary = `${inv.summary} (${leakedRaw})`;
  const findings = detectSensitiveData(leakedRaw);

  const preview = prepareInvestigationResultShare({
    investigation: inv,
    priorRedactionCount: 3,
    secretFindings: findings,
  });

  assert.equal(preview.kind, 'result');
  assert.equal(preview.mimeType, 'text/markdown');
  assert.equal(preview.evidenceIncludedCount, 2);
  assert.ok(preview.additionalShareRedactions >= 1);
  assert.equal(preview.content.includes('AccidentalLeakedPassword999'), false);

  // Raw log excerpts must NOT be embedded in Share Result
  assert.equal(preview.content.includes('Pool stats total=20, active=20, idle=0, waiting=12'), false);

  // Must clearly distinguish Observed Facts vs AI Hypotheses and never claim proven root cause
  assert.ok(preview.content.includes('## Observed Facts'));
  assert.ok(preview.content.includes('## Root-Cause Hypotheses (AI Estimates — Not Proven Facts)'));
  assert.ok(preview.content.includes('gemini-4-hydrogen'));
  assert.ok(preview.content.includes('Evidence checks passed'));
});

test('prepareEvidenceShare supports all, selected, and single-item exports in .txt and .md with basename-only filenames and exact line numbers', () => {
  const inv = buildFixtureInvestigation();

  // 1. All evidence (.txt)
  const allTxt = prepareEvidenceShare({
    investigation: inv,
    format: 'txt',
    priorRedactionCount: 1,
  });
  assert.equal(allTxt.kind, 'evidence');
  assert.equal(allTxt.evidenceIncludedCount, 2);
  assert.equal(allTxt.omittedEvidenceCount, 0);
  assert.ok(allTxt.filename.endsWith('.txt'));
  assert.equal(allTxt.content.includes('C:\\Users\\engineer'), false);
  assert.equal(allTxt.content.includes('/var/log/'), false);
  assert.ok(allTxt.content.includes('orders-prod.log'));
  assert.ok(allTxt.content.includes('L14-15'));
  assert.ok(allTxt.content.includes('   14 | 2026-11-22T13:59:10Z ERROR'));
  assert.ok(allTxt.content.includes('   15 | 2026-11-22T13:59:10Z WARN'));

  // 2. Selected single evidence item (.md)
  const singleMd = prepareEvidenceShare({
    investigation: inv,
    selectedEvidenceIds: ['ev_002'],
    format: 'md',
  });
  assert.equal(singleMd.evidenceIncludedCount, 1);
  assert.equal(singleMd.omittedEvidenceCount, 1);
  assert.ok(singleMd.filename.endsWith('-ev_002.md'));
  assert.equal(singleMd.mimeType, 'text/markdown');
  assert.ok(singleMd.content.includes('L42'));
  assert.equal(singleMd.content.includes('HikariPool-1'), false);
});

test('isShareCancellationError and executePreparedShare handle user cancellation without reporting false success or error', async () => {
  assert.equal(isShareCancellationError(new Error('Share canceled')), true);
  assert.equal(isShareCancellationError(new DOMException('The user aborted a request.', 'AbortError')), true);
  assert.equal(isShareCancellationError(new Error('Disk full IO failure')), false);

  const inv = buildFixtureInvestigation();
  const preview = prepareInvestigationResultShare({ investigation: inv });

  const originalNavigator = globalThis.navigator;
  try {
    // Mock Web Share API cancelling via AbortError
    Object.defineProperty(globalThis, 'navigator', {
      configurable: true,
      value: {
        share: async () => {
          throw new DOMException('Share dismissed', 'AbortError');
        },
      },
    });

    const cancelledOutcome = await executePreparedShare(preview);
    assert.equal(cancelledOutcome.status, 'cancelled');

    // Mock Web Share API succeeding
    let sharedPayload: { title?: string; text?: string } | undefined;
    Object.defineProperty(globalThis, 'navigator', {
      configurable: true,
      value: {
        share: async (data: { title?: string; text?: string }) => {
          sharedPayload = data;
        },
      },
    });

    const successOutcome = await executePreparedShare(preview);
    assert.equal(successOutcome.status, 'shared');
    assert.equal(sharedPayload?.text, preview.content);
  } finally {
    Object.defineProperty(globalThis, 'navigator', {
      configurable: true,
      value: originalNavigator,
    });
  }
});

test('prepareAiFixPromptShare builds a privacy-safe AI code agent remediation prompt separating facts from hypotheses and toggling sanitized excerpts', async () => {
  const inv = buildFixtureInvestigation();
  // Add a stack frame in ev_001 to verify deterministic codebase pointer extraction
  inv.evidence[0].excerpt +=
    '\n    at OrderRepository.fetchPending (C:\\Users\\engineer\\repo\\src\\orders\\OrderRepository.ts:88:15)';
  const leakedRaw = 'Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0.SflKxwRJSMeKKF2QT4fwpMeJf36POk6yJV_adQssw5c';
  inv.recommendedActions[0].text += ` (${leakedRaw})`;
  const findings = detectSensitiveData(leakedRaw);

  const pointers = extractCodebasePointersFromEvidence(inv.evidence);
  assert.ok(pointers.some((p) => p.includes('OrderRepository.ts:88:15')));
  assert.equal(pointers.some((p) => p.includes('C:\\Users\\engineer')), false);

  // 1. Default mode: includes sanitized excerpts
  const withExcerpts = prepareAiFixPromptShare({
    investigation: inv,
    includeEvidenceExcerpts: true,
    userQuestion: 'Why does checkout hang under load?',
    priorRedactionCount: 2,
    secretFindings: findings,
  });

  assert.equal(withExcerpts.kind, 'fix_prompt');
  assert.equal(withExcerpts.mimeType, 'text/markdown');
  assert.ok(withExcerpts.filename.startsWith('logan-ai-fix-prompt-'));
  assert.equal(withExcerpts.evidenceIncludedCount, 2);
  assert.equal(withExcerpts.omittedEvidenceCount, 0);
  assert.ok(withExcerpts.additionalShareRedactions >= 1);
  assert.equal(withExcerpts.content.includes('SflKxwRJSMeKKF2QT4fwpMeJf36POk6yJV_adQssw5c'), false);
  assert.equal(withExcerpts.content.includes('C:\\Users\\engineer'), false);
  assert.ok(withExcerpts.content.includes('## 2. Codebase Entry Points to Search / Inspect First'));
  assert.ok(withExcerpts.content.includes('OrderRepository.ts:88:15'));
  assert.ok(withExcerpts.content.includes('## 3. Observed Facts (Verified Against Sanitized Log Lines)'));
  assert.ok(withExcerpts.content.includes('## 4. Candidate Root-Cause Hypotheses (Confirm in Source Code Before Editing)'));
  assert.ok(withExcerpts.content.includes('## 6. Sanitized Supporting Log Excerpts'));
  assert.ok(withExcerpts.content.includes('Why does checkout hang under load?'));

  // 2. Diagnosis-only mode: excludes log excerpts
  const diagnosisOnly = prepareAiFixPromptShare({
    investigation: inv,
    includeEvidenceExcerpts: false,
    secretFindings: findings,
  });
  assert.equal(diagnosisOnly.evidenceIncludedCount, 0);
  assert.equal(diagnosisOnly.omittedEvidenceCount, 2);
  assert.equal(diagnosisOnly.content.includes('## 6. Sanitized Supporting Log Excerpts'), false);

  // 3. Web Share API handles fix_prompt cleanly
  const originalNavigator = globalThis.navigator;
  try {
    let sharedText = '';
    Object.defineProperty(globalThis, 'navigator', {
      configurable: true,
      value: {
        share: async (data: { title?: string; text?: string }) => {
          sharedText = data.text || '';
        },
      },
    });
    const shareRes = await executePreparedShare(withExcerpts);
    assert.equal(shareRes.status, 'shared');
    assert.equal(sharedText, withExcerpts.content);
  } finally {
    Object.defineProperty(globalThis, 'navigator', {
      configurable: true,
      value: originalNavigator,
    });
  }

  // Secret-Leak Prevention logger hardening guidance must be included when secretFindings exist
  assert.ok(
    withExcerpts.content.includes(
      '## Secret-Leak Prevention (Fix the Logger Leak Alongside the Crash)'
    )
  );
});
