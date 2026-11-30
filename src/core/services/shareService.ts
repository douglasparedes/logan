import { Capacitor } from '@capacitor/core';
import { Share } from '@capacitor/share';
import type {
  EvidenceReference,
  InvestigationResult,
} from '../domain/investigationTypes';
import type { CustomRedactionPattern, SecretFinding } from '../domain/types';
import { loganAI } from '../../ai/orchestration/loganAIService';
import {
  buildLeakPreventionGuidance,
  sanitizeGeneratedText,
  sanitizeSourceName,
} from '../../processing';
import { triggerFileDownload } from './exportService';

export type ShareExportKind = 'result' | 'evidence' | 'fix_prompt';
export type EvidenceExportFormat = 'txt' | 'md';

export interface SharePreviewPayload {
  kind: ShareExportKind;
  title: string;
  filename: string;
  mimeType: 'text/markdown' | 'text/plain';
  content: string;
  evidenceIncludedCount: number;
  totalEvidenceCount: number;
  omittedEvidenceCount: number;
  wasTruncated: boolean;
  priorRedactionCount: number;
  additionalShareRedactions: number;
}

export type ShareActionOutcome =
  | { status: 'shared' }
  | { status: 'downloaded' }
  | { status: 'copied' }
  | { status: 'cancelled' }
  | { status: 'failed'; message: string };

function formatVerificationSummaryLabel(
  status: InvestigationResult['verification']['status']
): string {
  switch (status) {
    case 'passed':
      return 'Evidence checks passed (citations & source bounds verified; causal hypotheses remain estimates)';
    case 'partial':
      return 'Partially validated (review individual claim & citation notes)';
    case 'failed':
      return 'Verification failed (one or more citations or factual checks failed)';
  }
}

function slugifyTitle(input: string): string {
  return (
    input
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 42) || 'investigation'
  );
}

function scrubHostPathsFromPointer(raw: string): string {
  return raw
    .replace(/[A-Za-z]:\\Users\\[^\\:\s]+\\/g, '')
    .replace(/\/Users\/[^/:\s]+\//g, '')
    .replace(/\/home\/[^/:\s]+\//g, '');
}

/**
 * Deterministically extracts stack-frame file references and service/component identifiers
 * from validated sanitized evidence excerpts to give coding agents immediate repo entry points.
 */
export function extractCodebasePointersFromEvidence(evidence: EvidenceReference[]): string[] {
  const pointers: string[] = [];
  const seen = new Set<string>();

  const pushUnique = (item: string) => {
    const cleaned = scrubHostPathsFromPointer(item.trim());
    if (!cleaned || seen.has(cleaned)) return;
    seen.add(cleaned);
    pointers.push(cleaned);
  };

  const jsStackRe = /\bat\s+([^\r\n()]+?)\s+\(([^()\r\n]+:\d+(?::\d+)?)\)/g;
  const csharpStackRe = /\bat\s+([^\r\n]+?)\s+in\s+([^\r\n]+?:line\s+\d+)/g;
  const pyStackRe = /File\s+"([^"\r\n]+)",\s+line\s+(\d+)(?:,\s+in\s+([\w.<>]+))?/g;
  const jvmStackRe = /\bat\s+([\w.$<>]+)\(([\w.-]+\.(?:kt|java|scala|groovy):\d+)\)/g;
  const fileLineRe = /\b((?:[\w.-]+\/)*[\w.-]+\.(?:ts|tsx|js|jsx|mjs|py|kt|java|go|rs|rb|php|cs):\d+(?::\d+)?)/g;
  const bracketServiceRe = /\[([A-Za-z0-9_.:-]{3,40})\]/g;
  const logcatTagRe = /^\s*\d{2}-\d{2}\s+\d{2}:\d{2}:\d{2}\.\d{3,6}\s+\d+\s+\d+\s+[FEWIDV]\s+([A-Za-z0-9_.$[\]-]{2,48})\s*:/gm;

  for (const ev of evidence) {
    if (ev.verificationStatus === 'invalid') continue;
    const text = ev.excerpt;

    let m: RegExpExecArray | null;
    csharpStackRe.lastIndex = 0;
    while ((m = csharpStackRe.exec(text)) !== null) {
      pushUnique(`\`${m[2].trim()}\` in \`${m[1].trim()}\` (from ${ev.id})`);
      if (pointers.length >= 10) return pointers;
    }

    jsStackRe.lastIndex = 0;
    while ((m = jsStackRe.exec(text)) !== null) {
      pushUnique(`\`${m[2]}\` in \`${m[1].trim()}\` (from ${ev.id})`);
      if (pointers.length >= 10) return pointers;
    }

    pyStackRe.lastIndex = 0;
    while ((m = pyStackRe.exec(text)) !== null) {
      const fn = m[3] ? ` in \`${m[3]}\`` : '';
      pushUnique(`\`${m[1]}:${m[2]}\`${fn} (from ${ev.id})`);
      if (pointers.length >= 10) return pointers;
    }

    jvmStackRe.lastIndex = 0;
    while ((m = jvmStackRe.exec(text)) !== null) {
      pushUnique(`\`${m[2]}\` in \`${m[1]}\` (from ${ev.id})`);
      if (pointers.length >= 10) return pointers;
    }

    fileLineRe.lastIndex = 0;
    while ((m = fileLineRe.exec(text)) !== null) {
      pushUnique(`\`${m[1]}\` (from ${ev.id})`);
      if (pointers.length >= 10) return pointers;
    }

    bracketServiceRe.lastIndex = 0;
    while ((m = bracketServiceRe.exec(text)) !== null) {
      const tag = m[1];
      if (!/^REDACTED_/i.test(tag) && !/^(INFO|WARN|ERROR|FATAL|DEBUG|TRACE)$/i.test(tag)) {
        pushUnique(`Component / service \`[${tag}]\` (logged in ${ev.id})`);
      }
      if (pointers.length >= 10) return pointers;
    }

    logcatTagRe.lastIndex = 0;
    while ((m = logcatTagRe.exec(text)) !== null) {
      pushUnique(`Android Logcat tag \`${m[1]}\` (logged in ${ev.id})`);
      if (pointers.length >= 10) return pointers;
    }
  }

  return pointers;
}

/**
 * Action A: Prepares a standalone, sanitized Investigation Result export (`Share result`).
 * Never includes complete raw logs; always runs a final secret scan before preview or outbound share.
 */
export function prepareInvestigationResultShare(params: {
  investigation: InvestigationResult;
  priorRedactionCount?: number;
  secretFindings?: SecretFinding[];
  customPatterns?: CustomRedactionPattern[];
}): SharePreviewPayload {
  const {
    investigation,
    priorRedactionCount = 0,
    secretFindings = [],
    customPatterns = [],
  } = params;

  const lines: string[] = [
    '# logan — Investigation Result',
    '> Debug smarter. Leak less. · Privacy-first diagnostic summary (raw logs excluded)',
    '',
    `## ${investigation.title}`,
    `- **Status:** ${investigation.status.replace(/_/g, ' ')}`,
    `- **Severity:** ${investigation.severity}`,
    ...(investigation.aiConfidence
      ? [`- **AI Confidence Estimate:** ${investigation.aiConfidence} (estimate, not proof)`]
      : []),
    `- **Verification Status:** ${formatVerificationSummaryLabel(investigation.verification.status)}`,
    `- **Analysis Mode:** ${investigation.inference.analysisMode}`,
    `- **Actual Inference Source:** ${
      investigation.inference.localEngine === 'DETERMINISTIC_RULES'
        ? 'local_rules (deterministic)'
        : investigation.inference.inferenceSource
    }`,
    `- **Model / Runtime:** ${investigation.inference.modelId || 'logan-deterministic-rules-v1'} (${investigation.inference.provider})`,
    ...(typeof investigation.inference.elapsedMs === 'number'
      ? [`- **Elapsed:** ${investigation.inference.elapsedMs} ms`]
      : []),
    `- **Timestamp:** ${investigation.createdAt}`,
    '',
    '## Summary',
    investigation.summary,
    '',
    '## Observed Facts (Supported by Log Lines)',
    ...(investigation.observedFacts.length > 0
      ? investigation.observedFacts.map((fact, idx) => {
          const refs =
            fact.supportingEvidenceIds.length > 0
              ? ` [Evidence: ${fact.supportingEvidenceIds.join(', ')}]`
              : ' [Unverified: missing citation]';
          const head = fact.title ? `**${fact.title}:** ` : '';
          return `${idx + 1}. ${head}${fact.text}${refs}`;
        })
      : ['- No discrete observed facts were established from the provided excerpt.']),
    '',
    '## Root-Cause Hypotheses (AI Estimates — Not Proven Facts)',
    ...(investigation.rootCauseHypotheses.length > 0
      ? investigation.rootCauseHypotheses.map((hyp, idx) => {
          const conf = hyp.confidence ? `confidence estimate: ${hyp.confidence}` : 'hypothesis';
          const sup =
            hyp.supportingEvidenceIds.length > 0
              ? `supporting: ${hyp.supportingEvidenceIds.join(', ')}`
              : 'supporting: none (unverified)';
          const contra =
            hyp.contradictingEvidenceIds && hyp.contradictingEvidenceIds.length > 0
              ? ` · contradicting: ${hyp.contradictingEvidenceIds.join(', ')}`
              : '';
          const head = hyp.title ? `**${hyp.title}**` : '**Hypothesis**';
          const noteLine = hyp.verificationNote
            ? `\n   - *Confirm / rule out:* ${hyp.verificationNote}`
            : '';
          return `${idx + 1}. ${head} (${conf} · ${sup}${contra})\n   ${hyp.text}${noteLine}`;
        })
      : ['- No specific root-cause hypotheses could be supported by the log evidence.']),
    '',
    '## Recommended Debugging Steps',
    ...(investigation.recommendedActions.length > 0
      ? investigation.recommendedActions.map((act, idx) => {
          const prio = act.priority ? `[${act.priority}] ` : '';
          const head = act.title ? `**${prio}${act.title}** — ` : prio;
          return `${idx + 1}. ${head}${act.text}`;
        })
      : ['- Capture additional log context around the incident.']),
    '',
    '## Evidence Reference Index',
    ...(investigation.evidence.length > 0
      ? investigation.evidence.map((ev) => {
          const cleanName = sanitizeSourceName(ev.sourceName);
          const range =
            ev.lineStart === ev.lineEnd ? `L${ev.lineStart}` : `L${ev.lineStart}–L${ev.lineEnd}`;
          return `- \`${ev.id}\` · \`${cleanName}\` (${range}) · category: ${ev.category} · validation: ${ev.verificationStatus}`;
        })
      : ['- Zero evidence excerpts attached.']),
    '',
    '## Missing Context & Caveats',
    ...(investigation.missingContext.length > 0
      ? investigation.missingContext.map((m) => `- Missing context: ${m}`)
      : []),
    ...(investigation.caveats.length > 0
      ? investigation.caveats.map((c) => `- Caveat: ${c}`)
      : []),
    ...(investigation.missingContext.length === 0 && investigation.caveats.length === 0
      ? ['- None noted.']
      : []),
    '',
    '---',
    '*Generated privately with logan — Debug smarter. Leak less. Share supporting log excerpts separately if needed.*',
  ];

  const rawExport = lines.join('\n');
  const scrubbed = sanitizeGeneratedText(rawExport, secretFindings, customPatterns);
  const slug = slugifyTitle(investigation.title);

  return {
    kind: 'result',
    title: `logan Diagnosis: ${investigation.title}`,
    filename: `logan-result-${slug}.md`,
    mimeType: 'text/markdown',
    content: scrubbed.sanitizedText,
    evidenceIncludedCount: investigation.evidence.length,
    totalEvidenceCount: investigation.evidence.length,
    omittedEvidenceCount: 0,
    wasTruncated: Boolean(investigation.omittedMaterialNote),
    priorRedactionCount,
    additionalShareRedactions: scrubbed.redactionsApplied,
  };
}

/**
 * Action B: Prepares a sanitized Supporting Evidence export (`Share evidence`).
 * Supports sharing all evidence, selected evidence IDs, or a single evidence item.
 * Strips directory paths (basename only), preserves exact 1-based line numbering,
 * excludes unrelated log lines, and runs a final secret scan.
 */
export function prepareEvidenceShare(params: {
  investigation: InvestigationResult;
  selectedEvidenceIds?: string[];
  format?: EvidenceExportFormat;
  priorRedactionCount?: number;
  secretFindings?: SecretFinding[];
  customPatterns?: CustomRedactionPattern[];
}): SharePreviewPayload {
  const {
    investigation,
    selectedEvidenceIds,
    format = 'txt',
    priorRedactionCount = 0,
    secretFindings = [],
    customPatterns = [],
  } = params;

  const selectedSet =
    selectedEvidenceIds && selectedEvidenceIds.length > 0
      ? new Set(selectedEvidenceIds)
      : null;

  const selectedItems: EvidenceReference[] = selectedSet
    ? investigation.evidence.filter((ev) => selectedSet.has(ev.id))
    : [...investigation.evidence];

  const omittedCount = Math.max(0, investigation.evidence.length - selectedItems.length);
  const slug = slugifyTitle(investigation.title);

  let rawExport: string;
  if (format === 'md') {
    const blocks = selectedItems.map((ev) => {
      const baseName = sanitizeSourceName(ev.sourceName);
      const range =
        ev.lineStart === ev.lineEnd ? `L${ev.lineStart}` : `L${ev.lineStart}–L${ev.lineEnd}`;
      const numberedExcerpt = ev.excerpt
        .replace(/\r\n/g, '\n')
        .split('\n')
        .map((line, idx) => `${String(ev.lineStart + idx).padStart(4, ' ')} | ${line}`)
        .join('\n');

      return [
        `## ${ev.id} · ${baseName} (${range})`,
        `- **Category:** ${ev.category}`,
        `- **Validation Status:** ${ev.verificationStatus}`,
        '```text',
        numberedExcerpt,
        '```',
      ].join('\n');
    });

    rawExport = [
      '# logan — Sanitized Supporting Evidence',
      `> Investigation: ${investigation.title}`,
      `> ExportedAt: ${new Date().toISOString()} · Included excerpts: ${selectedItems.length} of ${investigation.evidence.length}`,
      '',
      ...(blocks.length > 0 ? blocks : ['No evidence items selected.']),
      '',
      '---',
      '*Sanitized log excerpts exported from logan — Debug smarter. Leak less. Unrelated log lines and original secrets are excluded.*',
    ].join('\n\n');
  } else {
    const blocks = selectedItems.map((ev) => {
      const baseName = sanitizeSourceName(ev.sourceName);
      const range =
        ev.lineStart === ev.lineEnd ? `L${ev.lineStart}` : `L${ev.lineStart}-${ev.lineEnd}`;
      const numberedExcerpt = ev.excerpt
        .replace(/\r\n/g, '\n')
        .split('\n')
        .map((line, idx) => `${String(ev.lineStart + idx).padStart(5, ' ')} | ${line}`)
        .join('\n');

      return [
        `[${ev.id}] Source: ${baseName} | Lines: ${range} | Category: ${ev.category} | Validation: ${ev.verificationStatus}`,
        '-'.repeat(72),
        numberedExcerpt,
      ].join('\n');
    });

    rawExport = [
      'logan — Sanitized Supporting Evidence Export',
      'Debug smarter. Leak less.',
      `Investigation: ${investigation.title}`,
      `Timestamp: ${investigation.createdAt}`,
      `Excerpts included: ${selectedItems.length} of ${investigation.evidence.length}`,
      '='.repeat(72),
      '',
      ...(blocks.length > 0 ? blocks : ['No evidence items selected.']),
      '',
      '='.repeat(72),
      'Sanitized excerpts only. Original secrets and unrelated log lines are excluded.',
    ].join('\n\n');
  }

  const scrubbed = sanitizeGeneratedText(rawExport, secretFindings, customPatterns);
  const singleSuffix =
    selectedItems.length === 1 ? `-${selectedItems[0].id}` : '';

  return {
    kind: 'evidence',
    title: `logan Evidence (${selectedItems.length} excerpt${selectedItems.length === 1 ? '' : 's'}): ${investigation.title}`,
    filename: `logan-evidence-${slug}${singleSuffix}.${format}`,
    mimeType: format === 'md' ? 'text/markdown' : 'text/plain',
    content: scrubbed.sanitizedText,
    evidenceIncludedCount: selectedItems.length,
    totalEvidenceCount: investigation.evidence.length,
    omittedEvidenceCount: omittedCount,
    wasTruncated: Boolean(investigation.omittedMaterialNote) || omittedCount > 0,
    priorRedactionCount,
    additionalShareRedactions: scrubbed.redactionsApplied,
  };
}

/**
 * Action C: Prepares a privacy-safe, structured prompt for an AI coding agent
 * (e.g., Claude Code, Cursor, Antigravity, GitHub Copilot, Codex) to verify hypotheses
 * in the repository and implement a minimal, tested fix.
 */
export function prepareAiFixPromptShare(params: {
  investigation: InvestigationResult;
  includeEvidenceExcerpts?: boolean;
  userQuestion?: string;
  priorRedactionCount?: number;
  secretFindings?: SecretFinding[];
  customPatterns?: CustomRedactionPattern[];
}): SharePreviewPayload {
  const {
    investigation,
    includeEvidenceExcerpts = true,
    userQuestion,
    priorRedactionCount = 0,
    secretFindings = [],
    customPatterns = [],
  } = params;

  const validEvidence = investigation.evidence.filter((ev) => ev.verificationStatus !== 'invalid');
  const pointers = extractCodebasePointersFromEvidence(validEvidence);
  const includedEvidence = includeEvidenceExcerpts ? validEvidence : [];
  const omittedCount = Math.max(0, investigation.evidence.length - includedEvidence.length);

  const evidenceLookup = new Map<string, EvidenceReference>();
  for (const ev of investigation.evidence) {
    evidenceLookup.set(ev.id, ev);
  }

  const formatCiteList = (ids: string[]): string => {
    if (ids.length === 0) return 'none (unverified)';
    return ids
      .map((id) => {
        const ev = evidenceLookup.get(id);
        if (!ev || ev.verificationStatus === 'invalid') return `${id} (unverified)`;
        const range =
          ev.lineStart === ev.lineEnd ? `L${ev.lineStart}` : `L${ev.lineStart}–L${ev.lineEnd}`;
        return `${id} (${sanitizeSourceName(ev.sourceName)} ${range})`;
      })
      .join(', ');
  };

  const excerptBlocks = includedEvidence.map((ev) => {
    const baseName = sanitizeSourceName(ev.sourceName);
    const range =
      ev.lineStart === ev.lineEnd ? `L${ev.lineStart}` : `L${ev.lineStart}–L${ev.lineEnd}`;
    const numbered = scrubHostPathsFromPointer(ev.excerpt)
      .replace(/\r\n/g, '\n')
      .split('\n')
      .map((line, idx) => `${String(ev.lineStart + idx).padStart(4, ' ')} | ${line}`)
      .join('\n');

    return [
      `### ${ev.id} · \`${baseName}\` (${range}) · ${ev.category}`,
      '```text',
      numbered,
      '```',
    ].join('\n');
  });

  const lines: string[] = [
    '# AI Code Agent Remediation Brief (Generated by logan)',
    '',
    'You are an autonomous software engineering agent tasked with diagnosing and fixing an application failure in this repository based on a verified, privacy-sanitized log investigation.',
    '',
    '## Guardrails & Epistemic Rules (Read First)',
    '1. **Facts vs. Hypotheses:** Section 3 lists **Observed Facts** deterministically verified against sanitized log lines. Section 4 lists **Candidate Root-Cause Hypotheses**—treat hypotheses as plausible leads, NOT proven root causes, until you confirm them against actual source code in this repository.',
    '2. **Privacy Placeholders:** Sensitive values in logs were redacted locally as `[REDACTED_*]` placeholders. Never hardcode credentials, tokens, IPs, or `[REDACTED_*]` literal strings into code or tests.',
    '3. **Minimal, Verified Fix:** Inspect the relevant source files first, confirm the exact failure mechanism in code, implement a minimal root-cause fix, and add or update automated tests.',
    '',
    '## 1. Incident Overview',
    `- **Issue:** ${investigation.title}`,
    `- **Severity:** ${investigation.severity}`,
    `- **Investigation Status:** ${investigation.status.replace(/_/g, ' ')}`,
    `- **Evidence Verification:** ${formatVerificationSummaryLabel(investigation.verification.status)}`,
    ...(userQuestion?.trim()
      ? [`- **Developer Context / Question:** ${userQuestion.trim()}`]
      : []),
    ...(investigation.comparison
      ? [
          `- **Baseline Log Diff (\`${sanitizeSourceName(investigation.comparison.baselineSourceName)}\`):** ${investigation.comparison.summaryText}`,
        ]
      : []),
    '',
    '### Technical Summary',
    investigation.summary,
    '',
    '## 2. Codebase Entry Points to Search / Inspect First',
    ...(pointers.length > 0
      ? pointers.map((p) => `- ${p}`)
      : [
          '- Search the repository for the service names, error messages, and exception types described in the Observed Facts below.',
        ]),
    '',
    '## 3. Observed Facts (Verified Against Sanitized Log Lines)',
    ...(investigation.observedFacts.length > 0
      ? investigation.observedFacts.map((fact, idx) => {
          const isVerified =
            fact.verificationStatus !== 'invalid_citation' &&
            fact.verificationStatus !== 'unverified' &&
            fact.supportingEvidenceIds.length > 0;
          const statusTag = isVerified
            ? `[Verified · ${formatCiteList(fact.supportingEvidenceIds)}]`
            : '[Unverified citation — cross-check manually]';
          const head = fact.title ? `**${fact.title}:** ` : '';
          return `${idx + 1}. ${head}${fact.text} ${statusTag}`;
        })
      : ['- No discrete observed facts were established from the log excerpt.']),
    '',
    '## 4. Candidate Root-Cause Hypotheses (Confirm in Source Code Before Editing)',
    ...(investigation.rootCauseHypotheses.length > 0
      ? investigation.rootCauseHypotheses.map((hyp, idx) => {
          const conf = hyp.confidence ? `confidence estimate: ${hyp.confidence}` : 'hypothesis';
          const sup = `supporting: ${formatCiteList(hyp.supportingEvidenceIds)}`;
          const contra =
            hyp.contradictingEvidenceIds && hyp.contradictingEvidenceIds.length > 0
              ? ` · contradicting: ${formatCiteList(hyp.contradictingEvidenceIds)}`
              : '';
          const head = hyp.title ? `**${hyp.title}**` : '**Candidate Hypothesis**';
          const verifyLine = hyp.verificationNote
            ? `\n   - **How to confirm or rule out in code:** ${hyp.verificationNote}`
            : '';
          return `${idx + 1}. ${head} (${conf} · ${sup}${contra})\n   ${hyp.text}${verifyLine}`;
        })
      : ['- Inspect the codebase around the observed error lines to determine the root cause.']),
    '',
    '## 5. Recommended Remediation & Verification Plan',
    ...(investigation.recommendedActions.length > 0
      ? investigation.recommendedActions.map((act, idx) => {
          const prio = act.priority ? `[${act.priority.toUpperCase()}] ` : '';
          const head = act.title ? `**${prio}${act.title}:** ` : prio;
          return `${idx + 1}. ${head}${act.text}`;
        })
      : ['- Reproduce the error path in a test and implement appropriate error/timeout handling.']),
    ...(includeEvidenceExcerpts && excerptBlocks.length > 0
      ? [
          '',
          '## 6. Sanitized Supporting Log Excerpts',
          ...excerptBlocks,
        ]
      : []),
    ...(investigation.missingContext.length > 0 || investigation.caveats.length > 0
      ? [
          '',
          `## ${includeEvidenceExcerpts && excerptBlocks.length > 0 ? '7' : '6'}. Missing Context & Caveats`,
          ...investigation.missingContext.map((m) => `- Missing context: ${m}`),
          ...investigation.caveats.map((c) => `- Caveat: ${c}`),
        ]
      : []),
    ...(() => {
      const activeFindings = secretFindings.filter((f) => !f.isFalsePositive);
      const leakGuide = buildLeakPreventionGuidance(activeFindings);
      if (leakGuide.length === 0) return [];
      return [
        '',
        '## Secret-Leak Prevention (Fix the Logger Leak Alongside the Crash)',
        'logan intercepted sensitive values in the raw log before sharing. While fixing the failure above, also harden logging in the affected code path so secrets are never emitted to stdout/log sinks again:',
        ...leakGuide.map(
          (g) =>
            `- **${g.category} — ${g.title}:** ${g.recommendation}\n  \`\`\`ts\n  ${g.codeHint.replace(/\n/g, '\n  ')}\n  \`\`\``
        ),
      ];
    })(),
    '',
    '## Your Task',
    '1. Search and read the relevant files in this repository corresponding to the entry points and observed facts above.',
    '2. State clearly which candidate hypothesis is confirmed by the source code (or identify the true code-level cause if all hypotheses are ruled out).',
    '3. Implement a clean, minimal fix addressing the root cause and any unhandled error/rejection paths.',
    '4. Add or update unit/integration tests to prevent regressions, run the test suite, and summarize the changes made.',
  ];

  const rawPrompt = lines.join('\n');
  const scrubbed = sanitizeGeneratedText(rawPrompt, secretFindings, customPatterns);
  const slug = slugifyTitle(investigation.title);

  return {
    kind: 'fix_prompt',
    title: `AI Fix Prompt: ${investigation.title}`,
    filename: `logan-ai-fix-prompt-${slug}.md`,
    mimeType: 'text/markdown',
    content: scrubbed.sanitizedText,
    evidenceIncludedCount: includedEvidence.length,
    totalEvidenceCount: investigation.evidence.length,
    omittedEvidenceCount: omittedCount,
    wasTruncated: Boolean(investigation.omittedMaterialNote) || omittedCount > 0,
    priorRedactionCount,
    additionalShareRedactions: scrubbed.redactionsApplied,
  };
}

export function isShareCancellationError(err: unknown): boolean {
  if (!err) return false;
  if (err instanceof DOMException && err.name === 'AbortError') return true;
  const name = (err as { name?: unknown })?.name;
  if (typeof name === 'string' && name === 'AbortError') return true;
  const msg = err instanceof Error ? err.message : String(err);
  return /share canceled|share cancelled|cancelled|canceled|abort|dismissed by user/i.test(msg);
}

/**
 * Executes the user-confirmed outbound share via Capacitor Native Share (Android)
 * or Web Share API / File Download fallback (Browser), handling cancellation cleanly.
 */
export async function executePreparedShare(
  preview: SharePreviewPayload
): Promise<ShareActionOutcome> {
  const isNative = Capacitor.isNativePlatform();

  if (isNative) {
    try {
      if (preview.kind === 'evidence') {
        const tempFile = await loganAI.writeTempShareFile(preview.filename, preview.content);
        if (!tempFile?.uri) {
          return {
            status: 'failed',
            message: 'Could not create temporary evidence export file in cache directory.',
          };
        }
        await Share.share({
          title: preview.title,
          files: [tempFile.uri],
          dialogTitle: 'Share sanitized evidence',
        });
        return { status: 'shared' };
      }

      await Share.share({
        title: preview.title,
        text: preview.content,
        dialogTitle:
          preview.kind === 'fix_prompt'
            ? 'Share AI code agent fix prompt'
            : 'Share investigation result',
      });
      return { status: 'shared' };
    } catch (err) {
      if (isShareCancellationError(err)) {
        return { status: 'cancelled' };
      }
      return {
        status: 'failed',
        message: err instanceof Error ? err.message : 'Native share failed.',
      };
    }
  }

  // Web / Browser execution path
  const nav =
    typeof navigator !== 'undefined'
      ? (navigator as Navigator & {
          canShare?: (data?: ShareData) => boolean;
          share?: (data?: ShareData) => Promise<void>;
        })
      : null;

  if (nav && typeof nav.share === 'function') {
    try {
      if (preview.kind === 'evidence' && typeof File !== 'undefined' && typeof nav.canShare === 'function') {
        const fileObj = new File([preview.content], preview.filename, {
          type: preview.mimeType,
        });
        if (nav.canShare({ files: [fileObj] })) {
          await nav.share({
            title: preview.title,
            files: [fileObj],
          });
          return { status: 'shared' };
        }
      } else if (preview.kind === 'result' || preview.kind === 'fix_prompt') {
        await nav.share({
          title: preview.title,
          text: preview.content,
        });
        return { status: 'shared' };
      }
    } catch (err) {
      if (isShareCancellationError(err)) {
        return { status: 'cancelled' };
      }
      // Fall through to clean file download fallback when Web Share rejects for capability reasons
    }
  }

  try {
    triggerFileDownload(preview.filename, preview.content, preview.mimeType);
    return { status: 'downloaded' };
  } catch (err) {
    return {
      status: 'failed',
      message: err instanceof Error ? err.message : 'Unable to download share export.',
    };
  }
}

export function downloadPreparedShare(preview: SharePreviewPayload): ShareActionOutcome {
  try {
    triggerFileDownload(preview.filename, preview.content, preview.mimeType);
    return { status: 'downloaded' };
  } catch (err) {
    return {
      status: 'failed',
      message: err instanceof Error ? err.message : 'Download failed.',
    };
  }
}

export async function copyPreparedShareToClipboard(
  preview: SharePreviewPayload
): Promise<ShareActionOutcome> {
  try {
    if (typeof navigator === 'undefined' || !navigator.clipboard?.writeText) {
      return {
        status: 'failed',
        message: 'Clipboard API is unavailable in this environment.',
      };
    }
    await navigator.clipboard.writeText(preview.content);
    return { status: 'copied' };
  } catch (err) {
    return {
      status: 'failed',
      message: err instanceof Error ? err.message : 'Failed to copy to clipboard.',
    };
  }
}
