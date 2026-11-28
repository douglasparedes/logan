import { useMemo, useState } from 'react';
import {
  ShieldCheck,
  AlertTriangle,
  Eye,
  EyeOff,
  RotateCcw,
  Pencil,
  Check,
  X,
  ArrowLeft,
  ArrowRight,
  Plus,
  CheckCircle2,
} from 'lucide-react';
import type { RedactionResult, SecretFinding } from '../../core/domain/types';
import { Alert } from '../../components/feedback/Alert';
import { Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { Input } from '../../components/ui/Input';
import { LogViewer } from '../../components/ui/LogViewer';
import { Tabs } from '../../components/ui/Tabs';

interface RedactionReviewScreenProps {
  redactionResult: RedactionResult;
  onUpdateFinding: (findingId: string, patch: Partial<SecretFinding>) => void;
  onAddManualRedaction: (targetValue: string) => number;
  onBackToLog: () => void;
  onContinueToDiagnosis: () => void;
}

type MobileReviewTab = 'preview' | 'findings';

export function RedactionReviewScreen({
  redactionResult,
  onUpdateFinding,
  onAddManualRedaction,
  onBackToLog,
  onContinueToDiagnosis,
}: RedactionReviewScreenProps) {
  const { findings, sanitizedLog, activeRedactionCount, restoredCount } = redactionResult;
  const falsePositiveCount = redactionResult.falsePositiveCount ?? 0;

  const [mobileTab, setMobileTab] = useState<MobileReviewTab>(
    findings.length > 0 ? 'findings' : 'preview'
  );
  const [revealedIds, setRevealedIds] = useState<Set<string>>(new Set());
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draftPlaceholder, setDraftPlaceholder] = useState('');
  const [manualText, setManualText] = useState('');
  const [manualFeedback, setManualFeedback] = useState<string | null>(null);

  const activeTokens = useMemo(() => {
    const set = new Set<string>();
    for (const f of findings) {
      if (f.isRedacted && !f.isFalsePositive) {
        const base = (f.customPlaceholder || f.placeholder).trim();
        if (base) {
          set.add(base);
          if (base.endsWith(']')) {
            set.add(`${base.slice(0, -1)}_CONT]`);
          }
        }
      }
    }
    return set;
  }, [findings]);

  const sanitizedLineCount = useMemo(
    () => sanitizedLog.replace(/\r\n/g, '\n').split('\n').length,
    [sanitizedLog]
  );

  const nonFalsePositiveFindings = useMemo(
    () => findings.filter((f) => !f.isFalsePositive),
    [findings]
  );
  const allActiveRedacted =
    nonFalsePositiveFindings.length > 0 &&
    nonFalsePositiveFindings.every((f) => f.isRedacted);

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
      onUpdateFinding(findingId, {
        customPlaceholder: trimmed,
        isRedacted: true,
        isFalsePositive: false,
      });
    }
    setEditingId(null);
  };

  const handleToggleAll = () => {
    const shouldRedact = !allActiveRedacted;
    for (const f of findings) {
      if (!f.isFalsePositive && f.isRedacted !== shouldRedact) {
        onUpdateFinding(f.id, { isRedacted: shouldRedact });
      }
    }
  };

  const handleManualSubmit = () => {
    const trimmed = manualText.trim();
    if (!trimmed) return;
    const addedCount = onAddManualRedaction(trimmed);
    if (addedCount > 0) {
      setManualText('');
      setManualFeedback(
        `Masked ${addedCount} occurrence${addedCount === 1 ? '' : 's'} with local placeholder.`
      );
    } else {
      setManualFeedback('Value not found or already covered by an active redaction.');
    }
  };

  const findingsListContent = (
    <div className="space-y-3">
      {/* Manual Redaction Input for undetected values */}
      <div className="surface-card p-3.5 space-y-2">
        <label
          htmlFor="manual-redaction-input"
          className="block text-xs font-semibold text-[var(--text-primary)]"
        >
          Mask additional sensitive text manually
        </label>
        <div className="flex flex-col sm:flex-row gap-2">
          <Input
            id="manual-redaction-input"
            mono
            value={manualText}
            onChange={(e) => {
              setManualText(e.target.value);
              if (manualFeedback) setManualFeedback(null);
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter') handleManualSubmit();
            }}
            placeholder="Exact token, hostname, or customer ID to mask..."
            className="flex-1"
          />
          <Button
            variant="secondary"
            size="sm"
            disabled={!manualText.trim()}
            onClick={handleManualSubmit}
          >
            <Plus className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Mask text</span>
          </Button>
        </div>
        {manualFeedback && (
          <p role="status" className="text-xs text-[var(--text-secondary)]">
            {manualFeedback}
          </p>
        )}
      </div>

      {findings.length > 1 && (
        <div className="flex items-center justify-between px-0.5">
          <span className="text-xs font-medium text-[var(--text-secondary)]">
            Potential exposures ({findings.length})
          </span>
          <button
            type="button"
            onClick={handleToggleAll}
            className="min-h-[34px] px-2.5 rounded text-xs font-medium text-[#0e7c66] dark:text-[#259d84] hover:bg-[var(--bg-elevated)] cursor-pointer transition-colors"
          >
            {allActiveRedacted ? 'Restore all locally' : 'Redact all'}
          </button>
        </div>
      )}

      {findings.length === 0 ? (
        <div className="surface-card p-4 text-xs sm:text-sm text-[var(--text-secondary)] leading-relaxed">
          Zero built-in patterns matched. Verify the sanitized log preview and use the manual mask box above if any proprietary identifier remains visible.
        </div>
      ) : (
        <div className="space-y-2.5">
          {findings.map((finding) => {
            const isRevealed = revealedIds.has(finding.id);
            const isEditing = editingId === finding.id;
            const isFp = Boolean(finding.isFalsePositive);
            const activeReplacement = finding.customPlaceholder || finding.placeholder;

            return (
              <div key={finding.id} className="surface-card p-3.5 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <span className="font-semibold text-[var(--text-primary)]">
                      {finding.isManual ? 'Manual Redaction' : finding.category}
                    </span>
                    <span className="font-mono text-[var(--text-muted)] tabular-nums">
                      L{finding.lineNumber}
                    </span>
                  </div>

                  {isFp ? (
                    <Badge tone="neutral">False positive</Badge>
                  ) : finding.isRedacted ? (
                    <Badge tone="accent">Redacted</Badge>
                  ) : (
                    <Badge tone="warning">Local restore only</Badge>
                  )}
                </div>

                {isEditing ? (
                  <div className="flex items-center gap-2">
                    <label htmlFor={`edit-placeholder-${finding.id}`} className="sr-only">
                      Custom placeholder
                    </label>
                    <Input
                      id={`edit-placeholder-${finding.id}`}
                      mono
                      enterKeyHint="done"
                      value={draftPlaceholder}
                      onChange={(e) => setDraftPlaceholder(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') saveEdit(finding.id);
                        if (e.key === 'Escape') setEditingId(null);
                      }}
                      className="flex-1"
                    />
                    <button
                      type="button"
                      onClick={() => saveEdit(finding.id)}
                      aria-label="Save placeholder"
                      className="min-h-[40px] min-w-[40px] inline-flex items-center justify-center rounded-md bg-[#0e7c66] text-white dark:bg-[#259d84] dark:text-[#0b0e0f] cursor-pointer"
                    >
                      <Check className="w-4 h-4" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setEditingId(null)}
                      aria-label="Cancel edit"
                      className="min-h-[40px] min-w-[40px] inline-flex items-center justify-center rounded-md border border-[var(--border-subtle)] text-[var(--text-secondary)] cursor-pointer"
                    >
                      <X className="w-4 h-4" aria-hidden="true" />
                    </button>
                  </div>
                ) : (
                  <div className="rounded bg-[var(--bg-canvas)] px-3 py-2 font-mono text-xs space-y-1.5 border border-[var(--border-subtle)]">
                    <div className="text-[var(--text-secondary)] break-all">
                      <span className="text-[var(--text-muted)]">Sanitized: </span>
                      <span
                        className={
                          finding.isRedacted && !isFp
                            ? 'text-amber-700 dark:text-amber-300 font-medium'
                            : 'line-through text-[var(--text-muted)]'
                        }
                      >
                        {activeReplacement}
                      </span>
                    </div>
                    {isRevealed && (
                      <div className="text-[var(--text-primary)] break-all pt-1 border-t border-[var(--border-subtle)]">
                        <span className="text-[var(--text-muted)]">Original: </span>
                        {finding.originalValue}
                      </div>
                    )}
                  </div>
                )}

                {!isEditing && (
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => toggleReveal(finding.id)}
                      className="min-h-[38px] inline-flex items-center justify-center gap-1 px-2.5 rounded border border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer transition-colors"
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
                      className="min-h-[38px] inline-flex items-center justify-center gap-1 px-2.5 rounded border border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer transition-colors"
                    >
                      <Pencil className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                      <span>Edit</span>
                    </button>

                    {!isFp && (
                      <button
                        type="button"
                        onClick={() =>
                          onUpdateFinding(finding.id, { isRedacted: !finding.isRedacted })
                        }
                        className="min-h-[38px] inline-flex items-center justify-center gap-1 px-2.5 rounded border border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer transition-colors"
                      >
                        <RotateCcw className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                        <span>{finding.isRedacted ? 'Restore locally' : 'Redact'}</span>
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() =>
                        onUpdateFinding(finding.id, {
                          isFalsePositive: !isFp,
                          isRedacted: isFp ? true : false,
                        })
                      }
                      className={`min-h-[38px] inline-flex items-center justify-center gap-1 px-2.5 rounded border text-xs font-medium cursor-pointer transition-colors ${
                        isFp
                          ? 'border-[#0e7c66]/35 text-[#0e7c66] dark:text-[#259d84] bg-[#0e7c66]/[0.06]'
                          : 'border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                      }`}
                    >
                      <CheckCircle2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                      <span>{isFp ? 'Unmark false positive' : 'Not a secret'}</span>
                    </button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );

  const previewContent = (
    <section aria-labelledby="sanitized-preview-heading" className="space-y-2.5">
      <div className="flex items-center justify-between">
        <h2
          id="sanitized-preview-heading"
          className="text-xs sm:text-sm font-semibold text-[var(--text-primary)]"
        >
          Sanitized log preview
        </h2>
        <span className="text-xs text-[var(--text-muted)] tabular-nums">
          {sanitizedLineCount.toLocaleString()} lines
        </span>
      </div>

      <LogViewer
        content={sanitizedLog}
        highlightTokens={activeTokens}
        maxHeightClass="max-h-[460px]"
      />
    </section>
  );

  return (
    <div className="space-y-5">
      <div className="space-y-1">
        <h1 className="font-display text-xl sm:text-2xl font-semibold">Review sensitive data</h1>
        <p className="text-sm text-[var(--text-secondary)] leading-relaxed">
          {findings.length > 0
            ? `${findings.length} potential exposure${findings.length === 1 ? '' : 's'} detected (${activeRedactionCount} masked${
                restoredCount > 0 ? `, ${restoredCount} restored locally` : ''
              }${falsePositiveCount > 0 ? `, ${falsePositiveCount} marked false positive` : ''}).`
            : '0 potential exposures detected by built-in rules.'}
        </p>
      </div>

      <Alert tone={findings.length > 0 ? 'warning' : 'info'}>
        <div className="space-y-1">
          <p className="text-[var(--text-primary)] font-medium">
            Logan detected potentially sensitive content and replaced it with local placeholders.
          </p>
          <p>
            Original values never leave your device in cloud requests: locally restored items are automatically re-masked for Hybrid/Cloud inference unless you explicitly mark an item <strong>Not a secret</strong>.
          </p>
        </div>
      </Alert>

      {/* Mobile View Switcher (< lg) */}
      <div className="lg:hidden space-y-4">
        <Tabs<MobileReviewTab>
          ariaLabel="Redaction review sections"
          idPrefix="redaction-review"
          value={mobileTab}
          onChange={setMobileTab}
          options={[
            { value: 'findings', label: 'Findings & manual mask', count: findings.length },
            { value: 'preview', label: 'Sanitized log', count: sanitizedLineCount },
          ]}
        />

        {mobileTab === 'findings' ? findingsListContent : previewContent}
      </div>

      {/* Desktop Side-by-Side Comparison (>= lg) */}
      <div className="hidden lg:grid lg:grid-cols-12 lg:gap-6 items-start">
        <div className="lg:col-span-5">{findingsListContent}</div>
        <div className="lg:col-span-7 sticky top-6">{previewContent}</div>
      </div>

      {/* Desktop action footer */}
      <div className="hidden md:flex items-center justify-between gap-2.5 pt-2 border-t border-[var(--border-subtle)]">
        <Button variant="secondary" size="md" onClick={onBackToLog}>
          <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
          <span>Back to log</span>
        </Button>
        <Button size="md" onClick={onContinueToDiagnosis}>
          <span>Continue to diagnosis</span>
          <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
        </Button>
      </div>

      {/* Mobile sticky bottom action bar */}
      <div className="md:hidden fixed bottom-0 left-0 right-0 z-40 bg-[var(--bg-surface)] border-t border-[var(--border-subtle)] px-4 pt-2.5 pb-[calc(0.625rem+env(safe-area-inset-bottom,0px))] flex items-center gap-2">
        <Button variant="secondary" size="md" onClick={onBackToLog}>
          <ArrowLeft className="w-4 h-4" aria-hidden="true" />
          <span>Back to log</span>
        </Button>
        <Button size="md" onClick={onContinueToDiagnosis} className="flex-1">
          <span>Continue to diagnosis</span>
          <ArrowRight className="w-4 h-4" aria-hidden="true" />
        </Button>
      </div>
    </div>
  );
}
