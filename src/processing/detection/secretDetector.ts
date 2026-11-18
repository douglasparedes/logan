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
    regex: /\b(AIza[0-9A-Za-z_-]{35}|sk-[A-Za-z0-9_-]{20,}|ghp_[A-Za-z0-9]{20,}|gho_[A-Za-z0-9]{20,}|xox[baprs]-[A-Za-z0-9-]{10,}|stripe_(?:live|test)_[A-Za-z0-9]{16,}|pk_(?:live|test)_[A-Za-z0-9]{16,}|sk_(?:live|test)_[A-Za-z0-9]{16,})\b/g,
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
    category: SecretCategory.PASSWORD,
    placeholderPrefix: 'PASSWORD',
    regex: /\b(?:password|passwd|pwd|db_pass|secret)\s*[:=]\s*["']?([^\s"',;}{]{4,})["']?/gi,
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

function computeLineAndColumn(text: string, index: number): { lineNumber: number; columnStart: number; lineText: string } {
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
    const regex = new RegExp(rule.regex.source, rule.regex.flags);
    let match: RegExpExecArray | null;
    while ((match = regex.exec(normalized)) !== null) {
      const value = rule.captureGroup ? match[rule.captureGroup] : match[0];
      if (!value) continue;
      // Avoid redacting an already-redacted placeholder
      if (/^\[REDACTED_[A-Z0-9_]+\]$/.test(value)) continue;

      const fullMatchStart = match.index;
      const offsetInMatch = rule.captureGroup ? match[0].indexOf(value) : 0;
      const startIndex = fullMatchStart + Math.max(0, offsetInMatch);
      const endIndex = startIndex + value.length;

      rawMatches.push({
        startIndex,
        endIndex,
        originalValue: value,
        category: rule.category,
        placeholderPrefix: rule.placeholderPrefix,
        confidence: rule.confidence,
      });

      if (match.index === regex.lastIndex) {
        regex.lastIndex += 1;
      }
    }
  }

  for (const custom of customPatterns) {
    if (!custom.enabled || !custom.pattern.trim()) continue;
    try {
      const regex = new RegExp(custom.pattern, 'g');
      let match: RegExpExecArray | null;
      while ((match = regex.exec(normalized)) !== null) {
        const value = match[1] ?? match[0];
        if (!value) continue;
        const startIndex = match.index + (match[1] ? match[0].indexOf(value) : 0);
        rawMatches.push({
          startIndex,
          endIndex: startIndex + value.length,
          originalValue: value,
          category: SecretCategory.CUSTOM_PATTERN,
          placeholderPrefix: 'CUSTOM',
          confidence: ConfidenceLevel.MEDIUM,
        });
        if (match.index === regex.lastIndex) regex.lastIndex += 1;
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

  return nonOverlapping.map((m, idx) => {
    const nextNum = (counters.get(m.placeholderPrefix) || 0) + 1;
    counters.set(m.placeholderPrefix, nextNum);
    const placeholder = `[REDACTED_${m.placeholderPrefix}_${String(nextNum).padStart(3, '0')}]`;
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
