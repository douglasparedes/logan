import type { RedactionResult, SecretFinding, SecurityFindingSummary } from '../../core/domain/types';

export function applyRedactions(rawLog: string, findings: SecretFinding[]): RedactionResult {
  const normalized = rawLog.replace(/\r\n/g, '\n');
  if (findings.length === 0) {
    return {
      sanitizedLog: normalized,
      findings: [],
      activeRedactionCount: 0,
      restoredCount: 0,
    };
  }

  const ordered = [...findings].sort((a, b) => a.startIndex - b.startIndex);
  let output = '';
  let cursor = 0;
  let activeRedactionCount = 0;
  let restoredCount = 0;

  for (const finding of ordered) {
    if (finding.startIndex < cursor || finding.endIndex > normalized.length) {
      continue;
    }
    output += normalized.slice(cursor, finding.startIndex);
    if (finding.isRedacted) {
      const replacement = (finding.customPlaceholder || finding.placeholder).trim() || finding.placeholder;
      output += replacement;
      activeRedactionCount += 1;
    } else {
      output += finding.originalValue;
      restoredCount += 1;
    }
    cursor = finding.endIndex;
  }

  output += normalized.slice(cursor);

  return {
    sanitizedLog: output,
    findings: ordered,
    activeRedactionCount,
    restoredCount,
  };
}

export function summarizeSecurityFindings(findings: SecretFinding[]): SecurityFindingSummary[] {
  const map = new Map<SecretFinding['category'], { count: number; redactedCount: number }>();

  for (const f of findings) {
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
