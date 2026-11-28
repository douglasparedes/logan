import { useMemo, useState } from 'react';
import { Search, Trash2, Clock, ArrowUpDown, X } from 'lucide-react';
import {
  ErrorCategory,
  SeverityLevel,
  type SavedAnalysis,
} from '../../core/domain/types';
import { filterAndSortAnalyses } from '../../storage/repositories/indexedDbRepository';
import { EmptyState } from '../../components/feedback/EmptyState';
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

  return (
    <div className="space-y-5">
      <div className="flex items-end justify-between gap-3">
        <div className="space-y-1">
          <h1 className="font-display text-xl sm:text-2xl font-semibold">History</h1>
          <p className="text-sm text-[var(--text-secondary)]">
            Saved diagnostic reports stored locally on this device.
          </p>
        </div>

        {analyses.length > 0 && (
          <button
            type="button"
            onClick={() => setSortOrder((s) => (s === 'newest' ? 'oldest' : 'newest'))}
            className="min-h-[40px] md:min-h-[36px] px-3 rounded-md bg-[var(--bg-surface)] border border-[var(--border-subtle)] inline-flex items-center gap-1.5 text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer shrink-0 transition-colors"
          >
            <ArrowUpDown className="w-3.5 h-3.5" aria-hidden="true" />
            <span>{sortOrder === 'newest' ? 'Newest first' : 'Oldest first'}</span>
          </button>
        )}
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
                      className="min-h-[36px] min-w-[36px] inline-flex items-center justify-center rounded text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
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
                  className={`min-h-[36px] px-3 rounded-md text-xs font-medium whitespace-nowrap transition-colors cursor-pointer shrink-0 ${
                    active
                      ? 'bg-[#0e7c66] text-white dark:bg-[#259d84] dark:text-[#0b0e0f]'
                      : 'bg-[var(--bg-surface)] text-[var(--text-secondary)] border border-[var(--border-subtle)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  {chip.label}
                </button>
              );
            })}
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
        <div className="border-y border-[var(--border-subtle)] divide-y divide-[var(--border-subtle)]">
          {filtered.map((item) => (
            <div
              key={item.id}
              className="py-3 px-1 flex items-center justify-between gap-2 hover:bg-[var(--bg-elevated)]/40 transition-colors"
            >
              <button
                type="button"
                onClick={() => onSelectAnalysis(item)}
                className="flex-1 min-w-0 text-left space-y-1.5 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#0e7c66] dark:focus-visible:ring-[#259d84] rounded"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-semibold text-[var(--text-primary)] truncate">
                    {item.title}
                  </span>
                  <span className="text-xs text-[var(--text-muted)] tabular-nums shrink-0">
                    {formatRelativeOrDate(item.createdAt)}
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-[var(--text-secondary)]">
                  <SeverityBadge severity={item.severity} />
                  <span>{item.category}</span>
                  <span aria-hidden="true">·</span>
                  <span>
                    {formatInferenceSource(item.inferenceSource, item.localEngine, item.modelName)}
                  </span>
                </div>
              </button>

              <button
                type="button"
                onClick={() => setPendingDeleteId(item.id)}
                aria-label={`Delete analysis ${item.title}`}
                className="min-h-[44px] min-w-[44px] md:min-h-[36px] md:min-w-[36px] inline-flex items-center justify-center rounded-md text-[var(--text-muted)] hover:text-red-600 dark:hover:text-red-400 active:bg-[var(--bg-elevated)] shrink-0 cursor-pointer transition-colors"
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
