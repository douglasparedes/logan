import type {
  EvidenceCategory,
  EvidenceReference,
  ExtractedEventKind,
  ExtractedLogEvent,
  NormalizedLogLevel,
  ParsedLogLine,
  ParsedStackFrame,
  ParsedStackTrace,
} from '../../core/domain/investigationTypes';
import { parseLogContent } from '../parser/logParser';

export interface LogSourceRecord {
  sourceId: string;
  sourceName: string;
  totalLines: number;
  charCount: number;
  isEmpty: boolean;
  hasEncodingIssues: boolean;
  hasTimestamps: boolean;
  lines: ParsedLogLine[];
}

export interface LogComparisonSummary {
  baselineSourceId: string;
  baselineSourceName: string;
  newExceptionTypes: string[];
  resolvedExceptionTypes: string[];
  newErrorCodes: string[];
  newHttpStatuses: number[];
  summaryText: string;
}

export interface EvidenceWorkspace {
  primarySourceId: string;
  sources: Map<string, LogSourceRecord>;
  events: ExtractedLogEvent[];
  stackTraces: ParsedStackTrace[];
  initialEvidence: EvidenceReference[];
  availableCorrelationKeys: {
    requestIds: string[];
    correlationIds: string[];
    processIds: string[];
    threadIds: string[];
    services: string[];
  };
  comparison?: LogComparisonSummary;
}

export interface LocalEvidenceBundle {
  bundleText: string;
  includedEvidence: EvidenceReference[];
  wasTruncated: boolean;
  includedLineCount: number;
  totalLineCount: number;
  omittedLineCount: number;
  omittedEventCount: number;
  omittedMaterialNote?: string;
}

const TIMESTAMP_PATTERNS: RegExp[] = [
  /\b\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}:\d{2}(?:[.,]\d{1,9})?(?:Z|[+-]\d{2}:?\d{2})?\b/,
  /\b\d{2}-\d{2}\s+\d{2}:\d{2}:\d{2}\.\d{3,6}\b/,
  /\b\d{2}\/[A-Za-z]{3}\/\d{4}:\d{2}:\d{2}:\d{2}(?: [+-]\d{4})?\b/,
  /\b(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)\s+\d{1,2}\s+\d{2}:\d{2}:\d{2}\b/,
  /\b\d{2}:\d{2}:\d{2}(?:[.,]\d{3,6})?\b/,
];

const LEVEL_REGEX = /\b(FATAL|CRITICAL|ERROR|ERR|WARN|WARNING|INFO|DEBUG|TRACE)\b/i;
const LOGCAT_THREADTIME_REGEX =
  /^\s*\d{2}-\d{2}\s+\d{2}:\d{2}:\d{2}\.\d{3,6}\s+(\d+)\s+(\d+)\s+([FEWIDV])\s+([A-Za-z0-9_.$[\]-]{1,64})\s*:/;
const LOGCAT_BRIEF_REGEX =
  /^\s*([FEWIDV])\/([A-Za-z0-9_.$[\]-]{1,64})(?:\(\s*(\d+)\))?\s*:/;

const REQUEST_ID_REGEX =
  /\b(?:req(?:uest)?[_-]?id|x-request-id)\s*[:=]\s*["']?([A-Za-z0-9._:-]{4,80})["']?/i;
const CORRELATION_ID_REGEX =
  /\b(?:corr(?:elation)?[_-]?id|trace[_-]?id|x-correlation-id|x-trace-id|span[_-]?id)\s*[:=]\s*["']?([A-Za-z0-9._:-]{4,80})["']?/i;
const PID_REGEX =
  /(?:\b(?:pid|process[_-]?id)\s*[:=]\s*(\d{1,10})\b|\[pid\s+(\d{1,10})\])/i;
const TID_REGEX =
  /(?:\b(?:tid|thread[_-]?id|thread)\s*[:=]\s*["']?([A-Za-z0-9._:-]{1,48})["']?|\[(nio-[\w-]+|thread-[\w-]+|worker-[\w-]+|pool-\d+-thread-\d+)\])/i;
const BRACKET_COMPONENT_REGEX =
  /^\s*(?:\S+\s+){0,3}(?:FATAL|CRITICAL|ERROR|ERR|WARN|WARNING|INFO|DEBUG|TRACE)?\s*\[([A-Za-z0-9._/-]{2,48})\]/i;
const PYTHON_LOGGER_REGEX =
  /^\s*\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}:\d{2}(?:[.,]\d+)?\s+(?:FATAL|CRITICAL|ERROR|WARN|WARNING|INFO|DEBUG|TRACE)\s+([A-Za-z0-9_.-]{2,48})\s*:/i;

const EXCEPTION_TOKEN_REGEX =
  /\b([A-Za-z0-9_.]+(?:Error|Exception|Panic|Fault|Failure)|ERR_[A-Z0-9_]+|ECONNREFUSED|ECONNRESET|ETIMEDOUT|ENOTFOUND|EADDRINUSE|EHOSTUNREACH|SQLSTATE\[\w+\]|ORA-\d{5}|OOMKilled|CrashLoopBackOff)\b/;

const ERROR_CODE_REGEX =
  /\b(ERR_[A-Z0-9_]+|ECONNREFUSED|ECONNRESET|ETIMEDOUT|ENOTFOUND|EADDRINUSE|EHOSTUNREACH|EPIPE|EACCES|ENOENT|SQLSTATE\[\w+\]|ORA-\d{5}|exit code \d{1,3}|OOMKilled|CrashLoopBackOff)\b/i;

const HTTP_STATUS_REGEX =
  /(?:HTTP\/[\d.]+\s+|status(?:\s+code)?\s*[:= ]\s*)([45]\d{2})\b|\b(?:HTTP\s+)([45]\d{2})\b|\b([45]\d{2})\s+(?:Bad Request|Unauthorized|Forbidden|Not Found|Request Timeout|Conflict|Too Many Requests|Internal Server Error|Bad Gateway|Service Unavailable|Gateway Timeout)\b/i;

const DURATION_REGEX =
  /\b(?:after\s+|in\s+|elapsed\s*[:=]\s*|duration\s*[:=]\s*|timeout\s*[:=]\s*|latency\s*[:=]\s*)?(\d+(?:\.\d+)?)\s*(ms|milliseconds?|s|sec|seconds?)\b/i;

const RETRY_REGEX =
  /\b(?:retry(?:ing)?|retries|attempt)\s*(?:count)?\s*[:=#(]?\s*(\d{1,4})(?:\s*\/\s*\d{1,4})?\b/i;

const JS_STACK_FRAME_REGEX =
  /^\s*at\s+(?:async\s+)?(?:(.+?)\s+\((.+?):(\d+)(?::(\d+))?\)|(.+?):(\d+)(?::(\d+))?)\s*$/;
const CSHARP_STACK_FRAME_REGEX =
  /^\s*at\s+([^\r\n]+?)\s+in\s+([^\r\n]+?):line\s+(\d+)\s*$/;
const RUST_STACK_FRAME_REGEX =
  /^\s*at\s+([^\s:]+\.rs):(\d+)(?::(\d+))?\s*$/;
const GO_STACK_FRAME_REGEX =
  /^\s*((?:[\w./-]+\/)?[\w.-]+\.go):(\d+)(?:\s+\+0x[0-9a-fA-F]+)?\s*$/;
const JVM_STACK_FRAME_REGEX =
  /^\s*at\s+([\w.$<>]+)\(([^():]+)(?::(\d+))?\)\s*$/;
const PYTHON_STACK_FRAME_REGEX =
  /^\s*File\s+"([^"]+)",\s+line\s+(\d+)(?:,\s+in\s+([\w<>]+))?/;
const CAUSED_BY_REGEX = /^\s*Caused by:\s*([A-Za-z0-9_.$]+)\s*(?::\s*(.*))?$/;

const NON_APP_PATH_HINTS = [
  'node:internal',
  'node:net',
  'node_modules/',
  'node_modules\\',
  'java.base/',
  'jdk.internal',
  'org.springframework.',
  'site-packages/',
  'dist-packages/',
];

/**
 * Strips any directory components or URI schemes so local filesystem paths are never exposed.
 */
export function sanitizeSourceName(rawName?: string | null): string {
  if (!rawName || !rawName.trim()) {
    return 'pasted-log.txt';
  }
  const withoutScheme = rawName.trim().replace(/^[a-zA-Z]+:\/\//, '');
  const parts = withoutScheme.split(/[\\/]+/).filter(Boolean);
  const base = parts[parts.length - 1] || 'pasted-log.txt';
  const cleaned = base.replace(/[^\w.\- ()[\]]+/g, '_').trim();
  return cleaned.slice(0, 120) || 'pasted-log.txt';
}

function normalizeLevel(raw?: string | null): NormalizedLogLevel | undefined {
  if (!raw) return undefined;
  const up = raw.trim().toUpperCase();
  if (up === 'FATAL' || up === 'CRITICAL' || up === 'F') return 'FATAL';
  if (up === 'ERROR' || up === 'ERR' || up === 'E') return 'ERROR';
  if (up === 'WARN' || up === 'WARNING' || up === 'W') return 'WARN';
  if (up === 'INFO' || up === 'I') return 'INFO';
  if (up === 'DEBUG' || up === 'D') return 'DEBUG';
  if (up === 'TRACE' || up === 'V') return 'TRACE';
  return undefined;
}

function parseDurationMs(line: string): number | undefined {
  // Check explicit timeout=30.0 style (Python/HTTP) when no unit suffix
  const explicitTimeoutNoUnit = /\btimeout\s*=\s*(\d+(?:\.\d+)?)\b/i.exec(line);
  const m = DURATION_REGEX.exec(line);
  if (m) {
    const num = Number(m[1]);
    const unit = m[2].toLowerCase();
    if (!Number.isFinite(num)) return undefined;
    if (unit.startsWith('ms') || unit.startsWith('millisecond')) {
      return Math.round(num);
    }
    return Math.round(num * 1000);
  }
  if (explicitTimeoutNoUnit) {
    const secs = Number(explicitTimeoutNoUnit[1]);
    if (Number.isFinite(secs) && secs > 0) {
      return secs < 500 ? Math.round(secs * 1000) : Math.round(secs);
    }
  }
  return undefined;
}

function tryParseJsonLogLine(trimmed: string): {
  timestamp?: string;
  level?: NormalizedLogLevel;
  service?: string;
  component?: string;
  message?: string;
  extraMeta: Record<string, string>;
} | null {
  if (!trimmed.startsWith('{') || !trimmed.endsWith('}') || trimmed.length > 8192) {
    return null;
  }
  try {
    const obj = JSON.parse(trimmed) as Record<string, unknown>;
    if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return null;

    const str = (keys: string[]): string | undefined => {
      for (const k of keys) {
        const v = obj[k];
        if (typeof v === 'string' && v.trim()) return v.trim();
        if (typeof v === 'number' && Number.isFinite(v)) return String(v);
      }
      return undefined;
    };

    const extraMeta: Record<string, string> = {};
    const reqId = str(['requestId', 'request_id', 'reqId', 'req_id', 'x-request-id']);
    const corrId = str(['correlationId', 'correlation_id', 'traceId', 'trace_id', 'spanId']);
    const pid = str(['pid', 'processId', 'process_id']);
    const tid = str(['tid', 'threadId', 'thread_id', 'thread']);
    const status = str(['status', 'statusCode', 'httpStatus', 'http_status']);
    const code = str(['code', 'errorCode', 'error_code', 'errCode']);

    if (reqId) extraMeta.requestId = reqId;
    if (corrId) extraMeta.correlationId = corrId;
    if (pid) extraMeta.processId = pid;
    if (tid) extraMeta.threadId = tid;
    if (status && /^[45]\d{2}$/.test(status)) extraMeta.httpStatus = status;
    if (code) extraMeta.errorCode = code;

    return {
      timestamp: str(['timestamp', 'time', 'ts', '@timestamp']),
      level: normalizeLevel(str(['level', 'severity', 'lvl'])),
      service: str(['service', 'app', 'serviceName', 'container']),
      component: str(['component', 'logger', 'module', 'source']),
      message: str(['message', 'msg', 'error', 'err']),
      extraMeta,
    };
  } catch {
    return null;
  }
}

function detectEncodingIssues(text: string): boolean {
  if (!text) return false;
  if (text.includes('\uFFFD')) return true;
  // Null bytes or non-printable control chars (excluding \t, \n, \r)
  return /[\x00-\x08\x0B\x0C\x0E-\x1F]/.test(text);
}

function fingerprintLine(input: string): string {
  const cleaned = input
    .slice(0, 500)
    .replace(/\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}:\d{2}(?:[.,]\d+)?(?:Z|[+-]\d{2}:?\d{2})?/g, '<TS>')
    .replace(/\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/gi, '<UUID>')
    .replace(/\[REDACTED[:_][A-Z0-9_]+\]/g, '<REDACTED>')
    .replace(/\b\d+\b/g, '<N>')
    .trim();

  let hash = 2166136261;
  for (let i = 0; i < cleaned.length; i += 1) {
    hash ^= cleaned.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return `evfp_${(hash >>> 0).toString(16).padStart(8, '0')}`;
}

export function normalizeLogSource(params: {
  sourceId?: string;
  sourceName?: string;
  sanitizedLog: string;
  rawLog?: string;
}): LogSourceRecord {
  const sourceId = params.sourceId?.trim() || 'src_primary';
  const sourceName = sanitizeSourceName(params.sourceName);
  const normalizedSanitized = params.sanitizedLog.replace(/\r\n/g, '\n');
  const normalizedRaw = params.rawLog ? params.rawLog.replace(/\r\n/g, '\n') : normalizedSanitized;

  const isEmpty = normalizedSanitized.trim().length === 0;
  const hasEncodingIssues =
    detectEncodingIssues(normalizedSanitized) || detectEncodingIssues(normalizedRaw);

  if (isEmpty) {
    return {
      sourceId,
      sourceName,
      totalLines: 0,
      charCount: 0,
      isEmpty: true,
      hasEncodingIssues,
      hasTimestamps: false,
      lines: [],
    };
  }

  const sanitizedLines = normalizedSanitized.split('\n');
  const rawLines = normalizedRaw.split('\n');
  const parsedLines: ParsedLogLine[] = [];
  let timestampCount = 0;

  for (let i = 0; i < sanitizedLines.length; i += 1) {
    const lineNumber = i + 1;
    const redactedText = sanitizedLines[i] ?? '';
    const rawText = rawLines[i] ?? redactedText;
    const inspectSlice = redactedText.slice(0, 4096);
    const trimmed = inspectSlice.trim();

    const jsonParsed = tryParseJsonLogLine(trimmed);

    let timestamp = jsonParsed?.timestamp;
    if (!timestamp) {
      for (const pattern of TIMESTAMP_PATTERNS) {
        const m = inspectSlice.match(pattern);
        if (m) {
          timestamp = m[0];
          break;
        }
      }
    }
    if (timestamp) timestampCount += 1;

    const logcatThread = LOGCAT_THREADTIME_REGEX.exec(inspectSlice);
    const logcatBrief = !logcatThread ? LOGCAT_BRIEF_REGEX.exec(inspectSlice) : null;

    let level = jsonParsed?.level;
    if (!level) {
      const lm = inspectSlice.match(LEVEL_REGEX);
      if (lm) {
        level = normalizeLevel(lm[1]);
      } else if (logcatThread) {
        level = normalizeLevel(logcatThread[3]);
      } else if (logcatBrief) {
        level = normalizeLevel(logcatBrief[1]);
      }
    }

    let component = jsonParsed?.component;
    if (!component) {
      if (logcatThread) {
        component = logcatThread[4];
      } else if (logcatBrief) {
        component = logcatBrief[2];
      } else {
        const bm = BRACKET_COMPONENT_REGEX.exec(inspectSlice);
        if (bm) {
          component = bm[1];
        } else {
          const pm = PYTHON_LOGGER_REGEX.exec(inspectSlice);
          if (pm) component = pm[1];
        }
      }
    }

    const service = jsonParsed?.service || component;

    const meta: Record<string, string> = { ...(jsonParsed?.extraMeta ?? {}) };
    if (!meta.processId && (logcatThread?.[1] || logcatBrief?.[3])) {
      meta.processId = (logcatThread?.[1] || logcatBrief?.[3])!;
    }
    if (!meta.threadId && logcatThread?.[2]) {
      meta.threadId = logcatThread[2];
    }

    if (!meta.requestId) {
      const rm = REQUEST_ID_REGEX.exec(inspectSlice);
      if (rm?.[1]) meta.requestId = rm[1];
    }
    if (!meta.correlationId) {
      const cm = CORRELATION_ID_REGEX.exec(inspectSlice);
      if (cm?.[1]) meta.correlationId = cm[1];
    }
    if (!meta.processId) {
      const pm = PID_REGEX.exec(inspectSlice);
      const pidVal = pm?.[1] || pm?.[2];
      if (pidVal) meta.processId = pidVal;
    }
    if (!meta.threadId) {
      const tm = TID_REGEX.exec(inspectSlice);
      const tidVal = tm?.[1] || tm?.[2];
      if (tidVal) meta.threadId = tidVal;
    }
    if (!meta.httpStatus) {
      const hm = HTTP_STATUS_REGEX.exec(inspectSlice);
      const statusStr = hm?.[1] || hm?.[2] || hm?.[3];
      if (statusStr) meta.httpStatus = statusStr;
    }
    if (!meta.errorCode) {
      const em = ERROR_CODE_REGEX.exec(inspectSlice);
      if (em?.[1]) meta.errorCode = em[1];
    }

    const durationMs = parseDurationMs(inspectSlice);
    if (durationMs !== undefined) {
      meta.durationMs = String(durationMs);
    }

    const retryMatch = RETRY_REGEX.exec(inspectSlice);
    if (retryMatch?.[1]) {
      meta.retryCount = retryMatch[1];
    }

    let message = jsonParsed?.message || redactedText.trim();
    if (!jsonParsed?.message && message.length > 0) {
      if (timestamp && message.startsWith(timestamp)) {
        message = message.slice(timestamp.length).trim();
      }
      message = message.replace(
        /^(?:FATAL|CRITICAL|ERROR|ERR|WARN|WARNING|INFO|DEBUG|TRACE)\b\s*/i,
        ''
      );
      if (component && message.startsWith(`[${component}]`)) {
        message = message.slice(component.length + 2).trim();
      }
    }

    parsedLines.push({
      sourceId,
      lineNumber,
      ...(timestamp ? { timestamp } : {}),
      ...(level ? { level } : {}),
      ...(service ? { service } : {}),
      ...(component ? { component } : {}),
      message: message || redactedText,
      rawText,
      redactedText,
      ...(Object.keys(meta).length > 0 ? { metadata: meta } : {}),
    });
  }

  return {
    sourceId,
    sourceName,
    totalLines: parsedLines.length,
    charCount: normalizedSanitized.length,
    isEmpty: false,
    hasEncodingIssues,
    hasTimestamps: timestampCount > 0,
    lines: parsedLines,
  };
}

function isStackContinuationLine(text: string): boolean {
  return (
    /^\s*at\s+/.test(text) ||
    /^\s*File\s+"[^"]+",\s+line\s+\d+/.test(text) ||
    /^\s*Caused by:\s+/.test(text) ||
    /^\s*\.\.\.\s+\d+\s+more\s*$/.test(text) ||
    /^\s*Traceback \(most recent call last\):/.test(text) ||
    /^\s*During handling of the above exception/.test(text) ||
    /^\s*goroutine\s+\d+\s+\[/.test(text) ||
    GO_STACK_FRAME_REGEX.test(text)
  );
}

function parseSingleStackFrame(
  raw: string,
  sourceLineNumber: number,
  frameIndex: number
): ParsedStackFrame | null {
  const csharpMatch = CSHARP_STACK_FRAME_REGEX.exec(raw);
  if (csharpMatch) {
    const functionName = csharpMatch[1]?.trim();
    const fileName = csharpMatch[2]?.trim();
    const lineStr = csharpMatch[3];
    const isApplicationFrame = !NON_APP_PATH_HINTS.some((h) => (fileName || raw).includes(h));
    return {
      frameIndex,
      sourceLineNumber,
      raw: raw.trim(),
      functionName,
      fileName: fileName ? sanitizeSourceName(fileName) : undefined,
      fileLineNumber: lineStr ? Number(lineStr) : undefined,
      isApplicationFrame,
    };
  }

  const rustMatch = RUST_STACK_FRAME_REGEX.exec(raw);
  if (rustMatch) {
    const fileName = rustMatch[1]?.trim();
    const lineStr = rustMatch[2];
    const colStr = rustMatch[3];
    const isApplicationFrame = !NON_APP_PATH_HINTS.some((h) => (fileName || raw).includes(h));
    return {
      frameIndex,
      sourceLineNumber,
      raw: raw.trim(),
      fileName: fileName ? sanitizeSourceName(fileName) : undefined,
      fileLineNumber: lineStr ? Number(lineStr) : undefined,
      columnNumber: colStr ? Number(colStr) : undefined,
      isApplicationFrame,
    };
  }

  const goMatch = GO_STACK_FRAME_REGEX.exec(raw);
  if (goMatch) {
    const fileName = goMatch[1]?.trim();
    const lineStr = goMatch[2];
    const isApplicationFrame = !NON_APP_PATH_HINTS.some((h) => (fileName || raw).includes(h));
    return {
      frameIndex,
      sourceLineNumber,
      raw: raw.trim(),
      fileName: fileName ? sanitizeSourceName(fileName) : undefined,
      fileLineNumber: lineStr ? Number(lineStr) : undefined,
      isApplicationFrame,
    };
  }

  const jsMatch = JS_STACK_FRAME_REGEX.exec(raw);
  if (jsMatch) {
    const functionName = jsMatch[1]?.trim() || undefined;
    const fileName = (jsMatch[2] || jsMatch[5])?.trim() || undefined;
    const lineStr = jsMatch[3] || jsMatch[6];
    const colStr = jsMatch[4] || jsMatch[7];
    const isApplicationFrame = !NON_APP_PATH_HINTS.some((h) => (fileName || raw).includes(h));
    return {
      frameIndex,
      sourceLineNumber,
      raw: raw.trim(),
      functionName,
      fileName: fileName ? sanitizeSourceName(fileName) : undefined,
      fileLineNumber: lineStr ? Number(lineStr) : undefined,
      columnNumber: colStr ? Number(colStr) : undefined,
      isApplicationFrame,
    };
  }

  const jvmMatch = JVM_STACK_FRAME_REGEX.exec(raw);
  if (jvmMatch) {
    const functionName = jvmMatch[1]?.trim();
    const fileName = jvmMatch[2]?.trim();
    const lineStr = jvmMatch[3];
    const isApplicationFrame = !NON_APP_PATH_HINTS.some((h) =>
      (functionName || raw).includes(h)
    );
    return {
      frameIndex,
      sourceLineNumber,
      raw: raw.trim(),
      functionName,
      fileName: fileName ? sanitizeSourceName(fileName) : undefined,
      fileLineNumber: lineStr ? Number(lineStr) : undefined,
      isApplicationFrame,
    };
  }

  const pyMatch = PYTHON_STACK_FRAME_REGEX.exec(raw);
  if (pyMatch) {
    const rawFile = pyMatch[1]?.trim();
    const lineStr = pyMatch[2];
    const functionName = pyMatch[3]?.trim();
    const isApplicationFrame = !NON_APP_PATH_HINTS.some((h) => (rawFile || raw).includes(h));
    return {
      frameIndex,
      sourceLineNumber,
      raw: raw.trim(),
      functionName,
      fileName: rawFile ? sanitizeSourceName(rawFile) : undefined,
      fileLineNumber: lineStr ? Number(lineStr) : undefined,
      isApplicationFrame,
    };
  }

  return null;
}

export function extractStackTraces(source: LogSourceRecord): ParsedStackTrace[] {
  const traces: ParsedStackTrace[] = [];
  const { lines, sourceId } = source;
  let idx = 0;

  while (idx < lines.length) {
    const line = lines[idx];
    const text = line.redactedText;
    const isPythonHeader = /^\s*Traceback \(most recent call last\):/.test(text);
    const nextLine = lines[idx + 1]?.redactedText ?? '';
    const hasFollowingFrames = isStackContinuationLine(nextLine) && !isStackContinuationLine(text);

    if (!isPythonHeader && !hasFollowingFrames) {
      idx += 1;
      continue;
    }

    const lineStart = line.lineNumber;
    let cursor = idx + 1;
    let sawPythonHeader = isPythonHeader;
    const frames: ParsedStackFrame[] = [];
    const chainedCauses: ParsedStackTrace['chainedCauses'] = [];

    while (cursor < lines.length) {
      const current = lines[cursor];
      const curText = current.redactedText;

      if (isStackContinuationLine(curText)) {
        if (/^\s*Traceback \(most recent call last\):/.test(curText)) {
          sawPythonHeader = true;
        }
        const caused = CAUSED_BY_REGEX.exec(curText);
        if (caused) {
          chainedCauses.push({
            lineNumber: current.lineNumber,
            exceptionType: caused[1] || 'Exception',
            message: caused[2]?.trim() || curText.trim(),
          });
        } else {
          const parsedFrame = parseSingleStackFrame(
            curText,
            current.lineNumber,
            frames.length
          );
          if (parsedFrame) {
            frames.push(parsedFrame);
          }
        }
        cursor += 1;
        continue;
      }

      // Indented Python code snippet inside a traceback right after `File "...", line N`
      const prevWasPyFile = PYTHON_STACK_FRAME_REGEX.test(lines[cursor - 1]?.redactedText ?? '');
      if (prevWasPyFile && /^\s{2,}\S/.test(curText) && !TIMESTAMP_PATTERNS[0].test(curText)) {
        cursor += 1;
        continue;
      }

      // Final exception summary line at the bottom of a Python traceback
      if (sawPythonHeader && EXCEPTION_TOKEN_REGEX.test(curText) && !current.timestamp) {
        cursor += 1;
        break;
      }

      break;
    }

    const lineEnd = lines[Math.max(idx, cursor - 1)].lineNumber;
    const blockLines = lines.slice(idx, cursor);
    const headerOrFooter = sawPythonHeader
      ? blockLines[blockLines.length - 1]?.redactedText ?? text
      : text;

    const excMatch = EXCEPTION_TOKEN_REGEX.exec(headerOrFooter) || EXCEPTION_TOKEN_REGEX.exec(text);
    const exceptionType = excMatch?.[1] || 'UnhandledException';
    const message = headerOrFooter.trim().slice(0, 280);

    if (frames.length > 0 || chainedCauses.length > 0 || isPythonHeader) {
      traces.push({
        id: `st_${traces.length + 1}`,
        sourceId,
        lineStart,
        lineEnd,
        exceptionType,
        message,
        frames,
        chainedCauses,
        relatedEventIds: [],
      });
    }

    idx = Math.max(idx + 1, cursor);
  }

  return traces;
}

function classifyEventKind(line: ParsedLogLine): ExtractedEventKind | null {
  const text = line.redactedText;
  const lower = text.toLowerCase();
  const httpStatus = line.metadata?.httpStatus ? Number(line.metadata.httpStatus) : undefined;

  if (isStackContinuationLine(text) && !/^\s*Caused by:/i.test(text)) {
    return null;
  }

  const isDebugOrTrace = line.level === 'DEBUG' || line.level === 'TRACE';
  if (isDebugOrTrace) return null;

  if (/outofmemoryerror|oomkilled|exit code 137|heap space|memory limit/i.test(lower)) {
    return 'memory_event';
  }
  if (
    /unauthorized|forbidden|invalid signature|jsonwebtokenerror|expired token|permission denied/i.test(
      lower
    ) ||
    httpStatus === 401 ||
    httpStatus === 403
  ) {
    return 'auth_failure';
  }
  if (
    /etimedout|timed out|timeout|deadline exceeded|gateway timeout/i.test(lower) ||
    httpStatus === 504
  ) {
    return 'timeout';
  }
  if (
    /postgres|psql|pg-pool|db-pool|database|sqlstate|deadlock|ora-\d{5}|connection pool/i.test(
      lower
    ) &&
    (line.level === 'ERROR' ||
      line.level === 'FATAL' ||
      line.level === 'WARN' ||
      /refused|exhausted|error|failed|deadlock/i.test(lower))
  ) {
    return 'database_error';
  }
  if (/econnrefused|econnreset|enotfound|ehostunreach|socket hang up|tls handshake/i.test(lower)) {
    return 'network_failure';
  }
  if (line.level === 'FATAL') {
    return 'fatal';
  }
  if (EXCEPTION_TOKEN_REGEX.test(text) && line.level !== 'INFO') {
    return 'exception';
  }
  if (line.level === 'ERROR' || (httpStatus !== undefined && httpStatus >= 500)) {
    return 'error';
  }
  if (line.level === 'WARN' || (httpStatus !== undefined && httpStatus >= 400)) {
    return 'warning';
  }
  return null;
}

export function extractLogEvents(
  source: LogSourceRecord,
  stackTraces: ParsedStackTrace[]
): ExtractedLogEvent[] {
  const byFingerprint = new Map<string, ExtractedLogEvent>();
  const stackByStartLine = new Map<number, ParsedStackTrace>();
  for (const st of stackTraces) {
    stackByStartLine.set(st.lineStart, st);
  }

  for (const line of source.lines) {
    const kind = classifyEventKind(line);
    if (!kind) continue;

    const matchingStack = stackByStartLine.get(line.lineNumber);
    const lineEnd = matchingStack ? matchingStack.lineEnd : line.lineNumber;
    const excMatch = EXCEPTION_TOKEN_REGEX.exec(line.redactedText);
    const fp = `${kind}:${fingerprintLine(line.redactedText)}`;

    const existing = byFingerprint.get(fp);
    if (existing) {
      existing.occurrences += 1;
      continue;
    }

    const event: ExtractedLogEvent = {
      id: `evt_${byFingerprint.size + 1}`,
      sourceId: source.sourceId,
      kind,
      lineStart: line.lineNumber,
      lineEnd,
      timestamp: line.timestamp,
      level: line.level,
      service: line.service,
      component: line.component,
      summary: line.message.slice(0, 240),
      exceptionType: matchingStack?.exceptionType || excMatch?.[1],
      errorCode: line.metadata?.errorCode,
      httpStatus: line.metadata?.httpStatus ? Number(line.metadata.httpStatus) : undefined,
      durationMs: line.metadata?.durationMs ? Number(line.metadata.durationMs) : undefined,
      retryCount: line.metadata?.retryCount ? Number(line.metadata.retryCount) : undefined,
      requestId: line.metadata?.requestId,
      correlationId: line.metadata?.correlationId,
      processId: line.metadata?.processId,
      threadId: line.metadata?.threadId,
      fingerprint: fp,
      occurrences: 1,
    };

    if (matchingStack) {
      matchingStack.relatedEventIds.push(event.id);
    }
    byFingerprint.set(fp, event);
  }

  // Ensure Python-style tracebacks starting with `Traceback` also have a stacktrace event
  for (const st of stackTraces) {
    if (st.relatedEventIds.length === 0) {
      const startLineObj = source.lines[st.lineStart - 1];
      const id = `evt_${byFingerprint.size + 1}`;
      const evt: ExtractedLogEvent = {
        id,
        sourceId: source.sourceId,
        kind: 'stacktrace',
        lineStart: st.lineStart,
        lineEnd: st.lineEnd,
        timestamp: startLineObj?.timestamp,
        level: startLineObj?.level || 'ERROR',
        service: startLineObj?.service,
        component: startLineObj?.component,
        summary: `${st.exceptionType}: ${st.message}`.slice(0, 240),
        exceptionType: st.exceptionType,
        fingerprint: `stack:${st.id}`,
        occurrences: 1,
      };
      st.relatedEventIds.push(id);
      byFingerprint.set(evt.fingerprint, evt);
    }
  }

  const kindPriority: Record<ExtractedEventKind, number> = {
    fatal: 10,
    memory_event: 9,
    database_error: 8,
    timeout: 8,
    auth_failure: 8,
    network_failure: 8,
    exception: 7,
    stacktrace: 7,
    error: 6,
    warning: 3,
  };

  return Array.from(byFingerprint.values()).sort((a, b) => {
    const pDiff = kindPriority[b.kind] - kindPriority[a.kind];
    if (pDiff !== 0) return pDiff;
    return a.lineStart - b.lineStart;
  });
}

function mapEventKindToEvidenceCategory(kind: ExtractedEventKind): EvidenceCategory {
  switch (kind) {
    case 'stacktrace':
      return 'stacktrace';
    case 'exception':
      return 'exception';
    case 'warning':
      return 'warning';
    case 'fatal':
    case 'error':
    case 'database_error':
    case 'network_failure':
    case 'timeout':
    case 'memory_event':
    case 'auth_failure':
      return 'error';
    default:
      return 'event';
  }
}

function buildInitialParserEvidence(
  source: LogSourceRecord,
  events: ExtractedLogEvent[],
  maxItems = 6
): EvidenceReference[] {
  if (source.isEmpty || source.lines.length === 0) return [];

  const refs: EvidenceReference[] = [];
  const coveredLines = new Set<number>();

  for (const evt of events) {
    if (refs.length >= maxItems) break;
    if (coveredLines.has(evt.lineStart)) continue;

    const lineStart = Math.max(1, evt.lineStart);
    const lineEnd = Math.min(source.totalLines, Math.min(evt.lineEnd, lineStart + 11));
    for (let ln = lineStart; ln <= lineEnd; ln += 1) {
      coveredLines.add(ln);
    }

    const excerpt = source.lines
      .slice(lineStart - 1, lineEnd)
      .map((l) => l.redactedText)
      .join('\n');

    refs.push({
      id: `ev_${String(refs.length + 1).padStart(3, '0')}`,
      sourceId: source.sourceId,
      sourceName: source.sourceName,
      lineStart,
      lineEnd,
      excerpt,
      category: mapEventKindToEvidenceCategory(evt.kind),
      collectedBy: 'parser',
      verificationStatus: 'valid',
    });
  }

  if (refs.length === 0) {
    const lineEnd = Math.min(source.totalLines, 5);
    refs.push({
      id: 'ev_001',
      sourceId: source.sourceId,
      sourceName: source.sourceName,
      lineStart: 1,
      lineEnd,
      excerpt: source.lines
        .slice(0, lineEnd)
        .map((l) => l.redactedText)
        .join('\n'),
      category: 'event',
      collectedBy: 'parser',
      verificationStatus: 'valid',
    });
  }

  return refs;
}

export function compareLogCaptures(
  primaryLog: string,
  baselineLog: string,
  baselineSourceId = 'src_baseline',
  baselineSourceName = 'baseline.log'
): LogComparisonSummary {
  const primaryParsed = parseLogContent(primaryLog);
  const baselineParsed = parseLogContent(baselineLog);

  const baseExc = new Set(baselineParsed.metadata.exceptions);
  const currExc = new Set(primaryParsed.metadata.exceptions);
  const newExceptionTypes = Array.from(currExc).filter((x) => !baseExc.has(x));
  const resolvedExceptionTypes = Array.from(baseExc).filter((x) => !currExc.has(x));

  const baseCodes = new Set(baselineParsed.metadata.signals.map((s) => s.signature));
  const newErrorCodes = primaryParsed.metadata.signals
    .map((s) => s.signature)
    .filter((sig) => !baseCodes.has(sig));

  const baseHttp = new Set(baselineParsed.metadata.httpStatusCodes);
  const newHttpStatuses = primaryParsed.metadata.httpStatusCodes.filter((c) => !baseHttp.has(c));

  const parts: string[] = [];
  if (newExceptionTypes.length > 0) {
    parts.push(`New exceptions vs baseline: ${newExceptionTypes.join(', ')}`);
  }
  if (newHttpStatuses.length > 0) {
    parts.push(`New HTTP error codes vs baseline: ${newHttpStatuses.join(', ')}`);
  }
  if (resolvedExceptionTypes.length > 0) {
    parts.push(`Exceptions present only in baseline: ${resolvedExceptionTypes.join(', ')}`);
  }
  const summaryText =
    parts.length > 0
      ? parts.join('; ')
      : 'No structural exception or HTTP error differences detected vs baseline capture.';

  return {
    baselineSourceId,
    baselineSourceName: sanitizeSourceName(baselineSourceName),
    newExceptionTypes,
    resolvedExceptionTypes,
    newErrorCodes: Array.from(new Set(newErrorCodes)),
    newHttpStatuses,
    summaryText,
  };
}

export function buildEvidenceWorkspace(params: {
  sourceId?: string;
  sourceName?: string;
  sanitizedLog: string;
  rawLog?: string;
  comparison?: {
    sourceId: string;
    sourceName: string;
    sanitizedLog: string;
  };
}): EvidenceWorkspace {
  const primary = normalizeLogSource({
    sourceId: params.sourceId || 'src_primary',
    sourceName: params.sourceName || 'pasted-log.txt',
    sanitizedLog: params.sanitizedLog,
    rawLog: params.rawLog,
  });

  const sources = new Map<string, LogSourceRecord>();
  sources.set(primary.sourceId, primary);

  const stackTraces = extractStackTraces(primary);
  const events = extractLogEvents(primary, stackTraces);
  const initialEvidence = buildInitialParserEvidence(primary, events, 6);

  const reqIds = new Set<string>();
  const corrIds = new Set<string>();
  const pids = new Set<string>();
  const tids = new Set<string>();
  const services = new Set<string>();

  for (const line of primary.lines) {
    if (line.service) services.add(line.service);
    if (line.metadata?.requestId) reqIds.add(line.metadata.requestId);
    if (line.metadata?.correlationId) corrIds.add(line.metadata.correlationId);
    if (line.metadata?.processId) pids.add(line.metadata.processId);
    if (line.metadata?.threadId) tids.add(line.metadata.threadId);
  }

  let comparison: LogComparisonSummary | undefined;
  if (params.comparison && params.comparison.sanitizedLog.trim()) {
    const secondary = normalizeLogSource({
      sourceId: params.comparison.sourceId || 'src_baseline',
      sourceName: params.comparison.sourceName || 'baseline.log',
      sanitizedLog: params.comparison.sanitizedLog,
    });
    sources.set(secondary.sourceId, secondary);
    comparison = compareLogCaptures(
      params.sanitizedLog,
      params.comparison.sanitizedLog,
      secondary.sourceId,
      secondary.sourceName
    );
  }

  return {
    primarySourceId: primary.sourceId,
    sources,
    events,
    stackTraces,
    initialEvidence,
    availableCorrelationKeys: {
      requestIds: Array.from(reqIds).slice(0, 25),
      correlationIds: Array.from(corrIds).slice(0, 25),
      processIds: Array.from(pids).slice(0, 20),
      threadIds: Array.from(tids).slice(0, 20),
      services: Array.from(services).slice(0, 25),
    },
    comparison,
  };
}

/**
 * Builds a compact, single-pass prioritized evidence bundle safely below on-device
 * Gemini Nano's 4K token context budget, explicitly documenting any omitted material.
 */
export function buildLocalEvidenceBundle(
  workspace: EvidenceWorkspace,
  maxChars = 2600
): LocalEvidenceBundle {
  const primary = workspace.sources.get(workspace.primarySourceId);
  if (!primary || primary.isEmpty) {
    return {
      bundleText: 'Empty log input (0 lines).',
      includedEvidence: [],
      wasTruncated: false,
      includedLineCount: 0,
      totalLineCount: 0,
      omittedLineCount: 0,
      omittedEventCount: 0,
    };
  }

  const budget = Math.max(900, Math.min(3400, maxChars));
  const sections: string[] = [
    `Source: ${primary.sourceName} (${primary.sourceId}) | Total lines: ${primary.totalLines} | Events: ${workspace.events.length} | Stack traces: ${workspace.stackTraces.length}`,
  ];

  if (!primary.hasTimestamps) {
    sections.push('Note: No timestamps detected in log lines.');
  }
  if (primary.hasEncodingIssues) {
    sections.push('Note: Replacement/control characters detected in log input.');
  }

  if (workspace.events.length > 0) {
    const topEvents = workspace.events.slice(0, 5).map(
      (e) =>
        `- [${e.kind}] L${e.lineStart}${e.lineEnd > e.lineStart ? `-L${e.lineEnd}` : ''} (x${e.occurrences}): ${e.summary.slice(0, 110)}`
    );
    sections.push('Event index:\n' + topEvents.join('\n'));
  }

  const includedEvidence: EvidenceReference[] = [];
  const includedLinesSet = new Set<number>();
  let usedChars = sections.join('\n\n').length;

  for (const ev of workspace.initialEvidence) {
    const numberedLines: string[] = [];
    for (let ln = ev.lineStart; ln <= ev.lineEnd; ln += 1) {
      const rawLine = primary.lines[ln - 1]?.redactedText ?? '';
      const capped = rawLine.length > 320 ? `${rawLine.slice(0, 317)}...` : rawLine;
      numberedLines.push(`[L${ln}] ${capped}`);
    }
    const block = `Evidence ${ev.id} (${ev.category}, L${ev.lineStart}-L${ev.lineEnd}):\n${numberedLines.join('\n')}`;
    if (usedChars + block.length + 4 > budget && includedEvidence.length > 0) {
      break;
    }
    const trimmedBlock =
      usedChars + block.length + 4 > budget
        ? block.slice(0, Math.max(200, budget - usedChars - 24)) + '\n... [excerpt capped]'
        : block;

    sections.push(trimmedBlock);
    usedChars += trimmedBlock.length + 2;
    includedEvidence.push(ev);
    for (let ln = ev.lineStart; ln <= ev.lineEnd; ln += 1) {
      includedLinesSet.add(ln);
    }
  }

  const includedLineCount = includedLinesSet.size;
  const omittedLineCount = Math.max(0, primary.totalLines - includedLineCount);
  const omittedEventCount = Math.max(0, workspace.events.length - includedEvidence.length);
  const wasTruncated = omittedLineCount > 0;

  let omittedMaterialNote: string | undefined;
  if (wasTruncated) {
    omittedMaterialNote = `On-device context budget prioritized ${includedLineCount} of ${primary.totalLines} lines (${includedEvidence.length} evidence item(s)); ${omittedLineCount} non-selected line(s)${
      omittedEventCount > 0 ? ` and ${omittedEventCount} lower-priority event(s)` : ''
    } were omitted.`;
    sections.push(`Omitted material: ${omittedMaterialNote}`);
  }

  return {
    bundleText: sections.join('\n\n'),
    includedEvidence,
    wasTruncated,
    includedLineCount,
    totalLineCount: primary.totalLines,
    omittedLineCount,
    omittedEventCount,
    omittedMaterialNote,
  };
}

/**
 * Builds the compact initial triage brief sent at Step 0 of a multi-step Cloud Investigation.
 * Intentionally excludes the full raw/sanitized log so the investigator inspects evidence via tools.
 */
export function buildInitialCloudTriageBundle(workspace: EvidenceWorkspace): string {
  const primary = workspace.sources.get(workspace.primarySourceId);
  if (!primary || primary.isEmpty) {
    return 'Source is empty (0 lines). Finish with status="insufficient_evidence".';
  }

  const availableSources = Array.from(workspace.sources.values()).map(
    (s) => `- ${s.sourceId}: ${s.sourceName} (${s.totalLines} lines, timestamps=${s.hasTimestamps ? 'yes' : 'no'}${s.hasEncodingIssues ? ', encoding_issues=yes' : ''})`
  );

  const eventLines =
    workspace.events.length > 0
      ? workspace.events.slice(0, 12).map(
          (e) =>
            `- ${e.id} [${e.kind}] source=${e.sourceId} L${e.lineStart}${e.lineEnd > e.lineStart ? `-L${e.lineEnd}` : ''} occurrences=${e.occurrences}${
              e.exceptionType ? ` exception=${e.exceptionType}` : ''
            }${e.httpStatus ? ` http=${e.httpStatus}` : ''}${e.requestId ? ` reqId=${e.requestId}` : ''}: ${e.summary.slice(0, 140)}`
        )
      : ['- No explicit error/exception events indexed by deterministic parser.'];

  const stackSummary =
    workspace.stackTraces.length > 0
      ? workspace.stackTraces.map(
          (st) =>
            `- ${st.id}: ${st.exceptionType} at L${st.lineStart}-L${st.lineEnd} (${st.frames.length} frames, ${st.chainedCauses.length} chained causes)`
        )
      : ['- None detected'];

  const initialEvBlocks = workspace.initialEvidence.map(
    (ev) =>
      `Evidence ID: ${ev.id} | Source: ${ev.sourceId} (${ev.sourceName}) | Lines: L${ev.lineStart}-L${ev.lineEnd} | Category: ${ev.category}\n${ev.excerpt
        .split('\n')
        .map((line, idx) => `[L${ev.lineStart + idx}] ${line.slice(0, 360)}`)
        .join('\n')}`
  );

  const corr = workspace.availableCorrelationKeys;
  const correlationSummary = [
    corr.requestIds.length > 0 ? `requestIds=${corr.requestIds.slice(0, 8).join(', ')}` : '',
    corr.correlationIds.length > 0
      ? `correlationIds=${corr.correlationIds.slice(0, 8).join(', ')}`
      : '',
    corr.services.length > 0 ? `services=${corr.services.slice(0, 8).join(', ')}` : '',
    corr.processIds.length > 0 ? `processIds=${corr.processIds.slice(0, 6).join(', ')}` : '',
    corr.threadIds.length > 0 ? `threadIds=${corr.threadIds.slice(0, 6).join(', ')}` : '',
  ]
    .filter(Boolean)
    .join(' | ');

  return [
    '=== SOURCES ===',
    ...availableSources,
    '',
    '=== EVENT & ERROR INDEX ===',
    ...eventLines,
    ...(workspace.events.length > 12
      ? [`... (${workspace.events.length - 12} additional indexed events searchable via search_logs)`]
      : []),
    '',
    '=== STACK TRACE INDEX ===',
    ...stackSummary,
    '',
    '=== CORRELATION KEYS ===',
    correlationSummary || 'No structured request/correlation/thread IDs detected.',
    ...(workspace.comparison ? ['', '=== COMPARISON CAPTURE ===', workspace.comparison.summaryText] : []),
    '',
    '=== INITIAL TRIAGE EVIDENCE (CITABLE IDS) ===',
    ...initialEvBlocks,
  ].join('\n');
}
