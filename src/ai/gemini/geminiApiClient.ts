import { GoogleGenAI } from '@google/genai';
import {
  ConfidenceLevel,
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
import { buildDiagnosisPrompt } from '../prompts/diagnosisPrompt';
import { validateStructuredDiagnosis } from '../schemas/diagnosisSchema';

const GEMINI_MODEL = 'gemini-2.5-flash';

function extractJsonObject(rawText: string): string {
  const trimmed = rawText.trim();
  if (trimmed.startsWith('{') && trimmed.endsWith('}')) return trimmed;
  const first = trimmed.indexOf('{');
  const last = trimmed.lastIndexOf('}');
  if (first >= 0 && last > first) {
    return trimmed.slice(first, last + 1);
  }
  return trimmed;
}

function normalizeDiagnosisPayload(
  raw: Record<string, unknown>,
  fallbackCategory: ErrorCategory
): StructuredDiagnosis {
  const validSeverities = new Set<string>(Object.values(SeverityLevel));
  const validCategories = new Set<string>(Object.values(ErrorCategory));
  const validConfidence = new Set<string>(Object.values(ConfidenceLevel));
  const validPriorities = new Set<string>(Object.values(StepPriority));

  const title = typeof raw.title === 'string' && raw.title.trim() ? raw.title.trim() : 'Log diagnosis';
  const summary =
    typeof raw.summary === 'string' && raw.summary.trim()
      ? raw.summary.trim()
      : 'Diagnosis generated from sanitized log content.';
  const severity =
    typeof raw.severity === 'string' && validSeverities.has(raw.severity)
      ? (raw.severity as SeverityLevel)
      : SeverityLevel.MEDIUM;
  const category =
    typeof raw.category === 'string' && validCategories.has(raw.category)
      ? (raw.category as ErrorCategory)
      : fallbackCategory;

  const probableCauses = Array.isArray(raw.probableCauses)
    ? raw.probableCauses
        .filter((c): c is Record<string, unknown> => Boolean(c && typeof c === 'object'))
        .map((c) => ({
          title: typeof c.title === 'string' && c.title.trim() ? c.title.trim() : 'Potential cause',
          explanation:
            typeof c.explanation === 'string' && c.explanation.trim()
              ? c.explanation.trim()
              : 'Observed in sanitized log output.',
          confidence:
            typeof c.confidence === 'string' && validConfidence.has(c.confidence)
              ? (c.confidence as ConfidenceLevel)
              : ConfidenceLevel.MEDIUM,
          isHypothesis: typeof c.isHypothesis === 'boolean' ? c.isHypothesis : true,
        }))
    : [];

  const evidence = Array.isArray(raw.evidence)
    ? raw.evidence
        .filter((e): e is Record<string, unknown> => Boolean(e && typeof e === 'object'))
        .map((e) => {
          const startLine = typeof e.startLine === 'number' && e.startLine >= 1 ? Math.floor(e.startLine) : 1;
          const endLine =
            typeof e.endLine === 'number' && e.endLine >= startLine ? Math.floor(e.endLine) : startLine;
          return {
            startLine,
            endLine,
            explanation: typeof e.explanation === 'string' ? e.explanation : 'Supporting log evidence',
            excerpt: typeof e.excerpt === 'string' ? e.excerpt : '',
          };
        })
    : [];

  const recommendedSteps = Array.isArray(raw.recommendedSteps)
    ? raw.recommendedSteps
        .filter((s): s is Record<string, unknown> => Boolean(s && typeof s === 'object'))
        .map((s) => ({
          title: typeof s.title === 'string' && s.title.trim() ? s.title.trim() : 'Next step',
          explanation:
            typeof s.explanation === 'string' && s.explanation.trim()
              ? s.explanation.trim()
              : 'Review log context and verify configuration.',
          priority:
            typeof s.priority === 'string' && validPriorities.has(s.priority)
              ? (s.priority as StepPriority)
              : StepPriority.MEDIUM,
        }))
    : [];

  const missingContext = Array.isArray(raw.missingContext)
    ? raw.missingContext.filter((item): item is string => typeof item === 'string' && item.trim().length > 0)
    : [];
  const caveats = Array.isArray(raw.caveats)
    ? raw.caveats.filter((item): item is string => typeof item === 'string' && item.trim().length > 0)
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

function mapGeminiError(err: unknown): LoganAIError {
  if (err instanceof LoganAIError) return err;
  const msg = err instanceof Error ? err.message : String(err ?? 'Gemini API request failed.');
  const lower = msg.toLowerCase();
  if (lower.includes('abort')) {
    return new LoganAIError('ABORTED', 'Analysis was cancelled by the user.');
  }
  if (lower.includes('429') || lower.includes('quota') || lower.includes('rate')) {
    return new LoganAIError('QUOTA_EXCEEDED', msg);
  }
  if (lower.includes('api key') || lower.includes('api_key') || lower.includes('401') || lower.includes('403')) {
    return new LoganAIError('MODEL_UNAVAILABLE', `Gemini API key error: ${msg}`);
  }
  if (lower.includes('network') || lower.includes('fetch') || lower.includes('offline')) {
    return new LoganAIError('OFFLINE_STATE', msg);
  }
  return new LoganAIError('MODEL_UNAVAILABLE', msg);
}

export async function verifyGeminiApiKey(
  apiKey: string
): Promise<{ valid: boolean; error?: string }> {
  const trimmed = apiKey.trim();
  if (!trimmed) {
    return { valid: false, error: 'Please enter a Gemini API key.' };
  }

  try {
    const ai = new GoogleGenAI({ apiKey: trimmed });
    const response = await ai.models.generateContent({
      model: GEMINI_MODEL,
      contents: 'Reply with the single word OK.',
      config: {
        temperature: 0,
        maxOutputTokens: 8,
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
  apiKey: string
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

  const started = performance.now();
  const prompt = `${buildDiagnosisPrompt(request)}

Return ONLY strictly valid JSON matching this schema:
{
  "title": "string",
  "summary": "string",
  "severity": "critical|high|medium|low|info",
  "category": "Database|Network|Authentication|Runtime Exception|HTTP / API|Timeout|Deployment / Container|Configuration|General Error",
  "probableCauses": [{ "title": "string", "explanation": "string", "confidence": "high|medium|low", "isHypothesis": true }],
  "evidence": [{ "startLine": 1, "endLine": 1, "explanation": "string", "excerpt": "exact excerpt from log" }],
  "recommendedSteps": [{ "title": "string", "explanation": "string", "priority": "immediate|high|medium|low" }],
  "missingContext": ["string"],
  "securityFindings": [],
  "caveats": ["string"],
  "undeterminedRootCause": false
}`;

  try {
    const ai = new GoogleGenAI({ apiKey: trimmed });
    const response = await ai.models.generateContent({
      model: GEMINI_MODEL,
      contents: prompt,
      config: {
        temperature: 0.2,
        responseMimeType: 'application/json',
        abortSignal: request.signal,
      },
    });

    const text = response.text;
    if (!text || !text.trim()) {
      throw new LoganAIError('INVALID_RESPONSE', 'Gemini returned an empty diagnosis response.');
    }

    const parsed = JSON.parse(extractJsonObject(text)) as Record<string, unknown>;
    const diagnosis = normalizeDiagnosisPayload(parsed, request.preprocessing.primaryCategory);
    diagnosis.securityFindings = request.securitySummary;

    return {
      diagnosis,
      inferenceSource: InferenceSource.IN_CLOUD,
      modeUsed: request.mode === InferenceMode.LOCAL_ONLY ? InferenceMode.HYBRID_ALLOWED : request.mode,
      elapsedMs: Math.max(1, Math.round(performance.now() - started)),
      modelName: GEMINI_MODEL,
      isSampleData: false,
      caveatNotice:
        'Analyzed via Gemini API using sanitized log content only (all detected secrets redacted locally first).',
    };
  } catch (err) {
    throw mapGeminiError(err);
  }
}
