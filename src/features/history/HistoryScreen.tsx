import { useMemo, useState } from 'react';
import { ArrowUpDown, Clock, Lock, Search, Trash2, X } from 'lucide-react';
import {
  ErrorCategory,
  SeverityLevel,
  type SavedAnalysis,
} from '../../core/domain/types';
import { filterAndSortAnalyses } from '../../storage/repositories/indexedDbRepository';
import { EmptyState } from '../../components/feedback/EmptyState';
import { Badge } from '../../components/ui/Badge';
import { ConfirmDialog } from '../../components/ui/ConfirmDialog';
import { Input } from '../../components/ui/Input';
import { Select } from '../../components/ui/Select';
import {
  SeverityBadge,
  formatInferenceSource,
  formatRelativeOrDate,
} from '../../components/ui/SeverityLabel';

interface HistoryScreenProps {
  analyses: SavedAnalysis[];
  onSelectAnalysis: (analysis: SavedAnalysis) => void;
  onDeleteAnalysis: (id: string) => void;
  onStartNewAnalysis: () => void;
}

const SEVERITY_CHIPS: Array<{ value: SeverityLevel | 'all'; label: string }> = [
  { value: 'all', label: 'All' },
  { value: SeverityLevel.CRITICAL, label: 'Critical' },
  { value: SeverityLevel.HIGH, label: 'High' },
  { value: SeverityLevel.MEDIUM, label: 'Medium' },
  { value: SeverityLevel.LOW, label: 'Low' },
  { value: SeverityLevel.INFO, label: 'Info' },
];

const ALL_CATEGORIES = Object.values(ErrorCategory);

export function HistoryScreen({
  analyses,
  onSelectAnalysis,
  onDeleteAnalysis,
  onStartNewAnalysis,
}: HistoryScreenProps) {
  const [search, setSearch] = useState('');
  const [severityFilter, setSeverityFilter] = useState<SeverityLevel | 'all'>('all');
  const [categoryFilter, setCategoryFilter] = useState<ErrorCategory | 'all'>('all');
  const [sortOrder, setSortOrder] = useState<'newest' | 'oldest'>('newest');
  const [pendingDeleteId, setPendingDeleteId] = useState<string | null>(null);

  const filtered = useMemo(
    () =>
      filterAndSortAnalyses(analyses, {
        search,
        severity: severityFilter,
        category: categoryFilter,
        sortOrder,
      }),
    [analyses, search, severityFilter, categoryFilter, sortOrder]
  );

  const pendingDeleteItem = analyses.find((a) => a.id === pendingDeleteId);
  const countSummary =
    filtered.length === analyses.length
      ? `${analyses.length} saved`
      : `${filtered.length} of ${analyses.length} saved`;

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1">
          <h1 className="font-display text-xl sm:text-2xl font-semibold tracking-[-0.02em] text-[var(--text-primary)]">
            History
          </h1>
          <p className="text-sm text-[var(--text-secondary)]">
            Saved diagnostic reports stored locally on this device.
          </p>
        </div>

        <Badge tone="outline" className="mt-0.5">
          <Lock className="w-3 h-3" aria-hidden="true" />
          <span>Saved on this device</span>
        </Badge>
      </div>

      {analyses.length > 0 && (
        <div className="space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
            <div className="sm:col-span-8">
              <label htmlFor="history-search" className="sr-only">
                Search saved analyses
              </label>
              <Input
                id="history-search"
                type="search"
                enterKeyHint="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search title, summary, category, or sanitized log..."
                leadingIcon={<Search className="w-4 h-4" />}
                trailingAction={
                  search ? (
                    <button
                      type="button"
                      onClick={() => setSearch('')}
                      aria-label="Clear search"
                      className="min-h-[36px] min-w-[36px] inline-flex items-center justify-center rounded-[6px] text-[var(--text-muted)] hover:text-[var(--text-primary)] active:bg-[var(--bg-elevated)] logan-focus-ring cursor-pointer transition-colors"
                    >
                      <X className="w-4 h-4" aria-hidden="true" />
                    </button>
                  ) : undefined
                }
              />
            </div>

            <div className="sm:col-span-4">
              <label htmlFor="history-category-filter" className="sr-only">
                Filter by category
              </label>
              <Select
                id="history-category-filter"
                value={categoryFilter}
                onChange={(e) => setCategoryFilter(e.target.value as ErrorCategory | 'all')}
                className="w-full"
              >
                <option value="all">All categories</option>
                {ALL_CATEGORIES.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </Select>
            </div>
          </div>

          {/* Severity Filter Strip */}
          <div
            role="group"
            aria-label="Filter by severity"
            className="flex items-center gap-1.5 overflow-x-auto no-scrollbar py-0.5"
          >
            {SEVERITY_CHIPS.map((chip) => {
              const active = severityFilter === chip.value;
              return (
                <button
                  key={chip.value}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setSeverityFilter(chip.value)}
                  className={`min-h-[38px] px-3 rounded-full text-xs font-medium whitespace-nowrap transition-colors cursor-pointer shrink-0 border logan-focus-ring ${
                    active
                      ? 'bg-[var(--accent-primary)] text-[var(--on-accent)] border-[var(--accent-primary)]'
                      : 'bg-[var(--bg-surface)] text-[var(--text-secondary)] border-[var(--border-subtle)] hover:text-[var(--text-primary)] hover:border-[var(--border-strong)] active:bg-[var(--bg-elevated)]'
                  }`}
                >
                  {chip.label}
                </button>
              );
            })}
          </div>

          {/* Count & Sort Row */}
          <div className="flex items-center justify-between gap-2 pt-0.5">
            <span className="font-mono text-[11px] text-[var(--text-muted)] tabular-nums">
              {countSummary} · {sortOrder === 'newest' ? 'Newest first' : 'Oldest first'}
            </span>
            <button
              type="button"
              onClick={() => setSortOrder((s) => (s === 'newest' ? 'oldest' : 'newest'))}
              className="min-h-[38px] lg:min-h-[34px] px-2.5 rounded-[8px] bg-[var(--bg-surface)] border border-[var(--border-subtle)] hover:border-[var(--border-strong)] active:bg-[var(--bg-elevated)] inline-flex items-center gap-1.5 text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] logan-focus-ring cursor-pointer shrink-0 transition-colors"
            >
              <ArrowUpDown className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{sortOrder === 'newest' ? 'Oldest first' : 'Newest first'}</span>
            </button>
          </div>
        </div>
      )}

      {analyses.length === 0 ? (
        <EmptyState
          icon={<Clock className="w-5 h-5" aria-hidden="true" />}
          title="No analyses saved"
          description="Completed diagnostic reports you save appear here for offline lookup and export."
          actionLabel="Analyze logs"
          onAction={onStartNewAnalysis}
        />
      ) : filtered.length === 0 ? (
        <EmptyState
          icon={<Search className="w-5 h-5" aria-hidden="true" />}
          title="No matching analyses"
          description="Adjust your search query or reset active severity and category filters."
          actionLabel="Reset filters"
          onAction={() => {
            setSearch('');
            setSeverityFilter('all');
            setCategoryFilter('all');
          }}
        />
      ) : (
        <div className="surface-list">
          {filtered.map((item) => (
            <div
              key={item.id}
              className="px-3.5 py-3 flex items-start justify-between gap-2 hover:bg-[var(--bg-elevated)]/40 transition-colors"
            >
              <button
                type="button"
                onClick={() => onSelectAnalysis(item)}
                className="flex-1 min-w-0 text-left space-y-1.5 cursor-pointer logan-focus-ring rounded-[6px] py-0.5"
              >
                <div className="flex flex-wrap items-center gap-2">
                  <SeverityBadge severity={item.severity} />
                  <Badge tone="neutral">{item.category}</Badge>
                </div>

                <div className="text-[14.5px] font-semibold text-[var(--text-primary)] leading-snug break-words">
                  {item.title}
                </div>

                <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 font-mono text-[11px] text-[var(--text-muted)] tabular-nums">
                  <span>{formatRelativeOrDate(item.createdAt)}</span>
                  <span aria-hidden="true">·</span>
                  <span>
                    {formatInferenceSource(item.inferenceSource, item.localEngine, item.modelName)}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>
                    {item.redactionCount} redaction{item.redactionCount === 1 ? '' : 's'}
                  </span>
                </div>
              </button>

              <button
                type="button"
                onClick={() => setPendingDeleteId(item.id)}
                aria-label={`Delete analysis ${item.title}`}
                className="min-h-[44px] min-w-[44px] lg:min-h-[38px] lg:min-w-[38px] inline-flex items-center justify-center rounded-[8px] text-[var(--text-muted)] hover:text-[var(--status-error)] hover:bg-[var(--status-error-soft)] active:bg-[var(--status-error-soft)] logan-focus-ring shrink-0 cursor-pointer transition-colors"
              >
                <Trash2 className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>
          ))}
        </div>
      )}

      <ConfirmDialog
        open={Boolean(pendingDeleteId)}
        title="Delete analysis?"
        description={
          pendingDeleteItem
            ? `Permanently delete "${pendingDeleteItem.title}" from local storage?`
            : 'Permanently delete this analysis?'
        }
        confirmLabel="Delete"
        destructive
        onCancel={() => setPendingDeleteId(null)}
        onConfirm={() => {
          if (pendingDeleteId) {
            onDeleteAnalysis(pendingDeleteId);
          }
          setPendingDeleteId(null);
        }}
      />
    </div>
  );
}
