export type EvidenceTokenKind = 'plain' | 'redacted' | 'error' | 'warn';

export interface EvidenceToken {
  text: string;
  kind: EvidenceTokenKind;
}

const TOKEN_PATTERN =
  /(\[REDACTED[:_][A-Z0-9_]+\]|\[CUSTOM[:_][A-Z0-9_]+\]|\b(?:FATAL|ERROR|OOMKilled|ECONNREFUSED|ETIMEDOUT|ENOTFOUND|ECONNRESET|OutOfMemoryError|Unhandled rejection|Traceback)\b|\b(?:WARN|WARNING|HTTP\s+(?:401|403|404|429|500|502|503|504)|504|503|502|401|403)\b)/g;

const ERROR_TOKEN_TEST =
  /^(?:FATAL|ERROR|OOMKilled|ECONNREFUSED|ETIMEDOUT|ENOTFOUND|ECONNRESET|OutOfMemoryError|Unhandled rejection|Traceback)$/;

export function tokenizeEvidenceLine(line: string): EvidenceToken[] {
  if (!line) return [{ text: '', kind: 'plain' }];

  const tokens: EvidenceToken[] = [];
  let lastIndex = 0;

  for (const match of line.matchAll(TOKEN_PATTERN)) {
    const idx = match.index ?? 0;
    const value = match[0];

    if (idx > lastIndex) {
      tokens.push({ text: line.slice(lastIndex, idx), kind: 'plain' });
    }

    let kind: EvidenceTokenKind = 'warn';
    if (
      value.startsWith('[REDACTED_') ||
      value.startsWith('[REDACTED:') ||
      value.startsWith('[CUSTOM_') ||
      value.startsWith('[CUSTOM:')
    ) {
      kind = 'redacted';
    } else if (ERROR_TOKEN_TEST.test(value)) {
      kind = 'error';
    }

    tokens.push({ text: value, kind });
    lastIndex = idx + value.length;
  }

  if (lastIndex < line.length) {
    tokens.push({ text: line.slice(lastIndex), kind: 'plain' });
  }

  return tokens.length > 0 ? tokens : [{ text: line, kind: 'plain' }];
}
