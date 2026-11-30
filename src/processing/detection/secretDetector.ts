import {
  ConfidenceLevel,
  SecretCategory,
  type CustomRedactionPattern,
  type SecretFinding,
} from '../../core/domain/types';

interface PatternRule {
  category: SecretCategory;
  placeholderPrefix: string;
  regex: RegExp;
  captureGroup?: number;
  confidence: ConfidenceLevel;
}

type RegExpExecWithIndices = RegExpExecArray & {
  indices?: Array<[number, number] | undefined>;
};

const IGNORED_TRIVIAL_VALUES = new Set([
  'null',
  'undefined',
  'true',
  'false',
  'none',
  'empty',
  '<empty>',
  '<redacted>',
  'redacted',
  'missing',
  'invalid',
  'expired',
  'required',
  'unset',
  'omitted',
  'masked',
]);

export const MAX_CUSTOM_REGEX_LENGTH = 500;
const MAX_REGEX_MATCHES_PER_RULE = 10_000;

/**
 * Guards against malformed regexes and catastrophic backtracking (ReDoS) patterns
 * such as nested quantifiers `(a+)+`, `(.*)*`, or `([a-z]+){2,}`.
 */
export function validateSafeCustomRegex(pattern: string): { valid: boolean; error?: string } {
  const trimmed = pattern.trim();
  if (!trimmed) {
    return { valid: false, error: 'Regex pattern cannot be empty.' };
  }
  if (trimmed.length > MAX_CUSTOM_REGEX_LENGTH) {
    return {
      valid: false,
      error: `Regex pattern exceeds maximum length of ${MAX_CUSTOM_REGEX_LENGTH} characters.`,
    };
  }

  // Detect nested quantifiers on groups, e.g. `(a+)+`, `([a-z]*)+`, `(foo|bar+)*`
  const nestedQuantifierRe = /\([^()\\]*(?:\\.[^()\\]*)*(?:[+*]|\{\d+,?\d*\})[^()\\]*\)\s*(?:[+*?]|\{\d+,?\d*\})/;
  if (nestedQuantifierRe.test(trimmed)) {
    return {
      valid: false,
      error: 'Unsafe nested quantifier detected (potential ReDoS catastrophic backtracking). Simplify the repetition.',
    };
  }

  try {
    new RegExp(trimmed, 'g');
    return { valid: true };
  } catch (err) {
    return {
      valid: false,
      error: err instanceof Error ? err.message : 'Invalid regular expression syntax.',
    };
  }
}

const BUILTIN_RULES: PatternRule[] = [
  {
    category: SecretCategory.PRIVATE_KEY,
    placeholderPrefix: 'PRIVATE_KEY',
    regex: /-----BEGIN (?:RSA |EC |DSA |OPENSSH |PGP )?PRIVATE KEY-----[\s\S]*?-----END (?:RSA |EC |DSA |OPENSSH |PGP )?PRIVATE KEY-----/g,
    confidence: ConfidenceLevel.HIGH,
  },
  {
    category: SecretCategory.JWT,
    placeholderPrefix: 'JWT',
    regex: /\beyJ[A-Za-z0-9_-]{8,}\.eyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\b/g,
    confidence: ConfidenceLevel.HIGH,
  },
  {
    category: SecretCategory.BEARER_TOKEN,
    placeholderPrefix: 'TOKEN',
    regex: /\bBearer\s+([A-Za-z0-9._~+/=-]{12,})/gi,
    captureGroup: 1,
    confidence: ConfidenceLevel.HIGH,
  },
  {
    category: SecretCategory.BEARER_TOKEN,
    placeholderPrefix: 'AUTH_HEADER',
    regex: /\bAuthorization\s*:\s*(?:Basic|Digest)\s+([A-Za-z0-9._~+/=-]{12,})/gi,
    captureGroup: 1,
    confidence: ConfidenceLevel.HIGH,
  },
  {
    category: SecretCategory.BEARER_TOKEN,
    placeholderPrefix: 'SESSION_TOKEN',
    regex: /\b(?:x-auth-token|session[_-]?token|session[_-]?id|connect\.sid)\s*[:=]\s*["']?([A-Za-z0-9._~+/=%-]{14,})["']?/gi,
    captureGroup: 1,
    confidence: ConfidenceLevel.HIGH,
  },
  {
    category: SecretCategory.BEARER_TOKEN,
    placeholderPrefix: 'COOKIE_SECRET',
    regex: /\b(?:Set-Cookie|Cookie)\s*:\s*[^\r\n=]{1,48}=([A-Za-z0-9._~+/=%-]{12,})/gi,
    captureGroup: 1,
    confidence: ConfidenceLevel.HIGH,
  },
  {
    category: SecretCategory.AWS_CREDENTIAL,
    placeholderPrefix: 'AWS_KEY',
    regex: /\b((?:AKIA|ASIA|AROA|AIDA)[0-9A-Z]{16})\b/g,
    captureGroup: 1,
    confidence: ConfidenceLevel.HIGH,
  },
  {
    category: SecretCategory.AWS_CREDENTIAL,
    placeholderPrefix: 'AWS_SECRET',
    regex: /(?:aws_secret_access_key|AWS_SECRET_ACCESS_KEY)\s*[:=]\s*["']?([A-Za-z0-9/+=]{24,})["']?/g,
    captureGroup: 1,
    confidence: ConfidenceLevel.HIGH,
  },
  {
    category: SecretCategory.CLOUD_KEY,
    placeholderPrefix: 'CLOUD_KEY',
    regex: /\b(AIza[0-9A-Za-z_-]{35}|ya29\.[A-Za-z0-9_-]{20,}|github_pat_[A-Za-z0-9_]{22,}|sk-ant-[A-Za-z0-9_-]{20,}|sk-[A-Za-z0-9_-]{20,}|ghp_[A-Za-z0-9]{20,}|gho_[A-Za-z0-9]{20,}|glpat-[A-Za-z0-9_-]{20,}|hf_[A-Za-z0-9]{20,}|npm_[A-Za-z0-9]{20,}|SG\.[A-Za-z0-9_-]{16,}\.[A-Za-z0-9_-]{16,}|xox[baprs]-[A-Za-z0-9-]{10,}|stripe_(?:live|test)_[A-Za-z0-9]{16,}|pk_(?:live|test)_[A-Za-z0-9]{16,}|sk_(?:live|test)_[A-Za-z0-9]{16,})\b/g,
    captureGroup: 1,
    confidence: ConfidenceLevel.HIGH,
  },
  {
    category: SecretCategory.CLOUD_KEY,
    placeholderPrefix: 'AZURE_KEY',
    regex: /\bAccountKey=([A-Za-z0-9+/=]{32,})/g,
    captureGroup: 1,
    confidence: ConfidenceLevel.HIGH,
  },
  {
    category: SecretCategory.CLOUD_KEY,
    placeholderPrefix: 'APPCHECK_DEBUG_TOKEN',
    regex: /App\s?Check debug token\s*[:=]\s*["']?([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})["']?/gi,
    captureGroup: 1,
    confidence: ConfidenceLevel.HIGH,
  },
  {
    category: SecretCategory.CLOUD_KEY,
    placeholderPrefix: 'WEBHOOK_URL',
    regex: /\b(https:\/\/hooks\.slack\.com\/services\/T[A-Za-z0-9_]+\/B[A-Za-z0-9_]+\/[A-Za-z0-9_]+)\b/g,
    captureGroup: 1,
    confidence: ConfidenceLevel.HIGH,
  },
  {
    category: SecretCategory.DATABASE_URL,
    placeholderPrefix: 'DB_URL',
    regex: /\b((?:postgres(?:ql)?|mysql|mongodb(?:\+srv)?|redis|rediss|amqp):\/\/[^\s"'<>`]+:[^\s"'<>`@]+@[^\s"'<>`]+)/gi,
    captureGroup: 1,
    confidence: ConfidenceLevel.HIGH,
  },
  {
    category: SecretCategory.CONNECTION_STRING,
    placeholderPrefix: 'CONN_STR',
    regex: /\b((?:Server|Data Source|Host)=[^;\n]+;[^;\n]*(?:Password|Pwd)=[^;\s\n]+(?:;[^\n]*)?)/gi,
    captureGroup: 1,
    confidence: ConfidenceLevel.HIGH,
  },
  {
    category: SecretCategory.API_KEY,
    placeholderPrefix: 'API_KEY',
    regex: /\b(?:api[_-]?key|x-api-key|access[_-]?key|client[_-]?secret|secret[_-]?key)\s*[:=]\s*["']?([A-Za-z0-9._~+/=-]{10,})["']?/gi,
    captureGroup: 1,
    confidence: ConfidenceLevel.HIGH,
  },
  {
    category: SecretCategory.API_KEY,
    placeholderPrefix: 'QUERY_SECRET',
    regex: /[?&](?:api[_-]?key|access[_-]?token|auth[_-]?token|token|client[_-]?secret|sig|signature)=([^&\s"'<>#]{8,})/gi,
    captureGroup: 1,
    confidence: ConfidenceLevel.HIGH,
  },
  {
    category: SecretCategory.PASSWORD,
    placeholderPrefix: 'PASSWORD',
    regex: /\b(?:[A-Za-z0-9_]*?(?:password|passwd|pwd|db_pass|secret))\s*[:=]\s*["']?(?![A-Za-z0-9_]+[:=])([^\s"',;}{]{4,})["']?/gi,
    captureGroup: 1,
    confidence: ConfidenceLevel.MEDIUM,
  },
  {
    category: SecretCategory.EMAIL,
    placeholderPrefix: 'EMAIL',
    regex: /\b([A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,})\b/g,
    captureGroup: 1,
    confidence: ConfidenceLevel.MEDIUM,
  },
  {
    category: SecretCategory.PRIVATE_IP,
    placeholderPrefix: 'PRIVATE_IP',
    regex: /\b((?:10\.\d{1,3}|172\.(?:1[6-9]|2\d|3[01])|192\.168)\.\d{1,3}\.\d{1,3})\b/g,
    captureGroup: 1,
    confidence: ConfidenceLevel.MEDIUM,
  },
  {
    category: SecretCategory.INTERNAL_URL,
    placeholderPrefix: 'INTERNAL_URL',
    regex: /\b(https?:\/\/(?:[a-z0-9-]+\.)*(?:internal|local|corp|lan|intranet|svc\.cluster\.local)(?::\d+)?(?:\/[^\s"'<>`]*)?)/gi,
    captureGroup: 1,
    confidence: ConfidenceLevel.MEDIUM,
  },
];

function createGlobalRegexWithIndices(source: string, baseFlags: string): RegExp {
  const cleanFlags = Array.from(new Set((baseFlags + 'g').split(''))).join('');
  try {
    const withIndices = cleanFlags.includes('d') ? cleanFlags : `${cleanFlags}d`;
    return new RegExp(source, withIndices);
  } catch {
    return new RegExp(source, cleanFlags);
  }
}

function resolveGroupSpan(
  match: RegExpExecWithIndices,
  groupIndex: number | undefined,
  value: string
): { startIndex: number; endIndex: number } {
  if (groupIndex && match.indices && match.indices[groupIndex]) {
    const [start, end] = match.indices[groupIndex]!;
    return { startIndex: start, endIndex: end };
  }
  if (groupIndex) {
    // Fallback when `d` flag is unavailable: use lastIndexOf so key prefixes (e.g. `password=password`) never match the key
    const offset = match[0].lastIndexOf(value);
    const startIndex = match.index + Math.max(0, offset);
    return { startIndex, endIndex: startIndex + value.length };
  }
  return { startIndex: match.index, endIndex: match.index + value.length };
}

function isTrivialOrAlreadyRedacted(value: string): boolean {
  const trimmed = value.trim();
  if (!trimmed) return true;
  if (/^\[REDACTED[:_][A-Z0-9_]+\]$/.test(trimmed)) return true;
  if (/^\[CUSTOM[:_][A-Z0-9_]+\]$/.test(trimmed)) return true;
  if (/^\*+$/.test(trimmed)) return true;
  if (IGNORED_TRIVIAL_VALUES.has(trimmed.toLowerCase())) return true;
  return false;
}

function computeLineAndColumn(
  text: string,
  index: number
): { lineNumber: number; columnStart: number; lineText: string } {
  const before = text.slice(0, index);
  const lastNewline = before.lastIndexOf('\n');
  const lineNumber = before.split('\n').length;
  const columnStart = lastNewline === -1 ? index + 1 : index - lastNewline;
  const lineStart = lastNewline === -1 ? 0 : lastNewline + 1;
  const nextNewline = text.indexOf('\n', index);
  const lineText = text.slice(lineStart, nextNewline === -1 ? text.length : nextNewline);
  return { lineNumber, columnStart, lineText };
}

export function detectSensitiveData(
  rawLog: string,
  customPatterns: CustomRedactionPattern[] = []
): SecretFinding[] {
  const normalized = rawLog.replace(/\r\n/g, '\n');
  const rawMatches: Array<{
    startIndex: number;
    endIndex: number;
    originalValue: string;
    category: SecretCategory;
    placeholderPrefix: string;
    confidence: ConfidenceLevel;
  }> = [];

  for (const rule of BUILTIN_RULES) {
    const regex = createGlobalRegexWithIndices(rule.regex.source, rule.regex.flags);
    let match: RegExpExecWithIndices | null;
    let iterations = 0;
    while (
      iterations < MAX_REGEX_MATCHES_PER_RULE &&
      (match = regex.exec(normalized) as RegExpExecWithIndices | null) !== null
    ) {
      iterations += 1;
      if (match[0].length === 0) {
        regex.lastIndex += 1;
        continue;
      }

      const value = rule.captureGroup ? match[rule.captureGroup] : match[0];
      if (!value || isTrivialOrAlreadyRedacted(value)) {
        continue;
      }

      const { startIndex, endIndex } = resolveGroupSpan(match, rule.captureGroup, value);
      rawMatches.push({
        startIndex,
        endIndex,
        originalValue: value,
        category: rule.category,
        placeholderPrefix: rule.placeholderPrefix,
        confidence: rule.confidence,
      });
    }
  }

  for (const custom of customPatterns) {
    if (!custom.enabled || !custom.pattern.trim()) continue;
    if (!validateSafeCustomRegex(custom.pattern).valid) continue;
    try {
      const regex = createGlobalRegexWithIndices(custom.pattern, 'g');
      let match: RegExpExecWithIndices | null;
      let iterations = 0;
      while (
        iterations < MAX_REGEX_MATCHES_PER_RULE &&
        (match = regex.exec(normalized) as RegExpExecWithIndices | null) !== null
      ) {
        iterations += 1;
        if (match[0].length === 0) {
          regex.lastIndex += 1;
          continue;
        }

        const hasGroup1 = typeof match[1] === 'string' && match[1].length > 0;
        const value = hasGroup1 ? match[1] : match[0];
        if (!value || isTrivialOrAlreadyRedacted(value)) {
          continue;
        }

        const { startIndex, endIndex } = resolveGroupSpan(match, hasGroup1 ? 1 : undefined, value);
        rawMatches.push({
          startIndex,
          endIndex,
          originalValue: value,
          category: SecretCategory.CUSTOM_PATTERN,
          placeholderPrefix: 'CUSTOM',
          confidence: ConfidenceLevel.MEDIUM,
        });
      }
    } catch {
      // Ignore invalid user-supplied regex safely without crashing scan
    }
  }

  // Sort by startIndex ascending, longest match first on ties, and deduplicate overlaps
  rawMatches.sort((a, b) => {
    if (a.startIndex !== b.startIndex) return a.startIndex - b.startIndex;
    return b.endIndex - b.startIndex - (a.endIndex - a.startIndex);
  });

  const nonOverlapping: typeof rawMatches = [];
  let cursor = -1;
  for (const m of rawMatches) {
    if (m.startIndex >= cursor) {
      nonOverlapping.push(m);
      cursor = m.endIndex;
    }
  }

  const counters = new Map<string, number>();
  const referentialPlaceholders = new Map<string, string>();

  return nonOverlapping.map((m, idx) => {
    const valueKey = `${m.placeholderPrefix}\u0000${m.originalValue}`;
    let placeholder = referentialPlaceholders.get(valueKey);
    if (!placeholder) {
      const nextNum = (counters.get(m.placeholderPrefix) || 0) + 1;
      counters.set(m.placeholderPrefix, nextNum);
      placeholder = `[REDACTED_${m.placeholderPrefix}_${String(nextNum).padStart(3, '0')}]`;
      referentialPlaceholders.set(valueKey, placeholder);
    }
    const { lineNumber, columnStart, lineText } = computeLineAndColumn(normalized, m.startIndex);

    return {
      id: `finding_${idx + 1}`,
      category: m.category,
      placeholder,
      originalValue: m.originalValue,
      lineNumber,
      startIndex: m.startIndex,
      endIndex: m.endIndex,
      columnStart,
      columnEnd: columnStart + m.originalValue.length,
      isRedacted: true,
      confidence: m.confidence,
      contextSnippet: lineText.trim().slice(0, 140),
    };
  });
}
