import { GoogleGenAI } from '@google/genai';
import {
  ConfidenceLevel,
  DEFAULT_REMOTE_AI_CONFIG,
  ErrorCategory,
  InferenceMode,
  InferenceSource,
  SeverityLevel,
  StepPriority,
  type AnalysisRequest,
  type AnalysisResult,
  type StructuredDiagnosis,
} from '../../core/domain/types';
import { LoganAIError } from '../../core/interfaces/ai';
import { groundDiagnosisEvidence } from '../../processing/windowing/logWindowing';
import { buildDiagnosisPrompt } from '../prompts/diagnosisPrompt';
import { validateStructuredDiagnosis } from '../schemas/diagnosisSchema';
import { structuredDiagnosisToInvestigation } from '../schemas/investigationSchema';

export const DEFAULT_GEMINI_CLOUD_MODEL = DEFAULT_REMOTE_AI_CONFIG.cloudModelName;

export function extractJsonObject(rawText: string): string {
  const trimmed = rawText
    .trim()
    .replace(/^```json\s*/i, '')
    .replace(/^```\s*/i, '')
    .replace(/\s*```$/, '')
    .trim();
  if (trimmed.startsWith('{') && trimmed.endsWith('}')) return trimmed;
  const first = trimmed.indexOf('{');
  const last = trimmed.lastIndexOf('}');
  if (first >= 0 && last > first) {
    return trimmed.slice(first, last + 1);
  }
  return trimmed;
}

function repairTruncatedModelJson(json: string): string {
  const chars = json.trimEnd().split('');
  let inString = false;
  let escaped = false;
  const stack: Array<'{' | '['> = [];

  for (const ch of chars) {
    if (escaped) {
      escaped = false;
      continue;
    }
    if (ch === '\\' && inString) {
      escaped = true;
      continue;
    }
    if (ch === '"') {
      inString = !inString;
      continue;
    }
    if (!inString) {
      if (ch === '{' || ch === '[') stack.push(ch);
      else if (ch === '}' && stack[stack.length - 1] === '{') stack.pop();
      else if (ch === ']' && stack[stack.length - 1] === '[') stack.pop();
    }
  }

  let out = chars.join('');
  if (inString) out += '"';
  while (out.endsWith(',') || out.endsWith(':')) {
    if (out.endsWith(':')) {
      out += 'null';
      break;
    }
    out = out.slice(0, -1);
  }
  while (stack.length > 0) {
    const open = stack.pop();
    out += open === '{' ? '}' : ']';
  }
  return out;
}

function salvageFieldsFromMalformedJson(raw: string): Record<string, unknown> | null {
  const title = /"title"\s*:\s*"([^"]+)"/.exec(raw)?.[1]?.trim();
  const summary = /"summary"\s*:\s*"([^"]+)"/.exec(raw)?.[1]?.trim();
  if (!title || !summary) return null;

  const severity = /"severity"\s*:\s*"([^"]+)"/.exec(raw)?.[1] ?? 'medium';
  const category = /"category"\s*:\s*"([^"]+)"/.exec(raw)?.[1] ?? 'General Error';
  const undeterminedMatch = /"undeterminedRootCause"\s*:\s*(true|false)/.exec(raw)?.[1];

  const evidence: Array<Record<string, unknown>> = [];
  const evRegex =
    /"startLine"\s*:\s*(\d+)\s*,\s*"endLine"\s*:\s*(\d+)\s*,\s*"explanation"\s*:\s*"([^"]*)"/g;
  let m: RegExpExecArray | null;
  while ((m = evRegex.exec(raw)) !== null) {
    evidence.push({
      startLine: Number(m[1]),
      endLine: Number(m[2]),
      explanation: m[3],
      excerpt: '',
    });
  }

  const probableCauses: Array<Record<string, unknown>> = [];
  const causeRegex =
    /"title"\s*:\s*"([^"]+)"\s*,\s*"explanation"\s*:\s*"([^"]+)"\s*,\s*"confidence"\s*:\s*"(high|medium|low)"/gi;
  while ((m = causeRegex.exec(raw)) !== null) {
    probableCauses.push({
      title: m[1],
      explanation: m[2],
      confidence: m[3].toLowerCase(),
      isHypothesis: true,
    });
  }

  const recommendedSteps: Array<Record<string, unknown>> = [];
  const stepRegex =
    /"title"\s*:\s*"([^"]+)"\s*,\s*"explanation"\s*:\s*"([^"]+)"\s*,\s*"priority"\s*:\s*"(immediate|high|medium|low)"/gi;
  while ((m = stepRegex.exec(raw)) !== null) {
    recommendedSteps.push({
      title: m[1],
      explanation: m[2],
      priority: m[3].toLowerCase(),
    });
  }

  return {
    title,
    summary,
    severity,
    category,
    probableCauses,
    evidence,
    recommendedSteps,
    missingContext: [],
    securityFindings: [],
    caveats: [],
    undeterminedRootCause: undeterminedMatch === 'true',
  };
}

/**
 * Resiliently parses model JSON output, automatically recovering when small on-device models
 * copy unescaped JSON log snippets (`"excerpt":"{"source":...}}]`) or truncate output.
 */
export function parseDiagnosisJsonResiliently(rawText: string): Record<string, unknown> {
  const candidate = extractJsonObject(rawText);

  try {
    return JSON.parse(candidate) as Record<string, unknown>;
  } catch {
    // Continue to repair passes
  }

  const strippedExcerpt = candidate
    .replace(/,\s*"excerpt"\s*:\s*"?\{[^\]]*?\}\s*"?\s*(?=\}\s*[,\]])/g, '')
    .replace(/,\s*"excerpt"\s*:\s*"(?:\\.|[^"\\])*"/g, '')
    .replace(/("undeterminedRootCause"\s*:\s*(?:true|false))\s*\}[^{]*$/, '$1}');

  try {
    return JSON.parse(strippedExcerpt) as Record<string, unknown>;
  } catch {
    // Continue
  }

  try {
    return JSON.parse(repairTruncatedModelJson(strippedExcerpt)) as Record<string, unknown>;
  } catch {
    // Continue
  }

  const salvaged = salvageFieldsFromMalformedJson(strippedExcerpt);
  if (salvaged) {
    return salvaged;
  }

  return JSON.parse(repairTruncatedModelJson(candidate)) as Record<string, unknown>;
}

export function normalizeDiagnosisPayload(
  raw: Record<string, unknown>,
  fallbackCategory: ErrorCategory
): StructuredDiagnosis {
  const validSeverities = new Set<string>(Object.values(SeverityLevel));
  const validCategories = new Set<string>(Object.values(ErrorCategory));
  const validConfidence = new Set<string>(Object.values(ConfidenceLevel));
  const validPriorities = new Set<string>(Object.values(StepPriority));

  const title =
    typeof raw.title === 'string' && raw.title.trim() ? raw.title.trim() : 'Log diagnosis';
  const summary =
    typeof raw.summary === 'string' && raw.summary.trim()
      ? raw.summary.trim()
      : 'Diagnosis generated from sanitized log content.';
  const rawSeverity = typeof raw.severity === 'string' ? raw.severity.toLowerCase().trim() : '';
  const severity = validSeverities.has(rawSeverity)
    ? (rawSeverity as SeverityLevel)
    : SeverityLevel.MEDIUM;

  const rawCategory = typeof raw.category === 'string' ? raw.category.trim() : '';
  const matchedCategory = Array.from(validCategories).find(
    (cat) => cat.toLowerCase() === rawCategory.toLowerCase()
  );
  const category = matchedCategory ? (matchedCategory as ErrorCategory) : fallbackCategory;

  const probableCauses = Array.isArray(raw.probableCauses)
    ? raw.probableCauses
        .filter((c): c is Record<string, unknown> => Boolean(c && typeof c === 'object'))
        .map((c) => {
          const confRaw =
            typeof c.confidence === 'string' ? c.confidence.toLowerCase().trim() : '';
          const evidenceLines = Array.isArray(c.evidenceLines)
            ? c.evidenceLines
                .filter((ln): ln is number => typeof ln === 'number' && Number.isFinite(ln) && ln >= 1)
                .map((ln) => Math.floor(ln))
            : undefined;
          return {
            title: typeof c.title === 'string' && c.title.trim() ? c.title.trim() : 'Potential cause',
            explanation:
              typeof c.explanation === 'string' && c.explanation.trim()
                ? c.explanation.trim()
                : 'Observed in sanitized log output.',
            confidence: validConfidence.has(confRaw)
              ? (confRaw as ConfidenceLevel)
              : ConfidenceLevel.MEDIUM,
            isHypothesis: typeof c.isHypothesis === 'boolean' ? c.isHypothesis : true,
            ...(evidenceLines && evidenceLines.length > 0 ? { evidenceLines } : {}),
          };
        })
    : [];

  const evidence = Array.isArray(raw.evidence)
    ? raw.evidence
        .filter((e): e is Record<string, unknown> => Boolean(e && typeof e === 'object'))
        .map((e) => {
          const startLine =
            typeof e.startLine === 'number' && e.startLine >= 1 ? Math.floor(e.startLine) : 1;
          const endLine =
            typeof e.endLine === 'number' && e.endLine >= startLine
              ? Math.floor(e.endLine)
              : startLine;
          return {
            startLine,
            endLine,
            explanation:
              typeof e.explanation === 'string' && e.explanation.trim()
                ? e.explanation.trim()
                : 'Supporting log evidence',
            excerpt: typeof e.excerpt === 'string' ? e.excerpt : '',
          };
        })
    : [];

  const recommendedSteps = Array.isArray(raw.recommendedSteps)
    ? raw.recommendedSteps
        .filter((s): s is Record<string, unknown> => Boolean(s && typeof s === 'object'))
        .map((s) => {
          const prioRaw =
            typeof s.priority === 'string' ? s.priority.toLowerCase().trim() : '';
          return {
            title: typeof s.title === 'string' && s.title.trim() ? s.title.trim() : 'Next step',
            explanation:
              typeof s.explanation === 'string' && s.explanation.trim()
                ? s.explanation.trim()
                : 'Review log context and verify configuration.',
            priority: validPriorities.has(prioRaw)
              ? (prioRaw as StepPriority)
              : StepPriority.MEDIUM,
          };
        })
    : [];

  const missingContext = Array.isArray(raw.missingContext)
    ? raw.missingContext.filter(
        (item): item is string => typeof item === 'string' && item.trim().length > 0
      )
    : [];
  const caveats = Array.isArray(raw.caveats)
    ? raw.caveats.filter(
        (item): item is string => typeof item === 'string' && item.trim().length > 0
      )
    : [];

  const candidate: StructuredDiagnosis = {
    title,
    summary,
    severity,
    category,
    probableCauses,
    evidence,
    recommendedSteps,
    missingContext,
    securityFindings: [],
    caveats,
    undeterminedRootCause: Boolean(raw.undeterminedRootCause),
  };

  const validation = validateStructuredDiagnosis(candidate);
  if (!validation.valid || !validation.value) {
    throw new LoganAIError(
      'INVALID_RESPONSE',
      `Gemini response did not match StructuredDiagnosis: ${validation.errors.join('; ')}`
    );
  }
  return validation.value;
}

export function mapGeminiError(err: unknown): LoganAIError {
  if (err instanceof LoganAIError) return err;
  const msg = err instanceof Error ? err.message : String(err ?? 'Gemini API request failed.');
  const lower = msg.toLowerCase();
  if (lower.includes('abort')) {
    return new LoganAIError('ABORTED', 'Analysis was cancelled by the user.');
  }
  if (lower.includes('429') || lower.includes('quota') || lower.includes('rate')) {
    return new LoganAIError('QUOTA_EXCEEDED', msg);
  }
  if (lower.includes('timeout') || lower.includes('timed out') || lower.includes('deadline')) {
    return new LoganAIError('REQUEST_TIMEOUT', msg);
  }
  if (lower.includes('busy') || lower.includes('overloaded') || lower.includes('503')) {
    return new LoganAIError('MODEL_BUSY', msg);
  }
  if (
    lower.includes('app check') ||
    lower.includes('appcheck') ||
    lower.includes('attestation')
  ) {
    return new LoganAIError(
      'APP_CHECK_REJECTED',
      `Firebase App Check verification rejected the cloud request: ${msg}`
    );
  }
  if (
    lower.includes('api key') ||
    lower.includes('api_key') ||
    lower.includes('401') ||
    lower.includes('403')
  ) {
    return new LoganAIError('MODEL_UNAVAILABLE', `Gemini authorization error: ${msg}`);
  }
  if (lower.includes('network') || lower.includes('fetch') || lower.includes('offline')) {
    return new LoganAIError('OFFLINE_STATE', msg);
  }
  return new LoganAIError('MODEL_UNAVAILABLE', msg);
}

export async function verifyGeminiApiKey(
  apiKey: string,
  modelName: string = DEFAULT_GEMINI_CLOUD_MODEL
): Promise<{ valid: boolean; error?: string }> {
  const trimmed = apiKey.trim();
  if (!trimmed) {
    return { valid: false, error: 'Please enter a Gemini API key.' };
  }

  try {
    const ai = new GoogleGenAI({ apiKey: trimmed });
    const response = await ai.models.generateContent({
      model: modelName,
      contents: 'Reply with the single word OK.',
      config: {
        temperature: 0,
        maxOutputTokens: 256,
      },
    });
    if (!response.text) {
      return { valid: false, error: 'Gemini returned an empty response.' };
    }
    return { valid: true };
  } catch (err) {
    const mapped = mapGeminiError(err);
    return { valid: false, error: mapped.message };
  }
}

export async function analyzeWithGeminiApiKey(
  request: AnalysisRequest,
  apiKey: string,
  options?: {
    modelName?: string;
    temperature?: number;
    maxLogChars?: number;
    extraGuidance?: string;
  }
): Promise<AnalysisResult> {
  if (request.signal?.aborted) {
    throw new LoganAIError('ABORTED', 'Analysis was cancelled by the user.');
  }
  if (!request.explicitCloudConsent) {
    throw new LoganAIError(
      'CLOUD_CONSENT_REQUIRED',
      'Explicit user consent is required before sending sanitized logs to Gemini.'
    );
  }

  const trimmed = apiKey.trim();
  if (!trimmed) {
    throw new LoganAIError('MODEL_UNAVAILABLE', 'Gemini API key is not configured.');
  }

  const modelToUse = options?.modelName?.trim() || DEFAULT_GEMINI_CLOUD_MODEL;
  const temperature = options?.temperature ?? DEFAULT_REMOTE_AI_CONFIG.temperature;
  const started = performance.now();
  const prompt = `${buildDiagnosisPrompt(request, {
    maxLogChars: options?.maxLogChars,
    extraGuidance: options?.extraGuidance,
  })}

Return ONLY strictly valid JSON matching this schema:
{
  "title": "string",
  "summary": "string",
  "severity": "critical|high|medium|low|info",
  "category": "Database|Network|Authentication|Runtime Exception|HTTP / API|Timeout|Deployment / Container|Configuration|General Error",
  "probableCauses": [{ "title": "string", "explanation": "string", "confidence": "high|medium|low", "isHypothesis": true }],
  "evidence": [{ "startLine": 1, "endLine": 1, "explanation": "string" }],
  "recommendedSteps": [{ "title": "string", "explanation": "string", "priority": "immediate|high|medium|low" }],
  "missingContext": ["string"],
  "caveats": ["string"],
  "undeterminedRootCause": false
}`;

  try {
    const ai = new GoogleGenAI({ apiKey: trimmed });
    const response = await ai.models.generateContent({
      model: modelToUse,
      contents: prompt,
      config: {
        temperature,
        responseMimeType: 'application/json',
        abortSignal: request.signal,
      },
    });

    const text = response.text;
    if (!text || !text.trim()) {
      throw new LoganAIError('INVALID_RESPONSE', 'Gemini returned an empty diagnosis response.');
    }

    const parsed = parseDiagnosisJsonResiliently(text);
    const normalized = normalizeDiagnosisPayload(parsed, request.preprocessing.primaryCategory);
    const cloudLog = request.cloudSafeLog || request.sanitizedLog;
    const diagnosis = groundDiagnosisEvidence(normalized, cloudLog);
    diagnosis.securityFindings = request.securitySummary;

    const elapsedMs = Math.max(1, Math.round(performance.now() - started));
    const modeUsed =
      request.mode === InferenceMode.LOCAL_ONLY ? InferenceMode.HYBRID_ALLOWED : request.mode;
    const caveatNotice =
      'Analyzed via Gemini API using sanitized log content only (all detected secrets redacted locally first).';

    const investigation = structuredDiagnosisToInvestigation({
      diagnosis,
      sanitizedLog: cloudLog,
      sourceId: request.sourceId,
      sourceName: request.sourceName,
      inferenceSource: InferenceSource.IN_CLOUD,
      modeUsed,
      modelName: modelToUse,
      elapsedMs,
      caveatNotice,
      secretFindings: request.secretFindings,
      customPatterns: request.customPatterns,
    });

    return {
      diagnosis,
      investigation,
      sourceName: request.sourceName,
      inferenceSource: InferenceSource.IN_CLOUD,
      modeUsed,
      elapsedMs,
      modelName: modelToUse,
      isSampleData: false,
      caveatNotice,
    };
  } catch (err) {
    throw mapGeminiError(err);
  }
}
