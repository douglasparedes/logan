import {
  GoogleAIBackend,
  InferenceMode as FirebaseInferenceMode,
  InferenceSource as FirebaseInferenceSource,
  Schema,
  getAI,
  getGenerativeModel,
  type FunctionDeclarationsTool,
  type Part as FirebasePart,
} from 'firebase/ai';
import { GoogleGenAI, Type as GenAiType, type FunctionDeclaration as GenAiFunctionDeclaration } from '@google/genai';
import {
  INVESTIGATION_SCHEMA_VERSION,
  type CloudInvestigationRequest,
  type CloudInvestigationResponse,
  type InvestigationUsageMetadata,
} from '../../core/domain/investigationTypes';
import {
  DEFAULT_REMOTE_AI_CONFIG,
  isCarbonDeepModel,
} from '../../core/domain/types';
import { LoganAIError } from '../../core/interfaces/ai';
import {
  configureFirebaseRuntime,
  getActiveRemoteAiConfig,
  getConfiguredFirebaseApp,
} from '../../firebase/firebaseClient';
import type { LoganAiNativePlugin } from '../../platform/native-ai/nativeContract';
import {
  DEFAULT_INVESTIGATOR_LIMITS,
  InvestigatorToolRuntime,
  buildEvidenceWorkspace,
  buildInitialCloudTriageBundle,
} from '../../processing';
import { verifyInvestigationResult } from '../../verification/verificationEngine';
import { mapGeminiError, parseDiagnosisJsonResiliently } from '../gemini/geminiApiClient';
import {
  INVESTIGATOR_SYSTEM_INSTRUCTION,
  buildCloudInvestigatorUserPrompt,
  buildFinalSynthesisPrompt,
} from '../prompts/investigatorPrompts';
import { validateModelInvestigationDraft } from '../schemas/investigationSchema';

export const DEFAULT_INVESTIGATOR_CLOUD_MODEL = 'gemini-4-hydrogen';

export interface CloudFunctionCall {
  id?: string;
  name: string;
  args: Record<string, unknown>;
}

export interface CloudFunctionResponseInput {
  id?: string;
  name: string;
  response: Record<string, unknown>;
}

export interface CloudTurnOutput {
  text: string;
  functionCalls: CloudFunctionCall[];
  inferenceSource: 'on_device' | 'cloud';
  modelId?: string;
  usageMetadata?: InvestigationUsageMetadata;
}

export interface CloudInvestigationSession {
  readonly provider: string;
  readonly modelId: string;
  sendInitialPrompt(prompt: string, signal?: AbortSignal): Promise<CloudTurnOutput>;
  sendToolResponses(
    responses: CloudFunctionResponseInput[],
    signal?: AbortSignal
  ): Promise<CloudTurnOutput>;
  requestFinalJsonSynthesis(prompt: string, signal?: AbortSignal): Promise<CloudTurnOutput>;
  close(): Promise<void>;
}

const FIREBASE_CLAIM_ITEM_SCHEMA = Schema.object({
  properties: {
    title: Schema.string({ description: 'Short headline for the claim' }),
    text: Schema.string({ description: 'Clear technical statement' }),
    supportingEvidenceIds: Schema.array({
      items: Schema.string({ description: 'Application-minted evidence ID such as ev_001' }),
    }),
    contradictingEvidenceIds: Schema.array({
      items: Schema.string({ description: 'Contradicting evidence ID if present' }),
    }),
    confidence: Schema.enumString({ enum: ['low', 'medium', 'high'] }),
    priority: Schema.enumString({ enum: ['immediate', 'high', 'medium', 'low'] }),
    verificationNote: Schema.string({
      description: 'What check or log evidence would confirm or disprove this hypothesis',
    }),
  },
  optionalProperties: [
    'title',
    'contradictingEvidenceIds',
    'confidence',
    'priority',
    'verificationNote',
  ],
});

export const FIREBASE_FINISH_INVESTIGATION_SCHEMA = Schema.object({
  properties: {
    status: Schema.enumString({
      enum: ['complete', 'partial', 'insufficient_evidence'],
    }),
    title: Schema.string({ description: 'Concise diagnosis title' }),
    severity: Schema.enumString({
      enum: ['critical', 'high', 'medium', 'low', 'info', 'unknown'],
    }),
    summary: Schema.string({ description: 'Concise technical summary of findings' }),
    aiConfidence: Schema.enumString({ enum: ['low', 'medium', 'high'] }),
    observedFacts: Schema.array({ items: FIREBASE_CLAIM_ITEM_SCHEMA }),
    rootCauseHypotheses: Schema.array({ items: FIREBASE_CLAIM_ITEM_SCHEMA }),
    recommendedActions: Schema.array({ items: FIREBASE_CLAIM_ITEM_SCHEMA }),
    missingContext: Schema.array({ items: Schema.string() }),
    caveats: Schema.array({ items: Schema.string() }),
    shortReason: Schema.string({ description: 'Short operational completion summary' }),
  },
  optionalProperties: ['aiConfidence', 'missingContext', 'caveats', 'shortReason'],
});

export const FIREBASE_INVESTIGATOR_TOOLS: FunctionDeclarationsTool = {
  functionDeclarations: [
    {
      name: 'search_logs',
      description:
        'Search across the sanitized log by text query, keywords, error code, exception name, request/correlation ID, service, log level, or ISO time window. Returns line pointers only (inspect lines with read_log_range before citing).',
      parameters: Schema.object({
        properties: {
          sourceId: Schema.string({ description: 'Source identifier (e.g. src_primary)' }),
          query: Schema.string({ description: 'Substring to search for' }),
          keywords: Schema.array({ items: Schema.string() }),
          errorCode: Schema.string(),
          exceptionName: Schema.string(),
          requestId: Schema.string(),
          correlationId: Schema.string(),
          service: Schema.string(),
          level: Schema.enumString({
            enum: ['TRACE', 'DEBUG', 'INFO', 'WARN', 'ERROR', 'FATAL'],
          }),
          startTime: Schema.string({ description: 'ISO start timestamp' }),
          endTime: Schema.string({ description: 'ISO end timestamp' }),
          reason: Schema.string({ description: 'Short operational reason for trace' }),
        },
        optionalProperties: [
          'sourceId',
          'query',
          'keywords',
          'errorCode',
          'exceptionName',
          'requestId',
          'correlationId',
          'service',
          'level',
          'startTime',
          'endTime',
          'reason',
        ],
      }),
    },
    {
      name: 'read_log_range',
      description:
        'Read numbered sanitized log lines for a bounded 1-based line range and mint a citable evidenceId.',
      parameters: Schema.object({
        properties: {
          sourceId: Schema.string({ description: 'Source identifier such as src_primary' }),
          startLine: Schema.integer({ description: '1-based start line (inclusive)' }),
          endLine: Schema.integer({ description: '1-based end line (inclusive, max 60 lines)' }),
          reason: Schema.string({ description: 'Short operational reason for trace' }),
        },
        optionalProperties: ['reason'],
      }),
    },
    {
      name: 'inspect_stacktrace',
      description:
        'Inspect a parsed stack trace by stacktraceId or lineNumber, returning exception type, frames, file/function names, chained causes, and a citable evidenceId.',
      parameters: Schema.object({
        properties: {
          sourceId: Schema.string(),
          stacktraceId: Schema.string({ description: 'Stack trace ID from index (e.g. st_1)' }),
          lineNumber: Schema.integer({ description: '1-based line number near the stack trace' }),
          reason: Schema.string({ description: 'Short operational reason for trace' }),
        },
        optionalProperties: ['sourceId', 'stacktraceId', 'lineNumber', 'reason'],
      }),
    },
    {
      name: 'correlate_events',
      description:
        'Find log events deterministically related by requestId, correlationId, processId, threadId, service, errorCode, exceptionName, or bounded time proximity around a line.',
      parameters: Schema.object({
        properties: {
          sourceId: Schema.string(),
          requestId: Schema.string(),
          correlationId: Schema.string(),
          processId: Schema.string(),
          threadId: Schema.string(),
          service: Schema.string(),
          aroundLine: Schema.integer(),
          windowSeconds: Schema.integer(),
          errorCode: Schema.string(),
          exceptionName: Schema.string(),
          reason: Schema.string(),
        },
        optionalProperties: [
          'sourceId',
          'requestId',
          'correlationId',
          'processId',
          'threadId',
          'service',
          'aroundLine',
          'windowSeconds',
          'errorCode',
          'exceptionName',
          'reason',
        ],
      }),
    },
    {
      name: 'extract_event_facts',
      description:
        'Deterministically extract timestamps, HTTP status codes, error codes, timeout durations (ms), request/correlation IDs, process/thread IDs, and retry counts from a line range.',
      parameters: Schema.object({
        properties: {
          sourceId: Schema.string(),
          startLine: Schema.integer(),
          endLine: Schema.integer(),
          reason: Schema.string(),
        },
        optionalProperties: ['reason'],
      }),
    },
    {
      name: 'finish_investigation',
      description:
        'Conclude the investigation and submit structured observedFacts, rootCauseHypotheses, recommendedActions, missingContext, and caveats citing valid evidenceIds.',
      parameters: FIREBASE_FINISH_INVESTIGATION_SCHEMA,
    },
  ],
};

const GENAI_CLAIM_SCHEMA = {
  type: GenAiType.OBJECT,
  properties: {
    title: { type: GenAiType.STRING },
    text: { type: GenAiType.STRING },
    supportingEvidenceIds: {
      type: GenAiType.ARRAY,
      items: { type: GenAiType.STRING },
    },
    contradictingEvidenceIds: {
      type: GenAiType.ARRAY,
      items: { type: GenAiType.STRING },
    },
    confidence: { type: GenAiType.STRING, enum: ['low', 'medium', 'high'] },
    priority: { type: GenAiType.STRING, enum: ['immediate', 'high', 'medium', 'low'] },
    verificationNote: { type: GenAiType.STRING },
  },
  required: ['text', 'supportingEvidenceIds'],
};

const GENAI_INVESTIGATOR_DECLARATIONS: GenAiFunctionDeclaration[] = [
  {
    name: 'search_logs',
    description:
      'Search across the sanitized log by query, keywords, errorCode, exceptionName, requestId, correlationId, service, level, or ISO time window.',
    parameters: {
      type: GenAiType.OBJECT,
      properties: {
        sourceId: { type: GenAiType.STRING },
        query: { type: GenAiType.STRING },
        keywords: { type: GenAiType.ARRAY, items: { type: GenAiType.STRING } },
        errorCode: { type: GenAiType.STRING },
        exceptionName: { type: GenAiType.STRING },
        requestId: { type: GenAiType.STRING },
        correlationId: { type: GenAiType.STRING },
        service: { type: GenAiType.STRING },
        level: { type: GenAiType.STRING },
        startTime: { type: GenAiType.STRING },
        endTime: { type: GenAiType.STRING },
        reason: { type: GenAiType.STRING },
      },
    },
  },
  {
    name: 'read_log_range',
    description: 'Read a bounded 1-based sanitized line range and mint a citable evidenceId.',
    parameters: {
      type: GenAiType.OBJECT,
      properties: {
        sourceId: { type: GenAiType.STRING },
        startLine: { type: GenAiType.INTEGER },
        endLine: { type: GenAiType.INTEGER },
        reason: { type: GenAiType.STRING },
      },
      required: ['sourceId', 'startLine', 'endLine'],
    },
  },
  {
    name: 'inspect_stacktrace',
    description: 'Inspect a parsed stack trace and mint a citable evidenceId.',
    parameters: {
      type: GenAiType.OBJECT,
      properties: {
        sourceId: { type: GenAiType.STRING },
        stacktraceId: { type: GenAiType.STRING },
        lineNumber: { type: GenAiType.INTEGER },
        reason: { type: GenAiType.STRING },
      },
    },
  },
  {
    name: 'correlate_events',
    description: 'Find deterministically correlated events by ID, service, code, or time window.',
    parameters: {
      type: GenAiType.OBJECT,
      properties: {
        sourceId: { type: GenAiType.STRING },
        requestId: { type: GenAiType.STRING },
        correlationId: { type: GenAiType.STRING },
        processId: { type: GenAiType.STRING },
        threadId: { type: GenAiType.STRING },
        service: { type: GenAiType.STRING },
        aroundLine: { type: GenAiType.INTEGER },
        windowSeconds: { type: GenAiType.INTEGER },
        errorCode: { type: GenAiType.STRING },
        exceptionName: { type: GenAiType.STRING },
        reason: { type: GenAiType.STRING },
      },
    },
  },
  {
    name: 'extract_event_facts',
    description: 'Deterministically extract structured facts from a line range.',
    parameters: {
      type: GenAiType.OBJECT,
      properties: {
        sourceId: { type: GenAiType.STRING },
        startLine: { type: GenAiType.INTEGER },
        endLine: { type: GenAiType.INTEGER },
        reason: { type: GenAiType.STRING },
      },
      required: ['sourceId', 'startLine', 'endLine'],
    },
  },
  {
    name: 'finish_investigation',
    description: 'Finish the investigation with structured observedFacts, hypotheses, and actions.',
    parameters: {
      type: GenAiType.OBJECT,
      properties: {
        status: { type: GenAiType.STRING, enum: ['complete', 'partial', 'insufficient_evidence'] },
        title: { type: GenAiType.STRING },
        severity: {
          type: GenAiType.STRING,
          enum: ['critical', 'high', 'medium', 'low', 'info', 'unknown'],
        },
        summary: { type: GenAiType.STRING },
        aiConfidence: { type: GenAiType.STRING, enum: ['low', 'medium', 'high'] },
        observedFacts: { type: GenAiType.ARRAY, items: GENAI_CLAIM_SCHEMA },
        rootCauseHypotheses: { type: GenAiType.ARRAY, items: GENAI_CLAIM_SCHEMA },
        recommendedActions: { type: GenAiType.ARRAY, items: GENAI_CLAIM_SCHEMA },
        missingContext: { type: GenAiType.ARRAY, items: { type: GenAiType.STRING } },
        caveats: { type: GenAiType.ARRAY, items: { type: GenAiType.STRING } },
        shortReason: { type: GenAiType.STRING },
      },
      required: [
        'status',
        'title',
        'severity',
        'summary',
        'observedFacts',
        'rootCauseHypotheses',
        'recommendedActions',
      ],
    },
  },
];

function accumulateUsage(
  target: InvestigationUsageMetadata,
  incoming?: InvestigationUsageMetadata
): void {
  if (!incoming) return;
  if (typeof incoming.promptTokenCount === 'number') {
    target.promptTokenCount = (target.promptTokenCount ?? 0) + incoming.promptTokenCount;
  }
  if (typeof incoming.candidatesTokenCount === 'number') {
    target.candidatesTokenCount =
      (target.candidatesTokenCount ?? 0) + incoming.candidatesTokenCount;
  }
  if (typeof incoming.thoughtsTokenCount === 'number') {
    target.thoughtsTokenCount =
      (target.thoughtsTokenCount ?? 0) + incoming.thoughtsTokenCount;
  }
  if (typeof incoming.totalTokenCount === 'number') {
    target.totalTokenCount = (target.totalTokenCount ?? 0) + incoming.totalTokenCount;
  }
}

/**
 * Firebase AI Logic Web cloud session using strict `ONLY_IN_CLOUD` inference mode
 * and limited-use App Check token replay protection.
 */
export async function createFirebaseWebCloudSession(
  modelId: string
): Promise<CloudInvestigationSession> {
  const app = getConfiguredFirebaseApp() ?? (await configureFirebaseRuntime());
  if (!app) {
    throw new LoganAIError(
      'MODEL_UNAVAILABLE',
      'Firebase Web configuration is required for Firebase AI Logic cloud investigation.'
    );
  }

  const remoteCfg = getActiveRemoteAiConfig();
  const isCarbon = isCarbonDeepModel(modelId);

  const ai = getAI(app, {
    backend: new GoogleAIBackend(),
    useLimitedUseAppCheckTokens: true,
  });

  const toolModel = getGenerativeModel(ai, {
    mode: FirebaseInferenceMode.ONLY_IN_CLOUD,
    inCloudParams: {
      model: modelId,
      tools: [FIREBASE_INVESTIGATOR_TOOLS],
      systemInstruction: INVESTIGATOR_SYSTEM_INSTRUCTION,
      ...(isCarbon
        ? {}
        : {
            generationConfig: {
              temperature: remoteCfg.temperature,
            },
          }),
    },
  });

  const synthesisModel = getGenerativeModel(ai, {
    mode: FirebaseInferenceMode.ONLY_IN_CLOUD,
    inCloudParams: {
      model: modelId,
      systemInstruction: INVESTIGATOR_SYSTEM_INSTRUCTION,
      generationConfig: {
        temperature: remoteCfg.temperature,
        responseMimeType: 'application/json',
        responseSchema: FIREBASE_FINISH_INVESTIGATION_SCHEMA,
      },
    },
  });

  const chat = toolModel.startChat();

  const mapResponse = (res: Awaited<ReturnType<typeof chat.sendMessage>>['response']): CloudTurnOutput => {
    let text = '';
    try {
      text = res.text() || '';
    } catch {
      text = '';
    }

    let rawCalls: ReturnType<typeof res.functionCalls> = undefined;
    try {
      rawCalls = res.functionCalls();
    } catch {
      rawCalls = undefined;
    }

    const functionCalls: CloudFunctionCall[] = (rawCalls ?? []).map((fc) => ({
      ...(fc.id ? { id: fc.id } : {}),
      name: fc.name,
      args: (fc.args && typeof fc.args === 'object' ? fc.args : {}) as Record<string, unknown>,
    }));

    // Record actual inference source returned by the Firebase AI Logic SDK
    const inferenceSource: 'on_device' | 'cloud' =
      res.inferenceSource === FirebaseInferenceSource.ON_DEVICE ? 'on_device' : 'cloud';

    const rawUsage = res.usageMetadata as
      | (typeof res.usageMetadata & { thoughtsTokenCount?: number })
      | undefined;
    const usageMetadata: InvestigationUsageMetadata | undefined = rawUsage
      ? {
          promptTokenCount: rawUsage.promptTokenCount,
          candidatesTokenCount: rawUsage.candidatesTokenCount,
          ...(typeof rawUsage.thoughtsTokenCount === 'number'
            ? { thoughtsTokenCount: rawUsage.thoughtsTokenCount }
            : {}),
          totalTokenCount: rawUsage.totalTokenCount,
        }
      : undefined;

    return {
      text,
      functionCalls,
      inferenceSource,
      modelId,
      usageMetadata,
    };
  };

  return {
    provider: 'firebase-ai-logic',
    modelId,
    async sendInitialPrompt(prompt: string, signal?: AbortSignal): Promise<CloudTurnOutput> {
      try {
        const result = await chat.sendMessage(prompt, { signal });
        return mapResponse(result.response);
      } catch (err) {
        throw mapGeminiError(err);
      }
    },
    async sendToolResponses(
      responses: CloudFunctionResponseInput[],
      signal?: AbortSignal
    ): Promise<CloudTurnOutput> {
      try {
        const parts: FirebasePart[] = responses.map((r) => ({
          type: 'functionResponse',
          functionResponse: {
            ...(r.id ? { id: r.id } : {}),
            name: r.name,
            response: r.response,
          },
        }));
        const result = await chat.sendMessage(parts, { signal });
        return mapResponse(result.response);
      } catch (err) {
        throw mapGeminiError(err);
      }
    },
    async requestFinalJsonSynthesis(
      prompt: string,
      signal?: AbortSignal
    ): Promise<CloudTurnOutput> {
      try {
        const history = await chat.getHistory();
        const result = await synthesisModel.generateContent(
          {
            contents: [
              ...history,
              {
                role: 'user',
                parts: [{ type: 'text', text: prompt }],
              },
            ],
          },
          { signal }
        );
        return mapResponse(result.response);
      } catch (err) {
        throw mapGeminiError(err);
      }
    },
    async close(): Promise<void> {
      // No-op for Web HTTP chat session
    },
  };
}

/**
 * Android native Firebase AI Logic cloud session via `LoganAiPlugin`.
 * Uses native Android `Firebase.ai` (`ONLY_IN_CLOUD`) + Play Integrity / Debug App Check.
 */
export function createAndroidNativeCloudSession(
  plugin: LoganAiNativePlugin,
  modelId: string
): CloudInvestigationSession {
  let sessionId: string | null = null;

  return {
    provider: 'firebase-ai-logic-android',
    modelId,
    async sendInitialPrompt(prompt: string, signal?: AbortSignal): Promise<CloudTurnOutput> {
      if (!plugin.cloudStartSession) {
        throw new LoganAIError(
          'NATIVE_PLUGIN_UNAVAILABLE',
          'Native Android cloud investigator bridge is unavailable.'
        );
      }
      if (signal?.aborted) {
        throw new LoganAIError('ABORTED', 'Investigation was cancelled by the user.');
      }
      const res = await plugin.cloudStartSession({
        modelName: modelId,
        systemInstruction: INVESTIGATOR_SYSTEM_INSTRUCTION,
        userPrompt: prompt,
        explicitCloudConsent: true,
      });
      sessionId = res.sessionId;
      return {
        text: res.text || '',
        functionCalls: res.functionCalls || [],
        inferenceSource: res.inferenceSource === 'ON_DEVICE' ? 'on_device' : 'cloud',
        modelId: res.modelName || modelId,
        usageMetadata: res.usageMetadata,
      };
    },
    async sendToolResponses(
      responses: CloudFunctionResponseInput[],
      signal?: AbortSignal
    ): Promise<CloudTurnOutput> {
      if (!plugin.cloudSendToolResponses || !sessionId) {
        throw new LoganAIError(
          'NATIVE_PLUGIN_UNAVAILABLE',
          'Active native cloud investigation session is unavailable.'
        );
      }
      if (signal?.aborted) {
        throw new LoganAIError('ABORTED', 'Investigation was cancelled by the user.');
      }
      const res = await plugin.cloudSendToolResponses({
        sessionId,
        toolResponses: responses,
      });
      return {
        text: res.text || '',
        functionCalls: res.functionCalls || [],
        inferenceSource: res.inferenceSource === 'ON_DEVICE' ? 'on_device' : 'cloud',
        modelId: res.modelName || modelId,
        usageMetadata: res.usageMetadata,
      };
    },
    async requestFinalJsonSynthesis(
      prompt: string,
      signal?: AbortSignal
    ): Promise<CloudTurnOutput> {
      if (!plugin.cloudSendToolResponses || !sessionId) {
        throw new LoganAIError(
          'NATIVE_PLUGIN_UNAVAILABLE',
          'Active native cloud investigation session is unavailable.'
        );
      }
      if (signal?.aborted) {
        throw new LoganAIError('ABORTED', 'Investigation was cancelled by the user.');
      }
      const res = await plugin.cloudSendToolResponses({
        sessionId,
        toolResponses: [],
        forceFinishPrompt: prompt,
      });
      return {
        text: res.text || '',
        functionCalls: res.functionCalls || [],
        inferenceSource: res.inferenceSource === 'ON_DEVICE' ? 'on_device' : 'cloud',
        modelId: res.modelName || modelId,
        usageMetadata: res.usageMetadata,
      };
    },
    async close(): Promise<void> {
      if (sessionId && plugin.cloudCloseSession) {
        const toClose = sessionId;
        sessionId = null;
        await plugin.cloudCloseSession({ sessionId: toClose }).catch(() => undefined);
      }
    },
  };
}

/**
 * Standalone Gemini Developer API session (used only when Firebase AI Logic is unconfigured
 * and the developer explicitly configured a standalone Gemini API key).
 */
export function createGeminiApiCloudSession(
  apiKey: string,
  modelId: string
): CloudInvestigationSession {
  const cleanKey = apiKey.trim();
  if (!cleanKey) {
    throw new LoganAIError('MODEL_UNAVAILABLE', 'Gemini API key is empty.');
  }

  const remoteCfg = getActiveRemoteAiConfig();
  const isCarbon = isCarbonDeepModel(modelId);
  const ai = new GoogleGenAI({ apiKey: cleanKey });
  const chat = ai.chats.create({
    model: modelId,
    config: {
      systemInstruction: INVESTIGATOR_SYSTEM_INSTRUCTION,
      tools: [{ functionDeclarations: GENAI_INVESTIGATOR_DECLARATIONS }],
      ...(isCarbon ? {} : { temperature: remoteCfg.temperature }),
    },
  });

  const mapGenAiResp = (
    resp: Awaited<ReturnType<typeof chat.sendMessage>>
  ): CloudTurnOutput => {
    const functionCalls: CloudFunctionCall[] = (resp.functionCalls ?? []).map((fc) => ({
      ...(fc.id ? { id: fc.id } : {}),
      name: fc.name || '',
      args: (fc.args && typeof fc.args === 'object' ? fc.args : {}) as Record<string, unknown>,
    }));

    const rawUsage = resp.usageMetadata as
      | (typeof resp.usageMetadata & { thoughtsTokenCount?: number })
      | undefined;
    const usageMetadata: InvestigationUsageMetadata | undefined = rawUsage
      ? {
          promptTokenCount: rawUsage.promptTokenCount,
          candidatesTokenCount: rawUsage.candidatesTokenCount,
          ...(typeof rawUsage.thoughtsTokenCount === 'number'
            ? { thoughtsTokenCount: rawUsage.thoughtsTokenCount }
            : {}),
          totalTokenCount: rawUsage.totalTokenCount,
        }
      : undefined;

    return {
      text: resp.text || '',
      functionCalls,
      inferenceSource: 'cloud',
      modelId: resp.modelVersion || modelId,
      usageMetadata,
    };
  };

  return {
    provider: 'gemini-developer-api',
    modelId,
    async sendInitialPrompt(prompt: string, signal?: AbortSignal): Promise<CloudTurnOutput> {
      try {
        const resp = await chat.sendMessage({
          message: prompt,
          config: { abortSignal: signal },
        });
        return mapGenAiResp(resp);
      } catch (err) {
        throw mapGeminiError(err);
      }
    },
    async sendToolResponses(
      responses: CloudFunctionResponseInput[],
      signal?: AbortSignal
    ): Promise<CloudTurnOutput> {
      try {
        const parts = responses.map((r) => ({
          functionResponse: {
            ...(r.id ? { id: r.id } : {}),
            name: r.name,
            response: r.response,
          },
        }));
        const resp = await chat.sendMessage({
          message: parts,
          config: { abortSignal: signal },
        });
        return mapGenAiResp(resp);
      } catch (err) {
        throw mapGeminiError(err);
      }
    },
    async requestFinalJsonSynthesis(
      prompt: string,
      signal?: AbortSignal
    ): Promise<CloudTurnOutput> {
      try {
        const resp = await chat.sendMessage({
          message: prompt,
          config: {
            abortSignal: signal,
            tools: [],
            temperature: remoteCfg.temperature,
            responseMimeType: 'application/json',
          },
        });
        return mapGenAiResp(resp);
      } catch (err) {
        throw mapGeminiError(err);
      }
    },
    async close(): Promise<void> {
      // No-op
    },
  };
}

/**
 * Controlled multi-step Cloud Investigator orchestrator.
 * Operates exclusively on `request.cloudSafeLog`, bounds tool steps, prevents duplicate reads,
 * protects against prompt injection, and validates all citations deterministically.
 */
export async function runCloudInvestigationLoop(
  request: CloudInvestigationRequest,
  sessionFactory: () => Promise<CloudInvestigationSession> | CloudInvestigationSession
): Promise<CloudInvestigationResponse> {
  if (request.signal?.aborted) {
    throw new LoganAIError('ABORTED', 'Cloud investigation was cancelled by the user.');
  }

  if (!request.explicitCloudConsent) {
    throw new LoganAIError(
      'CLOUD_CONSENT_REQUIRED',
      'Explicit user confirmation is required before sending sanitized evidence for cloud investigation.'
    );
  }

  const remoteCfg = getActiveRemoteAiConfig();
  const requestedAt = new Date().toISOString();
  const started = performance.now();

  const safeLog = request.cloudSafeLog ?? request.sanitizedLog;
  const workspace = buildEvidenceWorkspace({
    sourceId: request.sourceId || 'src_primary',
    sourceName: request.sourceName || 'pasted-log.txt',
    sanitizedLog: safeLog,
    comparison: request.comparisonLog
      ? {
          sourceId: request.comparisonLog.sourceId,
          sourceName: request.comparisonLog.sourceName,
          sanitizedLog: request.comparisonLog.cloudSafeLog,
        }
      : undefined,
  });

  const primary = workspace.sources.get(workspace.primarySourceId)!;
  if (primary.isEmpty) {
    const elapsedMs = Math.max(1, Math.round(performance.now() - started));
    const emptyResult = verifyInvestigationResult({
      draft: {
        schemaVersion: INVESTIGATION_SCHEMA_VERSION,
        id: `inv_${Date.now()}_empty`,
        createdAt: requestedAt,
        status: 'insufficient_evidence',
        title: 'Empty log input',
        severity: 'unknown',
        summary: 'No log lines were provided; skipped outbound cloud request.',
        aiConfidence: 'low',
        observedFacts: [],
        rootCauseHypotheses: [],
        recommendedActions: [
          {
            id: 'act_1',
            type: 'recommendation',
            title: 'Provide application log lines',
            text: 'Paste or import non-empty log lines around the incident before starting cloud investigation.',
            supportingEvidenceIds: [],
            priority: 'immediate',
          },
        ],
        evidence: [],
        missingContext: ['Non-empty application log output'],
        caveats: ['Cloud request was not sent because the input log was empty.'],
        inference: {
          provider: 'logan-local-guard',
          modelId: request.preferredModelId || remoteCfg.cloudModelName || DEFAULT_REMOTE_AI_CONFIG.cloudModelName,
          inferenceSource: 'on_device',
          analysisMode: 'cloud',
          requestedAt,
          elapsedMs,
        },
        trace: [
          {
            id: 'step_0',
            stepNumber: 0,
            action: 'initial_triage',
            shortReason: 'Detected empty log input (0 lines); skipped outbound cloud call.',
            returnedEvidenceIds: [],
            completedAt: requestedAt,
          },
        ],
      },
      workspace,
      allowedEvidenceMap: new Map(),
      secretFindings: request.secretFindings,
      customPatterns: request.customPatterns,
    });

    return {
      provider: 'logan-local-guard',
      modelId: emptyResult.inference.modelId,
      inferenceSource: 'on_device',
      analysisMode: 'cloud',
      requestedAt,
      elapsedMs,
      result: emptyResult,
    };
  }

  const requestedModelId =
    request.preferredModelId?.trim() ||
    remoteCfg.cloudModelName ||
    DEFAULT_REMOTE_AI_CONFIG.cloudModelName;
  const deepReasoning = isCarbonDeepModel(requestedModelId);
  const defaultStepBudget = deepReasoning ? 10 : DEFAULT_INVESTIGATOR_LIMITS.maxSteps;

  const maxSteps = Math.max(
    1,
    Math.min(12, request.maxSteps ?? defaultStepBudget)
  );
  const runtime = new InvestigatorToolRuntime(workspace, { maxSteps });
  const initialTrace = runtime.getTrace()[0];
  if (initialTrace) {
    request.onProgressStep?.(initialTrace);
  }

  const triageBundle = buildInitialCloudTriageBundle(workspace);
  const initialPrompt = buildCloudInvestigatorUserPrompt({
    triageBundle,
    preprocessing: request.preprocessing,
    userQuestion: request.userQuestion,
    maxSteps,
    deepReasoning,
    extraGuidance: remoteCfg.promptGuidance,
  });

  const session = await sessionFactory();
  const aggregatedUsage: InvestigationUsageMetadata = {};
  let actualInferenceSource: 'on_device' | 'cloud' = 'cloud';
  let actualModelId = session.modelId;
  let rawFinalPayload: Record<string, unknown> | null = null;
  let reachedStepCapWithoutFinish = false;

  try {
    let turn = await session.sendInitialPrompt(initialPrompt, request.signal);
    actualInferenceSource = turn.inferenceSource;
    if (turn.modelId) actualModelId = turn.modelId;
    accumulateUsage(aggregatedUsage, turn.usageMetadata);

    let loopGuard = 0;
    while (loopGuard <= maxSteps + 1) {
      loopGuard += 1;
      if (request.signal?.aborted) {
        throw new LoganAIError('ABORTED', 'Cloud investigation was cancelled by the user.');
      }

      if (turn.functionCalls.length > 0) {
        const toolResponses: CloudFunctionResponseInput[] = [];
        let finishedInThisTurn = false;

        for (const call of turn.functionCalls) {
          const outcome = runtime.executeToolCall(call.name, call.args);
          if (outcome.traceStep) {
            request.onProgressStep?.(outcome.traceStep);
          }

          if (outcome.finished && outcome.finishPayload) {
            rawFinalPayload = outcome.finishPayload as Record<string, unknown>;
            finishedInThisTurn = true;
            break;
          }

          toolResponses.push({
            ...(call.id ? { id: call.id } : {}),
            name: call.name,
            response: {
              untrustedLogToolResult: outcome.responsePayload,
            },
          });
        }

        if (finishedInThisTurn) {
          break;
        }

        if (runtime.getRemainingSteps() <= 0) {
          reachedStepCapWithoutFinish = true;
          const allowedIds = Array.from(runtime.getAllowedEvidenceMap().keys());
          const synthTurn = await session.requestFinalJsonSynthesis(
            buildFinalSynthesisPrompt(allowedIds),
            request.signal
          );
          actualInferenceSource = synthTurn.inferenceSource;
          if (synthTurn.modelId) actualModelId = synthTurn.modelId;
          accumulateUsage(aggregatedUsage, synthTurn.usageMetadata);

          const finishStep = runtime.recordManualFinishStep(
            `Reached step limit (${maxSteps}); synthesized findings from ${allowedIds.length} collected evidence item(s).`
          );
          request.onProgressStep?.(finishStep);

          if (synthTurn.functionCalls.length > 0) {
            const finishCall = synthTurn.functionCalls.find(
              (fc) => fc.name === 'finish_investigation'
            );
            if (finishCall) {
              rawFinalPayload = finishCall.args;
            }
          }
          if (!rawFinalPayload && synthTurn.text.trim()) {
            rawFinalPayload = parseDiagnosisJsonResiliently(synthTurn.text);
          }
          break;
        }

        turn = await session.sendToolResponses(toolResponses, request.signal);
        actualInferenceSource = turn.inferenceSource;
        if (turn.modelId) actualModelId = turn.modelId;
        accumulateUsage(aggregatedUsage, turn.usageMetadata);
        continue;
      }

      // No function call: model returned direct JSON text response
      if (turn.text && turn.text.trim()) {
        rawFinalPayload = parseDiagnosisJsonResiliently(turn.text);
        const finishStep = runtime.recordManualFinishStep(
          'Completed structured cloud investigation.'
        );
        request.onProgressStep?.(finishStep);
        break;
      }

      // Empty turn with neither function calls nor text
      throw new LoganAIError(
        'INVALID_RESPONSE',
        'Cloud investigator returned an empty turn with no tool request or structured conclusion.'
      );
    }
  } catch (err) {
    throw mapGeminiError(err);
  } finally {
    await session.close();
  }

  if (!rawFinalPayload) {
    throw new LoganAIError(
      'INVALID_RESPONSE',
      'Cloud investigator did not produce a valid structured conclusion.'
    );
  }

  let validated: ReturnType<typeof validateModelInvestigationDraft>;
  try {
    validated = validateModelInvestigationDraft(rawFinalPayload);
  } catch (err) {
    throw new LoganAIError(
      'INVALID_RESPONSE',
      err instanceof Error ? err.message : 'Failed to validate cloud investigation schema.'
    );
  }

  if (!validated.valid || !validated.draft) {
    throw new LoganAIError(
      'INVALID_RESPONSE',
      `Cloud investigation failed schema validation: ${validated.errors.join('; ')}`
    );
  }

  const elapsedMs = Math.max(1, Math.round(performance.now() - started));
  const hasUsage =
    typeof aggregatedUsage.promptTokenCount === 'number' ||
    typeof aggregatedUsage.candidatesTokenCount === 'number' ||
    typeof aggregatedUsage.thoughtsTokenCount === 'number' ||
    typeof aggregatedUsage.totalTokenCount === 'number';

  const caveats = [...validated.draft.caveats];
  if (reachedStepCapWithoutFinish) {
    caveats.push(
      `Investigator reached the configured ${maxSteps}-step tool limit before calling finish_investigation; conclusion reflects evidence gathered up to step ${maxSteps}.`
    );
  }

  const draftStatus =
    reachedStepCapWithoutFinish && validated.draft.status === 'complete'
      ? 'partial'
      : validated.draft.status;

  const verifiedResult = verifyInvestigationResult({
    draft: {
      schemaVersion: INVESTIGATION_SCHEMA_VERSION,
      id: `inv_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      createdAt: requestedAt,
      status: draftStatus,
      title: validated.draft.title,
      severity: validated.draft.severity,
      summary: validated.draft.summary,
      aiConfidence: validated.draft.aiConfidence,
      observedFacts: validated.draft.observedFacts,
      rootCauseHypotheses: validated.draft.rootCauseHypotheses,
      recommendedActions: validated.draft.recommendedActions,
      evidence: runtime.getAllCollectedEvidence(),
      missingContext: validated.draft.missingContext,
      caveats,
      inference: {
        provider: session.provider,
        modelId: actualModelId,
        inferenceSource: actualInferenceSource,
        analysisMode: 'cloud',
        requestedAt,
        elapsedMs,
        ...(hasUsage ? { usageMetadata: aggregatedUsage } : {}),
      },
      trace: runtime.getTrace(),
    },
    workspace,
    allowedEvidenceMap: runtime.getAllowedEvidenceMap(),
    secretFindings: request.secretFindings,
    customPatterns: request.customPatterns,
  });

  const finalResult = workspace.comparison
    ? { ...verifiedResult, comparison: workspace.comparison }
    : verifiedResult;

  return {
    provider: session.provider,
    modelId: actualModelId,
    inferenceSource: actualInferenceSource,
    analysisMode: 'cloud',
    requestedAt,
    elapsedMs,
    ...(hasUsage ? { usageMetadata: aggregatedUsage } : {}),
    result: finalResult,
  };
}
