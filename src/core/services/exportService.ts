import type {
  AnalysisResult,
  CustomRedactionPattern,
  SavedAnalysis,
  SecretFinding,
} from '../domain/types';
import { formatInferenceSource } from '../../components/ui/SeverityLabel';
import {
  sanitizeGeneratedText,
  sanitizeStructuredDiagnosis,
} from '../../processing/redaction/redactionEngine';

export function formatDiagnosisAsMarkdown(params: {
  title: string;
  sanitizedLog: string;
  result: AnalysisResult;
  createdAt?: string;
  secretFindings?: SecretFinding[];
  customPatterns?: CustomRedactionPattern[];
}): string {
  const {
    title,
    sanitizedLog,
    result,
    createdAt,
    secretFindings = [],
    customPatterns = [],
  } = params;
  const diagnosis = sanitizeStructuredDiagnosis(
    result.diagnosis,
    secretFindings,
    customPatterns
  );
  const cleanTitle = sanitizeGeneratedText(title, secretFindings, customPatterns).sanitizedText;
  const cleanLog = sanitizeGeneratedText(
    sanitizedLog,
    secretFindings,
    customPatterns
  ).sanitizedText;
  const sourceLabel = formatInferenceSource(
    result.inferenceSource,
    result.localEngine,
    result.modelName
  );

  const lines: string[] = [
    `# ${cleanTitle}`,
    '',
    `- **Severity:** ${diagnosis.severity}`,
    `- **Category:** ${diagnosis.category}`,
    `- **Inference Source:** ${sourceLabel} (${result.inferenceSource})`,
    `- **Mode:** ${result.modeUsed}`,
    `- **Model:** ${result.modelName || 'logan-deterministic-rules-v1'}`,
    `- **Elapsed:** ${result.elapsedMs} ms`,
    `- **Timestamp:** ${createdAt || new Date().toISOString()}`,
    ...(result.isSampleData ? ['- **Notice:** Sample diagnostic data'] : []),
    '',
    '## Executive Summary',
    diagnosis.summary,
    '',
    '## Probable Root Causes',
    ...diagnosis.probableCauses.map(
      (c, i) =>
        `${i + 1}. **${c.title}** (${c.isHypothesis ? 'Hypothesis' : 'Confirmed observation'} · confidence: ${c.confidence})\n   ${c.explanation}`
    ),
    '',
    '## Supporting Evidence (Sanitized)',
    ...diagnosis.evidence.map(
      (e) =>
        `- **Lines ${e.startLine}–${e.endLine}:** ${e.explanation}\n\`\`\`\n${e.excerpt}\n\`\`\``
    ),
    '',
    '## Recommended Actions',
    ...diagnosis.recommendedSteps.map(
      (s, i) => `${i + 1}. **[${s.priority}] ${s.title}** — ${s.explanation}`
    ),
    '',
    '## Missing Context',
    ...diagnosis.missingContext.map((m) => `- ${m}`),
    '',
    '## Security Findings',
    ...(diagnosis.securityFindings.length > 0
      ? diagnosis.securityFindings.map(
          (f) => `- ${f.category}: ${f.redactedCount}/${f.count} redacted`
        )
      : ['- No potential exposures detected by local scanner.']),
    '',
    '## Sanitized Log',
    '```',
    cleanLog,
    '```',
  ];
  return lines.join('\n');
}

export function buildSanitizedExportPayload(params: {
  title: string;
  sanitizedLog: string;
  result: AnalysisResult;
  createdAt?: string;
  secretFindings?: SecretFinding[];
  customPatterns?: CustomRedactionPattern[];
}): string {
  const { secretFindings = [], customPatterns = [] } = params;
  const cleanTitle = sanitizeGeneratedText(
    params.title,
    secretFindings,
    customPatterns
  ).sanitizedText;
  const cleanLog = sanitizeGeneratedText(
    params.sanitizedLog,
    secretFindings,
    customPatterns
  ).sanitizedText;
  const cleanDiagnosis = sanitizeStructuredDiagnosis(
    params.result.diagnosis,
    secretFindings,
    customPatterns
  );

  // Never includes originalLog or unredacted values
  return JSON.stringify(
    {
      exportedBy: 'logan',
      exportedAt: new Date().toISOString(),
      createdAt: params.createdAt || new Date().toISOString(),
      title: cleanTitle,
      inferenceSource: params.result.inferenceSource,
      localEngine: params.result.localEngine ?? null,
      modeUsed: params.result.modeUsed,
      modelName: params.result.modelName,
      elapsedMs: params.result.elapsedMs,
      isSampleData: params.result.isSampleData,
      diagnosis: cleanDiagnosis,
      investigation: params.result.investigation ?? null,
      sanitizedLog: cleanLog,
    },
    null,
    2
  );
}

export function buildAllSanitizedHistoryExport(
  analyses: SavedAnalysis[],
  customPatterns: CustomRedactionPattern[] = []
): string {
  const sanitizedRecords = analyses.map((a) => ({
    id: a.id,
    title: sanitizeGeneratedText(a.title, [], customPatterns).sanitizedText,
    severity: a.severity,
    category: a.category,
    inferenceSource: a.inferenceSource,
    localEngine: a.localEngine ?? null,
    modelName: a.modelName,
    elapsedMs: a.elapsedMs,
    redactionCount: a.redactionCount,
    createdAt: a.createdAt,
    diagnosis: sanitizeStructuredDiagnosis(a.diagnosis, [], customPatterns),
    sanitizedLog: sanitizeGeneratedText(a.sanitizedLog, [], customPatterns).sanitizedText,
  }));

  return JSON.stringify(
    {
      exportedBy: 'logan',
      exportedAt: new Date().toISOString(),
      recordCount: sanitizedRecords.length,
      note: 'Original unredacted logs and secret mappings are excluded from exports.',
      analyses: sanitizedRecords,
    },
    null,
    2
  );
}

export function triggerFileDownload(filename: string, content: string, mimeType = 'application/json'): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
