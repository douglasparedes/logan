import { useEffect, useMemo, useState } from 'react';
import { tokenizeEvidenceLine } from '../../processing/parser/evidenceHighlighter';
import { parseLogContent } from '../../processing/parser/logParser';
import type { LogLine } from '../../core/domain/types';

export interface LogViewerProps {
  content: string;
  startLineNumber?: number;
  highlightTokens?: Set<string>;
  restoredTokens?: Set<string>;
  citedLines?: Set<number>;
  highlightAllLines?: boolean;
  maxInitialLines?: number;
  maxHeightClass?: string;
  wrapLines?: boolean;
  onSelectText?: (selectedText: string) => void;
}

type SegmentKind = 'plain' | 'redacted' | 'restored' | 'error' | 'warn' | 'info' | 'debug' | 'timestamp';

interface Segment {
  text: string;
  kind: SegmentKind;
}

function escapeRegExp(input: string): string {
  return input.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function splitPlainBySet(
  segments: Segment[],
  tokens: Set<string> | undefined,
  kind: 'redacted' | 'restored'
): Segment[] {
  if (!tokens || tokens.size === 0) return segments;
  const escaped = Array.from(tokens).filter(Boolean).map(escapeRegExp);
  if (escaped.length === 0) return segments;

  const regex = new RegExp(`(${escaped.join('|')})`, 'g');
  const refined: Segment[] = [];
  for (const seg of segments) {
    if (seg.kind !== 'plain') {
      refined.push(seg);
      continue;
    }
    const parts = seg.text.split(regex);
    for (const part of parts) {
      if (!part) continue;
      refined.push({
        text: part,
        kind: tokens.has(part) ? kind : 'plain',
      });
    }
  }
  return refined;
}

function applyParsedLineStyling(segments: Segment[], parsedLine?: LogLine): Segment[] {
  if (!parsedLine) return segments;

  let current = segments;

  // Dim exact timestamp already parsed by logParser
  if (parsedLine.timestamp) {
    const ts = parsedLine.timestamp;
    let tsApplied = false;
    const next: Segment[] = [];
    for (const seg of current) {
      if (tsApplied || seg.kind !== 'plain') {
        next.push(seg);
        continue;
      }
      const idx = seg.text.indexOf(ts);
      if (idx === -1) {
        next.push(seg);
        continue;
      }
      if (idx > 0) next.push({ text: seg.text.slice(0, idx), kind: 'plain' });
      next.push({ text: ts, kind: 'timestamp' });
      if (idx + ts.length < seg.text.length) {
        next.push({ text: seg.text.slice(idx + ts.length), kind: 'plain' });
      }
      tsApplied = true;
    }
    current = next;
  }

  // Color INFO / DEBUG / TRACE level token already parsed by logParser
  if (
    parsedLine.level === 'INFO' ||
    parsedLine.level === 'DEBUG' ||
    parsedLine.level === 'TRACE'
  ) {
    const targetLevel = parsedLine.level;
    const levelKind: SegmentKind = targetLevel === 'INFO' ? 'info' : 'debug';
    const levelRe = new RegExp(`\\b(${targetLevel})\\b`, 'i');
    let levelApplied = false;
    const next: Segment[] = [];
    for (const seg of current) {
      if (levelApplied || seg.kind !== 'plain') {
        next.push(seg);
        continue;
      }
      const match = levelRe.exec(seg.text);
      if (!match || match.index === undefined) {
        next.push(seg);
        continue;
      }
      const idx = match.index;
      const matchedText = match[0];
      if (idx > 0) next.push({ text: seg.text.slice(0, idx), kind: 'plain' });
      next.push({ text: matchedText, kind: levelKind });
      if (idx + matchedText.length < seg.text.length) {
        next.push({ text: seg.text.slice(idx + matchedText.length), kind: 'plain' });
      }
      levelApplied = true;
    }
    current = next;
  }

  return current;
}

function splitLineSegments(
  line: string,
  parsedLine: LogLine | undefined,
  customTokens?: Set<string>,
  restoredTokens?: Set<string>
): Segment[] {
  const baseTokens: Segment[] = tokenizeEvidenceLine(line);
  let refined = splitPlainBySet(baseTokens, customTokens, 'redacted');
  refined = splitPlainBySet(refined, restoredTokens, 'restored');
  refined = applyParsedLineStyling(refined, parsedLine);
  return refined;
}

export function LogViewer({
  content,
  startLineNumber = 1,
  highlightTokens,
  restoredTokens,
  citedLines,
  highlightAllLines = false,
  maxInitialLines = 400,
  maxHeightClass = 'max-h-[420px]',
  wrapLines = false,
  onSelectText,
}: LogViewerProps) {
  const parsedLines = useMemo(() => parseLogContent(content).lines, [content]);
  const [visibleLimit, setVisibleLimit] = useState(maxInitialLines);

  useEffect(() => {
    setVisibleLimit(maxInitialLines);
  }, [content, maxInitialLines]);

  const handleCaptureSelection = () => {
    if (!onSelectText || typeof window === 'undefined') return;
    const rawSelection = window.getSelection?.()?.toString().trim() ?? '';
    if (rawSelection.length >= 3 && rawSelection.length <= 180 && !rawSelection.includes('\n')) {
      onSelectText(rawSelection);
    }
  };

  const visibleLines = parsedLines.slice(0, visibleLimit);
  const remainingCount = Math.max(0, parsedLines.length - visibleLines.length);

  return (
    <div
      className="surface-well overflow-hidden"
      onMouseUp={onSelectText ? handleCaptureSelection : undefined}
      onTouchEnd={onSelectText ? handleCaptureSelection : undefined}
    >
      <div className={`overflow-x-auto overflow-y-auto log-scroll ${maxHeightClass}`}>
        <table className="w-full border-collapse font-mono text-[12px] leading-[1.65]">
          <tbody>
            {visibleLines.map((parsedLine, idx) => {
              const lineNum = startLineNumber + idx;
              const isCited = highlightAllLines || Boolean(citedLines?.has(lineNum));
              const isErrorLine =
                parsedLine.level === 'ERROR' || parsedLine.level === 'FATAL';
              const segments = splitLineSegments(
                parsedLine.raw,
                parsedLine,
                highlightTokens,
                restoredTokens
              );

              return (
                <tr
                  key={lineNum}
                  id={`log-line-${lineNum}`}
                  className={`align-top transition-colors ${
                    isCited
                      ? 'bg-[var(--highlight-bg)] text-[var(--text-primary)] shadow-[inset_2px_0_0_var(--status-warn)]'
                      : 'hover:bg-[var(--bg-elevated)]/40 text-[var(--text-secondary)]'
                  }`}
                >
                  <td
                    className={`sticky left-0 z-10 select-none text-right pr-2.5 pl-2.5 py-0.5 w-10 border-r border-[var(--border-subtle)] tabular-nums ${
                      isCited
                        ? 'bg-[color-mix(in_srgb,var(--bg-well)_72%,var(--status-warn-soft))] text-[var(--status-warn)] font-semibold'
                        : 'bg-[color-mix(in_srgb,var(--bg-well)_60%,var(--bg-elevated))] text-[var(--text-muted)]'
                    }`}
                  >
                    {lineNum}
                  </td>
                  <td
                    className={`px-3 py-0.5 ${
                      isErrorLine && !isCited
                        ? 'text-[var(--text-primary)]'
                        : isCited
                          ? 'text-[var(--text-primary)]'
                          : 'text-[var(--text-secondary)]'
                    } ${
                      wrapLines
                        ? 'whitespace-pre-wrap [overflow-wrap:anywhere]'
                        : 'whitespace-pre'
                    }`}
                  >
                    {segments.length === 0
                      ? ' '
                      : segments.map((seg, segIdx) => {
                          switch (seg.kind) {
                            case 'redacted':
                              return (
                                <mark key={segIdx} className="logan-log-rd">
                                  {seg.text}
                                </mark>
                              );
                            case 'restored':
                              return (
                                <mark key={segIdx} className="logan-log-rs">
                                  {seg.text}
                                </mark>
                              );
                            case 'error':
                              return (
                                <span
                                  key={segIdx}
                                  className="text-[var(--status-error)] font-medium"
                                >
                                  {seg.text}
                                </span>
                              );
                            case 'warn':
                              return (
                                <span
                                  key={segIdx}
                                  className="text-[var(--status-warn)] font-medium"
                                >
                                  {seg.text}
                                </span>
                              );
                            case 'info':
                              return (
                                <span key={segIdx} className="text-[var(--status-info)]">
                                  {seg.text}
                                </span>
                              );
                            case 'debug':
                            case 'timestamp':
                              return (
                                <span key={segIdx} className="text-[var(--text-muted)]">
                                  {seg.text}
                                </span>
                              );
                            default:
                              return <span key={segIdx}>{seg.text}</span>;
                          }
                        })}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {remainingCount > 0 && (
        <div className="px-3 py-2 border-t border-[var(--border-subtle)] bg-[var(--bg-surface)] flex items-center justify-between gap-2 text-xs text-[var(--text-secondary)]">
          <span className="font-mono text-[11px] text-[var(--text-muted)] tabular-nums">
            Showing {visibleLines.length.toLocaleString()} of {parsedLines.length.toLocaleString()} lines
          </span>
          <button
            type="button"
            onClick={() => setVisibleLimit((prev) => prev + 600)}
            className="min-h-[36px] max-md:min-h-[44px] px-2.5 rounded-[7px] font-medium text-[var(--accent-primary)] hover:bg-[var(--bg-elevated)] active:bg-[var(--bg-elevated)] logan-focus-ring cursor-pointer transition-colors"
          >
            Show next {Math.min(600, remainingCount).toLocaleString()} lines
          </button>
        </div>
      )}
    </div>
  );
}
