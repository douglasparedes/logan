import { useMemo, useState } from 'react';
import { Search, Trash2, Clock } from 'lucide-react';
import {
  ErrorCategory,
  SeverityLevel,
  type SavedAnalysis,
} from '../../core/domain/types';
import { filterAndSortAnalyses } from '../../storage/repositories/indexedDbRepository';
import { EmptyState } from '../../components/ui/EmptyState';
import { ConfirmDialog } from '../../components/ui/ConfirmDialog';
import {
  SeverityText,
  formatInferenceSource,
  formatRelativeOrDate,
} from '../../components/ui/SeverityLabel';

interface HistoryScreenProps {
  analyses: SavedAnalysis[];
  onSelectAnalysis: (analysis: SavedAnalysis) => void;
  onDeleteAnalysis: (id: string) => void;
  onStartNewAnalysis: () => void;
}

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
    <div className="space-y-6">
      <div className="space-y-1">
        <h1 className="font-display text-xl sm:text-2xl font-semibold tracking-[-0.02em]">
          History
        </h1>
        <p className="text-sm text-[var(--text-secondary)]">
          Saved local analyses stored exclusively on this device.
        </p>
      </div>

      {analyses.length > 0 && (
        <div className="space-y-2">
          <div className="grid grid-cols-2 sm:grid-cols-[minmax(0,1fr)_auto_auto_auto] gap-2">
            <div className="col-span-2 sm:col-span-1 relative min-w-0">
              <Search
                className="w-4 h-4 sm:w-3.5 sm:h-3.5 text-[var(--text-muted)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                aria-hidden="true"
              />
              <label htmlFor="history-search" className="sr-only">
                Search saved analyses
              </label>
              <input
                id="history-search"
                type="search"
                enterKeyHint="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search title, summary, or log..."
                className="w-full min-h-[44px] sm:min-h-[38px] pl-9 sm:pl-8 pr-3 py-1.5 rounded-md bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-base sm:text-[13px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[#0e7c66] dark:focus:border-[#259d84] transition-colors"
              />
            </div>

            <div className="min-w-0">
              <label htmlFor="history-severity-filter" className="sr-only">
                Filter by severity
              </label>
              <select
                id="history-severity-filter"
                value={severityFilter}
                onChange={(e) => setSeverityFilter(e.target.value as SeverityLevel | 'all')}
                className="w-full min-w-0 sm:w-auto min-h-[44px] sm:min-h-[38px] px-2.5 py-1.5 rounded-md bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-base sm:text-[13px] text-[var(--text-primary)] focus:outline-none focus:border-[#0e7c66] dark:focus:border-[#259d84] transition-colors"
              >
                <option value="all">All severities</option>
                <option value={SeverityLevel.CRITICAL}>Critical</option>
                <option value={SeverityLevel.HIGH}>High</option>
                <option value={SeverityLevel.MEDIUM}>Medium</option>
                <option value={SeverityLevel.LOW}>Low</option>
                <option value={SeverityLevel.INFO}>Info</option>
              </select>
            </div>

            <div className="min-w-0">
              <label htmlFor="history-category-filter" className="sr-only">
                Filter by category
              </label>
              <select
                id="history-category-filter"
                value={categoryFilter}
                onChange={(e) => setCategoryFilter(e.target.value as ErrorCategory | 'all')}
                className="w-full min-w-0 sm:w-auto min-h-[44px] sm:min-h-[38px] px-2.5 py-1.5 rounded-md bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-base sm:text-[13px] text-[var(--text-primary)] focus:outline-none focus:border-[#0e7c66] dark:focus:border-[#259d84] transition-colors"
              >
                <option value="all">All categories</option>
                {Object.values(ErrorCategory).map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
            </div>

            <div className="col-span-2 sm:col-span-1 flex items-center justify-between sm:block pt-0.5 sm:pt-0">
              <span className="text-xs text-[var(--text-muted)] tabular-nums sm:hidden">
                {filtered.length} {filtered.length === 1 ? 'analysis' : 'analyses'}
              </span>
              <label htmlFor="history-sort" className="sr-only">
                Sort order
              </label>
              <select
                id="history-sort"
                value={sortOrder}
                onChange={(e) => setSortOrder(e.target.value as 'newest' | 'oldest')}
                className="w-auto min-h-[40px] sm:min-h-[38px] px-2.5 py-1.5 rounded-md bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-sm sm:text-[13px] text-[var(--text-primary)] focus:outline-none focus:border-[#0e7c66] dark:focus:border-[#259d84] transition-colors"
              >
                <option value="newest">Newest first</option>
                <option value="oldest">Oldest first</option>
              </select>
            </div>
          </div>
        </div>
      )}

      {analyses.length === 0 ? (
        <EmptyState
          icon={<Clock className="w-5 h-5" aria-hidden="true" />}
          title="No analyses saved"
          description="Completed reports you save appear here for offline lookup and export."
          actionLabel="Analyze logs"
          onAction={onStartNewAnalysis}
        />
      ) : filtered.length === 0 ? (
        <EmptyState
          icon={<Search className="w-5 h-5" aria-hidden="true" />}
          title="No matching analyses"
          description="Adjust your search query or clear severity and category filters."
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
              className="flex items-center justify-between gap-2 py-3.5 sm:px-2 sm:-mx-2 rounded-md hover:bg-[var(--bg-elevated)]/45 transition-colors"
            >
              <button
                type="button"
                onClick={() => onSelectAnalysis(item)}
                className="flex-1 min-w-0 min-h-[44px] text-left space-y-1 py-0.5 rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0e7c66] dark:focus-visible:ring-[#259d84] cursor-pointer"
              >
                <div className="text-[13px] sm:text-[13px] font-medium text-[var(--text-primary)] truncate">
                  {item.title}
                </div>
                <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-[var(--text-secondary)]">
                  <span>{item.category}</span>
                  <span aria-hidden="true">·</span>
                  <SeverityText severity={item.severity} />
                  <span aria-hidden="true">·</span>
                  <span>{formatInferenceSource(item.inferenceSource)}</span>
                  <span aria-hidden="true">·</span>
                  <span className="tabular-nums text-[var(--text-muted)]">
                    {formatRelativeOrDate(item.createdAt)}
                  </span>
                </div>
              </button>

              <button
                type="button"
                onClick={() => setPendingDeleteId(item.id)}
                aria-label={`Delete analysis ${item.title}`}
                className="min-h-[44px] min-w-[44px] sm:min-h-[36px] sm:min-w-[36px] inline-flex items-center justify-center rounded-md text-[var(--text-muted)] hover:text-red-600 dark:hover:text-red-400 hover:bg-[var(--bg-elevated)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0e7c66] dark:focus-visible:ring-[#259d84] shrink-0 cursor-pointer transition-colors"
              >
                <Trash2 className="w-4 h-4 sm:w-3.5 sm:h-3.5" aria-hidden="true" />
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
