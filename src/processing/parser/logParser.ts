import {
  ErrorCategory,
  SeverityLevel,
  type ErrorSignal,
  type LogLine,
  type LogPreprocessingMetadata,
} from '../../core/domain/types';

const TIMESTAMP_PATTERNS: RegExp[] = [
  /\b\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:?\d{2})?\b/,
  /\b\d{2}-\d{2}\s+\d{2}:\d{2}:\d{2}\.\d{3,6}\b/,
  /\b\d{2}\/\w{3}\/\d{4}:\d{2}:\d{2}:\d{2}(?: [+-]\d{4})?\b/,
  /\b(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)\s+\d{1,2}\s+\d{2}:\d{2}:\d{2}\b/,
  /\b\d{2}:\d{2}:\d{2}(?:[.,]\d{3,6})?\b/,
];

const LEVEL_REGEX = /\b(FATAL|CRITICAL|ERROR|ERR|WARN|WARNING|INFO|DEBUG|TRACE)\b/i;
const LOGCAT_THREADTIME_REGEX =
  /^\s*\d{2}-\d{2}\s+\d{2}:\d{2}:\d{2}\.\d{3,6}\s+\d+\s+\d+\s+([FEWIDV])\s+[^\s:]+\s*:/;
const LOGCAT_BRIEF_REGEX = /^\s*([FEWIDV])\/[^\s(]+(?:\(\s*\d+\))?\s*:/;

const STACK_FRAME_PATTERNS: RegExp[] = [
  /^\s*at\s+[\w.$<>[\]/:-]+\s*\(.*\)$/,
  /^\s*at\s+[^\r\n]+?\s+in\s+[^\r\n]+?:line\s+\d+\s*$/,
  /^\s*at\s+[^\s:]+\.rs:\d+(?::\d+)?\s*$/,
  /^\s*at\s+async\s+/,
  /^\s*File\s+"[^"]+",\s+line\s+\d+/,
  /^\s*Caused by:\s+/,
  /^\s*\.\.\.\s+\d+\s+more\s*$/,
  /^\s*Traceback \(most recent call last\):/,
  /^\s*goroutine\s+\d+\s+\[/,
  /^\s*(?:[\w./-]+\/)?[\w.-]+\.go:\d+(?:\s+\+0x[0-9a-fA-F]+)?\s*$/,
];

const EXCEPTION_REGEX =
  /\b([A-Z][A-Za-z0-9_]*(?:Error|Exception|Panic|Fault|Failure)|ERR_[A-Z0-9_]+|ECONNREFUSED|ECONNRESET|ETIMEDOUT|ENOTFOUND|SQLSTATE\[\w+\]|ORA-\d{5})\b/;

const HTTP_STATUS_REGEX =
  /(?:HTTP\/[\d.]+\s+|status(?:\s+code)?[:= ]+)([45]\d{2})\b|\b([45]\d{2})\s+(?:Bad Request|Unauthorized|Forbidden|Not Found|Request Timeout|Conflict|Too Many Requests|Internal Server Error|Bad Gateway|Service Unavailable|Gateway Timeout)\b/i;

function normalizeFingerprint(input: string): string {
  const cleaned = input
    .replace(/\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:?\d{2})?/g, '<TS>')
    .replace(/\b\d{1,3}(?:\.\d{1,3}){3}(?::\d+)?\b/g, '<IP>')
    .replace(/\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/gi, '<UUID>')
    .replace(/\b\d+\b/g, '<N>')
    .trim();

  let hash = 2166136261;
  for (let i = 0; i < cleaned.length; i += 1) {
    hash ^= cleaned.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return `fp_${(hash >>> 0).toString(16).padStart(8, '0')}`;
}

function classifyLineCategory(line: string, httpStatus: number | null): ErrorCategory | null {
  const lower = line.toLowerCase();
  if (
    /postgres|psql|pg_|sequelize|prisma|typeorm|mysql|sqlite|sqlstate|connection pool|deadlock|relation .* does not exist|econnrefused.*5432|database/i.test(
      lower
    )
  ) {
    return ErrorCategory.DATABASE;
  }
  if (
    /unauthorized|forbidden|invalid token|jwt|expired token|signature verification|oauth|permission denied|auth|401|403/i.test(
      lower
    ) ||
    httpStatus === 401 ||
    httpStatus === 403
  ) {
    return ErrorCategory.AUTHENTICATION;
  }
  if (/etimedout|timed out|timeout|deadline exceeded|gateway timeout|504/i.test(lower) || httpStatus === 504) {
    return ErrorCategory.TIMEOUT;
  }
  if (/econnrefused|econnreset|enotfound|ehostunreach|dns|tls|ssl|socket hang up|network/i.test(lower)) {
    return ErrorCategory.NETWORK;
  }
  if (/docker|container|kubernetes|k8s|oomkilled|exit code|crashloopbackoff|helm|deploy|port .* already in use/i.test(lower)) {
    return ErrorCategory.DEPLOYMENT;
  }
  if (/missing env|environment variable|enoent|config|yaml|json parse|invalid configuration/i.test(lower)) {
    return ErrorCategory.CONFIGURATION;
  }
  if (httpStatus !== null && httpStatus >= 400) {
    return ErrorCategory.HTTP_API;
  }
  if (EXCEPTION_REGEX.test(line)) {
    return ErrorCategory.RUNTIME_EXCEPTION;
  }
  return null;
}

function mapRawLevel(token: string): LogLine['level'] {
  const up = token.toUpperCase();
  if (up === 'FATAL' || up === 'CRITICAL') return 'FATAL';
  if (up === 'ERROR' || up === 'ERR') return 'ERROR';
  if (up === 'WARN' || up === 'WARNING') return 'WARN';
  if (up === 'INFO') return 'INFO';
  if (up === 'DEBUG') return 'DEBUG';
  if (up === 'TRACE') return 'TRACE';
  return null;
}

function mapLogcatLetter(letter: string): LogLine['level'] {
  switch (letter.toUpperCase()) {
    case 'F':
      return 'FATAL';
    case 'E':
      return 'ERROR';
    case 'W':
      return 'WARN';
    case 'I':
      return 'INFO';
    case 'D':
      return 'DEBUG';
    case 'V':
      return 'TRACE';
    default:
      return null;
  }
}

export function parseLogContent(rawLog: string): {
  lines: LogLine[];
  metadata: LogPreprocessingMetadata;
} {
  const rawLines = rawLog.replace(/\r\n/g, '\n').split('\n');
  const lines: LogLine[] = [];
  const httpStatusSet = new Set<number>();
  const exceptionSet = new Set<string>();
  const signalMap = new Map<string, ErrorSignal>();

  let detectedTimestamps = 0;
  let errorLineCount = 0;
  let warnLineCount = 0;
  let stackFrameCount = 0;

  for (let i = 0; i < rawLines.length; i += 1) {
    const raw = rawLines[i];
    const lineNumber = i + 1;

    let timestamp: string | null = null;
    for (const pattern of TIMESTAMP_PATTERNS) {
      const m = raw.match(pattern);
      if (m) {
        timestamp = m[0];
        detectedTimestamps += 1;
        break;
      }
    }

    const levelMatch = raw.match(LEVEL_REGEX);
    const logcatMatch =
      !levelMatch && (raw.match(LOGCAT_THREADTIME_REGEX) || raw.match(LOGCAT_BRIEF_REGEX));
    const level = levelMatch
      ? mapRawLevel(levelMatch[1])
      : logcatMatch
        ? mapLogcatLetter(logcatMatch[1])
        : null;
    if (level === 'FATAL' || level === 'ERROR') errorLineCount += 1;
    if (level === 'WARN') warnLineCount += 1;

    const isStackFrame = STACK_FRAME_PATTERNS.some((re) => re.test(raw));
    if (isStackFrame) stackFrameCount += 1;

    const httpMatch = raw.match(HTTP_STATUS_REGEX);
    const statusStr = httpMatch ? httpMatch[1] || httpMatch[2] : null;
    const httpStatus = statusStr ? Number(statusStr) : null;
    if (httpStatus !== null && !Number.isNaN(httpStatus)) {
      httpStatusSet.add(httpStatus);
    }

    const excMatch = raw.match(EXCEPTION_REGEX);
    if (excMatch) {
      exceptionSet.add(excMatch[1]);
    }

    const category = classifyLineCategory(raw, httpStatus);
    const isNonErrorLevel = level === 'DEBUG' || level === 'INFO' || level === 'TRACE';
    const hasHardFailureMarker =
      level === 'FATAL' ||
      level === 'ERROR' ||
      excMatch !== null ||
      (httpStatus !== null && httpStatus >= 400);
    const isWarnFailure = level === 'WARN' && category !== null;
    const looksLikeFailure = !isNonErrorLevel && (hasHardFailureMarker || isWarnFailure);

    if (looksLikeFailure && raw.trim().length > 0 && !isStackFrame) {
      const signature: string =
        excMatch?.[1] ||
        (httpStatus ? `HTTP ${httpStatus}` : '') ||
        (level && level !== 'WARN' ? level : '') ||
        (category && category !== ErrorCategory.UNKNOWN ? category : 'Error');
      const fp = normalizeFingerprint(raw);
      const existing = signalMap.get(fp);
      if (existing) {
        existing.occurrences += 1;
      } else {
        signalMap.set(fp, {
          id: `sig_${signalMap.size + 1}`,
          category: category || ErrorCategory.UNKNOWN,
          signature,
          fingerprint: fp,
          lineNumber,
          message: raw.trim().slice(0, 220),
          occurrences: 1,
        });
      }
    }

    lines.push({
      lineNumber,
      raw,
      timestamp,
      level,
      isStackFrame,
      httpStatus,
    });
  }

  const levelPriority = (lvl: LogLine['level']): number => {
    if (lvl === 'FATAL') return 4;
    if (lvl === 'ERROR') return 3;
    if (lvl === 'WARN') return 1;
    return 2;
  };

  const signals = Array.from(signalMap.values()).sort((a, b) => {
    const pA = levelPriority(lines[a.lineNumber - 1]?.level ?? null);
    const pB = levelPriority(lines[b.lineNumber - 1]?.level ?? null);
    if (pB !== pA) return pB - pA;
    return a.lineNumber - b.lineNumber;
  });

  const categoryCounts = new Map<ErrorCategory, number>();
  for (const sig of signals) {
    const lineObj = lines[sig.lineNumber - 1];
    const weightBoost = lineObj?.level === 'FATAL' ? 2 : 1;
    categoryCounts.set(sig.category, (categoryCounts.get(sig.category) || 0) + sig.occurrences * weightBoost);
  }

  let primaryCategory = ErrorCategory.UNKNOWN;
  let maxWeight = 0;
  for (const [cat, weight] of categoryCounts.entries()) {
    if (cat !== ErrorCategory.UNKNOWN && weight > maxWeight) {
      maxWeight = weight;
      primaryCategory = cat;
    }
  }
  if (primaryCategory === ErrorCategory.UNKNOWN && signals.length > 0) {
    primaryCategory = signals[0].category;
  }

  let estimatedSeverity = SeverityLevel.INFO;
  const lowerAll = rawLog.toLowerCase();
  if (
    /fatal|oomkilled|panic|crashloopbackoff|database.*refused|unhandledpromiserejection/i.test(lowerAll) ||
    Array.from(httpStatusSet).some((s) => s >= 500)
  ) {
    estimatedSeverity = /fatal|oomkilled|panic/i.test(lowerAll)
      ? SeverityLevel.CRITICAL
      : SeverityLevel.HIGH;
  } else if (errorLineCount > 0 || exceptionSet.size > 0 || Array.from(httpStatusSet).some((s) => s >= 400)) {
    estimatedSeverity = SeverityLevel.MEDIUM;
  } else if (warnLineCount > 0) {
    estimatedSeverity = SeverityLevel.LOW;
  }

  const primarySignature = signals[0]?.signature || Array.from(exceptionSet)[0] || '';
  const suggestedTitle = primarySignature
    ? `${primaryCategory}: ${primarySignature}`
    : errorLineCount > 0
      ? `${primaryCategory} (${errorLineCount} error lines)`
      : 'Application log inspection';

  const fingerprint = signals[0]?.fingerprint || normalizeFingerprint(rawLog.slice(0, 300));

  return {
    lines,
    metadata: {
      lineCount: rawLines.length,
      charCount: rawLog.length,
      detectedTimestamps,
      errorLineCount,
      warnLineCount,
      stackFrameCount,
      httpStatusCodes: Array.from(httpStatusSet).sort((a, b) => a - b),
      exceptions: Array.from(exceptionSet),
      signals,
      primaryCategory,
      estimatedSeverity,
      fingerprint,
      suggestedTitle,
    },
  };
}
