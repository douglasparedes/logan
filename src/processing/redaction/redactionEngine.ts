import {
  ConfidenceLevel,
  SecretCategory,
  type CustomRedactionPattern,
  type RedactionRecord,
  type RedactionResult,
  type SecretFinding,
  type SecurityFindingSummary,
  type StructuredDiagnosis,
} from '../../core/domain/types';
import { detectSensitiveData } from '../detection/secretDetector';

function formatLinePreservingReplacement(originalValue: string, basePlaceholder: string): string {
  const lineCount = originalValue.split('\n').length;
  if (lineCount <= 1) {
    return basePlaceholder;
  }
  const contPlaceholder = basePlaceholder.endsWith(']')
    ? `${basePlaceholder.slice(0, -1)}_CONT]`
    : `${basePlaceholder}_CONT`;
  const lines = [basePlaceholder];
  for (let i = 1; i < lineCount; i += 1) {
    lines.push(contPlaceholder);
  }
  return lines.join('\n');
}

export interface ApplyRedactionOptions {
  /**
   * When true, any finding NOT explicitly marked `isFalsePositive: true` is
   * forcibly masked even if the user toggled `isRedacted: false` for local inspection.
   */
  forceMaskUnlessFalsePositive?: boolean;
}

export function applyRedactions(
  rawLog: string,
  findings: SecretFinding[],
  options?: ApplyRedactionOptions
): RedactionResult {
  const normalized = rawLog.replace(/\r\n/g, '\n');
  if (findings.length === 0) {
    return {
      sanitizedLog: normalized,
      findings: [],
      activeRedactionCount: 0,
      restoredCount: 0,
      falsePositiveCount: 0,
    };
  }

  const ordered = [...findings].sort((a, b) => a.startIndex - b.startIndex);
  let output = '';
  let cursor = 0;
  let activeRedactionCount = 0;
  let restoredCount = 0;
  let falsePositiveCount = 0;

  for (const finding of ordered) {
    if (finding.startIndex < cursor || finding.endIndex > normalized.length) {
      continue;
    }
    output += normalized.slice(cursor, finding.startIndex);

    const isFalsePositive = Boolean(finding.isFalsePositive);
    const shouldMask = isFalsePositive
      ? false
      : options?.forceMaskUnlessFalsePositive
        ? true
        : finding.isRedacted;

    if (shouldMask) {
      const baseReplacement =
        (finding.customPlaceholder || finding.placeholder).trim() || finding.placeholder;
      output += formatLinePreservingReplacement(finding.originalValue, baseReplacement);
      activeRedactionCount += 1;
    } else {
      output += finding.originalValue;
      if (isFalsePositive) {
        falsePositiveCount += 1;
      } else {
        restoredCount += 1;
      }
    }
    cursor = finding.endIndex;
  }

  output += normalized.slice(cursor);

  return {
    sanitizedLog: output,
    findings: ordered,
    activeRedactionCount,
    restoredCount,
    falsePositiveCount,
  };
}

/**
 * Produces a strictly cloud-safe log payload: every detected or manually added
 * finding is masked with its placeholder UNLESS the user explicitly marked it
 * as a benign false positive (`isFalsePositive: true`).
 */
export function buildCloudSafeLog(rawLog: string, findings: SecretFinding[]): string {
  return applyRedactions(rawLog, findings, { forceMaskUnlessFalsePositive: true }).sanitizedLog;
}

/**
 * Adds manual redaction findings for every non-overlapping exact occurrence of
 * `targetValue` in `rawLog` so users can mask organization-specific values that
 * heuristic regex rules did not match.
 */
export function addManualRedactionFindings(
  rawLog: string,
  existingFindings: SecretFinding[],
  targetValue: string,
  customPlaceholder?: string
): SecretFinding[] {
  const needle = targetValue.replace(/\r\n/g, '\n').trim();
  if (!needle) return existingFindings;

  const normalized = rawLog.replace(/\r\n/g, '\n');
  const sortedExisting = [...existingFindings].sort((a, b) => a.startIndex - b.startIndex);

  const overlapsExisting = (start: number, end: number): boolean =>
    sortedExisting.some((f) => start < f.endIndex && end > f.startIndex);

  const distinctManualPlaceholders = new Set(
    existingFindings
      .filter((f) => f.isManual || f.placeholder.startsWith('[REDACTED_MANUAL_'))
      .map((f) => f.placeholder)
  );
  const manualSeq = distinctManualPlaceholders.size + 1;
  const existingMatchPlaceholder = existingFindings.find(
    (f) => f.originalValue === needle
  )?.placeholder;
  const sharedPlaceholder =
    existingMatchPlaceholder || `[REDACTED_MANUAL_${String(manualSeq).padStart(3, '0')}]`;

  const additions: SecretFinding[] = [];
  let occurrenceIdx = 0;
  let searchFrom = 0;

  while (searchFrom <= normalized.length - needle.length) {
    const idx = normalized.indexOf(needle, searchFrom);
    if (idx === -1) break;
    const endIdx = idx + needle.length;

    if (!overlapsExisting(idx, endIdx)) {
      occurrenceIdx += 1;
      const before = normalized.slice(0, idx);
      const lastNewline = before.lastIndexOf('\n');
      const lineNumber = before.split('\n').length;
      const columnStart = lastNewline === -1 ? idx + 1 : idx - lastNewline;
      const lineStart = lastNewline === -1 ? 0 : lastNewline + 1;
      const nextNewline = normalized.indexOf('\n', idx);
      const lineText = normalized.slice(lineStart, nextNewline === -1 ? normalized.length : nextNewline);

      additions.push({
        id: `manual_${Date.now()}_${manualSeq}_${occurrenceIdx}`,
        category: SecretCategory.CUSTOM_PATTERN,
        placeholder: sharedPlaceholder,
        customPlaceholder: customPlaceholder?.trim() || undefined,
        originalValue: needle,
        lineNumber,
        startIndex: idx,
        endIndex: endIdx,
        columnStart,
        columnEnd: columnStart + needle.length,
        isRedacted: true,
        isFalsePositive: false,
        isManual: true,
        confidence: ConfidenceLevel.HIGH,
        contextSnippet: lineText.trim().slice(0, 140),
      });
    }

    searchFrom = endIdx;
  }

  if (additions.length === 0) return existingFindings;
  return [...existingFindings, ...additions].sort((a, b) => a.startIndex - b.startIndex);
}

export function summarizeSecurityFindings(findings: SecretFinding[]): SecurityFindingSummary[] {
  const map = new Map<SecretFinding['category'], { count: number; redactedCount: number }>();

  for (const f of findings) {
    if (f.isFalsePositive) continue;
    const entry = map.get(f.category) || { count: 0, redactedCount: 0 };
    entry.count += 1;
    if (f.isRedacted) entry.redactedCount += 1;
    map.set(f.category, entry);
  }

  return Array.from(map.entries()).map(([category, counts]) => ({
    category,
    count: counts.count,
    redactedCount: counts.redactedCount,
  }));
}

/**
 * Runs a second-pass secret scan and known-finding replacement on AI-generated output
 * or outbound share exports so no secret can accidentally leave the app.
 */
export function sanitizeGeneratedText(
  input: string,
  knownFindings: SecretFinding[] = [],
  customPatterns: CustomRedactionPattern[] = []
): { sanitizedText: string; redactionsApplied: number } {
  if (!input) {
    return { sanitizedText: '', redactionsApplied: 0 };
  }

  let working = input.replace(/\r\n/g, '\n');
  let redactionsApplied = 0;

  const activeKnown = knownFindings
    .filter((f) => !f.isFalsePositive && f.originalValue && f.originalValue.trim().length >= 4)
    .sort((a, b) => b.originalValue.length - a.originalValue.length);

  for (const finding of activeKnown) {
    const rawSecret = finding.originalValue;
    if (working.includes(rawSecret)) {
      const replacement = (finding.customPlaceholder || finding.placeholder).trim() || '[REDACTED]';
      const parts = working.split(rawSecret);
      redactionsApplied += parts.length - 1;
      working = parts.join(replacement);
    }
  }

  const secondaryFindings = detectSensitiveData(working, customPatterns);
  if (secondaryFindings.length > 0) {
    const applied = applyRedactions(working, secondaryFindings, {
      forceMaskUnlessFalsePositive: true,
    });
    redactionsApplied += applied.activeRedactionCount;
    working = applied.sanitizedLog;
  }

  return {
    sanitizedText: working,
    redactionsApplied,
  };
}

/**
 * Reconstructs synthetic `SecretFinding` scrubbers from persisted `RedactionRecord`s
 * so re-opened saved analyses still mask known original secrets on export/share.
 */
export function redactionRecordsToSecretFindings(records: RedactionRecord[] = []): SecretFinding[] {
  return records
    .filter(
      (r) =>
        Boolean(r.originalValue) &&
        r.originalValue !== '[NOT_STORED]' &&
        r.originalValue.trim().length >= 4
    )
    .map((r, idx) => ({
      id: r.id || `saved_finding_${idx + 1}`,
      category: r.category,
      placeholder: r.placeholder || '[REDACTED]',
      originalValue: r.originalValue,
      lineNumber: r.lineNumber || 1,
      startIndex: 0,
      endIndex: r.originalValue.length,
      columnStart: 1,
      columnEnd: 1 + r.originalValue.length,
      isRedacted: true,
      isFalsePositive: false,
      confidence: ConfidenceLevel.HIGH,
      contextSnippet: '',
    }));
}

/**
 * Collapses small-model n-gram / sentence repetition loops (e.g. quantized 1B int4 models
 * repeating the same sentence 20 times) while preserving distinct technical sentences.
 */
export function collapseRepetitiveProse(raw: string, maxChars = 600): string {
  if (!raw) return '';
  const normalized = raw.replace(/[ \t]+/g, ' ').trim();
  if (!normalized) return '';

  const segments = normalized.split(/(?<=[.!?])\s+/);
  const deduped: string[] = [];
  const seenKeys = new Set<string>();
  for (const seg of segments) {
    const trimmed = seg.trim();
    if (!trimmed) continue;
    const key = trimmed.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
    if (key.length >= 16 && seenKeys.has(key)) {
      continue;
    }
    if (key.length >= 16) {
      seenKeys.add(key);
    }
    deduped.push(trimmed);
  }

  let joined = deduped.join(' ');
  // Collapse inline unpunctuated phrase loops (4-10 word span repeated >= 2 times)
  joined = joined.replace(/\b((?:\S+\s+){3,9}\S+)(?:\s+\1)+/gi, '$1');

  if (joined.length <= maxChars) return joined;
  const cut = joined.slice(0, maxChars);
  const lastPeriod = cut.lastIndexOf('.');
  if (lastPeriod >= Math.floor(maxChars * 0.5)) {
    return cut.slice(0, lastPeriod + 1).trim();
  }
  const lastSpace = cut.lastIndexOf(' ');
  return `${(lastSpace > 40 ? cut.slice(0, lastSpace) : cut).replace(/[,;:]+$/, '')}...`;
}

/**
 * Scrubs all text fields of a `StructuredDiagnosis` so locally restored secrets
 * (`isRedacted: false`, `isFalsePositive: false`) never persist into saved history,
 * Markdown/JSON exports, or Cloud Firestore sync.
 */
export function sanitizeStructuredDiagnosis(
  diagnosis: StructuredDiagnosis,
  knownFindings: SecretFinding[] = [],
  customPatterns: CustomRedactionPattern[] = []
): StructuredDiagnosis {
  const scrub = (text: string, maxChars = 600): string =>
    collapseRepetitiveProse(
      sanitizeGeneratedText(text, knownFindings, customPatterns).sanitizedText,
      maxChars
    );
  const scrubVerbatim = (text: string): string =>
    sanitizeGeneratedText(text, knownFindings, customPatterns).sanitizedText;

  return {
    ...diagnosis,
    title: scrub(diagnosis.title, 180),
    summary: scrub(diagnosis.summary, 600),
    probableCauses: diagnosis.probableCauses.map((c) => ({
      ...c,
      title: scrub(c.title, 180),
      explanation: scrub(c.explanation, 600),
    })),
    evidence: diagnosis.evidence.map((e) => ({
      ...e,
      explanation: scrub(e.explanation, 360),
      excerpt: scrubVerbatim(e.excerpt),
    })),
    recommendedSteps: diagnosis.recommendedSteps.map((s) => ({
      ...s,
      title: scrub(s.title, 180),
      explanation: scrub(s.explanation, 600),
    })),
    missingContext: diagnosis.missingContext.map((m) => scrub(m, 360)),
    caveats: diagnosis.caveats.map((c) => scrub(c, 360)),
  };
}

export interface LeakPreventionGuidance {
  category: SecretCategory;
  title: string;
  recommendation: string;
  codeHint: string;
}

/**
 * Generates actionable logger-hardening guidance ("Fix the Leak, Not Just the Crash")
 * tailored to the categories of sensitive exposures detected in the log.
 */
export function buildLeakPreventionGuidance(
  summaries: Array<{ category: SecretCategory; count?: number }>
): LeakPreventionGuidance[] {
  const seen = new Set<SecretCategory>();
  const items: LeakPreventionGuidance[] = [];

  for (const entry of summaries) {
    if (seen.has(entry.category)) continue;
    seen.add(entry.category);

    switch (entry.category) {
      case SecretCategory.JWT:
      case SecretCategory.BEARER_TOKEN:
        items.push({
          category: entry.category,
          title: 'Scrub Authorization & Cookie headers in HTTP/logger middleware',
          recommendation:
            'Never serialize raw request headers on 401/500 paths; configure logger path redaction and rotate any long-lived token exposed in plaintext.',
          codeHint:
            `// Pino / Node logger redaction:\nlogger = pino({ redact: ['req.headers.authorization', 'req.headers.cookie', '*.token', '*.jwt'] });`,
        });
        break;
      case SecretCategory.DATABASE_URL:
      case SecretCategory.CONNECTION_STRING:
      case SecretCategory.PASSWORD:
        items.push({
          category: entry.category,
          title: 'Strip credentials before logging DB URLs or config objects',
          recommendation:
            'Format connection strings via URL parsing (`url.password = ""`) before logging startup/pool diagnostics, and rotate leaked DB credentials.',
          codeHint:
            `const safeUrl = new URL(process.env.DATABASE_URL); safeUrl.password = '[REDACTED]'; logger.info({ db: safeUrl.toString() });`,
        });
        break;
      case SecretCategory.API_KEY:
      case SecretCategory.CLOUD_KEY:
      case SecretCategory.AWS_CREDENTIAL:
        items.push({
          category: entry.category,
          title: 'Revoke exposed API/cloud keys & remove query-string secrets',
          recommendation:
            'Move API keys out of URL query parameters (`?api_key=...` leaks into access logs) into headers, scrub `x-api-key`, and rotate exposed keys.',
          codeHint:
            `// Scrub query secrets & API key headers before logging:\nredact: ['req.headers["x-api-key"]', 'req.query.api_key', 'req.query.token']`,
        });
        break;
      case SecretCategory.PRIVATE_KEY:
        items.push({
          category: entry.category,
          title: 'Rotate exposed PEM key & load key material by secret reference',
          recommendation:
            'Never dump environment dicts or TLS key buffers to stdout; mount keys from KMS/Secret Manager or file paths and rotate the compromised keypair immediately.',
          codeHint:
            `// Log key fingerprint/KID only, never raw PEM material:\nlogger.info({ tlsKeyLoaded: true, keyId: cert.serialNumber });`,
        });
        break;
      case SecretCategory.EMAIL:
        items.push({
          category: entry.category,
          title: 'Log opaque user IDs instead of raw user email PII',
          recommendation:
            'Replace plaintext email addresses in application logs with internal `userId` or a salted hash to stay GDPR/SOC2 compliant.',
          codeHint:
            `logger.warn({ userId: user.id }, 'Authentication rejected'); // Omit user.email`,
        });
        break;
      default:
        items.push({
          category: entry.category,
          title: `Mask ${entry.category} values at the logger boundary`,
          recommendation:
            'Add a structured log serializer/filter so internal endpoints and custom identifiers are masked before reaching log sinks.',
          codeHint:
            `// Attach a log filter / redaction rule before transport emission`,
        });
        break;
    }
  }

  return items;
}
