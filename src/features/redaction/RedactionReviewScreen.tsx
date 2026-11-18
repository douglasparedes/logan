import { useMemo, useState } from 'react';
import { AlertTriangle, Eye, EyeOff, RotateCcw, Pencil, Check, X, ArrowLeft, ArrowRight } from 'lucide-react';
import type { RedactionResult, SecretFinding } from '../../core/domain/types';
import { Button } from '../../components/ui/Button';

interface RedactionReviewScreenProps {
  redactionResult: RedactionResult;
  onUpdateFinding: (findingId: string, patch: Partial<SecretFinding>) => void;
  onBackToLog: () => void;
  onContinueToDiagnosis: () => void;
}

interface LineSegment {
  text: string;
  isRedactedToken: boolean;
}

function splitHighlightedTokens(line: string, activeTokens: Set<string>): LineSegment[] {
  if (activeTokens.size === 0) return [{ text: line, isRedactedToken: false }];
  const escaped = Array.from(activeTokens)
    .filter(Boolean)
    .map((t) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  if (escaped.length === 0) return [{ text: line, isRedactedToken: false }];

  const regex = new RegExp(`(${escaped.join('|')})`, 'g');
  const parts = line.split(regex);
  return parts
    .filter((p) => p.length > 0)
    .map((part) => ({
      text: part,
      isRedactedToken: activeTokens.has(part),
    }));
}

export function RedactionReviewScreen({
  redactionResult,
  onUpdateFinding,
  onBackToLog,
  onContinueToDiagnosis,
}: RedactionReviewScreenProps) {
  const [revealedIds, setRevealedIds] = useState<Set<string>>(new Set());
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draftPlaceholder, setDraftPlaceholder] = useState('');

  const { findings, sanitizedLog, activeRedactionCount } = redactionResult;

  const activeTokens = useMemo(() => {
    const set = new Set<string>();
    for (const f of findings) {
      if (f.isRedacted) {
        set.add((f.customPlaceholder || f.placeholder).trim());
      }
    }
    return set;
  }, [findings]);

  const sanitizedLines = useMemo(() => sanitizedLog.split('\n'), [sanitizedLog]);

  const toggleReveal = (id: string) => {
    setRevealedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const startEdit = (finding: SecretFinding) => {
    setEditingId(finding.id);
    setDraftPlaceholder(finding.customPlaceholder || finding.placeholder);
  };

  const saveEdit = (findingId: string) => {
    const trimmed = draftPlaceholder.trim();
    if (trimmed) {
      onUpdateFinding(findingId, { customPlaceholder: trimmed, isRedacted: true });
    }
    setEditingId(null);
  };

  return (
    <div className="space-y-7 sm:space-y-8">
      <div className="space-y-1">
        <h1 className="font-display text-xl sm:text-2xl font-semibold tracking-[-0.02em]">
          Review sensitive data
        </h1>
        <p className="text-sm text-[var(--text-secondary)]">
          {findings.length > 0
            ? `${findings.length} potential exposure${findings.length === 1 ? '' : 's'} detected (${activeRedactionCount} redacted).`
            : 'No potential secret patterns detected by local regex rules.'}
        </p>
      </div>

      <div className="py-3.5 border-y border-[var(--border-subtle)] flex items-start gap-2.5">
        <AlertTriangle className="w-4 h-4 mt-0.5 text-amber-600 dark:text-amber-400 shrink-0" aria-hidden="true" />
        <div className="space-y-0.5 text-xs">
          <div className="font-medium text-[var(--text-primary)]">
            Logan detected potentially sensitive content and replaced it with local placeholders.
          </div>
          <p className="text-[var(--text-secondary)] leading-relaxed">
            Original values stay on your device and are never included in cloud inference payloads. Automated detection is best-effort—inspect the sanitized preview below before continuing.
          </p>
        </div>
      </div>

      {findings.length > 0 && (
        <section aria-labelledby="findings-list-heading" className="space-y-2.5">
          <h2 id="findings-list-heading" className="text-sm font-medium text-[var(--text-primary)]">
            Detected findings
          </h2>
          <div className="border-y border-[var(--border-subtle)] divide-y divide-[var(--border-subtle)]">
            {findings.map((finding) => {
              const isRevealed = revealedIds.has(finding.id);
              const isEditing = editingId === finding.id;
              const activeReplacement = finding.customPlaceholder || finding.placeholder;

              return (
                <div key={finding.id} className="py-3.5 space-y-2.5">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs">
                      <span className="font-medium text-amber-700 dark:text-amber-400">
                        {finding.category}
                      </span>
                      <span aria-hidden="true" className="text-[var(--text-muted)]">·</span>
                      <span className="text-[var(--text-secondary)] tabular-nums">
                        Line {finding.lineNumber}
                      </span>
                      <span aria-hidden="true" className="text-[var(--text-muted)]">·</span>
                      <span className="text-[var(--text-muted)]">
                        {finding.isRedacted ? 'Redacted' : 'Restored'}
                      </span>
                    </div>

                    {/* Desktop inline actions */}
                    <div className="hidden sm:flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => toggleReveal(finding.id)}
                        aria-label={`${isRevealed ? 'Hide original' : 'Inspect local'} ${finding.category} on line ${finding.lineNumber}`}
                        className="min-h-[32px] inline-flex items-center gap-1 px-2 py-1 rounded text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-elevated)]/70 cursor-pointer transition-colors"
                      >
                        {isRevealed ? (
                          <>
                            <EyeOff className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>Hide</span>
                          </>
                        ) : (
                          <>
                            <Eye className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>Inspect</span>
                          </>
                        )}
                      </button>

                      <button
                        type="button"
                        onClick={() => startEdit(finding)}
                        aria-label={`Edit placeholder for ${finding.category} on line ${finding.lineNumber}`}
                        className="min-h-[32px] inline-flex items-center gap-1 px-2 py-1 rounded text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-elevated)]/70 cursor-pointer transition-colors"
                      >
                        <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Edit</span>
                      </button>

                      <button
                        type="button"
                        onClick={() =>
                          onUpdateFinding(finding.id, { isRedacted: !finding.isRedacted })
                        }
                        aria-label={`${finding.isRedacted ? 'Restore' : 'Redact'} ${finding.category} on line ${finding.lineNumber}`}
                        className="min-h-[32px] inline-flex items-center gap-1 px-2 py-1 rounded text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-elevated)]/70 cursor-pointer transition-colors"
                      >
                        <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>{finding.isRedacted ? 'Restore' : 'Redact'}</span>
                      </button>
                    </div>
                  </div>

                  {isEditing ? (
                    <div className="flex items-center gap-2 pt-0.5">
                      <label htmlFor={`edit-placeholder-${finding.id}`} className="sr-only">
                        Custom placeholder
                      </label>
                      <input
                        id={`edit-placeholder-${finding.id}`}
                        type="text"
                        enterKeyHint="done"
                        value={draftPlaceholder}
                        onChange={(e) => setDraftPlaceholder(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') saveEdit(finding.id);
                          if (e.key === 'Escape') setEditingId(null);
                        }}
                        className="flex-1 min-h-[44px] sm:min-h-[34px] px-2.5 py-1 rounded-md bg-[var(--bg-surface)] border border-[var(--border-subtle)] font-mono text-base sm:text-xs text-[var(--text-primary)] focus:outline-none focus:border-[#0e7c66] dark:focus:border-[#259d84]"
                      />
                      <button
                        type="button"
                        onClick={() => saveEdit(finding.id)}
                        aria-label="Save placeholder"
                        className="min-h-[44px] min-w-[44px] sm:min-h-[34px] sm:min-w-[34px] inline-flex items-center justify-center rounded-md bg-[#0e7c66] text-white dark:bg-[#259d84] dark:text-[#0b0e0f] cursor-pointer"
                      >
                        <Check className="w-4 h-4 sm:w-3.5 sm:h-3.5" aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setEditingId(null)}
                        aria-label="Cancel edit"
                        className="min-h-[44px] min-w-[44px] sm:min-h-[34px] sm:min-w-[34px] inline-flex items-center justify-center rounded-md border border-[var(--border-subtle)] text-[var(--text-secondary)] cursor-pointer"
                      >
                        <X className="w-4 h-4 sm:w-3.5 sm:h-3.5" aria-hidden="true" />
                      </button>
                    </div>
                  ) : (
                    <div className="font-mono text-xs space-y-1">
                      <div className="text-[var(--text-muted)] break-all">
                        Replacement:{' '}
                        <span
                          className={
                            finding.isRedacted
                              ? 'text-amber-700 dark:text-amber-300'
                              : 'line-through text-[var(--text-muted)]'
                          }
                        >
                          {activeReplacement}
                        </span>
                      </div>
                      {isRevealed && (
                        <div className="text-[var(--text-primary)] break-all">
                          Original (local): {finding.originalValue}
                        </div>
                      )}
                    </div>
                  )}

                  {/* Mobile 3-up thumb-friendly action row */}
                  {!isEditing && (
                    <div className="grid grid-cols-3 gap-1.5 sm:hidden pt-0.5">
                      <button
                        type="button"
                        onClick={() => toggleReveal(finding.id)}
                        aria-label={`${isRevealed ? 'Hide original' : 'Inspect local'} ${finding.category} on line ${finding.lineNumber}`}
                        className="min-h-[42px] inline-flex items-center justify-center gap-1.5 px-2 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-xs font-medium text-[var(--text-secondary)] active:bg-[var(--bg-elevated)] cursor-pointer"
                      >
                        {isRevealed ? (
                          <>
                            <EyeOff className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                            <span>Hide</span>
                          </>
                        ) : (
                          <>
                            <Eye className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                            <span>Inspect</span>
                          </>
                        )}
                      </button>

                      <button
                        type="button"
                        onClick={() => startEdit(finding)}
                        aria-label={`Edit placeholder for ${finding.category} on line ${finding.lineNumber}`}
                        className="min-h-[42px] inline-flex items-center justify-center gap-1.5 px-2 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-xs font-medium text-[var(--text-secondary)] active:bg-[var(--bg-elevated)] cursor-pointer"
                      >
                        <Pencil className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                        <span>Edit</span>
                      </button>

                      <button
                        type="button"
                        onClick={() =>
                          onUpdateFinding(finding.id, { isRedacted: !finding.isRedacted })
                        }
                        aria-label={`${finding.isRedacted ? 'Restore' : 'Redact'} ${finding.category} on line ${finding.lineNumber}`}
                        className="min-h-[42px] inline-flex items-center justify-center gap-1.5 px-2 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-xs font-medium text-[var(--text-secondary)] active:bg-[var(--bg-elevated)] cursor-pointer"
                      >
                        <RotateCcw className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                        <span>{finding.isRedacted ? 'Restore' : 'Redact'}</span>
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </section>
      )}

      <section aria-labelledby="sanitized-preview-heading" className="space-y-2.5">
        <div className="flex items-center justify-between">
          <h2 id="sanitized-preview-heading" className="text-sm font-medium text-[var(--text-primary)]">
            Sanitized log preview
          </h2>
          <span className="text-xs text-[var(--text-muted)] tabular-nums">
            {sanitizedLines.length} lines
          </span>
        </div>

        <div className="rounded-lg bg-[var(--bg-surface)] border border-[var(--border-subtle)] overflow-x-auto log-scroll max-h-[320px] sm:max-h-[360px]">
          <table className="w-full border-collapse font-mono text-xs leading-relaxed">
            <tbody>
              {sanitizedLines.map((line, index) => {
                const segments = splitHighlightedTokens(line, activeTokens);
                return (
                  <tr key={index} className="hover:bg-[var(--bg-elevated)]/40">
                    <td className="sticky left-0 z-10 bg-[var(--bg-surface)] select-none text-right pr-3 pl-3 py-0.5 text-[var(--text-muted)] w-10 align-top border-r border-[var(--border-subtle)] tabular-nums">
                      {index + 1}
                    </td>
                    <td className="px-3 py-0.5 whitespace-pre text-[var(--text-primary)]">
                      {segments.length === 0 ? ' ' : segments.map((seg, segIdx) =>
                        seg.isRedactedToken ? (
                          <mark
                            key={segIdx}
                            className="bg-amber-500/18 text-amber-800 dark:bg-amber-400/18 dark:text-amber-300 px-1 rounded-[3px]"
                          >
                            {seg.text}
                          </mark>
                        ) : (
                          <span key={segIdx}>{seg.text}</span>
                        )
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      {/* Desktop action footer */}
      <div className="hidden md:flex items-center justify-between gap-2.5 pt-2">
        <Button variant="secondary" size="md" onClick={onBackToLog}>
          <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
          <span>Back to log</span>
        </Button>
        <Button size="md" onClick={onContinueToDiagnosis}>
          <span>Continue to diagnosis</span>
          <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
        </Button>
      </div>

      {/* Mobile thumb-reachable bottom action bar (MobileNav is hidden on this step) */}
      <div className="md:hidden fixed bottom-0 left-0 right-0 z-40 bg-[var(--bg-canvas)]/95 backdrop-blur-sm border-t border-[var(--border-subtle)] px-4 pt-2.5 pb-[calc(0.625rem+env(safe-area-inset-bottom,0px))] flex items-center gap-2">
        <Button variant="secondary" size="md" onClick={onBackToLog}>
          <ArrowLeft className="w-4 h-4" aria-hidden="true" />
          <span>Back</span>
        </Button>
        <Button size="md" onClick={onContinueToDiagnosis} className="flex-1">
          <span>Continue to diagnosis</span>
          <ArrowRight className="w-4 h-4" aria-hidden="true" />
        </Button>
      </div>
    </div>
  );
}
