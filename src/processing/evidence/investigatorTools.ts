import type {
  EvidenceCategory,
  EvidenceReference,
  InvestigationTraceAction,
  InvestigationTraceStep,
} from '../../core/domain/investigationTypes';
import type { EvidenceWorkspace, LogSourceRecord } from './evidenceEngine';

export interface InvestigatorToolLimits {
  maxSteps: number;
  maxReadLines: number;
  maxSearchMatches: number;
  maxExcerptChars: number;
  maxTotalEvidenceChars: number;
  maxToolExecutionMs: number;
}

export const DEFAULT_INVESTIGATOR_LIMITS: InvestigatorToolLimits = {
  maxSteps: 6,
  maxReadLines: 60,
  maxSearchMatches: 20,
  maxExcerptChars: 3200,
  maxTotalEvidenceChars: 36000,
  maxToolExecutionMs: 2000,
};

export type InvestigatorToolName =
  | 'search_logs'
  | 'read_log_range'
  | 'inspect_stacktrace'
  | 'correlate_events'
  | 'extract_event_facts'
  | 'finish_investigation';

export const ALLOWED_INVESTIGATOR_TOOLS = new Set<InvestigatorToolName>([
  'search_logs',
  'read_log_range',
  'inspect_stacktrace',
  'correlate_events',
  'extract_event_facts',
  'finish_investigation',
]);

export interface FinishInvestigationPayload {
  status?: string;
  title?: string;
  severity?: string;
  summary?: string;
  aiConfidence?: string;
  observedFacts?: unknown[];
  rootCauseHypotheses?: unknown[];
  recommendedActions?: unknown[];
  missingContext?: unknown[];
  caveats?: unknown[];
}

export interface ToolExecutionOutcome {
  ok: boolean;
  toolName: string;
  finished: boolean;
  finishPayload?: FinishInvestigationPayload;
  responsePayload: Record<string, unknown>;
  mintedEvidenceIds: string[];
  traceStep?: InvestigationTraceStep;
}

function clampString(val: unknown, maxLen = 200): string | undefined {
  if (typeof val !== 'string') return undefined;
  const trimmed = val.trim();
  return trimmed ? trimmed.slice(0, maxLen) : undefined;
}

function clampPositiveInt(val: unknown): number | undefined {
  if (typeof val === 'number' && Number.isFinite(val)) {
    const floored = Math.floor(val);
    return floored >= 1 ? floored : undefined;
  }
  if (typeof val === 'string' && /^\d+$/.test(val.trim())) {
    const parsed = Number(val.trim());
    return parsed >= 1 ? parsed : undefined;
  }
  return undefined;
}

function sanitizeOperationalReason(rawReason: unknown, fallback: string): string {
  const clean = clampString(rawReason, 140);
  if (!clean) return fallback;
  // Strip any accidental multi-sentence reasoning; keep purely operational summary
  const firstSentence = clean.split(/[\r\n]+/)[0]?.trim() || fallback;
  return firstSentence.length > 140 ? `${firstSentence.slice(0, 137)}...` : firstSentence;
}

function parseTimestampEpoch(ts?: string): number | null {
  if (!ts) return null;
  const normalized = ts.includes(' ') && /^\d{4}-\d{2}-\d{2} /.test(ts)
    ? ts.replace(' ', 'T').replace(',', '.')
    : ts;
  const ms = Date.parse(normalized);
  return Number.isNaN(ms) ? null : ms;
}

/**
 * Controlled, read-only execution runtime for logan Investigator tools.
 * Operates exclusively on pre-approved sanitized log lines in memory and mints
 * deterministic, verifiable EvidenceReference records.
 */
export class InvestigatorToolRuntime {
  private readonly workspace: EvidenceWorkspace;
  private readonly limits: InvestigatorToolLimits;
  private readonly evidenceById = new Map<string, EvidenceReference>();
  private readonly rangeToEvidenceId = new Map<string, string>();
  private readonly seenCallSignatures = new Map<string, Record<string, unknown>>();
  private readonly trace: InvestigationTraceStep[] = [];
  private totalEvidenceChars = 0;
  private executedStepCount = 0;
  private nextEvidenceSeq = 1;

  constructor(
    workspace: EvidenceWorkspace,
    limits?: Partial<InvestigatorToolLimits>
  ) {
    this.workspace = workspace;
    this.limits = {
      ...DEFAULT_INVESTIGATOR_LIMITS,
      ...limits,
      maxSteps: Math.max(1, Math.min(12, limits?.maxSteps ?? DEFAULT_INVESTIGATOR_LIMITS.maxSteps)),
    };

    for (const ev of workspace.initialEvidence) {
      this.evidenceById.set(ev.id, { ...ev });
      this.rangeToEvidenceId.set(`${ev.sourceId}:${ev.lineStart}:${ev.lineEnd}`, ev.id);
      this.totalEvidenceChars += ev.excerpt.length;
      const numericId = Number(ev.id.replace(/\D+/g, ''));
      if (Number.isFinite(numericId) && numericId >= this.nextEvidenceSeq) {
        this.nextEvidenceSeq = numericId + 1;
      }
    }

    const initialStep: InvestigationTraceStep = {
      id: 'step_0',
      stepNumber: 0,
      action: 'initial_triage',
      shortReason: `Prepared local evidence index (${workspace.events.length} event${workspace.events.length === 1 ? '' : 's'}, ${workspace.initialEvidence.length} initial excerpt${workspace.initialEvidence.length === 1 ? '' : 's'}).`,
      returnedEvidenceIds: workspace.initialEvidence.map((e) => e.id),
      completedAt: new Date().toISOString(),
    };
    this.trace.push(initialStep);
  }

  get stepCount(): number {
    return this.executedStepCount;
  }

  get maxSteps(): number {
    return this.limits.maxSteps;
  }

  getRemainingSteps(): number {
    return Math.max(0, this.limits.maxSteps - this.executedStepCount);
  }

  getAllowedEvidenceMap(): Map<string, EvidenceReference> {
    return new Map(this.evidenceById);
  }

  getAllCollectedEvidence(): EvidenceReference[] {
    return Array.from(this.evidenceById.values());
  }

  getTrace(): InvestigationTraceStep[] {
    return [...this.trace];
  }

  recordManualFinishStep(shortReason = 'Completed diagnosis.'): InvestigationTraceStep {
    const existingFinish = this.trace.find((t) => t.action === 'finish');
    if (existingFinish) return existingFinish;

    this.executedStepCount += 1;
    const step: InvestigationTraceStep = {
      id: `step_${this.trace.length}`,
      stepNumber: this.trace.length,
      action: 'finish',
      shortReason: sanitizeOperationalReason(shortReason, 'Completed diagnosis.'),
      returnedEvidenceIds: [],
      completedAt: new Date().toISOString(),
    };
    this.trace.push(step);
    return step;
  }

  private resolveSource(sourceIdRaw: unknown): LogSourceRecord | { error: string } {
    const requestedId = clampString(sourceIdRaw, 80) || this.workspace.primarySourceId;
    if (requestedId.includes('..') || requestedId.includes('/') || requestedId.includes('\\')) {
      return {
        error: `Rejected sourceId "${requestedId}": filesystem paths are forbidden. Valid sourceIds: ${Array.from(this.workspace.sources.keys()).join(', ')}.`,
      };
    }
    const found = this.workspace.sources.get(requestedId);
    if (!found) {
      return {
        error: `Unknown sourceId "${requestedId}". Valid sourceIds: ${Array.from(this.workspace.sources.keys()).join(', ')}.`,
      };
    }
    return found;
  }

  private mintEvidence(
    source: LogSourceRecord,
    lineStart: number,
    lineEnd: number,
    category: EvidenceCategory
  ): { evidence?: EvidenceReference; budgetExceeded?: boolean } {
    const start = Math.max(1, Math.min(source.totalLines, lineStart));
    const end = Math.max(start, Math.min(source.totalLines, lineEnd));
    const rangeKey = `${source.sourceId}:${start}:${end}`;

    const existingId = this.rangeToEvidenceId.get(rangeKey);
    if (existingId) {
      return { evidence: this.evidenceById.get(existingId) };
    }

    const fullExcerpt = source.lines
      .slice(start - 1, end)
      .map((l) => l.redactedText)
      .join('\n');

    let excerpt = fullExcerpt;
    let normalizationNote: string | undefined;
    if (excerpt.length > this.limits.maxExcerptChars) {
      // Adjust end line downward so `excerpt` remains an exact verbatim slice of `start..adjustedEnd`
      let accLines: string[] = [];
      let accLen = 0;
      let adjustedEnd = start;
      for (let ln = start; ln <= end; ln += 1) {
        const lineText = source.lines[ln - 1]?.redactedText ?? '';
        if (accLines.length > 0 && accLen + lineText.length + 1 > this.limits.maxExcerptChars) {
          break;
        }
        accLines.push(lineText);
        accLen += lineText.length + 1;
        adjustedEnd = ln;
      }
      if (adjustedEnd < end) {
        excerpt = accLines.join('\n');
        normalizationNote = `Range L${start}-L${end} capped at L${adjustedEnd} to stay within per-excerpt character limit.`;
        return this.mintEvidenceWithExactSlice(
          source,
          start,
          adjustedEnd,
          excerpt,
          category,
          normalizationNote
        );
      }
    }

    return this.mintEvidenceWithExactSlice(source, start, end, excerpt, category);
  }

  private mintEvidenceWithExactSlice(
    source: LogSourceRecord,
    start: number,
    end: number,
    excerpt: string,
    category: EvidenceCategory,
    normalizationNote?: string
  ): { evidence?: EvidenceReference; budgetExceeded?: boolean } {
    const rangeKey = `${source.sourceId}:${start}:${end}`;
    const existingId = this.rangeToEvidenceId.get(rangeKey);
    if (existingId) {
      return { evidence: this.evidenceById.get(existingId) };
    }

    if (this.totalEvidenceChars + excerpt.length > this.limits.maxTotalEvidenceChars) {
      return { budgetExceeded: true };
    }

    const id = `ev_${String(this.nextEvidenceSeq).padStart(3, '0')}`;
    this.nextEvidenceSeq += 1;
    this.totalEvidenceChars += excerpt.length;

    const evidence: EvidenceReference = {
      id,
      sourceId: source.sourceId,
      sourceName: source.sourceName,
      lineStart: start,
      lineEnd: end,
      excerpt,
      ...(normalizationNote ? { normalizationNote } : {}),
      category,
      collectedBy: 'investigator',
      verificationStatus: 'valid',
    };

    this.evidenceById.set(id, evidence);
    this.rangeToEvidenceId.set(rangeKey, id);
    return { evidence };
  }

  executeToolCall(rawName: unknown, rawArgs: unknown): ToolExecutionOutcome {
    const startedMs = performance.now();
    const toolName = typeof rawName === 'string' ? rawName.trim() : '';

    if (!ALLOWED_INVESTIGATOR_TOOLS.has(toolName as InvestigatorToolName)) {
      return {
        ok: false,
        toolName: toolName || 'unknown',
        finished: false,
        mintedEvidenceIds: [],
        responsePayload: {
          error: `Rejected disallowed or unknown tool "${toolName}". Allowed read-only tools: ${Array.from(ALLOWED_INVESTIGATOR_TOOLS).join(', ')}.`,
        },
      };
    }

    if (rawArgs !== undefined && rawArgs !== null && (typeof rawArgs !== 'object' || Array.isArray(rawArgs))) {
      return {
        ok: false,
        toolName,
        finished: false,
        mintedEvidenceIds: [],
        responsePayload: {
          error: `Tool "${toolName}" arguments must be a JSON object.`,
        },
      };
    }

    const args = (rawArgs ?? {}) as Record<string, unknown>;

    if (toolName === 'finish_investigation') {
      this.executedStepCount += 1;
      const step: InvestigationTraceStep = {
        id: `step_${this.trace.length}`,
        stepNumber: this.trace.length,
        action: 'finish',
        shortReason: sanitizeOperationalReason(
          args.shortReason,
          'Completed evidence review and finalized structured diagnosis.'
        ),
        returnedEvidenceIds: [],
        completedAt: new Date().toISOString(),
      };
      this.trace.push(step);

      return {
        ok: true,
        toolName,
        finished: true,
        finishPayload: args as FinishInvestigationPayload,
        mintedEvidenceIds: [],
        responsePayload: { status: 'investigation_finished' },
        traceStep: step,
      };
    }

    if (this.executedStepCount >= this.limits.maxSteps) {
      return {
        ok: false,
        toolName,
        finished: false,
        mintedEvidenceIds: [],
        responsePayload: {
          error: `Maximum investigation steps (${this.limits.maxSteps}) reached. Call finish_investigation now using the evidence already collected.`,
        },
      };
    }

    // Deduplicate identical tool calls to prevent unproductive loops
    const canonicalSig = `${toolName}:${JSON.stringify(
      Object.keys(args)
        .filter((k) => k !== 'reason' && k !== 'shortReason')
        .sort()
        .reduce<Record<string, unknown>>((acc, k) => {
          acc[k] = args[k];
          return acc;
        }, {})
    )}`;

    const previousResponse = this.seenCallSignatures.get(canonicalSig);
    if (previousResponse) {
      this.executedStepCount += 1;
      return {
        ok: true,
        toolName,
        finished: false,
        mintedEvidenceIds: [],
        responsePayload: {
          ...previousResponse,
          duplicateCallNotice:
            'Identical tool request was already executed earlier in this investigation; returning cached result. Inspect different lines or call finish_investigation.',
          remainingSteps: this.getRemainingSteps(),
        },
      };
    }

    this.executedStepCount += 1;

    let outcome: {
      ok: boolean;
      action: InvestigationTraceAction;
      defaultReason: string;
      mintedIds: string[];
      payload: Record<string, unknown>;
    };

    switch (toolName as Exclude<InvestigatorToolName, 'finish_investigation'>) {
      case 'search_logs':
        outcome = this.runSearchLogs(args, startedMs);
        break;
      case 'read_log_range':
        outcome = this.runReadLogRange(args);
        break;
      case 'inspect_stacktrace':
        outcome = this.runInspectStacktrace(args);
        break;
      case 'correlate_events':
        outcome = this.runCorrelateEvents(args, startedMs);
        break;
      case 'extract_event_facts':
        outcome = this.runExtractEventFacts(args);
        break;
    }

    const payloadWithMeta = {
      ...outcome.payload,
      remainingSteps: this.getRemainingSteps(),
    };

    if (outcome.ok) {
      this.seenCallSignatures.set(canonicalSig, outcome.payload);
    }

    const step: InvestigationTraceStep = {
      id: `step_${this.trace.length}`,
      stepNumber: this.trace.length,
      action: outcome.action,
      shortReason: sanitizeOperationalReason(
        args.reason ?? args.shortReason,
        outcome.defaultReason
      ),
      returnedEvidenceIds: outcome.mintedIds,
      completedAt: new Date().toISOString(),
    };
    this.trace.push(step);

    return {
      ok: outcome.ok,
      toolName,
      finished: false,
      mintedEvidenceIds: outcome.mintedIds,
      responsePayload: payloadWithMeta,
      traceStep: step,
    };
  }

  private runSearchLogs(
    args: Record<string, unknown>,
    startedMs: number
  ): {
    ok: boolean;
    action: InvestigationTraceAction;
    defaultReason: string;
    mintedIds: string[];
    payload: Record<string, unknown>;
  } {
    const resolved = this.resolveSource(args.sourceId);
    if ('error' in resolved) {
      return {
        ok: false,
        action: 'search_logs',
        defaultReason: 'Attempted log search with invalid source.',
        mintedIds: [],
        payload: { error: resolved.error },
      };
    }

    const query = clampString(args.query, 160)?.toLowerCase();
    const keywords = Array.isArray(args.keywords)
      ? args.keywords
          .map((k) => clampString(k, 80)?.toLowerCase())
          .filter((k): k is string => Boolean(k))
          .slice(0, 8)
      : [];
    const errorCode = clampString(args.errorCode, 80)?.toLowerCase();
    const exceptionName = clampString(args.exceptionName, 100)?.toLowerCase();
    const requestId = clampString(args.requestId, 100)?.toLowerCase();
    const correlationId = clampString(args.correlationId, 100)?.toLowerCase();
    const service = clampString(args.service, 80)?.toLowerCase();
    const levelFilter = clampString(args.level, 16)?.toUpperCase();
    const startEpoch = parseTimestampEpoch(clampString(args.startTime, 64));
    const endEpoch = parseTimestampEpoch(clampString(args.endTime, 64));

    if (
      !query &&
      keywords.length === 0 &&
      !errorCode &&
      !exceptionName &&
      !requestId &&
      !correlationId &&
      !service &&
      !levelFilter &&
      startEpoch === null &&
      endEpoch === null
    ) {
      return {
        ok: false,
        action: 'search_logs',
        defaultReason: 'Rejected empty search_logs call.',
        mintedIds: [],
        payload: {
          error:
            'Provide at least one search filter (query, keywords, errorCode, exceptionName, requestId, correlationId, service, level, or time range).',
        },
      };
    }

    const matches: Array<{
      sourceId: string;
      lineNumber: number;
      timestamp?: string;
      level?: string;
      preview: string;
    }> = [];
    let totalMatches = 0;

    for (const line of resolved.lines) {
      if (performance.now() - startedMs > this.limits.maxToolExecutionMs) {
        break;
      }

      const lower = line.redactedText.toLowerCase();
      if (query && !lower.includes(query)) continue;
      if (keywords.length > 0 && !keywords.every((kw) => lower.includes(kw))) continue;
      if (errorCode && !lower.includes(errorCode)) continue;
      if (exceptionName && !lower.includes(exceptionName)) continue;
      if (requestId && line.metadata?.requestId?.toLowerCase() !== requestId && !lower.includes(requestId)) {
        continue;
      }
      if (
        correlationId &&
        line.metadata?.correlationId?.toLowerCase() !== correlationId &&
        !lower.includes(correlationId)
      ) {
        continue;
      }
      if (service && line.service?.toLowerCase() !== service && !lower.includes(service)) {
        continue;
      }
      if (levelFilter && line.level !== levelFilter) continue;

      if (startEpoch !== null || endEpoch !== null) {
        const lineEpoch = parseTimestampEpoch(line.timestamp);
        if (lineEpoch === null) continue;
        if (startEpoch !== null && lineEpoch < startEpoch) continue;
        if (endEpoch !== null && lineEpoch > endEpoch) continue;
      }

      totalMatches += 1;
      if (matches.length < this.limits.maxSearchMatches) {
        matches.push({
          sourceId: resolved.sourceId,
          lineNumber: line.lineNumber,
          ...(line.timestamp ? { timestamp: line.timestamp } : {}),
          ...(line.level ? { level: line.level } : {}),
          preview: line.redactedText.slice(0, 180),
        });
      }
    }

    const descTarget =
      query ||
      keywords.join(', ') ||
      exceptionName ||
      errorCode ||
      requestId ||
      correlationId ||
      service ||
      levelFilter ||
      'time range';

    return {
      ok: true,
      action: 'search_logs',
      defaultReason: `Searched logs for "${descTarget}" (${totalMatches} match${totalMatches === 1 ? '' : 'es'}).`,
      mintedIds: [],
      payload: {
        sourceId: resolved.sourceId,
        totalMatches,
        truncated: totalMatches > matches.length,
        matches,
        citationRule:
          'Search matches are line pointers ONLY and cannot be cited directly. Call read_log_range or inspect_stacktrace to inspect lines and obtain a valid evidenceId.',
      },
    };
  }

  private runReadLogRange(args: Record<string, unknown>): {
    ok: boolean;
    action: InvestigationTraceAction;
    defaultReason: string;
    mintedIds: string[];
    payload: Record<string, unknown>;
  } {
    const resolved = this.resolveSource(args.sourceId);
    if ('error' in resolved) {
      return {
        ok: false,
        action: 'read_log_range',
        defaultReason: 'Attempted to read invalid log source.',
        mintedIds: [],
        payload: { error: resolved.error },
      };
    }

    if (resolved.isEmpty || resolved.totalLines === 0) {
      return {
        ok: false,
        action: 'read_log_range',
        defaultReason: 'Attempted to read empty log source.',
        mintedIds: [],
        payload: { error: 'Source log is empty.' },
      };
    }

    const rawStart = clampPositiveInt(args.startLine);
    const rawEnd = clampPositiveInt(args.endLine);

    if (!rawStart || !rawEnd) {
      return {
        ok: false,
        action: 'read_log_range',
        defaultReason: 'Rejected read_log_range with invalid line bounds.',
        mintedIds: [],
        payload: {
          error: `startLine and endLine must be positive integers between 1 and ${resolved.totalLines}.`,
        },
      };
    }

    if (rawStart > rawEnd) {
      return {
        ok: false,
        action: 'read_log_range',
        defaultReason: `Rejected inverted line range L${rawStart}–L${rawEnd}.`,
        mintedIds: [],
        payload: { error: `startLine (${rawStart}) must be <= endLine (${rawEnd}).` },
      };
    }

    if (rawStart > resolved.totalLines) {
      return {
        ok: false,
        action: 'read_log_range',
        defaultReason: `Rejected out-of-bounds read at line ${rawStart}.`,
        mintedIds: [],
        payload: {
          error: `startLine (${rawStart}) exceeds total line count (${resolved.totalLines}).`,
        },
      };
    }

    const startLine = rawStart;
    const cappedEnd = Math.min(
      resolved.totalLines,
      Math.min(rawEnd, startLine + this.limits.maxReadLines - 1)
    );
    const rangeWasCapped = cappedEnd < rawEnd;

    const hasErrorLine = resolved.lines
      .slice(startLine - 1, cappedEnd)
      .some((l) => l.level === 'ERROR' || l.level === 'FATAL');
    const hasWarnLine = resolved.lines
      .slice(startLine - 1, cappedEnd)
      .some((l) => l.level === 'WARN');

    const category: EvidenceCategory = hasErrorLine
      ? 'error'
      : hasWarnLine
        ? 'warning'
        : 'event';

    const minted = this.mintEvidence(resolved, startLine, cappedEnd, category);
    if (minted.budgetExceeded || !minted.evidence) {
      return {
        ok: false,
        action: 'read_log_range',
        defaultReason: `Evidence size limit reached while reading L${startLine}–L${cappedEnd}.`,
        mintedIds: [],
        payload: {
          error:
            'Maximum total evidence budget reached for this investigation. Finalize using collected evidence.',
        },
      };
    }

    const ev = minted.evidence;
    const numberedLines = resolved.lines
      .slice(ev.lineStart - 1, ev.lineEnd)
      .map((l) => `[L${l.lineNumber}] ${l.redactedText}`);

    return {
      ok: true,
      action: 'read_log_range',
      defaultReason:
        ev.lineStart === ev.lineEnd
          ? `Inspected line ${ev.lineStart} of ${resolved.sourceName}.`
          : `Inspected lines ${ev.lineStart}–${ev.lineEnd} of ${resolved.sourceName}.`,
      mintedIds: [ev.id],
      payload: {
        evidenceId: ev.id,
        sourceId: resolved.sourceId,
        sourceName: resolved.sourceName,
        startLine: ev.lineStart,
        endLine: ev.lineEnd,
        rangeCapped: rangeWasCapped,
        lines: numberedLines,
      },
    };
  }

  private runInspectStacktrace(args: Record<string, unknown>): {
    ok: boolean;
    action: InvestigationTraceAction;
    defaultReason: string;
    mintedIds: string[];
    payload: Record<string, unknown>;
  } {
    const resolved = this.resolveSource(args.sourceId);
    if ('error' in resolved) {
      return {
        ok: false,
        action: 'inspect_stacktrace',
        defaultReason: 'Attempted stack trace inspection on invalid source.',
        mintedIds: [],
        payload: { error: resolved.error },
      };
    }

    const targetId = clampString(args.stacktraceId, 40);
    const targetLine = clampPositiveInt(args.lineNumber);

    let traceObj = this.workspace.stackTraces.find((st) => {
      if (st.sourceId !== resolved.sourceId) return false;
      if (targetId && st.id === targetId) return true;
      if (targetLine && targetLine >= st.lineStart - 2 && targetLine <= st.lineEnd + 2) {
        return true;
      }
      return false;
    });

    if (!traceObj && !targetId && !targetLine && this.workspace.stackTraces.length > 0) {
      traceObj = this.workspace.stackTraces[0];
    }

    if (!traceObj) {
      return {
        ok: true,
        action: 'inspect_stacktrace',
        defaultReason: targetLine
          ? `Checked for stack trace near line ${targetLine} (none found).`
          : 'Checked for structured stack traces (none found).',
        mintedIds: [],
        payload: {
          found: false,
          message:
            'No structured stack trace matched the requested identifier or line range in this log.',
        },
      };
    }

    const minted = this.mintEvidence(
      resolved,
      traceObj.lineStart,
      Math.min(traceObj.lineEnd, traceObj.lineStart + this.limits.maxReadLines - 1),
      'stacktrace'
    );

    const mintedIds = minted.evidence ? [minted.evidence.id] : [];
    const relatedEvents = this.workspace.events
      .filter((e) => traceObj!.relatedEventIds.includes(e.id))
      .map((e) => ({
        eventId: e.id,
        kind: e.kind,
        lineStart: e.lineStart,
        lineEnd: e.lineEnd,
        summary: e.summary,
      }));

    return {
      ok: true,
      action: 'inspect_stacktrace',
      defaultReason: `Inspected ${traceObj.exceptionType} stack trace at lines ${traceObj.lineStart}–${traceObj.lineEnd}.`,
      mintedIds,
      payload: {
        found: true,
        stacktraceId: traceObj.id,
        evidenceId: minted.evidence?.id ?? null,
        sourceId: traceObj.sourceId,
        lineStart: traceObj.lineStart,
        lineEnd: traceObj.lineEnd,
        exceptionType: traceObj.exceptionType,
        message: traceObj.message,
        frames: traceObj.frames,
        chainedCauses: traceObj.chainedCauses,
        relatedEvents,
      },
    };
  }

  private runCorrelateEvents(
    args: Record<string, unknown>,
    startedMs: number
  ): {
    ok: boolean;
    action: InvestigationTraceAction;
    defaultReason: string;
    mintedIds: string[];
    payload: Record<string, unknown>;
  } {
    const resolved = this.resolveSource(args.sourceId);
    if ('error' in resolved) {
      return {
        ok: false,
        action: 'correlate_events',
        defaultReason: 'Attempted event correlation on invalid source.',
        mintedIds: [],
        payload: { error: resolved.error },
      };
    }

    const reqId = clampString(args.requestId, 100);
    const corrId = clampString(args.correlationId, 100);
    const pid = clampString(args.processId, 40);
    const tid = clampString(args.threadId, 60);
    const service = clampString(args.service, 80);
    const errorCode = clampString(args.errorCode, 80);
    const exceptionName = clampString(args.exceptionName, 100);
    const aroundLine = clampPositiveInt(args.aroundLine);
    const windowSeconds = Math.max(
      1,
      Math.min(300, clampPositiveInt(args.windowSeconds) ?? 15)
    );

    const criteriaUsed: string[] = [];
    if (reqId) criteriaUsed.push(`requestId="${reqId}"`);
    if (corrId) criteriaUsed.push(`correlationId="${corrId}"`);
    if (pid) criteriaUsed.push(`processId="${pid}"`);
    if (tid) criteriaUsed.push(`threadId="${tid}"`);
    if (service) criteriaUsed.push(`service="${service}"`);
    if (errorCode) criteriaUsed.push(`errorCode="${errorCode}"`);
    if (exceptionName) criteriaUsed.push(`exception="${exceptionName}"`);

    let anchorEpoch: number | null = null;
    if (aroundLine && aroundLine <= resolved.totalLines) {
      const anchorLine = resolved.lines[aroundLine - 1];
      anchorEpoch = parseTimestampEpoch(anchorLine?.timestamp);
      criteriaUsed.push(
        anchorEpoch !== null
          ? `time proximity within ±${windowSeconds}s of L${aroundLine}`
          : `line proximity within ±10 lines of L${aroundLine}`
      );
    }

    if (criteriaUsed.length === 0) {
      return {
        ok: false,
        action: 'correlate_events',
        defaultReason: 'Rejected correlate_events without correlation criteria.',
        mintedIds: [],
        payload: {
          error:
            'Provide at least one correlation key (requestId, correlationId, processId, threadId, service, errorCode, exceptionName, or aroundLine).',
        },
      };
    }

    const matchingLines: Array<{
      lineNumber: number;
      timestamp?: string;
      level?: string;
      service?: string;
      matchedBy: string[];
      text: string;
    }> = [];

    for (const line of resolved.lines) {
      if (performance.now() - startedMs > this.limits.maxToolExecutionMs) break;

      const reasons: string[] = [];
      const lower = line.redactedText.toLowerCase();

      if (
        reqId &&
        (line.metadata?.requestId?.toLowerCase() === reqId.toLowerCase() ||
          lower.includes(reqId.toLowerCase()))
      ) {
        reasons.push('requestId');
      }
      if (
        corrId &&
        (line.metadata?.correlationId?.toLowerCase() === corrId.toLowerCase() ||
          lower.includes(corrId.toLowerCase()))
      ) {
        reasons.push('correlationId');
      }
      if (pid && line.metadata?.processId === pid) {
        reasons.push('processId');
      }
      if (tid && line.metadata?.threadId?.toLowerCase() === tid.toLowerCase()) {
        reasons.push('threadId');
      }
      if (service && line.service?.toLowerCase() === service.toLowerCase()) {
        reasons.push('service');
      }
      if (errorCode && lower.includes(errorCode.toLowerCase())) {
        reasons.push('errorCode');
      }
      if (exceptionName && lower.includes(exceptionName.toLowerCase())) {
        reasons.push('exceptionName');
      }
      if (aroundLine) {
        if (anchorEpoch !== null) {
          const lineEpoch = parseTimestampEpoch(line.timestamp);
          if (
            lineEpoch !== null &&
            Math.abs(lineEpoch - anchorEpoch) <= windowSeconds * 1000
          ) {
            reasons.push(`within_${windowSeconds}s_of_L${aroundLine}`);
          }
        } else if (Math.abs(line.lineNumber - aroundLine) <= 10) {
          reasons.push(`within_10_lines_of_L${aroundLine}`);
        }
      }

      if (reasons.length > 0 && matchingLines.length < 25) {
        matchingLines.push({
          lineNumber: line.lineNumber,
          ...(line.timestamp ? { timestamp: line.timestamp } : {}),
          ...(line.level ? { level: line.level } : {}),
          ...(line.service ? { service: line.service } : {}),
          matchedBy: reasons,
          text: line.redactedText.slice(0, 240),
        });
      }
    }

    const mintedIds: string[] = [];
    // Mint compact evidence references for up to 3 correlated clusters so the agent can cite them
    let idx = 0;
    while (idx < matchingLines.length && mintedIds.length < 3) {
      const start = matchingLines[idx].lineNumber;
      let end = start;
      while (
        idx + 1 < matchingLines.length &&
        matchingLines[idx + 1].lineNumber <= end + 2 &&
        matchingLines[idx + 1].lineNumber - start < 10
      ) {
        idx += 1;
        end = matchingLines[idx].lineNumber;
      }
      const minted = this.mintEvidence(resolved, start, end, 'correlation');
      if (minted.evidence) {
        mintedIds.push(minted.evidence.id);
      }
      idx += 1;
    }

    return {
      ok: true,
      action: 'correlate_events',
      defaultReason: `Correlated ${matchingLines.length} log line${matchingLines.length === 1 ? '' : 's'} using ${criteriaUsed.join(', ')}.`,
      mintedIds,
      payload: {
        sourceId: resolved.sourceId,
        correlationCriteria: criteriaUsed,
        causationCaveat:
          'Deterministic correlation shows shared identifiers or temporal proximity only; do NOT claim causation from time proximity alone.',
        matchedCount: matchingLines.length,
        evidenceIds: mintedIds,
        correlatedEvents: matchingLines,
      },
    };
  }

  private runExtractEventFacts(args: Record<string, unknown>): {
    ok: boolean;
    action: InvestigationTraceAction;
    defaultReason: string;
    mintedIds: string[];
    payload: Record<string, unknown>;
  } {
    const resolved = this.resolveSource(args.sourceId);
    if ('error' in resolved) {
      return {
        ok: false,
        action: 'extract_event_facts',
        defaultReason: 'Attempted fact extraction on invalid source.',
        mintedIds: [],
        payload: { error: resolved.error },
      };
    }

    const rawStart = clampPositiveInt(args.startLine) ?? 1;
    const rawEnd = clampPositiveInt(args.endLine) ?? Math.min(resolved.totalLines, rawStart + 25);

    if (resolved.isEmpty || rawStart > resolved.totalLines || rawStart > rawEnd) {
      return {
        ok: false,
        action: 'extract_event_facts',
        defaultReason: 'Rejected extract_event_facts with invalid range.',
        mintedIds: [],
        payload: {
          error: `Valid line range required within 1..${resolved.totalLines}.`,
        },
      };
    }

    const startLine = rawStart;
    const endLine = Math.min(
      resolved.totalLines,
      Math.min(rawEnd, startLine + this.limits.maxReadLines - 1)
    );

    const facts: Array<{
      factType:
        | 'timestamp'
        | 'http_status'
        | 'error_code'
        | 'timeout_duration_ms'
        | 'request_id'
        | 'correlation_id'
        | 'process_id'
        | 'thread_id'
        | 'retry_count';
      value: string | number;
      lineNumber: number;
    }> = [];

    for (let ln = startLine; ln <= endLine; ln += 1) {
      const line = resolved.lines[ln - 1];
      if (!line) continue;

      if (line.timestamp) {
        facts.push({ factType: 'timestamp', value: line.timestamp, lineNumber: ln });
      }
      if (line.metadata?.httpStatus) {
        facts.push({
          factType: 'http_status',
          value: Number(line.metadata.httpStatus),
          lineNumber: ln,
        });
      }
      if (line.metadata?.errorCode) {
        facts.push({
          factType: 'error_code',
          value: line.metadata.errorCode,
          lineNumber: ln,
        });
      }
      if (line.metadata?.durationMs) {
        facts.push({
          factType: 'timeout_duration_ms',
          value: Number(line.metadata.durationMs),
          lineNumber: ln,
        });
      }
      if (line.metadata?.requestId) {
        facts.push({
          factType: 'request_id',
          value: line.metadata.requestId,
          lineNumber: ln,
        });
      }
      if (line.metadata?.correlationId) {
        facts.push({
          factType: 'correlation_id',
          value: line.metadata.correlationId,
          lineNumber: ln,
        });
      }
      if (line.metadata?.processId) {
        facts.push({
          factType: 'process_id',
          value: line.metadata.processId,
          lineNumber: ln,
        });
      }
      if (line.metadata?.threadId) {
        facts.push({
          factType: 'thread_id',
          value: line.metadata.threadId,
          lineNumber: ln,
        });
      }
      if (line.metadata?.retryCount) {
        facts.push({
          factType: 'retry_count',
          value: Number(line.metadata.retryCount),
          lineNumber: ln,
        });
      }
    }

    const minted = this.mintEvidence(resolved, startLine, endLine, 'event');
    const mintedIds = minted.evidence ? [minted.evidence.id] : [];

    return {
      ok: true,
      action: 'extract_event_facts',
      defaultReason: `Extracted ${facts.length} deterministic fact${facts.length === 1 ? '' : 's'} from lines ${startLine}–${endLine}.`,
      mintedIds,
      payload: {
        sourceId: resolved.sourceId,
        startLine,
        endLine,
        evidenceId: minted.evidence?.id ?? null,
        extractedFacts: facts,
      },
    };
  }
}
