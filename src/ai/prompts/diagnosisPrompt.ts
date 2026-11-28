import { InferenceMode, type AnalysisRequest } from '../../core/domain/types';
import { buildNumberedLogWindow } from '../../processing/windowing/logWindowing';

export interface DiagnosisPromptOptions {
  maxLogChars?: number;
  extraGuidance?: string;
}

export function buildDiagnosisPrompt(
  request: AnalysisRequest,
  options?: DiagnosisPromptOptions
): string {
  // Keep on-device log budget within AICore Gemini Nano's 4,000-token context window
  const defaultBudget = request.mode === InferenceMode.LOCAL_ONLY ? 3500 : 28000;
  const maxChars = options?.maxLogChars ?? defaultBudget;

  // Enforce cloudSafeLog whenever mode is not strictly LOCAL_ONLY
  const sourceLog =
    request.mode === InferenceMode.LOCAL_ONLY
      ? request.sanitizedLog
      : request.cloudSafeLog || request.sanitizedLog;

  const windowed = buildNumberedLogWindow(sourceLog, request.preprocessing, maxChars);

  const questionBlock = request.userQuestion?.trim()
    ? `Developer question: ${request.userQuestion.trim()}`
    : '';
  const remoteGuidanceBlock = options?.extraGuidance?.trim()
    ? `Additional diagnostic guidance: ${options.extraGuidance.trim()}`
    : '';
  const windowNote = windowed.wasTruncated
    ? `Note: Showing ${windowed.includedLineCount} prioritized lines out of ${windowed.totalLineCount} total lines. Every line is prefixed with its exact 1-based line number [L<n>].`
    : `Each line below is prefixed with its exact 1-based line number [L<n>].`;

  return [
    'You are logan, a privacy-first debugging assistant.',
    'Analyze ONLY the sanitized log below. Never invent line numbers, files, or evidence that do not appear in the log.',
    'When citing evidence, set startLine and endLine to the [L<n>] numbers shown and exclude the [L<n>] prefix from excerpt.',
    'If the root cause cannot be conclusively determined from the log, set "undeterminedRootCause": true and state what context is missing.',
    'Return strictly valid JSON matching the StructuredDiagnosis schema.',
    remoteGuidanceBlock,
    `Preprocessing summary: ${request.preprocessing.lineCount} lines, ${request.preprocessing.errorLineCount} error lines, primary category=${request.preprocessing.primaryCategory}, detected exceptions=${request.preprocessing.exceptions.join(', ') || 'none'}.`,
    windowNote,
    questionBlock,
    '--- SANITIZED LOG BEGIN ---',
    windowed.windowedLog,
    '--- SANITIZED LOG END ---',
  ]
    .filter(Boolean)
    .join('\n');
}
