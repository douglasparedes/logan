import { ArrowRight, ChevronRight, FileSearch, History, SlidersHorizontal, Sparkles } from 'lucide-react';
import type { RuntimeStatus, SavedAnalysis } from '../../core/domain/types';
import { Button } from '../../components/ui/Button';
import { EmptyState } from '../../components/feedback/EmptyState';
import { StatusIndicator } from '../../components/ui/StatusIndicator';
import {
  SeverityBadge,
  formatInferenceSource,
  formatRelativeOrDate,
} from '../../components/ui/SeverityLabel';

interface DashboardScreenProps {
  runtimeStatus: RuntimeStatus | null;
  aiReady: boolean;
  recentAnalyses: SavedAnalysis[];
  onStartNewAnalysis: () => void;
  onOpenAiSetup: () => void;
  onOpenHistory: () => void;
  onOpenSettings: () => void;
  onSelectAnalysis: (analysis: SavedAnalysis) => void;
}

function getContextualGreeting(): string {
  const hour = new Date().getHours();
  if (hour < 12) return 'Good morning.';
  if (hour < 18) return 'Good afternoon.';
  return 'Good evening.';
}

export function DashboardScreen({
  runtimeStatus,
  aiReady,
  recentAnalyses,
  onStartNewAnalysis,
  onOpenAiSetup,
  onOpenHistory,
  onOpenSettings,
  onSelectAnalysis,
}: DashboardScreenProps) {
  const greeting = getContextualGreeting();

  return (
    <div className="space-y-8">
      {/* Primary Hero Section */}
      <section className="space-y-5">
        <div className="space-y-2">
          <p className="text-xs font-medium text-[var(--text-muted)]">{greeting}</p>
          <h1 className="font-display text-2xl sm:text-[30px] font-semibold tracking-[-0.025em] leading-[1.18] text-balance">
            Understand what broke.
          </h1>
          <p className="text-sm sm:text-[15px] text-[var(--text-secondary)] max-w-xl leading-relaxed">
            Analyze logs privately and get actionable debugging insights.
          </p>
        </div>

        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
          {aiReady ? (
            <Button size="lg" onClick={onStartNewAnalysis} className="sm:w-auto">
              <span>Analyze logs</span>
              <ArrowRight className="w-4 h-4" aria-hidden="true" />
            </Button>
          ) : (
            <Button size="lg" onClick={onOpenAiSetup} className="sm:w-auto">
              <Sparkles className="w-4 h-4" aria-hidden="true" />
              <span>Set up AI to analyze</span>
            </Button>
          )}
          <Button size="lg" variant="secondary" onClick={onOpenHistory} className="sm:w-auto">
            <History className="w-4 h-4" aria-hidden="true" />
            <span>View history</span>
          </Button>
        </div>
      </section>

      {/* Compact Local AI Status Area */}
      <section aria-label="Local AI runtime status" className="surface-card p-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <StatusIndicator status={runtimeStatus} />
          <Button
            size="sm"
            variant={aiReady ? 'secondary' : 'primary'}
            onClick={aiReady ? onOpenSettings : onOpenAiSetup}
            className="self-start sm:self-center shrink-0"
          >
            <SlidersHorizontal className="w-3.5 h-3.5" aria-hidden="true" />
            <span>{aiReady ? 'Model & privacy' : 'Set up AI'}</span>
          </Button>
        </div>
      </section>

      {/* Recent Analyses Section */}
      <section aria-labelledby="recent-analyses-heading" className="space-y-3">
        <div className="flex items-center justify-between gap-4">
          <h2
            id="recent-analyses-heading"
            className="text-sm font-semibold text-[var(--text-primary)]"
          >
            Recent analyses
          </h2>
          {recentAnalyses.length > 0 && (
            <button
              type="button"
              onClick={onOpenHistory}
              className="min-h-[36px] inline-flex items-center gap-1 rounded-md px-2 text-xs font-medium text-[#0e7c66] dark:text-[#259d84] hover:bg-[var(--bg-elevated)] cursor-pointer transition-colors"
            >
              <span>View all</span>
              <ChevronRight className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          )}
        </div>

        {recentAnalyses.length === 0 ? (
          <EmptyState
            icon={<FileSearch className="w-5 h-5" aria-hidden="true" />}
            title="No saved analyses yet"
            description="Paste an application log or stack trace to scan for sensitive tokens locally and generate a structured diagnostic report."
            actionLabel="Analyze logs"
            onAction={onStartNewAnalysis}
          />
        ) : (
          <div className="border-y border-[var(--border-subtle)] divide-y divide-[var(--border-subtle)]">
            {recentAnalyses.slice(0, 5).map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectAnalysis(item)}
                className="w-full py-3.5 px-1 text-left hover:bg-[var(--bg-elevated)]/40 transition-colors flex items-center justify-between gap-3 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#0e7c66] dark:focus-visible:ring-[#259d84]"
              >
                <div className="min-w-0 space-y-1.5 flex-1">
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
                      {formatInferenceSource(
                        item.inferenceSource,
                        item.localEngine,
                        item.modelName
                      )}
                    </span>
                  </div>
                </div>

                <ChevronRight
                  className="w-4 h-4 text-[var(--text-muted)] shrink-0"
                  aria-hidden="true"
                />
              </button>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
