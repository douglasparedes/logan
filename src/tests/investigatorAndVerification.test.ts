import 'fake-indexeddb/auto';
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildVerifiedLocalModelInvestigation,
  executeLocalInvestigation,
} from '../ai/investigator/localInvestigator';
import {
  runCloudInvestigationLoop,
  type CloudInvestigationSession,
  type CloudTurnOutput,
} from '../ai/investigator/cloudInvestigator';
import {
  DEFAULT_APP_SETTINGS,
  DEFAULT_REMOTE_AI_CONFIG,
  InferenceMode,
  InferenceSource,
  RuntimeAvailabilityStatus,
  SecretCategory,
} from '../core/domain/types';
import { LoganAIError } from '../core/interfaces/ai';
import {
  buildSavedAnalysisBundle,
  hydrateSavedAnalysisRecord,
  mergePulledCloudHistory,
} from '../core/services/analysisWorkflowService';
import {
  buildSanitizedExportPayload,
  formatDiagnosisAsMarkdown,
} from '../core/services/exportService';
import { LoganAIService } from '../ai/orchestration/loganAIService';
import {
  getActiveRemoteAiConfig,
  setExternalRemoteAiConfig,
} from '../firebase/firebaseClient';
import type { PlatformAdapter } from '../platform/native-ai/nativeContract';
import {
  applyRedactions,
  buildEvidenceWorkspace,
  detectSensitiveData,
  parseLogContent,
} from '../processing';
import { IndexedDbRepository } from '../storage/repositories/indexedDbRepository';
import { MemoryRepository } from '../storage/repositories/memoryRepository';
import { verifyInvestigationResult } from '../verification';

const SAMPLE_SAN_LOG = [
  '2026-11-21T08:15:00.000Z INFO [ApiServer] req_id=req-100 Starting checkout handler',
  '2026-11-21T08:15:02.450Z ERROR [PaymentClient] req_id=req-100 Upstream returned HTTP 502 after 2450ms (ECONNRESET)',
  '    at PaymentClient.charge (/app/src/paymentClient.ts:77:11)',
  '2026-11-21T08:15:02.460Z WARN [ApiServer] req_id=req-100 Returning degraded error response',
].join('\n');

test('verifyInvestigationResult passes valid citations and mechanical facts without calling any model', () => {
  const workspace = buildEvidenceWorkspace({
    sourceId: 'src_primary',
    sourceName: 'payment.log',
    sanitizedLog: SAMPLE_SAN_LOG,
  });
  const allowedMap = new Map(workspace.initialEvidence.map((e) => [e.id, e]));
  const evId = workspace.initialEvidence[0].id;

  const verified = verifyInvestigationResult({
    draft: {
      id: 'inv_valid_1',
      createdAt: '2026-11-21T08:16:00.000Z',
      status: 'complete',
      title: 'Upstream HTTP 502 ECONNRESET in PaymentClient',
      severity: 'high',
      summary: 'PaymentClient reported HTTP 502 and ECONNRESET after 2450ms.',
      aiConfidence: 'high',
      observedFacts: [
        {
          id: 'fact_1',
          type: 'observed_fact',
          title: 'HTTP 502 after 2450ms',
          text: 'Line 2 logged HTTP 502 and ECONNRESET after 2450ms for req-100.',
          supportingEvidenceIds: [evId],
        },
      ],
      rootCauseHypotheses: [
        {
          id: 'hyp_1',
          type: 'hypothesis',
          title: 'Upstream gateway reset connection',
          text: 'The upstream payment processor may have dropped idle keep-alive sockets.',
          supportingEvidenceIds: [evId],
          confidence: 'medium',
          verificationNote: 'Inspect upstream load balancer idle timeout metrics.',
        },
      ],
      recommendedActions: [
        {
          id: 'act_1',
          type: 'recommendation',
          title: 'Inspect upstream payment gateway logs around 08:15:02Z',
          text: 'Correlate req-100 on the upstream gateway to see why it reset the socket.',
          supportingEvidenceIds: [evId],
          priority: 'immediate',
        },
      ],
      evidence: [...workspace.initialEvidence],
      missingContext: ['Upstream payment processor logs'],
      caveats: [],
      inference: {
        provider: 'firebase-ai-logic-web',
        modelId: 'gemini-4-hydrogen',
        inferenceSource: 'cloud',
        analysisMode: 'cloud',
        requestedAt: '2026-11-21T08:16:00.000Z',
        elapsedMs: 310,
      },
      trace: [],
    },
    workspace,
    allowedEvidenceMap: allowedMap,
  });

  assert.equal(verified.verification.status, 'passed');
  assert.equal(verified.observedFacts[0].verificationStatus, 'verified_evidence');
  assert.equal(verified.rootCauseHypotheses[0].verificationStatus, 'hypothesis_supported');
  assert.equal(verified.rootCauseHypotheses[0].type, 'hypothesis');
});

test('verifyInvestigationResult catches invented evidence IDs, out-of-bounds excerpts, unsupported claims, mechanical conflicts, and leaked secrets', () => {
  const rawWithSecret = `${SAMPLE_SAN_LOG}\n2026-11-21T08:15:03.000Z DEBUG password=UltraSecretDbPass2026`;
  const findings = detectSensitiveData(rawWithSecret);
  const redacted = applyRedactions(rawWithSecret, findings);

  const workspace = buildEvidenceWorkspace({
    sourceId: 'src_primary',
    sourceName: 'payment.log',
    sanitizedLog: redacted.sanitizedLog,
  });
  const allowedMap = new Map(workspace.initialEvidence.map((e) => [e.id, e]));
  const realEv = workspace.initialEvidence[0];

  // Tamper with an evidence item's line range + excerpt to trigger Check B
  const tamperedEv = {
    ...realEv,
    lineStart: 99,
    lineEnd: 105,
    excerpt: 'Fabricated log line that does not exist in source',
  };

  const verified = verifyInvestigationResult({
    draft: {
      id: 'inv_bad_1',
      createdAt: '2026-11-21T08:16:00.000Z',
      status: 'complete',
      title: 'Faulty diagnosis',
      severity: 'high',
      // Echo raw secret in summary to test Check E output secret scrubbing
      summary: 'Summary accidentally echoed UltraSecretDbPass2026 in output.',
      aiConfidence: 'high',
      observedFacts: [
        {
          id: 'fact_invented',
          type: 'observed_fact',
          text: 'Cited a non-existent evidence ID.',
          supportingEvidenceIds: ['ev_999'],
        },
        {
          id: 'fact_uncited',
          type: 'observed_fact',
          text: 'Observed fact with zero supporting evidence citations.',
          supportingEvidenceIds: [],
        },
        {
          id: 'fact_wrong_http',
          type: 'observed_fact',
          // Real evidence has HTTP 502 and 2450ms, NOT HTTP 504 or 9999ms
          text: 'Upstream returned HTTP 504 after 9999ms.',
          supportingEvidenceIds: [realEv.id],
        },
      ],
      rootCauseHypotheses: [
        {
          id: 'hyp_uncited',
          type: 'hypothesis',
          text: 'Pure speculation with no supporting evidence IDs.',
          supportingEvidenceIds: [],
          confidence: 'low',
        },
      ],
      recommendedActions: [
        {
          id: 'act_untested',
          type: 'recommendation',
          text: 'The fix has been applied and already tested in production.',
          supportingEvidenceIds: [],
        },
      ],
      evidence: [tamperedEv],
      missingContext: [],
      caveats: [],
      inference: {
        provider: 'firebase-ai-logic-web',
        modelId: 'gemini-4-hydrogen',
        inferenceSource: 'cloud',
        analysisMode: 'cloud',
        requestedAt: '2026-11-21T08:16:00.000Z',
        elapsedMs: 250,
      },
      trace: [],
    },
    workspace,
    allowedEvidenceMap: allowedMap,
    secretFindings: findings,
  });

  assert.equal(verified.verification.status, 'failed');
  assert.equal(
    verified.observedFacts.find((f) => f.id === 'fact_invented')?.verificationStatus,
    'invalid_citation'
  );
  assert.equal(
    verified.observedFacts.find((f) => f.id === 'fact_uncited')?.verificationStatus,
    'unverified'
  );
  assert.equal(
    verified.observedFacts.find((f) => f.id === 'fact_wrong_http')?.verificationStatus,
    'unverified'
  );
  assert.equal(
    verified.rootCauseHypotheses.find((h) => h.id === 'hyp_uncited')?.verificationStatus,
    'unverified'
  );
  assert.equal(
    verified.recommendedActions.find((a) => a.id === 'act_untested')?.verificationStatus,
    'unverified'
  );
  const factCheck = verified.verification.checks.find((c) => c.id === 'deterministic_fact_validation');
  assert.equal(factCheck?.status, 'failed');
  assert.ok(factCheck?.affectedClaimIds?.includes('fact_wrong_http'));

  // Check E must have scrubbed UltraSecretDbPass2026 from summary!
  assert.equal(verified.summary.includes('UltraSecretDbPass2026'), false);
  const secretCheck = verified.verification.checks.find((c) => c.id === 'output_safety');
  assert.equal(secretCheck?.status, 'warning');
});

test('verifyInvestigationResult validates comma-formatted durations and exact deterministic timestamp deltas while rejecting fabricated ones', () => {
  const logWithDeltas = [
    '2026-11-18T08:12:04.112Z INFO [api-gateway] Booting order-service v2.4.1',
    '2026-11-18T08:12:04.340Z DEBUG [db-pool] Connecting to database',
    '2026-11-18T08:12:07.352Z ERROR [db-pool] Error: connect ECONNREFUSED 127.0.0.1:5432',
    '2026-11-18T08:12:07.401Z WARN [auth-middleware] Retrying upstream token verification',
  ].join('\n');
  const workspace = buildEvidenceWorkspace({
    sourceId: 'src_pg',
    sourceName: 'pg-auth-failure.log',
    sanitizedLog: logWithDeltas,
  });
  const allowedMap = new Map(workspace.initialEvidence.map((e) => [e.id, e]));
  const evId = workspace.initialEvidence[0].id;

  const passed = verifyInvestigationResult({
    draft: {
      id: 'inv_delta_ok',
      createdAt: '2026-11-28T18:00:00.000Z',
      status: 'complete',
      title: 'PostgreSQL connection refused',
      severity: 'critical',
      summary: 'DB pool connection failed 3,012ms after attempt.',
      observedFacts: [
        {
          id: 'fact_delta_1',
          type: 'observed_fact',
          title: 'Boot and pool error timing',
          // 08:12:04.340Z - 08:12:04.112Z = 228ms; 08:12:07.352Z - 08:12:04.340Z = 3,012ms; 08:12:07.401Z - 08:12:07.352Z = 49ms
          text: 'Connecting started 228ms after boot, failed ECONNREFUSED 3,012ms later, followed 49ms later by WARN.',
          supportingEvidenceIds: [evId],
        },
      ],
      rootCauseHypotheses: [],
      recommendedActions: [],
      evidence: [...workspace.initialEvidence],
      missingContext: [],
      caveats: [],
      inference: {
        provider: 'firebase-ai-logic-android',
        modelId: 'gemini-4-carbon',
        inferenceSource: 'cloud',
        analysisMode: 'cloud',
        requestedAt: '2026-11-28T18:00:00.000Z',
        elapsedMs: 4200,
      },
      trace: [],
    },
    workspace,
    allowedEvidenceMap: allowedMap,
  });

  assert.equal(passed.verification.status, 'passed');
  assert.equal(passed.observedFacts[0].verificationStatus, 'verified_evidence');

  const fabricated = verifyInvestigationResult({
    draft: {
      id: 'inv_delta_bad',
      createdAt: '2026-11-28T18:00:00.000Z',
      status: 'complete',
      title: 'PostgreSQL connection refused',
      severity: 'critical',
      summary: 'Summary',
      observedFacts: [
        {
          id: 'fact_delta_fake',
          type: 'observed_fact',
          text: 'Connection timed out after 4,777ms.',
          supportingEvidenceIds: [evId],
        },
      ],
      rootCauseHypotheses: [],
      recommendedActions: [],
      evidence: [...workspace.initialEvidence],
      missingContext: [],
      caveats: [],
      inference: {
        provider: 'firebase-ai-logic-android',
        modelId: 'gemini-4-carbon',
        inferenceSource: 'cloud',
        analysisMode: 'cloud',
        requestedAt: '2026-11-28T18:00:00.000Z',
        elapsedMs: 4200,
      },
      trace: [],
    },
    workspace,
    allowedEvidenceMap: allowedMap,
  });

  assert.equal(fabricated.verification.status, 'failed');
  assert.equal(fabricated.observedFacts[0].verificationStatus, 'unverified');
});

test('verifyInvestigationResult permits stack-frame source line references present in cited logs while rejecting out-of-bounds L-refs', () => {
  const stackLog = [
    '2026-11-18T08:12:07.352Z ERROR [db-pool] Error: connect ECONNREFUSED 127.0.0.1:5432',
    '    at TCPConnectWrap.afterConnect [as oncomplete] (node:net:1607:16)',
  ].join('\n');
  const workspace = buildEvidenceWorkspace({
    sourceId: 'src_stack',
    sourceName: 'stack.log',
    sanitizedLog: stackLog,
  });
  const allowedMap = new Map(workspace.initialEvidence.map((e) => [e.id, e]));
  const evId = workspace.initialEvidence[0].id;

  const validStackLine = verifyInvestigationResult({
    draft: {
      id: 'inv_stack_ok',
      createdAt: '2026-11-28T18:00:00.000Z',
      status: 'complete',
      title: 'ECONNREFUSED in node:net',
      severity: 'critical',
      summary: 'Socket error originated at node:net line 1607.',
      observedFacts: [
        {
          id: 'fact_stack_1',
          type: 'observed_fact',
          text: 'Connection failed in node:net line 1607 with ECONNREFUSED.',
          supportingEvidenceIds: [evId],
        },
      ],
      rootCauseHypotheses: [],
      recommendedActions: [],
      evidence: [...workspace.initialEvidence],
      missingContext: [],
      caveats: [],
      inference: {
        provider: 'firebase-ai-logic-android',
        modelId: 'gemini-4-carbon',
        inferenceSource: 'cloud',
        analysisMode: 'cloud',
        requestedAt: '2026-11-28T18:00:00.000Z',
        elapsedMs: 1200,
      },
      trace: [],
    },
    workspace,
    allowedEvidenceMap: allowedMap,
  });

  assert.equal(validStackLine.verification.status, 'passed');
  assert.equal(validStackLine.observedFacts[0].verificationStatus, 'verified_evidence');

  const fakeLogLine = verifyInvestigationResult({
    draft: {
      id: 'inv_stack_bad',
      createdAt: '2026-11-28T18:00:00.000Z',
      status: 'complete',
      title: 'Out of bounds line ref',
      severity: 'critical',
      summary: 'Summary',
      observedFacts: [
        {
          id: 'fact_stack_bad',
          type: 'observed_fact',
          text: 'Failure occurred at L99 and line 888.',
          supportingEvidenceIds: [evId],
        },
      ],
      rootCauseHypotheses: [],
      recommendedActions: [],
      evidence: [...workspace.initialEvidence],
      missingContext: [],
      caveats: [],
      inference: {
        provider: 'firebase-ai-logic-android',
        modelId: 'gemini-4-carbon',
        inferenceSource: 'cloud',
        analysisMode: 'cloud',
        requestedAt: '2026-11-28T18:00:00.000Z',
        elapsedMs: 1200,
      },
      trace: [],
    },
    workspace,
    allowedEvidenceMap: allowedMap,
  });

  assert.equal(fakeLogLine.verification.status, 'failed');
  assert.equal(fakeLogLine.observedFacts[0].verificationStatus, 'unverified');
});

test('runCloudInvestigationLoop executes multi-step read-only tool loop, records actual inferenceSource, and enforces consent', async () => {
  const parsed = parseLogContent(SAMPLE_SAN_LOG);

  // 1. Rejects missing explicitCloudConsent before creating session
  let factoryCalled = false;
  await assert.rejects(
    () =>
      runCloudInvestigationLoop(
        {
          sanitizedLog: SAMPLE_SAN_LOG,
          cloudSafeLog: SAMPLE_SAN_LOG,
          preprocessing: parsed.metadata,
          securitySummary: [],
          explicitCloudConsent: false,
        },
        () => {
          factoryCalled = true;
          throw new Error('should not be called');
        }
      ),
    (err: unknown) => err instanceof LoganAIError && err.code === 'CLOUD_CONSENT_REQUIRED'
  );
  assert.equal(factoryCalled, false);

  // 2. Multi-step tool execution: search_logs -> read_log_range -> finish_investigation
  let turnIndex = 0;
  let closed = false;
  const progressSteps: string[] = [];

  const mockSession: CloudInvestigationSession = {
    provider: 'firebase-ai-logic-web',
    modelId: 'gemini-4-hydrogen',
    async sendInitialPrompt(): Promise<CloudTurnOutput> {
      return {
        text: '',
        functionCalls: [
          {
            id: 'call_1',
            name: 'search_logs',
            args: { query: 'HTTP 502', shortReason: 'Locate 502 error lines' },
          },
        ],
        inferenceSource: 'cloud',
        modelId: 'gemini-4-hydrogen',
        usageMetadata: { promptTokenCount: 120, candidatesTokenCount: 25, totalTokenCount: 145 },
      };
    },
    async sendToolResponses(responses): Promise<CloudTurnOutput> {
      turnIndex += 1;
      if (turnIndex === 1) {
        assert.equal(responses[0].name, 'search_logs');
        return {
          text: '',
          functionCalls: [
            {
              id: 'call_2',
              name: 'read_log_range',
              args: {
                sourceId: 'src_primary',
                startLine: 1,
                endLine: 4,
                shortReason: 'Read checkout handler failure window',
              },
            },
          ],
          inferenceSource: 'cloud',
          usageMetadata: { promptTokenCount: 160, candidatesTokenCount: 30, totalTokenCount: 190 },
        };
      }

      const mintedResult = responses[0].response.untrustedLogToolResult as {
        evidenceId: string;
      };
      const citedId = mintedResult.evidenceId;

      return {
        text: '',
        functionCalls: [
          {
            id: 'call_3',
            name: 'finish_investigation',
            args: {
              status: 'complete',
              title: 'PaymentClient HTTP 502 ECONNRESET during checkout',
              severity: 'high',
              summary: 'PaymentClient encountered HTTP 502 and ECONNRESET after 2450ms.',
              aiConfidence: 'high',
              observedFacts: [
                {
                  title: 'HTTP 502 ECONNRESET',
                  text: 'PaymentClient failed with HTTP 502 and ECONNRESET after 2450ms.',
                  supportingEvidenceIds: [citedId],
                },
              ],
              rootCauseHypotheses: [
                {
                  title: 'Upstream payment service connection reset',
                  text: 'The upstream payment endpoint reset the TCP connection.',
                  supportingEvidenceIds: [citedId],
                  confidence: 'medium',
                  verificationNote: 'Check upstream payment service health logs.',
                },
              ],
              recommendedActions: [
                {
                  title: 'Check upstream payment gateway logs for req-100',
                  text: 'Inspect upstream error logs at 2026-11-21T08:15:02.450Z.',
                  supportingEvidenceIds: [citedId],
                  priority: 'immediate',
                },
              ],
              missingContext: ['Upstream payment service logs'],
              caveats: [],
              shortReason: 'Concluded investigation with verified citations',
            },
          },
        ],
        inferenceSource: 'cloud',
        usageMetadata: { promptTokenCount: 200, candidatesTokenCount: 90, totalTokenCount: 290 },
      };
    },
    async requestFinalJsonSynthesis(): Promise<CloudTurnOutput> {
      throw new Error('Should not hit step cap in normal 3-step run');
    },
    async close(): Promise<void> {
      closed = true;
    },
  };

  const response = await runCloudInvestigationLoop(
    {
      sourceId: 'src_primary',
      sourceName: 'payment.log',
      sanitizedLog: SAMPLE_SAN_LOG,
      cloudSafeLog: SAMPLE_SAN_LOG,
      preprocessing: parsed.metadata,
      securitySummary: [],
      explicitCloudConsent: true,
      onProgressStep: (step) => progressSteps.push(step.action),
    },
    () => mockSession
  );

  assert.equal(closed, true);
  assert.equal(response.inferenceSource, 'cloud');
  assert.equal(response.modelId, 'gemini-4-hydrogen');
  assert.equal(response.usageMetadata?.totalTokenCount, 625);
  assert.equal(response.result.verification.status, 'passed');
  assert.deepEqual(progressSteps, ['initial_triage', 'search_logs', 'read_log_range', 'finish']);
});

test('runCloudInvestigationLoop synthesizes partial conclusion cleanly when maxSteps is reached', async () => {
  const parsed = parseLogContent(SAMPLE_SAN_LOG);
  let synthRequested = false;

  const capSession: CloudInvestigationSession = {
    provider: 'firebase-ai-logic-web',
    modelId: 'gemini-4-hydrogen',
    async sendInitialPrompt(): Promise<CloudTurnOutput> {
      return {
        text: '',
        functionCalls: [
          {
            name: 'search_logs',
            args: { query: 'ERROR', shortReason: 'Search error lines' },
          },
        ],
        inferenceSource: 'cloud',
      };
    },
    async sendToolResponses(): Promise<CloudTurnOutput> {
      throw new Error('maxSteps=1 should trigger synthesis directly after step 1');
    },
    async requestFinalJsonSynthesis(): Promise<CloudTurnOutput> {
      synthRequested = true;
      return {
        text: JSON.stringify({
          status: 'complete',
          title: 'Step-capped synthesis',
          severity: 'medium',
          summary: 'Synthesized from initial triage evidence.',
          observedFacts: [],
          rootCauseHypotheses: [],
          recommendedActions: [
            {
              title: 'Inspect PaymentClient logs',
              text: 'Check upstream HTTP 502.',
              supportingEvidenceIds: [],
              priority: 'high',
            },
          ],
          missingContext: ['Additional log context beyond step cap'],
          caveats: [],
        }),
        functionCalls: [],
        inferenceSource: 'cloud',
      };
    },
    async close(): Promise<void> {},
  };

  const res = await runCloudInvestigationLoop(
    {
      sanitizedLog: SAMPLE_SAN_LOG,
      cloudSafeLog: SAMPLE_SAN_LOG,
      preprocessing: parsed.metadata,
      securitySummary: [],
      explicitCloudConsent: true,
      maxSteps: 1,
    },
    () => capSession
  );

  assert.equal(synthRequested, true);
  assert.equal(res.result.status, 'partial');
  assert.ok(res.result.caveats.some((c) => c.includes('step tool limit')));
});

test('executeLocalInvestigation enforces strict ONLY_ON_DEVICE behavior without silent cloud fallback', async () => {
  const parsed = parseLogContent(SAMPLE_SAN_LOG);

  const unavailableBrowserAdapter: PlatformAdapter = {
    isNativeAndroid: false,
    getRuntimeStatus: async () => ({
      availability: RuntimeAvailabilityStatus.UNSUPPORTED_DEVICE,
      platform: 'browser-preview',
      localEngine: 'DETERMINISTIC_RULES',
      geminiNanoSupported: false,
      hybridAvailable: false,
      modelName: null,
      modelVersion: null,
      downloadProgressPercent: null,
      statusMessage: 'Gemini Nano is unavailable in standard desktop browsers.',
      lastCheckedAt: new Date().toISOString(),
    }),
    downloadModel: async () => {
      throw new Error('unsupported');
    },
    warmUp: async () => ({ warmedUp: false, latencyMs: 0, message: 'unsupported' }),
    analyze: async () => {
      throw new Error('must not be called when unavailable');
    },
  };

  // Strict local mode rejects when on-device AI is unavailable and deterministic fallback is not requested
  await assert.rejects(
    () =>
      executeLocalInvestigation(
        {
          sanitizedLog: SAMPLE_SAN_LOG,
          preprocessing: parsed.metadata,
          securitySummary: [],
          allowDeterministicFallback: false,
        },
        unavailableBrowserAdapter
      ),
    (err: unknown) => err instanceof LoganAIError && err.code === 'MODEL_UNAVAILABLE'
  );

  // Explicit offline deterministic triage succeeds cleanly and labels DETERMINISTIC_RULES honestly
  const detRes = await executeLocalInvestigation(
    {
      sanitizedLog: SAMPLE_SAN_LOG,
      preprocessing: parsed.metadata,
      securitySummary: [],
      allowDeterministicFallback: true,
    },
    unavailableBrowserAdapter
  );
  assert.equal(detRes.inferenceSource, 'on_device');
  assert.equal(detRes.localEngine, 'DETERMINISTIC_RULES');
  assert.equal(detRes.result.verification.status, 'passed');
});

test('MemoryRepository and IndexedDbRepository persist full InvestigationResult, trace, and verification without raw secrets', async () => {
  const raw = '2026-11-21T08:15:02.450Z ERROR [Auth] api_key=sk_live_secret_token_9876543210 HTTP 502';
  const findings = detectSensitiveData(raw);
  const redactionResult = applyRedactions(raw, findings);
  const parsed = parseLogContent(redactionResult.sanitizedLog);

  const unavailableAdapter: PlatformAdapter = {
    isNativeAndroid: false,
    getRuntimeStatus: async () => ({
      availability: RuntimeAvailabilityStatus.DETERMINISTIC_ONLY,
      platform: 'browser-preview',
      localEngine: 'DETERMINISTIC_RULES',
      geminiNanoSupported: false,
      hybridAvailable: false,
      modelName: null,
      modelVersion: null,
      downloadProgressPercent: null,
      statusMessage: 'Offline deterministic',
      lastCheckedAt: new Date().toISOString(),
    }),
    downloadModel: async () => {
      throw new Error('unused');
    },
    warmUp: async () => ({ warmedUp: false, latencyMs: 0, message: 'unused' }),
    analyze: async () => {
      throw new Error('unused');
    },
  };

  const localInv = await executeLocalInvestigation(
    {
      sourceName: '/var/log/private/auth.log',
      sanitizedLog: redactionResult.sanitizedLog,
      preprocessing: parsed.metadata,
      securitySummary: [{ category: SecretCategory.API_KEY, count: 1, redactedCount: 1 }],
      secretFindings: findings,
      allowDeterministicFallback: true,
    },
    unavailableAdapter
  );

  const bundle = buildSavedAnalysisBundle({
    existingId: 'an_persist_test',
    createdAt: '2026-11-21T09:00:00.000Z',
    sourceName: '/var/log/private/auth.log',
    rawLog: raw,
    findings,
    redactionResult,
    activeResult: {
      diagnosis: {
        title: localInv.result.title,
        summary: localInv.result.summary,
        severity: 'high' as never,
        category: 'Network' as never,
        probableCauses: [],
        evidence: [],
        recommendedSteps: [],
        missingContext: [],
        securityFindings: [],
        caveats: [],
        undeterminedRootCause: true,
      },
      investigation: localInv.result,
      sourceName: 'auth.log',
      inferenceSource: InferenceSource.LOCAL_RULES,
      localEngine: 'DETERMINISTIC_RULES',
      modeUsed: InferenceMode.LOCAL_ONLY,
      elapsedMs: localInv.elapsedMs,
      modelName: localInv.modelId ?? null,
      isSampleData: false,
      caveatNotice: null,
    },
    userQuestion: 'Why did auth fail?',
    saveOriginalLogsLocally: false,
  });

  // Verify raw secret and directory paths are never persisted
  const serialized = JSON.stringify(bundle);
  assert.equal(serialized.includes('sk_live_secret_token_9876543210'), false);
  assert.equal(serialized.includes('/var/log/private'), false);
  assert.equal(bundle.saved.sourceName, 'auth.log');

  for (const repo of [new MemoryRepository(), new IndexedDbRepository()]) {
    await repo.saveAnalysis(bundle.saved, bundle.redactionRecords);
    const loaded = await repo.getAnalysisById('an_persist_test');
    assert.ok(loaded);
    const hydrated = hydrateSavedAnalysisRecord(bundle.saved, loaded);
    assert.ok(hydrated.result.investigation);
    assert.equal(hydrated.result.investigation.verification.status, localInv.result.verification.status);
    assert.ok(hydrated.result.investigation.trace.length >= 2);
    assert.equal(hydrated.resolved.sourceName, 'auth.log');
  }
});

test('runCloudInvestigationLoop activates 10-step deep-reasoning budget and guidance when gemini-4-carbon is selected', async () => {
  const parsed = parseLogContent(SAMPLE_SAN_LOG);
  let capturedPrompt = '';

  const carbonSession: CloudInvestigationSession = {
    provider: 'firebase-ai-logic-android',
    modelId: 'gemini-4-carbon',
    async sendInitialPrompt(prompt: string): Promise<CloudTurnOutput> {
      capturedPrompt = prompt;
      return {
        text: '',
        functionCalls: [
          {
            id: 'c_finish',
            name: 'finish_investigation',
            args: {
              status: 'complete',
              title: 'Deep Carbon analysis of HTTP 502 ECONNRESET',
              severity: 'high',
              summary: 'PaymentClient experienced ECONNRESET and HTTP 502 after 2450ms.',
              aiConfidence: 'high',
              observedFacts: [
                {
                  title: 'Upstream 502 failure',
                  text: 'PaymentClient failed with HTTP 502 and ECONNRESET.',
                  supportingEvidenceIds: ['ev_001'],
                },
              ],
              rootCauseHypotheses: [
                {
                  title: 'Keep-alive socket reuse race with upstream idle timeout',
                  text: 'Client reused an idle keep-alive socket just as upstream closed it.',
                  supportingEvidenceIds: ['ev_001'],
                  confidence: 'medium',
                  verificationNote: 'Compare client keepAliveMsecs with upstream keepalive_timeout.',
                },
              ],
              recommendedActions: [
                {
                  title: 'Inspect HTTP agent keep-alive settings',
                  text: 'Ensure client socket idle timeout is shorter than upstream load balancer timeout.',
                  supportingEvidenceIds: ['ev_001'],
                  priority: 'high',
                },
              ],
              missingContext: ['Upstream load balancer idle timeout config'],
              caveats: [],
              shortReason: 'Completed deep multi-hypothesis analysis',
            },
          },
        ],
        inferenceSource: 'cloud',
        modelId: 'gemini-4-carbon',
        usageMetadata: {
          promptTokenCount: 240,
          candidatesTokenCount: 95,
          thoughtsTokenCount: 180,
          totalTokenCount: 515,
        },
      };
    },
    async sendToolResponses(): Promise<CloudTurnOutput> {
      throw new Error('unexpected');
    },
    async requestFinalJsonSynthesis(): Promise<CloudTurnOutput> {
      throw new Error('unexpected');
    },
    async close(): Promise<void> {},
  };

  const response = await runCloudInvestigationLoop(
    {
      sourceId: 'src_primary',
      sourceName: 'payment.log',
      sanitizedLog: SAMPLE_SAN_LOG,
      cloudSafeLog: SAMPLE_SAN_LOG,
      preprocessing: parsed.metadata,
      securitySummary: [],
      explicitCloudConsent: true,
      preferredModelId: 'gemini-4-carbon',
    },
    () => carbonSession
  );

  assert.ok(capturedPrompt.includes('at most 10 read-only tool steps'));
  assert.ok(capturedPrompt.includes('Advanced deep-reasoning protocol (Gemini 4 Carbon):'));
  assert.equal(response.modelId, 'gemini-4-carbon');
  assert.equal(response.result.inference.modelId, 'gemini-4-carbon');
  assert.equal(response.usageMetadata?.thoughtsTokenCount, 180);
  assert.equal(response.result.inference.usageMetadata?.thoughtsTokenCount, 180);
  assert.equal(response.result.verification.status, 'passed');
});

test('buildVerifiedLocalModelInvestigation, setExternalRemoteAiConfig, and mergePulledCloudHistory preserve verified local citations and cloud preferences', async () => {
  const parsed = parseLogContent(SAMPLE_SAN_LOG);
  const rawNanoJson = JSON.stringify({
    status: 'complete',
    title: 'Upstream HTTP 502 ECONNRESET in PaymentClient',
    severity: 'high',
    summary: 'PaymentClient failed with HTTP 502 and ECONNRESET after 2450ms.',
    aiConfidence: 'high',
    observedFacts: [
      {
        title: 'HTTP 502 error',
        text: 'PaymentClient logged HTTP 502 and ECONNRESET after 2450ms.',
        supportingEvidenceIds: ['ev_001'],
        confidence: 'high',
      },
    ],
    rootCauseHypotheses: [
      {
        title: 'Upstream socket reset',
        text: 'Payment gateway closed the TCP connection.',
        supportingEvidenceIds: ['ev_001'],
        confidence: 'medium',
        verificationNote: 'Check upstream gateway logs for req-100.',
      },
    ],
    recommendedActions: [
      {
        title: 'Check PaymentClient retry backoff',
        text: 'Inspect /app/src/paymentClient.ts:77.',
        supportingEvidenceIds: ['ev_001'],
        priority: 'high',
      },
    ],
    missingContext: ['Upstream gateway logs'],
    caveats: [],
  });

  const localVerified = buildVerifiedLocalModelInvestigation({
    rawJsonText: rawNanoJson,
    request: {
      sourceId: 'src_primary',
      sourceName: 'payment.log',
      sanitizedLog: SAMPLE_SAN_LOG,
      preprocessing: parsed.metadata,
      securitySummary: [],
    },
    provider: 'firebase-ai-logic',
    modelId: 'gemini-nano-chrome',
    localEngine: 'CHROME_GEMINI_NANO',
    requestedAt: '2026-11-28T19:00:00.000Z',
    elapsedMs: 140,
  });

  assert.ok(localVerified);
  assert.equal(localVerified.verification.status, 'passed');
  assert.equal(localVerified.observedFacts[0].verificationStatus, 'verified_evidence');

  // External Android Remote Config sync updates JS cache cleanly and restores default afterward
  setExternalRemoteAiConfig({
    ...DEFAULT_REMOTE_AI_CONFIG,
    cloudModelName: 'gemini-4-carbon',
    temperature: 0.15,
    promptGuidance: 'Prioritize DB pool checks',
    source: 'remote',
  });
  assert.equal(getActiveRemoteAiConfig().cloudModelName, 'gemini-4-carbon');
  assert.equal(getActiveRemoteAiConfig().temperature, 0.15);
  assert.equal(getActiveRemoteAiConfig().promptGuidance, 'Prioritize DB pool checks');
  setExternalRemoteAiConfig({ ...DEFAULT_REMOTE_AI_CONFIG });

  // mergePulledCloudHistory syncs preferredCloudModel alongside customPatterns
  const repo = new MemoryRepository();
  const merged = await mergePulledCloudHistory({
    repo,
    currentSettings: { ...DEFAULT_APP_SETTINGS },
    cloudAnalyses: [],
    cloudPrefs: {
      preferredCloudModel: 'gemini-4-carbon',
      customPatterns: [{ id: 'pat_1', label: 'Org ID', pattern: 'ORG-\\d+', enabled: true }],
    },
  });
  assert.ok(merged);
  assert.equal(merged.preferredCloudModel, 'gemini-4-carbon');
  assert.equal(merged.customPatterns.length, 1);
});

test('never leaks locally restored secrets into saved diagnosis, Firestore-ready bundle, or Markdown/JSON exports, and supports grounded offline follow-up Q&A', async () => {
  const raw =
    '2026-11-28T10:00:00Z ERROR [Checkout] Failed connecting with password=RestoredLocalSecret99! on req_id=req-555';
  // Simulate user clicking "Restore locally" (isRedacted: false, isFalsePositive: false)
  const findings = detectSensitiveData(raw).map((f) => ({
    ...f,
    isRedacted: false,
    isFalsePositive: false,
  }));
  const localPreview = applyRedactions(raw, findings);
  assert.ok(localPreview.sanitizedLog.includes('RestoredLocalSecret99!'));

  const bundle = buildSavedAnalysisBundle({
    existingId: 'an_restored_leak_guard',
    createdAt: '2026-11-28T10:01:00Z',
    sourceName: 'checkout.log',
    rawLog: raw,
    findings,
    redactionResult: localPreview,
    activeResult: {
      diagnosis: {
        title: 'Auth error RestoredLocalSecret99!',
        summary: 'Failed with password=RestoredLocalSecret99!',
        severity: 'high' as never,
        category: 'Database' as never,
        probableCauses: [],
        evidence: [
          {
            startLine: 1,
            endLine: 1,
            explanation: 'Line 1',
            excerpt: localPreview.sanitizedLog,
          },
        ],
        recommendedSteps: [],
        missingContext: [],
        securityFindings: [],
        caveats: [],
        undeterminedRootCause: false,
      },
      inferenceSource: InferenceSource.LOCAL_RULES,
      localEngine: 'DETERMINISTIC_RULES',
      modeUsed: InferenceMode.LOCAL_ONLY,
      elapsedMs: 12,
      modelName: 'logan-deterministic-rules-v1',
      isSampleData: false,
      caveatNotice: null,
    },
    userQuestion: 'Why did password=RestoredLocalSecret99! fail?',
    saveOriginalLogsLocally: true,
  });

  // Saved sanitized fields must NEVER contain the locally restored secret
  assert.equal(bundle.saved.sanitizedLog.includes('RestoredLocalSecret99!'), false);
  assert.equal(bundle.saved.title.includes('RestoredLocalSecret99!'), false);
  assert.equal(bundle.saved.diagnosis.summary.includes('RestoredLocalSecret99!'), false);
  assert.equal(bundle.saved.diagnosis.evidence[0].excerpt.includes('RestoredLocalSecret99!'), false);
  assert.equal(bundle.saved.userQuestion?.includes('RestoredLocalSecret99!'), false);
  // Local-only originalLog IS preserved because saveOriginalLogsLocally=true
  assert.ok(bundle.saved.originalLog?.includes('RestoredLocalSecret99!'));

  const hydrated = hydrateSavedAnalysisRecord(bundle.saved, {
    analysis: bundle.saved,
    redactions: bundle.redactionRecords,
  });
  assert.ok(hydrated.reconstructedFindings.length >= 1);

  const md = formatDiagnosisAsMarkdown({
    title: hydrated.result.diagnosis.title,
    sanitizedLog: hydrated.redactionResult.sanitizedLog,
    result: hydrated.result,
    secretFindings: hydrated.reconstructedFindings,
  });
  const json = buildSanitizedExportPayload({
    title: hydrated.result.diagnosis.title,
    sanitizedLog: hydrated.redactionResult.sanitizedLog,
    result: hydrated.result,
    secretFindings: hydrated.reconstructedFindings,
  });
  assert.equal(md.includes('RestoredLocalSecret99!'), false);
  assert.equal(json.includes('RestoredLocalSecret99!'), false);

  // Backticked fabricated identifier in observed_fact is rejected by Check D
  const ws = buildEvidenceWorkspace({
    sourceId: 'src_primary',
    sourceName: 'payment.log',
    sanitizedLog: SAMPLE_SAN_LOG,
  });
  const evId = ws.initialEvidence[0].id;
  const badIdentResult = verifyInvestigationResult({
    draft: {
      id: 'inv_bad_ident',
      createdAt: '2026-11-28T10:02:00Z',
      status: 'complete',
      title: 'Hallucinated file',
      severity: 'high',
      summary: 'Summary',
      observedFacts: [
        {
          id: 'fact_fake_file',
          type: 'observed_fact',
          text: 'Crash occurred inside `nonExistentBillingModule.ts` handler.',
          supportingEvidenceIds: [evId],
        },
      ],
      rootCauseHypotheses: [],
      recommendedActions: [],
      evidence: [...ws.initialEvidence],
      missingContext: [],
      caveats: [],
      inference: {
        provider: 'test',
        inferenceSource: 'cloud',
        analysisMode: 'cloud',
      },
      trace: [],
    },
    workspace: ws,
    allowedEvidenceMap: new Map(ws.initialEvidence.map((e) => [e.id, e])),
  });
  assert.equal(badIdentResult.verification.status, 'failed');
  assert.equal(badIdentResult.observedFacts[0].verificationStatus, 'unverified');

  // Grounded offline Follow-Up Q&A answers from sanitized log and scrubs secrets
  const aiService = new LoganAIService();
  const qa = await aiService.askFollowUpQuestion({
    question: 'What happened on req-100 in PaymentClient?',
    sanitizedLog: SAMPLE_SAN_LOG,
    sourceName: 'payment.log',
    allowCloud: false,
  });
  assert.equal(qa.source, 'local');
  assert.ok(qa.answer.includes('502') || qa.answer.includes('PaymentClient'));
  assert.ok(qa.citedEvidenceIds.length >= 1);
});
