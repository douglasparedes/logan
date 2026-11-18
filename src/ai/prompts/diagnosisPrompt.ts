import type { AnalysisRequest } from '../../core/domain/types';

export function buildDiagnosisPrompt(request: AnalysisRequest): string {
  const questionBlock = request.userQuestion?.trim()
    ? `Developer question: ${request.userQuestion.trim()}\n`
    : '';

  return [
    'You are logan, a privacy-first debugging assistant.',
    'Analyze ONLY the sanitized log below. Never invent line numbers, files, or evidence that do not appear in the log.',
    'If the root cause cannot be conclusively determined from the log, set "undeterminedRootCause": true and state what context is missing.',
    'Return strictly valid JSON matching the StructuredDiagnosis schema.',
    '',
    `Preprocessing summary: ${request.preprocessing.lineCount} lines, ${request.preprocessing.errorLineCount} error lines, primary category=${request.preprocessing.primaryCategory}, detected exceptions=${request.preprocessing.exceptions.join(', ') || 'none'}.`,
    questionBlock,
    '--- SANITIZED LOG BEGIN ---',
    request.sanitizedLog,
    '--- SANITIZED LOG END ---',
  ]
    .filter(Boolean)
    .join('\n');
}
