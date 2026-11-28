import { useMemo, useState } from 'react';
import { tokenizeEvidenceLine } from '../../processing/parser/evidenceHighlighter';

export interface LogViewerProps {
  content: string;
  startLineNumber?: number;
  highlightTokens?: Set<string>;
  maxInitialLines?: number;
  maxHeightClass?: string;
  wrapLines?: boolean;
}

interface Segment {
  text: string;
  kind: 'plain' | 'redacted' | 'error' | 'warn';
}

function splitLineSegments(line: string, customTokens?: Set<string>): Segment[] {
  const baseTokens = tokenizeEvidenceLine(line);
  if (!customTokens || customTokens.size === 0) return baseTokens;

  const escaped = Array.from(customTokens)
    .filter(Boolean)
    .map((t) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  if (escaped.length === 0) return baseTokens;

  const customRegex = new RegExp(`(${escaped.join('|')})`, 'g');
  const refined: Segment[] = [];
  for (const token of baseTokens) {
    if (token.kind !== 'plain') {
      refined.push(token);
      continue;
    }
    const parts = token.text.split(customRegex);
    for (const part of parts) {
      if (!part) continue;
      refined.push({
        text: part,
        kind: customTokens.has(part) ? 'redacted' : 'plain',
      });
    }
  }
  return refined;
}

export function LogViewer({
  content,
  startLineNumber = 1,
  highlightTokens,
  maxInitialLines = 400,
  maxHeightClass = 'max-h-[420px]',
  wrapLines = false,
}: LogViewerProps) {
  const allLines = useMemo(() => content.replace(/\r\n/g, '\n').split('\n'), [content]);
  const [visibleLimit, setVisibleLimit] = useState(maxInitialLines);

  const visibleLines = allLines.slice(0, visibleLimit);
  const remainingCount = Math.max(0, allLines.length - visibleLines.length);

  return (
    <div className="rounded-md bg-[var(--bg-surface)] border border-[var(--border-subtle)] overflow-hidden">
      <div className={`overflow-x-auto overflow-y-auto log-scroll ${maxHeightClass}`}>
        <table className="w-full border-collapse font-mono text-[12.5px] leading-relaxed">
          <tbody>
            {visibleLines.map((line, idx) => {
              const lineNum = startLineNumber + idx;
              const segments = splitLineSegments(line, highlightTokens);
              return (
                <tr
                  key={lineNum}
                  id={`log-line-${lineNum}`}
                  className="hover:bg-[var(--bg-elevated)]/40 align-top"
                >
                  <td className="sticky left-0 z-10 bg-[var(--bg-surface)] select-none text-right pr-3 pl-3 py-0.5 text-[var(--text-muted)] w-11 border-r border-[var(--border-subtle)] tabular-nums">
                    {lineNum}
                  </td>
                  <td
                    className={`px-3 py-0.5 text-[var(--text-primary)] ${
                      wrapLines ? 'whitespace-pre-wrap [overflow-wrap:anywhere]' : 'whitespace-pre'
                    }`}
                  >
                    {segments.length === 0
                      ? ' '
                      : segments.map((seg, segIdx) => {
                          if (seg.kind === 'redacted') {
                            return (
                              <mark
                                key={segIdx}
                                className="bg-amber-500/18 text-amber-800 dark:bg-amber-400/18 dark:text-amber-300 px-1 rounded-[2px]"
                              >
                                {seg.text}
                              </mark>
                            );
                          }
                          if (seg.kind === 'error') {
                            return (
                              <span
                                key={segIdx}
                                className="bg-red-500/14 text-red-700 dark:text-red-300 px-1 rounded-[2px] font-medium"
                              >
                                {seg.text}
                              </span>
                            );
                          }
                          if (seg.kind === 'warn') {
                            return (
                              <span
                                key={segIdx}
                                className="text-amber-700 dark:text-amber-400 font-medium"
                              >
                                {seg.text}
                              </span>
                            );
                          }
                          return <span key={segIdx}>{seg.text}</span>;
                        })}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {remainingCount > 0 && (
        <div className="px-3 py-2 border-t border-[var(--border-subtle)] bg-[var(--bg-elevated)]/40 flex items-center justify-between gap-2 text-xs text-[var(--text-secondary)]">
          <span className="tabular-nums">
            Showing {visibleLines.length.toLocaleString()} of {allLines.length.toLocaleString()} lines
          </span>
          <button
            type="button"
            onClick={() => setVisibleLimit((prev) => prev + 600)}
            className="min-h-[36px] px-2.5 rounded font-medium text-[#0e7c66] dark:text-[#259d84] hover:bg-[var(--bg-elevated)] cursor-pointer"
          >
            Show next {Math.min(600, remainingCount).toLocaleString()} lines
          </button>
        </div>
      )}
    </div>
  );
}
