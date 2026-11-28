import { useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  ArrowLeft,
  Bookmark,
  BookmarkCheck,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Copy,
  Download,
  FileText,
  MoreHorizontal,
  Plus,
  Share2,
  Shield,
  ShieldCheck,
  Terminal,
  Trash2,
  XCircle,
} from 'lucide-react';
import { structuredDiagnosisToInvestigation } from '../../ai/schemas/investigationSchema';
import type {
  EvidenceCategory,
  EvidenceReference,
  InvestigationResult,
  VerificationCheck,
} from '../../core/domain/investigationTypes';
import {
  SeverityLevel,
  type AnalysisResult,
  type CustomRedactionPattern,
  type RedactionRecord,
  type SecretFinding,
} from '../../core/domain/types';
import {
  copyPreparedShareToClipboard,
  downloadPreparedShare,
  executePreparedShare,
  prepareAiFixPromptShare,
  prepareEvidenceShare,
  prepareInvestigationResultShare,
  type EvidenceExportFormat,
  type SharePreviewPayload,
} from '../../core/services/shareService';
import { sanitizeSourceName } from '../../processing';
import { Alert } from '../../components/feedback/Alert';
import { SharePreviewModal } from '../../components/share/SharePreviewModal';
import { Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { ConfirmDialog } from '../../components/ui/ConfirmDialog';
import { Drawer } from '../../components/ui/Drawer';
import { LogViewer } from '../../components/ui/LogViewer';
import {
  InferenceSourceBadge,
  SeverityBadge,
  formatInferenceSource,
  formatRelativeOrDate,
} from '../../components/ui/SeverityLabel';

interface DiagnosisReportScreenProps {
  result: AnalysisResult;
  sanitizedLog: string;
  sourceName?: string;
  userQuestion?: string;
  secretFindings?: SecretFinding[];
  customPatterns?: CustomRedactionPattern[];
  savedRedactions?: RedactionRecord[];
  createdAt?: string;
  isSaved: boolean;
  onBack?: () => void;
  onSave: () => void;
  onAnalyzeAnother: () => void;
  onCopyDiagnosis: () => void;
  onExportJson: () => void;
  onExportMarkdown: () => void;
  onDelete?: () => void;
  onNotify?: (tone: 'info' | 'success' | 'warning' | 'error', message: string) => void;
}

function mapInvSeverityToBadge(
  sev: InvestigationResult['severity'],
  fallback: SeverityLevel
): SeverityLevel {
  switch (sev) {
    case 'critical':
      return SeverityLevel.CRITICAL;
    case 'high':
      return SeverityLevel.HIGH;
    case 'medium':
      return SeverityLevel.MEDIUM;
    case 'low':
      return SeverityLevel.LOW;
    case 'info':
      return SeverityLevel.INFO;
    default:
      return fallback;
  }
}

function formatConfidenceText(conf?: 'low' | 'medium' | 'high'): string {
  if (!conf) return 'Not estimated';
  return conf.charAt(0).toUpperCase() + conf.slice(1);
}

function ConfidenceBars({ confidence }: { confidence?: 'low' | 'medium' | 'high' }) {
  if (!confidence) return null;
  const filled = confidence === 'high' ? 3 : confidence === 'medium' ? 2 : 1;
  const barColor =
    confidence === 'high'
      ? 'bg-[#0e7c66] dark:bg-[#259d84]'
      : confidence === 'medium'
        ? 'bg-amber-600 dark:bg-amber-400'
        : 'bg-[var(--text-secondary)]';

  return (
    <span
      className="inline-flex items-center gap-1.5 text-xs text-[var(--text-secondary)] whitespace-nowrap"
      title="Confidence is an AI estimate, not mathematical proof"
    >
      <span className="inline-flex items-end gap-[2px] h-2.5" aria-hidden="true">
        {[1, 2, 3].map((step) => (
          <span
            key={step}
            className={`w-[3px] rounded-[1px] ${
              step === 1 ? 'h-1.5' : step === 2 ? 'h-2' : 'h-2.5'
            } ${step <= filled ? barColor : 'bg-[var(--border-subtle)]'}`}
          />
        ))}
      </span>
      <span>{formatConfidenceText(confidence)} estimate</span>
    </span>
  );
}

function VerificationStatusPill({
  status,
}: {
  status: InvestigationResult['verification']['status'];
}) {
  if (status === 'passed') {
    return (
      <Badge tone="accent">
        <ShieldCheck className="w-3 h-3" aria-hidden="true" />
        <span>Evidence checks passed</span>
      </Badge>
    );
  }
  if (status === 'partial') {
    return (
      <Badge tone="warning">
        <AlertTriangle className="w-3 h-3" aria-hidden="true" />
        <span>Partially validated</span>
      </Badge>
    );
  }
  return (
    <Badge tone="danger">
      <XCircle className="w-3 h-3" aria-hidden="true" />
      <span>Verification failed</span>
    </Badge>
  );
}

function CheckStatusIcon({ status }: { status: VerificationCheck['status'] }) {
  switch (status) {
    case 'passed':
      return (
        <CheckCircle2
          className="w-4 h-4 text-[#0e7c66] dark:text-[#259d84] shrink-0 mt-0.5"
          aria-hidden="true"
        />
      );
    case 'warning':
      return (
        <AlertTriangle
          className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5"
          aria-hidden="true"
        />
      );
    case 'failed':
      return (
        <XCircle
          className="w-4 h-4 text-red-600 dark:text-red-400 shrink-0 mt-0.5"
          aria-hidden="true"
        />
      );
    default:
      return (
        <span
          className="w-2 h-2 rounded-full bg-[var(--border-strong)] shrink-0 mt-1.5 mx-1"
          aria-hidden="true"
        />
      );
  }
}

export function DiagnosisReportScreen({
  result,
  sanitizedLog,
  sourceName,
  userQuestion,
  secretFindings = [],
  customPatterns = [],
  savedRedactions = [],
  createdAt,
  isSaved,
  onBack,
  onSave,
  onAnalyzeAnother,
  onCopyDiagnosis,
  onExportJson,
  onExportMarkdown,
  onDelete,
  onNotify,
}: DiagnosisReportScreenProps) {
  const [actionsDrawerOpen, setActionsDrawerOpen] = useState(false);
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);
  const [traceExpanded, setTraceExpanded] = useState(false);
  const [verificationExpanded, setVerificationExpanded] = useState(false);

  // Evidence viewer controls: category filter, expand/collapse per card, highlight on citation jump, selection
  const [categoryFilter, setCategoryFilter] = useState<EvidenceCategory | 'all'>('all');
  const [collapsedEvidenceIds, setCollapsedEvidenceIds] = useState<Set<string>>(new Set());
  const [highlightedEvidenceId, setHighlightedEvidenceId] = useState<string | null>(null);
  const [selectedEvidenceIds, setSelectedEvidenceIds] = useState<Set<string>>(new Set());

  // Pre-share modal state
  const [shareModalMode, setShareModalMode] = useState<
    | null
    | { kind: 'result' }
    | { kind: 'fix_prompt' }
    | { kind: 'evidence'; targetIds?: string[] }
  >(null);
  const [evidenceFormat, setEvidenceFormat] = useState<EvidenceExportFormat>('txt');
  const [includeFixPromptExcerpts, setIncludeFixPromptExcerpts] = useState(true);

  const { diagnosis } = result;
  const analyzedTimestamp = createdAt || result.investigation?.createdAt || new Date().toISOString();

  const investigation: InvestigationResult = useMemo(() => {
    if (result.investigation) {
      return result.investigation;
    }
    return structuredDiagnosisToInvestigation({
      createdAt: analyzedTimestamp,
      diagnosis,
      sanitizedLog,
      sourceName: sourceName || result.sourceName,
      inferenceSource: result.inferenceSource,
      localEngine: result.localEngine,
      modeUsed: result.modeUsed,
      modelName: result.modelName,
      elapsedMs: result.elapsedMs,
      caveatNotice: result.caveatNotice,
      secretFindings,
      customPatterns,
    });
  }, [
    result,
    diagnosis,
    sanitizedLog,
    sourceName,
    analyzedTimestamp,
    secretFindings,
    customPatterns,
  ]);

  const evidenceById = useMemo(() => {
    const map = new Map<string, EvidenceReference>();
    for (const ev of investigation.evidence) {
      map.set(ev.id, ev);
    }
    return map;
  }, [investigation.evidence]);

  const availableCategories = useMemo(() => {
    const set = new Set<EvidenceCategory>();
    for (const ev of investigation.evidence) {
      set.add(ev.category);
    }
    return Array.from(set);
  }, [investigation.evidence]);

  const visibleEvidence = useMemo(() => {
    if (categoryFilter === 'all') return investigation.evidence;
    return investigation.evidence.filter((ev) => ev.category === categoryFilter);
  }, [investigation.evidence, categoryFilter]);

  const totalRedacted = diagnosis.securityFindings.reduce((acc, s) => acc + s.redactedCount, 0);
  const totalDetected = diagnosis.securityFindings.reduce((acc, s) => acc + s.count, 0);
  const priorRedactionCount = Math.max(totalRedacted, savedRedactions.length);

  const activeSharePreview: SharePreviewPayload | null = useMemo(() => {
    if (!shareModalMode) return null;
    if (shareModalMode.kind === 'result') {
      return prepareInvestigationResultShare({
        investigation,
        priorRedactionCount,
        secretFindings,
        customPatterns,
      });
    }
    if (shareModalMode.kind === 'fix_prompt') {
      return prepareAiFixPromptShare({
        investigation,
        includeEvidenceExcerpts: includeFixPromptExcerpts,
        userQuestion,
        priorRedactionCount,
        secretFindings,
        customPatterns,
      });
    }
    return prepareEvidenceShare({
      investigation,
      selectedEvidenceIds: shareModalMode.targetIds,
      format: evidenceFormat,
      priorRedactionCount,
      secretFindings,
      customPatterns,
    });
  }, [
    shareModalMode,
    investigation,
    includeFixPromptExcerpts,
    userQuestion,
    priorRedactionCount,
    secretFindings,
    customPatterns,
    evidenceFormat,
  ]);

  const jumpToEvidence = (evidenceId: string) => {
    if (!evidenceById.has(evidenceId)) return;
    setCategoryFilter('all');
    setCollapsedEvidenceIds((prev) => {
      if (!prev.has(evidenceId)) return prev;
      const next = new Set(prev);
      next.delete(evidenceId);
      return next;
    });
    setHighlightedEvidenceId(evidenceId);

    window.setTimeout(() => {
      const el = document.getElementById(`evidence-card-${evidenceId}`);
      el?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }, 40);

    window.setTimeout(() => {
      setHighlightedEvidenceId((curr) => (curr === evidenceId ? null : curr));
    }, 2800);
  };

  const toggleEvidenceCollapse = (id: string) => {
    setCollapsedEvidenceIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const toggleAllEvidenceCollapse = () => {
    const allCollapsed = visibleEvidence.every((e) => collapsedEvidenceIds.has(e.id));
    if (allCollapsed) {
      setCollapsedEvidenceIds(new Set());
    } else {
      setCollapsedEvidenceIds(new Set(investigation.evidence.map((e) => e.id)));
    }
  };

  const toggleEvidenceSelected = (id: string) => {
    setSelectedEvidenceIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleOpenShareEvidenceHeader = () => {
    const chosen = Array.from(selectedEvidenceIds).filter((id) => evidenceById.has(id));
    setShareModalMode({
      kind: 'evidence',
      targetIds: chosen.length > 0 ? chosen : undefined,
    });
  };

  const handleConfirmPreparedShare = async () => {
    if (!activeSharePreview) return;
    const outcome = await executePreparedShare(activeSharePreview);
    if (outcome.status === 'shared') {
      setShareModalMode(null);
      onNotify?.(
        'success',
        activeSharePreview.kind === 'result'
          ? 'Sanitized investigation result shared.'
          : activeSharePreview.kind === 'fix_prompt'
            ? 'AI code agent fix prompt shared.'
            : 'Sanitized supporting evidence shared.'
      );
    } else if (outcome.status === 'downloaded') {
      setShareModalMode(null);
      onNotify?.(
        'success',
        `Downloaded sanitized export (${activeSharePreview.filename}).`
      );
    } else if (outcome.status === 'copied') {
      setShareModalMode(null);
      onNotify?.('success', 'Sanitized export copied to clipboard.');
    } else if (outcome.status === 'cancelled') {
      // User dismissed share sheet — do NOT show a false success toast or error
      setShareModalMode(null);
    } else if (outcome.status === 'failed') {
      onNotify?.('error', outcome.message);
    }
  };

  const handleQuickCopyFixPrompt = async () => {
    const promptPreview = prepareAiFixPromptShare({
      investigation,
      includeEvidenceExcerpts: includeFixPromptExcerpts,
      userQuestion,
      priorRedactionCount,
      secretFindings,
      customPatterns,
    });
    const outcome = await copyPreparedShareToClipboard(promptPreview);
    if (outcome.status === 'copied') {
      onNotify?.('success', 'AI code agent fix prompt copied to clipboard.');
    } else {
      // Open preview modal so user can download/share if clipboard is unavailable
      setShareModalMode({ kind: 'fix_prompt' });
    }
  };

  const handleDownloadFromPreview = () => {
    if (!activeSharePreview) return;
    const outcome = downloadPreparedShare(activeSharePreview);
    if (outcome.status === 'downloaded') {
      setShareModalMode(null);
      onNotify?.('success', `Downloaded ${activeSharePreview.filename}.`);
    } else if (outcome.status === 'failed') {
      onNotify?.('error', outcome.message);
    }
  };

  const handleCopyFromPreview = async () => {
    if (!activeSharePreview) return;
    const outcome = await copyPreparedShareToClipboard(activeSharePreview);
    if (outcome.status === 'copied') {
      onNotify?.(
        'success',
        activeSharePreview.kind === 'fix_prompt'
          ? 'AI code agent fix prompt copied to clipboard.'
          : 'Sanitized export copied to clipboard.'
      );
    } else if (outcome.status === 'failed') {
      onNotify?.('error', outcome.message);
    }
  };

  const renderCitationChips = (ids: string[], tone: 'support' | 'contra' = 'support') => {
    if (ids.length === 0) return null;
    return (
      <div className="flex flex-wrap items-center gap-1.5">
        {ids.map((evId) => {
          const ev = evidenceById.get(evId);
          if (!ev || ev.verificationStatus === 'invalid') {
            return (
              <span
                key={evId}
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded font-mono text-[11px] bg-red-500/12 text-red-700 dark:text-red-300 border border-red-500/25"
                title="Citation rejected by deterministic verification"
              >
                <span>{evId} (unverified)</span>
              </span>
            );
          }

          const rangeLabel =
            ev.lineStart === ev.lineEnd ? `L${ev.lineStart}` : `L${ev.lineStart}–L${ev.lineEnd}`;
          return (
            <button
              key={evId}
              type="button"
              onClick={() => jumpToEvidence(evId)}
              className={`min-h-[30px] max-md:min-h-[36px] px-2 py-0.5 rounded font-mono text-[11px] transition-colors cursor-pointer inline-flex items-center gap-1 border ${
                tone === 'contra'
                  ? 'bg-amber-500/10 text-amber-800 dark:text-amber-300 border-amber-500/25 hover:bg-amber-500/20'
                  : 'bg-[var(--bg-elevated)] text-[var(--text-primary)] border-[var(--border-subtle)] hover:border-[#0e7c66] dark:hover:border-[#259d84]'
              }`}
            >
              <span className="text-[#0e7c66] dark:text-[#259d84] font-semibold">{ev.id}</span>
              <span className="text-[var(--text-muted)]">·</span>
              <span className="tabular-nums">{rangeLabel}</span>
            </button>
          );
        })}
      </div>
    );
  };

  const activeModelLabel =
    investigation.inference.modelId || result.modelName || 'logan-deterministic-rules-v1';
  const severityForBadge = mapInvSeverityToBadge(investigation.severity, diagnosis.severity);

  return (
    <article className="space-y-8" aria-label="Investigation result">
      {result.isSampleData && (
        <Alert tone="warning" title="Sample diagnostic report">
          This report displays sample preview data rather than live model inference.
        </Alert>
      )}

      {/* 1. Header */}
      <header className="space-y-4 pb-6 border-b border-[var(--border-subtle)]">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs text-[var(--text-muted)]">
            {onBack && (
              <button
                type="button"
                onClick={onBack}
                className="hidden md:inline-flex items-center gap-1 pr-2 border-r border-[var(--border-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer transition-colors"
              >
                <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Back</span>
              </button>
            )}
            <span className="font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
              Investigation result
            </span>
            <span aria-hidden="true">·</span>
            <time dateTime={analyzedTimestamp} className="tabular-nums">
              {formatRelativeOrDate(analyzedTimestamp)}
            </time>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button
              size="sm"
              variant="secondary"
              onClick={() => setShareModalMode({ kind: 'fix_prompt' })}
            >
              <Terminal className="w-3.5 h-3.5" aria-hidden="true" />
              <span>AI fix prompt</span>
            </Button>

            <Button
              size="sm"
              variant="primary"
              onClick={() => setShareModalMode({ kind: 'result' })}
            >
              <Share2 className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Share result</span>
            </Button>

            <button
              type="button"
              onClick={() => setActionsDrawerOpen(true)}
              aria-label="More report actions"
              className="min-h-[36px] max-md:min-h-[44px] min-w-[36px] max-md:min-w-[44px] inline-flex items-center justify-center rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer transition-colors"
            >
              <MoreHorizontal className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>
        </div>

        {/* Status, Severity, Source, Model & Verification Row */}
        <div className="flex flex-wrap items-center gap-2">
          <SeverityBadge severity={severityForBadge} />
          <VerificationStatusPill status={investigation.verification.status} />
          <InferenceSourceBadge
            source={result.inferenceSource}
            localEngine={result.localEngine}
            modelName={activeModelLabel}
          />
          <Badge tone="neutral" mono className="inline-flex">
            {activeModelLabel}
          </Badge>
          {investigation.aiConfidence && (
            <span className="pl-1">
              <ConfidenceBars confidence={investigation.aiConfidence} />
            </span>
          )}
        </div>

        {/* 2. Diagnosis Summary */}
        <div className="space-y-2">
          <h1 className="font-display text-xl sm:text-2xl font-semibold text-balance leading-snug">
            {investigation.title}
          </h1>
          <p className="text-sm sm:text-[15px] leading-relaxed text-[var(--text-secondary)] max-w-3xl">
            {investigation.summary}
          </p>
        </div>

        {/* Desktop Secondary Action Bar */}
        <div className="hidden md:flex flex-wrap items-center justify-between gap-3 pt-1">
          <div className="flex items-center gap-2">
            <Button
              size="md"
              variant="secondary"
              onClick={onSave}
              disabled={isSaved}
            >
              {isSaved ? (
                <>
                  <BookmarkCheck className="w-4 h-4 text-[#0e7c66] dark:text-[#259d84]" aria-hidden="true" />
                  <span>Saved locally</span>
                </>
              ) : (
                <>
                  <Bookmark className="w-4 h-4" aria-hidden="true" />
                  <span>Save investigation</span>
                </>
              )}
            </Button>
            <Button variant="secondary" size="md" onClick={onAnalyzeAnother}>
              <Plus className="w-4 h-4" aria-hidden="true" />
              <span>Investigate another log</span>
            </Button>
          </div>

          <div className="flex items-center gap-1.5">
            <Button variant="ghost" size="sm" onClick={onCopyDiagnosis}>
              <Copy className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Copy Markdown</span>
            </Button>
            {onDelete && (
              <Button
                variant="ghost"
                size="sm"
                onClick={() => setConfirmDeleteOpen(true)}
                className="text-red-600 dark:text-red-400 hover:text-red-700"
              >
                <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Delete</span>
              </Button>
            )}
          </div>
        </div>
      </header>

      {(investigation.status === 'insufficient_evidence' || diagnosis.undeterminedRootCause) && (
        <Alert tone="warning" title="Insufficient log evidence for a definitive cause">
          The inspected log lines do not establish a single root cause on their own. Review what
          was directly observed vs. the hypotheses and missing context below.
        </Alert>
      )}

      {investigation.verification.status === 'failed' && (
        <Alert tone="error" title="One or more citation or factual checks failed">
          Deterministic code verification rejected at least one model citation or factual claim.
          Affected items are flagged below—inspect Verification details before acting on them.
        </Alert>
      )}

      {/* 3. Observed Facts (What the logs directly show) */}
      <section aria-labelledby="observed-facts-heading" className="space-y-3">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2
            id="observed-facts-heading"
            className="text-sm font-semibold text-[var(--text-primary)]"
          >
            Observed facts
          </h2>
          <span className="text-xs text-[var(--text-muted)]">
            Events directly recorded in sanitized log lines
          </span>
        </div>

        {investigation.observedFacts.length === 0 ? (
          <p className="text-sm text-[var(--text-secondary)]">
            No discrete error or event facts were established from the provided log lines.
          </p>
        ) : (
          <div className="border-y border-[var(--border-subtle)] divide-y divide-[var(--border-subtle)]">
            {investigation.observedFacts.map((fact) => {
              const hasIssue =
                fact.verificationStatus === 'invalid_citation' ||
                fact.verificationStatus === 'unverified';
              return (
                <div key={fact.id} className="py-3.5 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2 min-w-0">
                      {fact.title && (
                        <h3 className="text-sm font-semibold text-[var(--text-primary)]">
                          {fact.title}
                        </h3>
                      )}
                      {hasIssue ? (
                        <Badge tone="danger">Unverified citation</Badge>
                      ) : (
                        <Badge tone="accent">Evidence validated</Badge>
                      )}
                    </div>
                    {renderCitationChips(fact.supportingEvidenceIds)}
                  </div>
                  <p className="text-sm text-[var(--text-secondary)] leading-relaxed">
                    {fact.text}
                  </p>
                  {fact.verificationNote && hasIssue && (
                    <p className="text-xs text-red-600 dark:text-red-400">
                      {fact.verificationNote}
                    </p>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* 4. Root-Cause Hypotheses (AI beliefs / candidate explanations — never proven facts) */}
      <section aria-labelledby="hypotheses-heading" className="space-y-3">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 id="hypotheses-heading" className="text-sm font-semibold text-[var(--text-primary)]">
            Root-cause hypotheses
          </h2>
          <span className="text-xs text-[var(--text-muted)]">
            Plausible explanations to test — never proven root causes
          </span>
        </div>

        {investigation.rootCauseHypotheses.length === 0 ? (
          <p className="text-sm text-[var(--text-secondary)]">
            No specific root-cause hypotheses could be supported by the available log lines.
          </p>
        ) : (
          <div className="border-y border-[var(--border-subtle)] divide-y divide-[var(--border-subtle)]">
            {investigation.rootCauseHypotheses.map((hyp) => {
              const isUnverified =
                hyp.verificationStatus === 'unverified' ||
                hyp.verificationStatus === 'invalid_citation' ||
                hyp.supportingEvidenceIds.length === 0;
              return (
                <div key={hyp.id} className="py-4 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2 min-w-0">
                      <h3 className="text-sm font-semibold text-[var(--text-primary)]">
                        {hyp.title || 'Candidate hypothesis'}
                      </h3>
                      <Badge tone={isUnverified ? 'danger' : 'warning'}>
                        {isUnverified ? 'Unverified hypothesis' : 'AI hypothesis'}
                      </Badge>
                    </div>
                    <ConfidenceBars confidence={hyp.confidence || 'medium'} />
                  </div>

                  <p className="text-sm text-[var(--text-secondary)] leading-relaxed">
                    {hyp.text}
                  </p>

                  <div className="flex flex-wrap items-center gap-x-4 gap-y-2 pt-0.5 text-xs">
                    {hyp.supportingEvidenceIds.length > 0 && (
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-[var(--text-muted)]">Supporting:</span>
                        {renderCitationChips(hyp.supportingEvidenceIds, 'support')}
                      </div>
                    )}
                    {hyp.contradictingEvidenceIds && hyp.contradictingEvidenceIds.length > 0 && (
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-[var(--text-muted)]">Contradicting:</span>
                        {renderCitationChips(hyp.contradictingEvidenceIds, 'contra')}
                      </div>
                    )}
                  </div>

                  {hyp.verificationNote && (
                    <div className="text-xs text-[var(--text-muted)] bg-[var(--bg-elevated)]/45 border border-[var(--border-subtle)] rounded px-3 py-2 leading-relaxed">
                      <span className="font-medium text-[var(--text-secondary)]">
                        To confirm or rule out:{' '}
                      </span>
                      {hyp.verificationNote}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* 5. Supporting Evidence Section + Share Evidence Action */}
      <section aria-labelledby="evidence-heading" className="space-y-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex items-center gap-2">
            <h2 id="evidence-heading" className="text-sm font-semibold text-[var(--text-primary)]">
              Supporting evidence
            </h2>
            <Badge tone="neutral" mono>
              {investigation.evidence.length}
            </Badge>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {investigation.evidence.length > 1 && (
              <button
                type="button"
                onClick={toggleAllEvidenceCollapse}
                className="min-h-[34px] max-md:min-h-[44px] px-2.5 rounded text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-elevated)] cursor-pointer transition-colors"
              >
                {visibleEvidence.every((e) => collapsedEvidenceIds.has(e.id))
                  ? 'Expand all'
                  : 'Collapse all'}
              </button>
            )}

            <Button
              size="sm"
              variant="secondary"
              disabled={investigation.evidence.length === 0}
              onClick={handleOpenShareEvidenceHeader}
            >
              <FileText className="w-3.5 h-3.5" aria-hidden="true" />
              <span>
                {selectedEvidenceIds.size > 0
                  ? `Share evidence (${selectedEvidenceIds.size})`
                  : 'Share evidence'}
              </span>
            </Button>
          </div>
        </div>

        {/* Category Filter Strip */}
        {availableCategories.length > 1 && (
          <div
            role="group"
            aria-label="Filter evidence by category"
            className="flex items-center gap-1.5 overflow-x-auto no-scrollbar py-0.5"
          >
            <button
              type="button"
              aria-pressed={categoryFilter === 'all'}
              onClick={() => setCategoryFilter('all')}
              className={`min-h-[34px] px-2.5 rounded text-xs font-medium cursor-pointer transition-colors ${
                categoryFilter === 'all'
                  ? 'bg-[#0e7c66] text-white dark:bg-[#259d84] dark:text-[#0b0e0f]'
                  : 'bg-[var(--bg-surface)] text-[var(--text-secondary)] border border-[var(--border-subtle)]'
              }`}
            >
              All ({investigation.evidence.length})
            </button>
            {availableCategories.map((cat) => {
              const count = investigation.evidence.filter((e) => e.category === cat).length;
              const active = categoryFilter === cat;
              return (
                <button
                  key={cat}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setCategoryFilter(cat)}
                  className={`min-h-[34px] px-2.5 rounded text-xs font-medium capitalize cursor-pointer transition-colors ${
                    active
                      ? 'bg-[#0e7c66] text-white dark:bg-[#259d84] dark:text-[#0b0e0f]'
                      : 'bg-[var(--bg-surface)] text-[var(--text-secondary)] border border-[var(--border-subtle)]'
                  }`}
                >
                  {cat} ({count})
                </button>
              );
            })}
          </div>
        )}

        {visibleEvidence.length === 0 ? (
          <p className="text-sm text-[var(--text-secondary)]">
            No log excerpts matched this category.
          </p>
        ) : (
          <div className="space-y-3.5">
            {visibleEvidence.map((ev) => {
              const isCollapsed = collapsedEvidenceIds.has(ev.id);
              const isHighlighted = highlightedEvidenceId === ev.id;
              const isSelected = selectedEvidenceIds.has(ev.id);
              const cleanName = sanitizeSourceName(ev.sourceName);
              const rangeLabel =
                ev.lineStart === ev.lineEnd
                  ? `L${ev.lineStart}`
                  : `L${ev.lineStart}–L${ev.lineEnd}`;

              return (
                <div
                  key={ev.id}
                  id={`evidence-card-${ev.id}`}
                  className={`rounded-md border transition-all duration-200 bg-[var(--bg-surface)] overflow-hidden ${
                    isHighlighted
                      ? 'border-[#0e7c66] dark:border-[#259d84] ring-2 ring-[#0e7c66]/30 dark:ring-[#259d84]/35'
                      : 'border-[var(--border-subtle)]'
                  }`}
                >
                  <div className="px-3.5 py-2.5 bg-[var(--bg-elevated)]/35 border-b border-[var(--border-subtle)] flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2 min-w-0 text-xs">
                      <label className="inline-flex items-center gap-2 cursor-pointer min-h-[28px]">
                        <input
                          type="checkbox"
                          aria-label={`Select evidence ${ev.id} for sharing`}
                          checked={isSelected}
                          onChange={() => toggleEvidenceSelected(ev.id)}
                          className="w-4 h-4 rounded accent-[#0e7c66] dark:accent-[#259d84]"
                        />
                        <span className="font-mono font-semibold text-[#0e7c66] dark:text-[#259d84]">
                          {ev.id}
                        </span>
                      </label>

                      <span className="font-mono text-[var(--text-secondary)] truncate max-w-[180px]">
                        {cleanName}
                      </span>
                      <Badge tone="neutral" mono>
                        {rangeLabel}
                      </Badge>
                      <Badge tone="neutral" className="capitalize">
                        {ev.category}
                      </Badge>
                      {ev.verificationStatus === 'valid' ? (
                        <Badge tone="accent">Validated</Badge>
                      ) : ev.verificationStatus === 'invalid' ? (
                        <Badge tone="danger">Invalid range</Badge>
                      ) : (
                        <Badge tone="warning">Pending</Badge>
                      )}
                    </div>

                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() =>
                          setShareModalMode({ kind: 'evidence', targetIds: [ev.id] })
                        }
                        aria-label={`Share excerpt ${ev.id}`}
                        title={`Share only ${ev.id}`}
                        className="min-h-[34px] max-md:min-h-[40px] px-2 rounded inline-flex items-center gap-1 text-xs text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-elevated)] cursor-pointer transition-colors"
                      >
                        <Share2 className="w-3.5 h-3.5" aria-hidden="true" />
                        <span className="hidden sm:inline">Share</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => toggleEvidenceCollapse(ev.id)}
                        aria-expanded={!isCollapsed}
                        aria-label={isCollapsed ? `Expand ${ev.id}` : `Collapse ${ev.id}`}
                        className="min-h-[34px] max-md:min-h-[40px] px-2 rounded inline-flex items-center gap-1 text-xs text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-elevated)] cursor-pointer transition-colors"
                      >
                        {isCollapsed ? (
                          <ChevronDown className="w-4 h-4" aria-hidden="true" />
                        ) : (
                          <ChevronUp className="w-4 h-4" aria-hidden="true" />
                        )}
                      </button>
                    </div>
                  </div>

                  {!isCollapsed && (
                    <div className="p-2.5 space-y-2">
                      {ev.verificationMessage && ev.verificationStatus === 'invalid' && (
                        <p className="text-xs text-red-600 dark:text-red-400 px-1">
                          {ev.verificationMessage}
                        </p>
                      )}
                      {ev.normalizationNote && (
                        <p className="text-[11px] text-[var(--text-muted)] px-1">
                          {ev.normalizationNote}
                        </p>
                      )}
                      <LogViewer
                        content={ev.excerpt}
                        startLineNumber={ev.lineStart}
                        maxHeightClass="max-h-[260px]"
                        wrapLines
                      />
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* 6. Recommended Actions */}
      <section aria-labelledby="actions-heading" className="space-y-3">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 id="actions-heading" className="text-sm font-semibold text-[var(--text-primary)]">
            Recommended actions
          </h2>
          <span className="text-xs text-[var(--text-muted)]">
            Manual verification &amp; remediation steps (never executed automatically)
          </span>
        </div>

        {investigation.recommendedActions.length === 0 ? (
          <p className="text-sm text-[var(--text-secondary)]">
            No prioritized debugging steps were generated.
          </p>
        ) : (
          <ol className="border-y border-[var(--border-subtle)] divide-y divide-[var(--border-subtle)]">
            {investigation.recommendedActions.map((step, idx) => {
              const prio = step.priority || 'medium';
              return (
                <li key={step.id} className="py-3.5 flex items-start gap-3.5">
                  <span className="w-6 h-6 rounded bg-[var(--bg-elevated)] font-mono text-xs font-semibold text-[var(--text-primary)] flex items-center justify-center shrink-0 tabular-nums mt-0.5">
                    {idx + 1}
                  </span>
                  <div className="space-y-1.5 min-w-0 flex-1">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-sm font-semibold text-[var(--text-primary)]">
                        {step.title || `Debugging step ${idx + 1}`}
                      </span>
                      <Badge
                        tone={
                          prio === 'immediate'
                            ? 'danger'
                            : prio === 'high'
                              ? 'warning'
                              : 'neutral'
                        }
                        className="capitalize"
                      >
                        {prio}
                      </Badge>
                    </div>
                    <p className="text-sm text-[var(--text-secondary)] leading-relaxed">
                      {step.text}
                    </p>
                    {step.supportingEvidenceIds.length > 0 &&
                      renderCitationChips(step.supportingEvidenceIds)}
                  </div>
                </li>
              );
            })}
          </ol>
        )}
      </section>

      {/* 6b. AI Code Agent Remediation Prompt Card */}
      <section
        aria-labelledby="ai-fix-prompt-heading"
        className="surface-card p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3.5"
      >
        <div className="space-y-1 min-w-0">
          <div className="flex items-center gap-2">
            <Terminal
              className="w-4 h-4 text-[#0e7c66] dark:text-[#259d84] shrink-0"
              aria-hidden="true"
            />
            <h2
              id="ai-fix-prompt-heading"
              className="text-sm font-semibold text-[var(--text-primary)]"
            >
              Fix with an AI code agent
            </h2>
            <Badge tone="accent">Sanitized</Badge>
          </div>
          <p className="text-xs sm:text-sm text-[var(--text-secondary)] leading-relaxed max-w-2xl">
            Generate a structured remediation prompt separating verified log facts from candidate
            hypotheses—ready to paste or share into Claude Code, Cursor, Antigravity, Copilot, or
            Codex without exposing secrets.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <Button size="sm" variant="primary" onClick={handleQuickCopyFixPrompt}>
            <Copy className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Copy AI fix prompt</span>
          </Button>
          <Button
            size="sm"
            variant="secondary"
            onClick={() => setShareModalMode({ kind: 'fix_prompt' })}
          >
            <Share2 className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Preview &amp; share</span>
          </Button>
        </div>
      </section>

      {/* 7. Missing Context, Caveats & Security Findings */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 pt-1">
        <section aria-labelledby="missing-context-heading" className="space-y-2.5">
          <h2
            id="missing-context-heading"
            className="text-sm font-semibold text-[var(--text-primary)]"
          >
            Missing context &amp; caveats
          </h2>
          {investigation.missingContext.length === 0 &&
          investigation.caveats.length === 0 &&
          !investigation.omittedMaterialNote ? (
            <p className="text-xs sm:text-sm text-[var(--text-secondary)] leading-relaxed">
              No additional missing context noted for this excerpt.
            </p>
          ) : (
            <ul className="border-t border-[var(--border-subtle)] divide-y divide-[var(--border-subtle)] text-xs sm:text-sm text-[var(--text-secondary)]">
              {investigation.omittedMaterialNote && (
                <li className="py-2.5 leading-relaxed text-amber-700 dark:text-amber-300">
                  {investigation.omittedMaterialNote}
                </li>
              )}
              {investigation.missingContext.map((item, idx) => (
                <li key={`mc_${idx}`} className="py-2.5 leading-relaxed">
                  {item}
                </li>
              ))}
              {investigation.caveats.map((item, idx) => (
                <li key={`cav_${idx}`} className="py-2.5 leading-relaxed text-[var(--text-muted)]">
                  {item}
                </li>
              ))}
            </ul>
          )}
        </section>

        <section aria-labelledby="security-findings-heading" className="space-y-2.5">
          <h2
            id="security-findings-heading"
            className="text-sm font-semibold text-[var(--text-primary)]"
          >
            Redaction &amp; privacy summary
          </h2>
          {diagnosis.securityFindings.length === 0 ? (
            <div className="flex items-center gap-2 text-xs sm:text-sm text-[var(--text-secondary)] pt-1">
              <CheckCircle2
                className="w-4 h-4 text-[#0e7c66] dark:text-[#259d84] shrink-0"
                aria-hidden="true"
              />
              <span>No potential secret exposures flagged during local scan.</span>
            </div>
          ) : (
            <div className="space-y-2">
              <div className="flex items-center gap-2 text-xs sm:text-sm font-medium text-[var(--text-primary)]">
                <Shield
                  className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0"
                  aria-hidden="true"
                />
                <span>
                  {totalRedacted} of {totalDetected} potential exposure
                  {totalDetected === 1 ? '' : 's'} masked locally
                </span>
              </div>
              <ul className="border-t border-[var(--border-subtle)] divide-y divide-[var(--border-subtle)] text-xs sm:text-sm text-[var(--text-secondary)]">
                {diagnosis.securityFindings.map((sf, idx) => (
                  <li key={idx} className="flex items-center justify-between py-2">
                    <span>{sf.category}</span>
                    <span className="font-mono tabular-nums text-[var(--text-muted)]">
                      {sf.redactedCount}/{sf.count} redacted
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </section>
      </div>

      {/* 8. Expandable Investigation Activity (Trace) & Verification Details */}
      <div className="space-y-3 pt-2 border-t border-[var(--border-subtle)]">
        {/* Investigation Trace */}
        <section
          aria-labelledby="investigation-trace-heading"
          className="surface-card overflow-hidden"
        >
          <button
            type="button"
            onClick={() => setTraceExpanded((v) => !v)}
            aria-expanded={traceExpanded}
            className="w-full min-h-[46px] px-4 py-3 flex items-center justify-between gap-3 text-left hover:bg-[var(--bg-elevated)]/40 cursor-pointer transition-colors"
          >
            <div className="flex items-center gap-2 min-w-0">
              <Activity
                className="w-4 h-4 text-[#0e7c66] dark:text-[#259d84] shrink-0"
                aria-hidden="true"
              />
              <span
                id="investigation-trace-heading"
                className="text-xs sm:text-sm font-semibold text-[var(--text-primary)]"
              >
                Investigation activity
              </span>
              <Badge tone="neutral" mono>
                {investigation.trace.length} step{investigation.trace.length === 1 ? '' : 's'}
              </Badge>
            </div>
            {traceExpanded ? (
              <ChevronUp className="w-4 h-4 text-[var(--text-muted)] shrink-0" aria-hidden="true" />
            ) : (
              <ChevronDown
                className="w-4 h-4 text-[var(--text-muted)] shrink-0"
                aria-hidden="true"
              />
            )}
          </button>

          {traceExpanded && (
            <ol className="border-t border-[var(--border-subtle)] divide-y divide-[var(--border-subtle)] px-4 text-xs">
              {investigation.trace.map((step) => (
                <li
                  key={step.id}
                  className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                >
                  <div className="flex items-start gap-2.5 min-w-0">
                    <span className="font-mono text-[var(--text-muted)] tabular-nums shrink-0 mt-0.5">
                      #{step.stepNumber}
                    </span>
                    <div className="space-y-1 min-w-0">
                      <div className="text-[var(--text-primary)] leading-snug">
                        {step.shortReason}
                      </div>
                      <div className="font-mono text-[11px] text-[var(--text-muted)]">
                        {step.action}
                      </div>
                    </div>
                  </div>
                  {step.returnedEvidenceIds.length > 0 &&
                    renderCitationChips(step.returnedEvidenceIds)}
                </li>
              ))}
            </ol>
          )}
        </section>

        {/* Deterministic Verification Details */}
        <section
          aria-labelledby="verification-details-heading"
          className="surface-card overflow-hidden"
        >
          <button
            type="button"
            onClick={() => setVerificationExpanded((v) => !v)}
            aria-expanded={verificationExpanded}
            className="w-full min-h-[46px] px-4 py-3 flex items-center justify-between gap-3 text-left hover:bg-[var(--bg-elevated)]/40 cursor-pointer transition-colors"
          >
            <div className="flex flex-wrap items-center gap-2 min-w-0">
              <ShieldCheck
                className="w-4 h-4 text-[#0e7c66] dark:text-[#259d84] shrink-0"
                aria-hidden="true"
              />
              <span
                id="verification-details-heading"
                className="text-xs sm:text-sm font-semibold text-[var(--text-primary)]"
              >
                Verification details
              </span>
              <VerificationStatusPill status={investigation.verification.status} />
            </div>
            {verificationExpanded ? (
              <ChevronUp className="w-4 h-4 text-[var(--text-muted)] shrink-0" aria-hidden="true" />
            ) : (
              <ChevronDown
                className="w-4 h-4 text-[var(--text-muted)] shrink-0"
                aria-hidden="true"
              />
            )}
          </button>

          {verificationExpanded && (
            <div className="border-t border-[var(--border-subtle)] p-4 space-y-4 text-xs">
              <p className="text-[var(--text-muted)] leading-relaxed">
                Deterministic code checks verify that every citation ID, line range, verbatim
                sanitized excerpt, and discrete mechanical token matches the imported log. Passing
                checks validate the evidence—not that an AI hypothesis is mathematically proven.
              </p>

              <ul className="divide-y divide-[var(--border-subtle)] border-y border-[var(--border-subtle)]">
                {investigation.verification.checks.map((chk) => (
                  <li key={chk.id} className="py-2.5 flex items-start gap-2.5">
                    <CheckStatusIcon status={chk.status} />
                    <div className="space-y-0.5 min-w-0 flex-1">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-semibold text-[var(--text-primary)]">
                          {chk.label}
                        </span>
                        <span className="font-mono text-[11px] uppercase text-[var(--text-muted)]">
                          {chk.status.replace(/_/g, ' ')}
                        </span>
                      </div>
                      <p className="text-[var(--text-secondary)] leading-relaxed">{chk.message}</p>
                      {chk.affectedClaimIds && chk.affectedClaimIds.length > 0 && (
                        <p className="font-mono text-[11px] text-[var(--text-muted)]">
                          Affected items: {chk.affectedClaimIds.join(', ')}
                        </p>
                      )}
                    </div>
                  </li>
                ))}
              </ul>

              {/* Inference & Usage Metadata */}
              <dl className="grid grid-cols-2 sm:grid-cols-5 gap-3 pt-1">
                <div>
                  <dt className="text-[var(--text-muted)]">Provider</dt>
                  <dd className="mt-0.5 font-mono text-[var(--text-primary)] break-all">
                    {investigation.inference.provider}
                  </dd>
                </div>
                <div>
                  <dt className="text-[var(--text-muted)]">Actual source</dt>
                  <dd className="mt-0.5 font-medium text-[var(--text-primary)]">
                    {formatInferenceSource(
                      result.inferenceSource,
                      result.localEngine,
                      activeModelLabel
                    )}
                  </dd>
                </div>
                <div>
                  <dt className="text-[var(--text-muted)]">Mode</dt>
                  <dd className="mt-0.5 font-mono text-[var(--text-primary)]">
                    {investigation.inference.analysisMode}
                  </dd>
                </div>
                <div>
                  <dt className="text-[var(--text-muted)]">Elapsed</dt>
                  <dd className="mt-0.5 font-mono text-[var(--text-primary)] tabular-nums">
                    {investigation.inference.elapsedMs ?? result.elapsedMs} ms
                  </dd>
                </div>
                <div className="col-span-2 sm:col-span-1">
                  <dt className="text-[var(--text-muted)]">Model / Runtime</dt>
                  <dd className="mt-0.5 font-mono text-[var(--text-primary)] break-all">
                    {activeModelLabel}
                  </dd>
                </div>
              </dl>

              {investigation.inference.usageMetadata?.totalTokenCount !== undefined && (
                <p className="font-mono text-[11px] text-[var(--text-muted)] tabular-nums">
                  Tokens reported by SDK: total{' '}
                  {investigation.inference.usageMetadata.totalTokenCount.toLocaleString()} (prompt{' '}
                  {(investigation.inference.usageMetadata.promptTokenCount ?? 0).toLocaleString()},
                  output{' '}
                  {(
                    investigation.inference.usageMetadata.candidatesTokenCount ?? 0
                  ).toLocaleString()}
                  {typeof investigation.inference.usageMetadata.thoughtsTokenCount === 'number' &&
                    investigation.inference.usageMetadata.thoughtsTokenCount > 0 &&
                    `, thinking ${investigation.inference.usageMetadata.thoughtsTokenCount.toLocaleString()}`}
                  )
                </p>
              )}
            </div>
          )}
        </section>
      </div>

      {/* Mobile sticky bottom action bar */}
      <div className="md:hidden fixed bottom-0 left-0 right-0 z-40 bg-[var(--bg-surface)] border-t border-[var(--border-subtle)] px-4 pt-2.5 pb-[calc(0.625rem+max(env(safe-area-inset-bottom,0px),var(--safe-area-inset-bottom,0px)))] flex items-center gap-2">
        <Button
          size="md"
          variant={isSaved ? 'secondary' : 'primary'}
          onClick={onSave}
          disabled={isSaved}
          className="flex-1"
        >
          {isSaved ? (
            <>
              <BookmarkCheck className="w-4 h-4" aria-hidden="true" />
              <span>Saved</span>
            </>
          ) : (
            <>
              <Bookmark className="w-4 h-4" aria-hidden="true" />
              <span>Save</span>
            </>
          )}
        </Button>
        <Button
          variant="secondary"
          size="md"
          onClick={() => setShareModalMode({ kind: 'fix_prompt' })}
          className="flex-1"
        >
          <Terminal className="w-4 h-4" aria-hidden="true" />
          <span>AI fix</span>
        </Button>
        <Button
          variant="secondary"
          size="md"
          onClick={() => setShareModalMode({ kind: 'result' })}
          className="flex-1"
        >
          <Share2 className="w-4 h-4" aria-hidden="true" />
          <span>Share</span>
        </Button>
      </div>

      {/* Pre-Share Sanitized Preview Modal */}
      <SharePreviewModal
        open={Boolean(shareModalMode)}
        preview={activeSharePreview}
        evidenceFormat={evidenceFormat}
        onChangeEvidenceFormat={setEvidenceFormat}
        includeFixPromptExcerpts={includeFixPromptExcerpts}
        onChangeIncludeFixPromptExcerpts={setIncludeFixPromptExcerpts}
        onConfirmShare={handleConfirmPreparedShare}
        onDownload={handleDownloadFromPreview}
        onCopy={handleCopyFromPreview}
        onClose={() => setShareModalMode(null)}
      />

      {/* Secondary Export & Delete Drawer */}
      <Drawer
        open={actionsDrawerOpen}
        title="Report & export actions"
        onClose={() => setActionsDrawerOpen(false)}
      >
        <div className="space-y-2">
          <button
            type="button"
            onClick={() => {
              setActionsDrawerOpen(false);
              setShareModalMode({ kind: 'fix_prompt' });
            }}
            className="w-full min-h-[46px] px-3.5 rounded-md bg-[var(--bg-canvas)] border border-[var(--border-subtle)] flex items-center gap-3 text-xs sm:text-sm font-medium text-[var(--text-primary)] hover:bg-[var(--bg-elevated)] cursor-pointer transition-colors"
          >
            <Terminal className="w-4 h-4 text-[#0e7c66] dark:text-[#259d84]" aria-hidden="true" />
            <span>Share AI code agent fix prompt</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setActionsDrawerOpen(false);
              setShareModalMode({ kind: 'result' });
            }}
            className="w-full min-h-[46px] px-3.5 rounded-md bg-[var(--bg-canvas)] border border-[var(--border-subtle)] flex items-center gap-3 text-xs sm:text-sm font-medium text-[var(--text-primary)] hover:bg-[var(--bg-elevated)] cursor-pointer transition-colors"
          >
            <Share2 className="w-4 h-4 text-[var(--text-secondary)]" aria-hidden="true" />
            <span>Share investigation result</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setActionsDrawerOpen(false);
              handleOpenShareEvidenceHeader();
            }}
            className="w-full min-h-[46px] px-3.5 rounded-md bg-[var(--bg-canvas)] border border-[var(--border-subtle)] flex items-center gap-3 text-xs sm:text-sm font-medium text-[var(--text-primary)] hover:bg-[var(--bg-elevated)] cursor-pointer transition-colors"
          >
            <FileText className="w-4 h-4 text-[var(--text-secondary)]" aria-hidden="true" />
            <span>Share supporting evidence</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setActionsDrawerOpen(false);
              onCopyDiagnosis();
            }}
            className="w-full min-h-[46px] px-3.5 rounded-md bg-[var(--bg-canvas)] border border-[var(--border-subtle)] flex items-center gap-3 text-xs sm:text-sm font-medium text-[var(--text-primary)] hover:bg-[var(--bg-elevated)] cursor-pointer transition-colors"
          >
            <Copy className="w-4 h-4 text-[var(--text-secondary)]" aria-hidden="true" />
            <span>Copy report (Markdown)</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setActionsDrawerOpen(false);
              onExportMarkdown();
            }}
            className="w-full min-h-[46px] px-3.5 rounded-md bg-[var(--bg-canvas)] border border-[var(--border-subtle)] flex items-center gap-3 text-xs sm:text-sm font-medium text-[var(--text-primary)] hover:bg-[var(--bg-elevated)] cursor-pointer transition-colors"
          >
            <Download className="w-4 h-4 text-[var(--text-secondary)]" aria-hidden="true" />
            <span>Export full sanitized report (.md)</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setActionsDrawerOpen(false);
              onExportJson();
            }}
            className="w-full min-h-[46px] px-3.5 rounded-md bg-[var(--bg-canvas)] border border-[var(--border-subtle)] flex items-center gap-3 text-xs sm:text-sm font-medium text-[var(--text-primary)] hover:bg-[var(--bg-elevated)] cursor-pointer transition-colors"
          >
            <Download className="w-4 h-4 text-[var(--text-secondary)]" aria-hidden="true" />
            <span>Export structured JSON (.json)</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setActionsDrawerOpen(false);
              onAnalyzeAnother();
            }}
            className="w-full min-h-[46px] px-3.5 rounded-md bg-[var(--bg-canvas)] border border-[var(--border-subtle)] flex items-center gap-3 text-xs sm:text-sm font-medium text-[var(--text-primary)] hover:bg-[var(--bg-elevated)] cursor-pointer transition-colors"
          >
            <Plus className="w-4 h-4 text-[var(--text-secondary)]" aria-hidden="true" />
            <span>Investigate another log</span>
          </button>

          {onDelete && (
            <button
              type="button"
              onClick={() => {
                setActionsDrawerOpen(false);
                setConfirmDeleteOpen(true);
              }}
              className="w-full min-h-[46px] px-3.5 rounded-md bg-red-500/10 border border-red-500/20 flex items-center gap-3 text-xs sm:text-sm font-medium text-red-600 dark:text-red-400 hover:bg-red-500/15 cursor-pointer transition-colors"
            >
              <Trash2 className="w-4 h-4" aria-hidden="true" />
              <span>Delete saved investigation</span>
            </button>
          )}
        </div>
      </Drawer>

      <ConfirmDialog
        open={confirmDeleteOpen}
        title="Delete saved investigation?"
        description="This permanently deletes the investigation, trace, verification report, and local redaction records from this device."
        confirmLabel="Delete permanently"
        destructive
        onCancel={() => setConfirmDeleteOpen(false)}
        onConfirm={() => {
          setConfirmDeleteOpen(false);
          onDelete?.();
        }}
      />
    </article>
  );
}
