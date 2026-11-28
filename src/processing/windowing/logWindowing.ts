import type {
  DiagnosisEvidence,
  LogPreprocessingMetadata,
  StructuredDiagnosis,
} from '../../core/domain/types';

export interface WindowedLogResult {
  windowedLog: string;
  wasTruncated: boolean;
  includedLineCount: number;
  totalLineCount: number;
}

interface LineRange {
  start: number; // 1-based inclusive
  end: number;   // 1-based inclusive
}

function mergeLineRanges(ranges: LineRange[], maxLine: number): LineRange[] {
  const clamped = ranges
    .map((r) => ({
      start: Math.max(1, Math.min(maxLine, r.start)),
      end: Math.max(1, Math.min(maxLine, r.end)),
    }))
    .filter((r) => r.end >= r.start)
    .sort((a, b) => a.start - b.start || a.end - b.end);

  if (clamped.length === 0) return [];

  const merged: LineRange[] = [clamped[0]];
  for (let i = 1; i < clamped.length; i += 1) {
    const prev = merged[merged.length - 1];
    const curr = clamped[i];
    if (curr.start <= prev.end + 1) {
      prev.end = Math.max(prev.end, curr.end);
    } else {
      merged.push({ ...curr });
    }
  }
  return merged;
}

/**
 * Formats sanitized log lines with explicit 1-based [L<n>] markers so on-device
 * (Gemini Nano / Gemma 3) and cloud models cite exact line numbers, while
 * preserving head, error signal windows, stack frames, and tail within `maxChars`.
 */
export function buildNumberedLogWindow(
  sanitizedLog: string,
  preprocessing: LogPreprocessingMetadata,
  maxChars = 24000
): WindowedLogResult {
  const normalized = sanitizedLog.replace(/\r\n/g, '\n');
  const lines = normalized.split('\n');
  const totalLineCount = lines.length;
  const budget = Math.max(800, maxChars);

  const formatLine = (lineNum: number): string => {
    const raw = lines[lineNum - 1] ?? '';
    const cappedLine = raw.length > 480 ? `${raw.slice(0, 477)}...` : raw;
    return `[L${lineNum}] ${cappedLine}`;
  };

  const fullFormatted = lines.map((_, idx) => formatLine(idx + 1)).join('\n');
  if (fullFormatted.length <= budget) {
    return {
      windowedLog: fullFormatted,
      wasTruncated: false,
      includedLineCount: totalLineCount,
      totalLineCount,
    };
  }

  // Prioritize startup head, error/warning signals + stack frames, and fatal tail
  const candidateRanges: LineRange[] = [
    { start: 1, end: Math.min(totalLineCount, 6) },
  ];

  for (const signal of preprocessing.signals.slice(0, 8)) {
    candidateRanges.push({
      start: Math.max(1, signal.lineNumber - 2),
      end: Math.min(totalLineCount, signal.lineNumber + 5),
    });
  }

  if (totalLineCount > 8) {
    candidateRanges.push({
      start: Math.max(1, totalLineCount - 9),
      end: totalLineCount,
    });
  }

  const merged = mergeLineRanges(candidateRanges, totalLineCount);
  const outputLines: string[] = [];
  let includedLineCount = 0;
  let usedChars = 0;
  let prevEnd = 0;

  for (const range of merged) {
    if (prevEnd > 0 && range.start > prevEnd + 1) {
      const omittedCount = range.start - prevEnd - 1;
      const marker = `... [lines L${prevEnd + 1}-L${range.start - 1} (${omittedCount} lines) omitted for context window] ...`;
      if (usedChars + marker.length + 1 <= budget) {
        outputLines.push(marker);
        usedChars += marker.length + 1;
      }
    }

    for (let ln = range.start; ln <= range.end; ln += 1) {
      const formatted = formatLine(ln);
      if (usedChars + formatted.length + 1 > budget) {
        const remaining = totalLineCount - ln + 1;
        if (remaining > 0) {
          const tailMarker = `... [${remaining} remaining line(s) truncated at context budget] ...`;
          if (usedChars + tailMarker.length + 1 <= budget + 120) {
            outputLines.push(tailMarker);
          }
        }
        return {
          windowedLog: outputLines.join('\n'),
          wasTruncated: true,
          includedLineCount,
          totalLineCount,
        };
      }
      outputLines.push(formatted);
      usedChars += formatted.length + 1;
      includedLineCount += 1;
    }
    prevEnd = range.end;
  }

  if (prevEnd < totalLineCount) {
    const omittedCount = totalLineCount - prevEnd;
    outputLines.push(`... [lines L${prevEnd + 1}-L${totalLineCount} (${omittedCount} lines) omitted] ...`);
  }

  return {
    windowedLog: outputLines.join('\n'),
    wasTruncated: includedLineCount < totalLineCount,
    includedLineCount,
    totalLineCount,
  };
}

function stripLineNumberPrefix(excerpt: string): string {
  return excerpt
    .split('\n')
    .map((line) => line.replace(/^\[L\d+\]\s?/, ''))
    .join('\n');
}

function findVerbatimLineNumber(lines: string[], needle: string): number | null {
  const firstNeedleLine = needle.split('\n')[0]?.trim();
  if (!firstNeedleLine || firstNeedleLine.length < 4) return null;
  for (let i = 0; i < lines.length; i += 1) {
    if (lines[i]?.includes(firstNeedleLine)) {
      return i + 1;
    }
  }
  return null;
}

/**
 * Grounds LLM-generated evidence citations against the actual sanitized log lines:
 * - Strips echoed `[L12]` prefixes
 * - Re-anchors valid verbatim excerpts if the model's line number was off
 * - Drops out-of-range hallucinated excerpts that do not appear anywhere in `sanitizedLog`
 * - Replaces in-range mismatched excerpts with verbatim lines from `sanitizedLog`
 */
export function groundDiagnosisEvidence(
  diagnosis: StructuredDiagnosis,
  sanitizedLog: string
): StructuredDiagnosis {
  const lines = sanitizedLog.replace(/\r\n/g, '\n').split('\n');
  const totalLines = Math.max(1, lines.length);

  const groundedEvidence: DiagnosisEvidence[] = [];

  for (const ev of diagnosis.evidence) {
    const cleanedExcerpt = stripLineNumberPrefix(ev.excerpt || '').trim();
    const rawStart = Math.floor(ev.startLine || 1);
    const isOutOfRange = rawStart < 1 || rawStart > totalLines;

    if (isOutOfRange && cleanedExcerpt.length > 0) {
      const relocatedLine = findVerbatimLineNumber(lines, cleanedExcerpt);
      if (relocatedLine === null) {
        // Out-of-bounds line number paired with a hallucinated excerpt not in log: drop citation
        continue;
      }
      const span = Math.min(14, Math.max(0, cleanedExcerpt.split('\n').length - 1));
      const endLine = Math.min(totalLines, relocatedLine + span);
      groundedEvidence.push({
        startLine: relocatedLine,
        endLine,
        explanation: ev.explanation?.trim() || 'Supporting log entry',
        excerpt: lines.slice(relocatedLine - 1, endLine).join('\n'),
      });
      continue;
    }

    const startLine = Math.max(1, Math.min(totalLines, rawStart));
    const rawEnd = Math.max(startLine, Math.floor(ev.endLine || startLine));
    const endLine = Math.min(totalLines, Math.min(rawEnd, startLine + 14));

    const actualSlice = lines.slice(startLine - 1, endLine).join('\n');
    const isVerbatimValid =
      cleanedExcerpt.length > 0 && !isOutOfRange && actualSlice.includes(cleanedExcerpt);

    groundedEvidence.push({
      startLine,
      endLine,
      explanation: ev.explanation?.trim() || 'Supporting log entry',
      excerpt: isVerbatimValid ? stripLineNumberPrefix(ev.excerpt) : actualSlice,
    });
  }

  return {
    ...diagnosis,
    evidence: groundedEvidence,
  };
}
