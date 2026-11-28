import {
  ConfidenceLevel,
  SecretCategory,
  type RedactionResult,
  type SecretFinding,
  type SecurityFindingSummary,
} from '../../core/domain/types';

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

  let manualSeq =
    existingFindings.filter((f) => f.isManual || f.placeholder.startsWith('[REDACTED_MANUAL_'))
      .length;

  const additions: SecretFinding[] = [];
  let searchFrom = 0;

  while (searchFrom <= normalized.length - needle.length) {
    const idx = normalized.indexOf(needle, searchFrom);
    if (idx === -1) break;
    const endIdx = idx + needle.length;

    if (!overlapsExisting(idx, endIdx)) {
      manualSeq += 1;
      const before = normalized.slice(0, idx);
      const lastNewline = before.lastIndexOf('\n');
      const lineNumber = before.split('\n').length;
      const columnStart = lastNewline === -1 ? idx + 1 : idx - lastNewline;
      const lineStart = lastNewline === -1 ? 0 : lastNewline + 1;
      const nextNewline = normalized.indexOf('\n', idx);
      const lineText = normalized.slice(lineStart, nextNewline === -1 ? normalized.length : nextNewline);

      const defaultPlaceholder = `[REDACTED_MANUAL_${String(manualSeq).padStart(3, '0')}]`;
      additions.push({
        id: `manual_${Date.now()}_${manualSeq}`,
        category: SecretCategory.CUSTOM_PATTERN,
        placeholder: defaultPlaceholder,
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
