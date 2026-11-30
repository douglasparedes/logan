import { ChevronDown, ChevronUp, FileText, Share2 } from 'lucide-react';
import type {
  EvidenceCategory,
  EvidenceReference,
} from '../../../core/domain/investigationTypes';
import { sanitizeSourceName } from '../../../processing';
import { Badge } from '../../../components/ui/Badge';
import { Button } from '../../../components/ui/Button';
import { EvidenceCard } from '../../../components/ui/EvidenceCard';
import { LogViewer } from '../../../components/ui/LogViewer';
import { SectionHeader } from '../../../components/ui/SectionHeader';

interface EvidenceSectionProps {
  allEvidence: EvidenceReference[];
  visibleEvidence: EvidenceReference[];
  availableCategories: EvidenceCategory[];
  categoryFilter: EvidenceCategory | 'all';
  collapsedEvidenceIds: Set<string>;
  highlightedEvidenceId: string | null;
  selectedEvidenceIds: Set<string>;
  onChangeCategoryFilter: (cat: EvidenceCategory | 'all') => void;
  onToggleCollapse: (id: string) => void;
  onToggleAllCollapse: () => void;
  onToggleSelected: (id: string) => void;
  onShareSelectedEvidence: () => void;
  onShareSingleEvidence: (id: string) => void;
}

export function EvidenceSection({
  allEvidence,
  visibleEvidence,
  availableCategories,
  categoryFilter,
  collapsedEvidenceIds,
  highlightedEvidenceId,
  selectedEvidenceIds,
  onChangeCategoryFilter,
  onToggleCollapse,
  onToggleAllCollapse,
  onToggleSelected,
  onShareSelectedEvidence,
  onShareSingleEvidence,
}: EvidenceSectionProps) {
  const allVisibleCollapsed =
    visibleEvidence.length > 0 && visibleEvidence.every((e) => collapsedEvidenceIds.has(e.id));

  return (
    <section aria-labelledby="evidence-heading" className="space-y-3.5">
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex items-center gap-2">
          <SectionHeader id="evidence-heading" title="Supporting evidence" />
          <Badge tone="neutral" mono>
            {allEvidence.length}
          </Badge>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {allEvidence.length > 1 && (
            <button
              type="button"
              onClick={onToggleAllCollapse}
              className="min-h-[34px] max-lg:min-h-[44px] px-2.5 rounded-[7px] text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-elevated)] active:bg-[var(--bg-elevated)] logan-focus-ring cursor-pointer transition-colors"
            >
              {allVisibleCollapsed ? 'Expand all' : 'Collapse all'}
            </button>
          )}

          <Button
            size="sm"
            variant="secondary"
            disabled={allEvidence.length === 0}
            onClick={onShareSelectedEvidence}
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
            onClick={() => onChangeCategoryFilter('all')}
            className={`min-h-[34px] max-lg:min-h-[40px] px-3 rounded-full text-xs font-medium cursor-pointer transition-colors shrink-0 logan-focus-ring border ${
              categoryFilter === 'all'
                ? 'bg-[var(--accent-primary)] text-[var(--on-accent)] border-[var(--accent-primary)]'
                : 'bg-[var(--bg-surface)] text-[var(--text-secondary)] border-[var(--border-subtle)] hover:border-[var(--border-strong)] active:bg-[var(--bg-elevated)]'
            }`}
          >
            All ({allEvidence.length})
          </button>
          {availableCategories.map((cat) => {
            const count = allEvidence.filter((e) => e.category === cat).length;
            const active = categoryFilter === cat;
            return (
              <button
                key={cat}
                type="button"
                aria-pressed={active}
                onClick={() => onChangeCategoryFilter(cat)}
                className={`min-h-[34px] max-lg:min-h-[40px] px-3 rounded-full text-xs font-medium capitalize cursor-pointer transition-colors shrink-0 logan-focus-ring border ${
                  active
                    ? 'bg-[var(--accent-primary)] text-[var(--on-accent)] border-[var(--accent-primary)]'
                    : 'bg-[var(--bg-surface)] text-[var(--text-secondary)] border-[var(--border-subtle)] hover:border-[var(--border-strong)] active:bg-[var(--bg-elevated)]'
                }`}
              >
                {cat} ({count})
              </button>
            );
          })}
        </div>
      )}

      {visibleEvidence.length === 0 ? (
        <div className="surface-card px-4 py-3.5 text-sm text-[var(--text-secondary)]">
          No log excerpts matched this category.
        </div>
      ) : (
        <div className="space-y-3">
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
              <EvidenceCard
                key={ev.id}
                id={`evidence-card-${ev.id}`}
                highlighted={isHighlighted}
                collapsed={isCollapsed}
                headerLeft={
                  <>
                    <label className="inline-flex items-center gap-2 cursor-pointer min-h-[28px]">
                      <input
                        type="checkbox"
                        aria-label={`Select evidence ${ev.id} for sharing`}
                        checked={isSelected}
                        onChange={() => onToggleSelected(ev.id)}
                        className="w-4 h-4 rounded accent-[var(--accent-primary)] cursor-pointer"
                      />
                      <span className="font-mono font-semibold text-[var(--accent-primary)]">
                        {ev.id}
                      </span>
                    </label>

                    <span className="font-mono text-[var(--text-secondary)] truncate max-w-[160px]">
                      {cleanName}
                    </span>
                    <Badge tone="neutral" mono>
                      {rangeLabel}
                    </Badge>
                    <Badge tone="neutral" className="capitalize">
                      {ev.category}
                    </Badge>
                    {ev.verificationStatus === 'valid' ? (
                      <Badge tone="ok">Valid</Badge>
                    ) : ev.verificationStatus === 'invalid' ? (
                      <Badge tone="danger">Invalid range</Badge>
                    ) : (
                      <Badge tone="warning">Pending</Badge>
                    )}
                  </>
                }
                headerRight={
                  <>
                    <button
                      type="button"
                      onClick={() => onShareSingleEvidence(ev.id)}
                      aria-label={`Share excerpt ${ev.id}`}
                      title={`Share only ${ev.id}`}
                      className="min-h-[34px] max-lg:min-h-[42px] px-2 rounded-[7px] inline-flex items-center gap-1 text-xs text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-elevated)] active:bg-[var(--bg-elevated)] logan-focus-ring cursor-pointer transition-colors"
                    >
                      <Share2 className="w-3.5 h-3.5" aria-hidden="true" />
                      <span className="hidden sm:inline">Share</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => onToggleCollapse(ev.id)}
                      aria-expanded={!isCollapsed}
                      aria-label={isCollapsed ? `Expand ${ev.id}` : `Collapse ${ev.id}`}
                      className="min-h-[34px] max-lg:min-h-[42px] min-w-[34px] max-lg:min-w-[42px] px-2 rounded-[7px] inline-flex items-center justify-center text-xs text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-elevated)] active:bg-[var(--bg-elevated)] logan-focus-ring cursor-pointer transition-colors"
                    >
                      {isCollapsed ? (
                        <ChevronDown className="w-4 h-4" aria-hidden="true" />
                      ) : (
                        <ChevronUp className="w-4 h-4" aria-hidden="true" />
                      )}
                    </button>
                  </>
                }
              >
                {ev.verificationMessage && ev.verificationStatus === 'invalid' && (
                  <p className="text-xs text-[var(--status-error)] px-1 leading-relaxed">
                    {ev.verificationMessage}
                  </p>
                )}
                {ev.normalizationNote && (
                  <p className="text-[11px] text-[var(--text-muted)] px-1 leading-relaxed">
                    {ev.normalizationNote}
                  </p>
                )}
                <LogViewer
                  content={ev.excerpt}
                  startLineNumber={ev.lineStart}
                  maxHeightClass="max-h-[260px]"
                  wrapLines
                  highlightAllLines
                />
              </EvidenceCard>
            );
          })}
        </div>
      )}
    </section>
  );
}
