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
import { SectionHeader } from '../../components/ui/SectionHeader';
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
  const [selectedPreviewToken, setSelectedPreviewToken] = useState<string | null>(null);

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

  const restoredTokens = useMemo(() => {
    const set = new Set<string>();
    for (const f of findings) {
      if (!f.isRedacted && !f.isFalsePositive && f.originalValue.trim()) {
        set.add(f.originalValue);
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
    <div className="space-y-3.5">
      {/* Manual Redaction Input for undetected values */}
      <div className="surface-card p-3.5 space-y-2.5">
        <label
          htmlFor="manual-redaction-input"
          className="logan-section-label block"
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
            size="md"
            disabled={!manualText.trim()}
            onClick={handleManualSubmit}
            className="sm:w-auto"
          >
            <Plus className="w-4 h-4" aria-hidden="true" />
            <span>Mask text</span>
          </Button>
        </div>
        {manualFeedback && (
          <p role="status" className="text-xs text-[var(--text-secondary)]">
            {manualFeedback}
          </p>
        )}
      </div>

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
            const isRestoredLocally = !isFp && !finding.isRedacted;
            const activeReplacement = finding.customPlaceholder || finding.placeholder;

            return (
              <div
                key={finding.id}
                className={`surface-card p-3.5 space-y-2.5 transition-colors ${
                  isRestoredLocally
                    ? '!border-[color-mix(in_srgb,var(--status-warn)_50%,transparent)]'
                    : ''
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2 text-xs min-w-0">
                    {isFp ? (
                      <Badge tone="outline">False positive</Badge>
                    ) : finding.isRedacted ? (
                      <Badge tone="accent">
                        <Check className="w-3 h-3" aria-hidden="true" />
                        <span>Redacted</span>
                      </Badge>
                    ) : (
                      <Badge tone="warning">
                        <AlertTriangle className="w-3 h-3" aria-hidden="true" />
                        <span>Restored locally</span>
                      </Badge>
                    )}
                    <span className="font-semibold text-[var(--text-primary)]">
                      {finding.isManual ? 'Manual redaction' : finding.category}
                    </span>
                  </div>

                  <span className="font-mono text-[11.5px] text-[var(--text-muted)] tabular-nums shrink-0">
                    L{finding.lineNumber}
                  </span>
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
                      className="logan-btn-primary logan-focus-ring min-h-[44px] min-w-[44px] md:min-h-[40px] md:min-w-[40px] inline-flex items-center justify-center rounded-[9px] cursor-pointer shrink-0"
                    >
                      <Check className="w-4 h-4" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setEditingId(null)}
                      aria-label="Cancel edit"
                      className="logan-btn-secondary logan-focus-ring min-h-[44px] min-w-[44px] md:min-h-[40px] md:min-w-[40px] inline-flex items-center justify-center rounded-[9px] cursor-pointer shrink-0"
                    >
                      <X className="w-4 h-4" aria-hidden="true" />
                    </button>
                  </div>
                ) : (
                  <div className="surface-well px-3 py-2 font-mono text-xs space-y-1.5">
                    <div className="text-[var(--text-secondary)] break-all">
                      <span className="text-[var(--text-muted)]">Sanitized: </span>
                      {finding.isRedacted && !isFp ? (
                        <span className="logan-log-rd">{activeReplacement}</span>
                      ) : (
                        <span className="line-through text-[var(--text-muted)]">
                          {activeReplacement}
                        </span>
                      )}
                    </div>
                    {isRestoredLocally && (
                      <div className="text-[var(--text-secondary)] break-all pt-1 border-t border-[var(--border-subtle)]">
                        <span className="text-[var(--text-muted)]">Local view: </span>
                        <span className="logan-log-rs">{finding.originalValue}</span>
                      </div>
                    )}
                    {isRevealed && !isRestoredLocally && (
                      <div className="text-[var(--text-primary)] break-all pt-1 border-t border-[var(--border-subtle)]">
                        <span className="text-[var(--text-muted)]">Original: </span>
                        {finding.originalValue}
                      </div>
                    )}
                  </div>
                )}

                {isRestoredLocally && !isEditing && (
                  <p className="text-xs text-[var(--text-muted)]">
                    Visible to you only. Cloud analysis automatically re-masks this value.
                  </p>
                )}

                {!isEditing && (
                  <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                    <button
                      type="button"
                      onClick={() => toggleReveal(finding.id)}
                      className="min-h-[40px] max-md:min-h-[44px] inline-flex items-center justify-center gap-1.5 px-2.5 rounded-[8px] border border-[var(--border-strong)] bg-[var(--bg-elevated)] text-xs font-medium text-[var(--text-primary)] hover:bg-[color-mix(in_srgb,var(--bg-elevated)_72%,var(--border-strong))] active:bg-[var(--bg-elevated)] logan-focus-ring cursor-pointer transition-colors"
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
                      className="min-h-[40px] max-md:min-h-[44px] inline-flex items-center justify-center gap-1.5 px-2.5 rounded-[8px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-elevated)] active:bg-[var(--bg-elevated)] logan-focus-ring cursor-pointer transition-colors"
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
                        className="min-h-[40px] max-md:min-h-[44px] inline-flex items-center justify-center gap-1.5 px-2.5 rounded-[8px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-elevated)] active:bg-[var(--bg-elevated)] logan-focus-ring cursor-pointer transition-colors"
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
                      className={`min-h-[40px] max-md:min-h-[44px] inline-flex items-center justify-center gap-1.5 px-2.5 rounded-[8px] border text-xs font-medium logan-focus-ring cursor-pointer transition-colors ${
                        isFp
                          ? 'border-[color-mix(in_srgb,var(--accent-primary)_35%,transparent)] text-[var(--accent-primary)] bg-[var(--accent-soft)]'
                          : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-elevated)] active:bg-[var(--bg-elevated)]'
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

  const handleMaskSelectedPreviewToken = () => {
    if (!selectedPreviewToken) return;
    const count = onAddManualRedaction(selectedPreviewToken);
    if (count > 0) {
      setManualFeedback(
        `Masked ${count} occurrence${count === 1 ? '' : 's'} of selected text.`
      );
    } else {
      setManualFeedback('Selected text is already masked or part of a placeholder.');
    }
    setSelectedPreviewToken(null);
  };

  const previewContent = (
    <section aria-labelledby="sanitized-preview-heading" className="space-y-2.5">
      <SectionHeader
        id="sanitized-preview-heading"
        title="Sanitized log preview"
        right={
          <span className="font-mono text-[11.5px] text-[var(--text-muted)] tabular-nums">
            {sanitizedLineCount.toLocaleString()} lines
          </span>
        }
      />

      {selectedPreviewToken && (
        <div className="surface-card px-3 py-2 flex flex-wrap items-center justify-between gap-2 border-[color-mix(in_srgb,var(--accent-primary)_40%,transparent)] bg-[var(--accent-soft)]">
          <div className="text-xs text-[var(--text-primary)] min-w-0 truncate">
            Selected: <code className="font-mono">{selectedPreviewToken}</code>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <Button size="sm" onClick={handleMaskSelectedPreviewToken}>
              <Plus className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Mask selected text</span>
            </Button>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => setSelectedPreviewToken(null)}
            >
              Dismiss
            </Button>
          </div>
        </div>
      )}

      <LogViewer
        content={sanitizedLog}
        highlightTokens={activeTokens}
        restoredTokens={restoredTokens}
        maxHeightClass="max-h-[480px]"
        onSelectText={(txt) => {
          if (!txt.startsWith('[REDACTED_')) {
            setSelectedPreviewToken(txt);
          }
        }}
      />

      <p className="text-xs text-[var(--text-muted)] leading-relaxed flex flex-wrap items-center gap-x-2 gap-y-1">
        <span>
          <span className="logan-log-rd font-mono text-[11px]">Masked</span> leaves this device as a placeholder.
        </span>
        <span aria-hidden="true">·</span>
        <span>
          <span className="logan-log-rs font-mono text-[11px]">Restored locally</span> stays visible to you only.
        </span>
        <span aria-hidden="true">·</span>
        <span>Highlight any word in the preview to mask it in one tap.</span>
      </p>
    </section>
  );

  return (
    <div className="space-y-5">
      <div className="space-y-1">
        <h1 className="font-display text-xl sm:text-2xl font-semibold text-[var(--text-primary)]">
          Review sensitive data
        </h1>
        <p className="text-sm text-[var(--text-secondary)] leading-relaxed">
          {findings.length > 0
            ? `${findings.length} potential exposure${findings.length === 1 ? '' : 's'} detected (${activeRedactionCount} masked${
                restoredCount > 0 ? `, ${restoredCount} restored locally` : ''
              }${falsePositiveCount > 0 ? `, ${falsePositiveCount} marked false positive` : ''}).`
            : '0 potential exposures detected by built-in rules.'}
        </p>
      </div>

      {/* Summary Status Bar + Bulk Redact/Restore Toggle */}
      <div className="surface-card p-3.5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-9 h-9 rounded-[9px] bg-[var(--accent-soft)] border border-[color-mix(in_srgb,var(--accent-primary)_28%,transparent)] flex items-center justify-center text-[var(--accent-primary)] shrink-0">
            <ShieldCheck className="w-[18px] h-[18px]" aria-hidden="true" />
          </div>
          <div className="min-w-0 space-y-0.5">
            <div className="text-sm font-semibold text-[var(--text-primary)]">
              {findings.length > 0
                ? `${activeRedactionCount} of ${findings.length} will be masked`
                : 'No built-in exposures detected'}
            </div>
            <div className="text-xs text-[var(--text-muted)]">
              {restoredCount} restored locally · {falsePositiveCount} false positive
              {falsePositiveCount === 1 ? '' : 's'}
            </div>
          </div>
        </div>

        {findings.length > 1 && (
          <Button variant="secondary" size="sm" onClick={handleToggleAll}>
            {allActiveRedacted ? 'Restore all locally' : 'Redact all'}
          </Button>
        )}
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

      {/* Mobile & Tablet View Switcher (< lg) */}
      <div className="lg:hidden space-y-4">
        <Tabs<MobileReviewTab>
          ariaLabel="Redaction review sections"
          idPrefix="redaction-review"
          value={mobileTab}
          onChange={setMobileTab}
          options={[
            { value: 'findings', label: 'Findings & mask', count: findings.length },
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

      {/* Desktop action footer (>= 1024px) */}
      <div className="hidden lg:flex items-center justify-between gap-2.5 pt-3 border-t border-[var(--border-subtle)]">
        <Button variant="secondary" size="md" onClick={onBackToLog}>
          <ArrowLeft className="w-4 h-4" aria-hidden="true" />
          <span>Back to log</span>
        </Button>
        <Button size="lg" onClick={onContinueToDiagnosis}>
          <span>Continue to diagnosis</span>
          <ArrowRight className="w-4 h-4" aria-hidden="true" />
        </Button>
      </div>

      {/* Mobile & Tablet sticky bottom action bar (< 1024px) */}
      <div className="lg:hidden fixed bottom-0 left-0 right-0 z-40 bg-[var(--bg-surface)] border-t border-[var(--border-subtle)] px-4 sm:px-6 pt-2.5 pb-[calc(0.625rem+max(env(safe-area-inset-bottom,0px),var(--safe-area-inset-bottom,0px)))]">
        <div className="max-w-2xl mx-auto flex items-center gap-2">
          <Button variant="secondary" size="md" onClick={onBackToLog}>
            <ArrowLeft className="w-4 h-4" aria-hidden="true" />
            <span>Back to log</span>
          </Button>
          <Button size="lg" onClick={onContinueToDiagnosis} className="flex-1">
            <span>Continue to diagnosis</span>
            <ArrowRight className="w-4 h-4" aria-hidden="true" />
          </Button>
        </div>
      </div>
    </div>
  );
}
