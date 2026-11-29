import { useMemo, useState } from 'react';
import { Bookmark, BookmarkCheck, Share2, Terminal } from 'lucide-react';
import { structuredDiagnosisToInvestigation } from '../../ai/schemas/investigationSchema';
import type {
  EvidenceCategory,
  EvidenceReference,
  InvestigationResult,
} from '../../core/domain/investigationTypes';
import type {
  AnalysisResult,
  CustomRedactionPattern,
  RedactionRecord,
  SecretFinding,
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
import { SharePreviewModal } from '../../components/share/SharePreviewModal';
import { Button } from '../../components/ui/Button';
import { KeyValueRow } from '../../components/ui/KeyValueRow';
import { SectionHeader } from '../../components/ui/SectionHeader';
import { formatInferenceSource } from '../../components/ui/SeverityLabel';
import { ActionsAndMetaSection } from './report/ActionsAndMetaSection';
import { EvidenceSection } from './report/EvidenceSection';
import { FindingsSection } from './report/FindingsSection';
import { ReportActionsDrawer } from './report/ReportActionsDrawer';
import { ReportHeader } from './report/ReportHeader';
import { TraceAndVerificationSection } from './report/TraceAndVerificationSection';
import { mapInvSeverityToBadge } from './report/reportHelpers';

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

  const activeModelLabel =
    investigation.inference.modelId || result.modelName || 'logan-deterministic-rules-v1';
  const severityForBadge = mapInvSeverityToBadge(investigation.severity, diagnosis.severity);

  return (
    <article className="space-y-6" aria-label="Investigation result">
      <ReportHeader
        result={result}
        investigation={investigation}
        severityForBadge={severityForBadge}
        activeModelLabel={activeModelLabel}
        analyzedTimestamp={analyzedTimestamp}
        isSaved={isSaved}
        onBack={onBack}
        onSave={onSave}
        onAnalyzeAnother={onAnalyzeAnother}
        onCopyDiagnosis={onCopyDiagnosis}
        onOpenFixPrompt={() => setShareModalMode({ kind: 'fix_prompt' })}
        onOpenShareResult={() => setShareModalMode({ kind: 'result' })}
        onOpenActionsDrawer={() => setActionsDrawerOpen(true)}
        onRequestDelete={onDelete ? () => setConfirmDeleteOpen(true) : undefined}
      />

      {/* Responsive single-column (mobile/tablet) → 2-column inspector workspace (desktop xl+) */}
      <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,1fr)_390px] gap-7 items-start">
        <div className="min-w-0 xl:col-start-1 xl:row-start-1">
          <FindingsSection
            investigation={investigation}
            evidenceById={evidenceById}
            onJumpToEvidence={jumpToEvidence}
          />
        </div>

        {/* Supporting evidence: inline right after Findings on mobile/tablet; sticky right inspector on xl+ */}
        <aside className="min-w-0 space-y-5 xl:col-start-2 xl:row-start-1 xl:row-span-2 xl:sticky xl:top-6 xl:max-h-[calc(100dvh-3.5rem)] xl:overflow-y-auto xl:pr-1">
          <EvidenceSection
            allEvidence={investigation.evidence}
            visibleEvidence={visibleEvidence}
            availableCategories={availableCategories}
            categoryFilter={categoryFilter}
            collapsedEvidenceIds={collapsedEvidenceIds}
            highlightedEvidenceId={highlightedEvidenceId}
            selectedEvidenceIds={selectedEvidenceIds}
            onChangeCategoryFilter={setCategoryFilter}
            onToggleCollapse={toggleEvidenceCollapse}
            onToggleAllCollapse={toggleAllEvidenceCollapse}
            onToggleSelected={toggleEvidenceSelected}
            onShareSelectedEvidence={handleOpenShareEvidenceHeader}
            onShareSingleEvidence={(id) =>
              setShareModalMode({ kind: 'evidence', targetIds: [id] })
            }
          />

          {/* Desktop right-rail runtime provenance card (mirrors DesktopReport) */}
          <div className="hidden xl:block space-y-2.5 pt-1">
            <SectionHeader title="Inference summary" />
            <div className="surface-card px-4 py-3">
              <KeyValueRow
                label="Actual source"
                value={formatInferenceSource(
                  result.inferenceSource,
                  result.localEngine,
                  activeModelLabel
                )}
              />
              <KeyValueRow label="Mode" value={investigation.inference.analysisMode} mono />
              <KeyValueRow label="Provider" value={investigation.inference.provider} mono />
              <KeyValueRow label="Model / Runtime" value={activeModelLabel} mono />
              <KeyValueRow
                label="Elapsed"
                value={`${investigation.inference.elapsedMs ?? result.elapsedMs} ms`}
                mono
              />
            </div>
          </div>
        </aside>

        <div className="min-w-0 space-y-7 xl:col-start-1 xl:row-start-2">
          <ActionsAndMetaSection
            investigation={investigation}
            securityFindings={diagnosis.securityFindings}
            totalRedacted={totalRedacted}
            totalDetected={totalDetected}
            evidenceById={evidenceById}
            onJumpToEvidence={jumpToEvidence}
            onQuickCopyFixPrompt={handleQuickCopyFixPrompt}
            onOpenFixPrompt={() => setShareModalMode({ kind: 'fix_prompt' })}
          />

          <TraceAndVerificationSection
            result={result}
            investigation={investigation}
            activeModelLabel={activeModelLabel}
            evidenceById={evidenceById}
            traceExpanded={traceExpanded}
            verificationExpanded={verificationExpanded}
            onToggleTrace={() => setTraceExpanded((v) => !v)}
            onToggleVerification={() => setVerificationExpanded((v) => !v)}
            onJumpToEvidence={jumpToEvidence}
          />
        </div>
      </div>

      {/* Mobile & tablet sticky bottom action bar */}
      <div className="lg:hidden fixed bottom-0 left-0 right-0 z-40 bg-[var(--bg-surface)] border-t border-[var(--border-subtle)] px-4 pt-2.5 pb-[calc(0.625rem+max(env(safe-area-inset-bottom,0px),var(--safe-area-inset-bottom,0px)))] flex items-center gap-2">
        <Button
          size="md"
          variant={isSaved ? 'secondary' : 'primary'}
          onClick={onSave}
          disabled={isSaved}
          className="flex-1"
        >
          {isSaved ? (
            <>
              <BookmarkCheck className="w-4 h-4 text-[var(--status-ok)]" aria-hidden="true" />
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
          variant={isSaved ? 'primary' : 'secondary'}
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

      {/* Secondary Export & Delete Drawer + ConfirmDialog */}
      <ReportActionsDrawer
        actionsOpen={actionsDrawerOpen}
        confirmDeleteOpen={confirmDeleteOpen}
        hasDelete={Boolean(onDelete)}
        onCloseActions={() => setActionsDrawerOpen(false)}
        onOpenFixPrompt={() => setShareModalMode({ kind: 'fix_prompt' })}
        onOpenShareResult={() => setShareModalMode({ kind: 'result' })}
        onOpenShareEvidence={handleOpenShareEvidenceHeader}
        onCopyMarkdown={onCopyDiagnosis}
        onExportMarkdown={onExportMarkdown}
        onExportJson={onExportJson}
        onAnalyzeAnother={onAnalyzeAnother}
        onRequestDelete={() => setConfirmDeleteOpen(true)}
        onCancelDelete={() => setConfirmDeleteOpen(false)}
        onConfirmDelete={() => {
          setConfirmDeleteOpen(false);
          onDelete?.();
        }}
      />
    </article>
  );
}
