import {
  ArrowRight,
  ChevronRight,
  Clock,
  FileSearch,
  Play,
  SlidersHorizontal,
  Sparkles,
} from 'lucide-react';
import {
  RuntimeAvailabilityStatus,
  type RuntimeStatus,
  type SavedAnalysis,
} from '../../core/domain/types';
import { EmptyState } from '../../components/feedback/EmptyState';
import { Button } from '../../components/ui/Button';
import { SectionHeader } from '../../components/ui/SectionHeader';
import {
  SeverityBadge,
  formatInferenceSource,
  formatRelativeOrDate,
} from '../../components/ui/SeverityLabel';
import { StatusIndicator, describeLocalRuntime } from '../../components/ui/StatusIndicator';
import { TermReadout, TermRow, type TermDotTone } from '../../components/ui/TermReadout';

interface DashboardScreenProps {
  runtimeStatus: RuntimeStatus | null;
  aiReady: boolean;
  recentAnalyses: SavedAnalysis[];
  hasActiveUnsavedReport?: boolean;
  activeReportTitle?: string;
  onResumeActiveReport?: () => void;
  onTryLiveDemo?: () => void;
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

function formatEngineReadout(status: RuntimeStatus | null): string {
  if (!status) return 'checking...';
  const engine = status.localEngine || 'DETERMINISTIC_RULES';
  if (engine === 'AICORE_GEMINI_NANO') return `${status.modelName || 'gemini-nano'} · aicore`;
  if (engine === 'CHROME_GEMINI_NANO') return `${status.modelName || 'gemini-nano'} · chrome`;
  if (engine === 'MEDIAPIPE_GEMMA') {
    const backend = status.localMediaPipeBackend ? ` (${status.localMediaPipeBackend})` : '';
    return `${status.modelName || 'gemma-3-1b-it-int4'} · mediapipe${backend}`;
  }
  return 'deterministic rules · offline';
}

function formatStateReadout(status: RuntimeStatus | null): { value: string; tone: TermDotTone } {
  if (!status) return { value: 'inspecting device', tone: 'neutral' };
  const desc = describeLocalRuntime(status);
  const tone: TermDotTone =
    desc.tone === 'ready'
      ? 'ok'
      : desc.tone === 'action' || desc.tone === 'warning'
        ? 'warn'
        : 'neutral';

  if (status.availability === RuntimeAvailabilityStatus.AVAILABLE) {
    return { value: status.warmedUp ? 'ready · warmed' : 'ready · on-device', tone: 'ok' };
  }
  if (status.availability === RuntimeAvailabilityStatus.FALLBACK_MODEL_READY) {
    return { value: 'ready · gemma 3 fallback', tone: 'ok' };
  }
  if (status.availability === RuntimeAvailabilityStatus.DOWNLOAD_REQUIRED) {
    return { value: 'download available', tone: 'warn' };
  }
  if (
    status.availability === RuntimeAvailabilityStatus.DOWNLOADING ||
    status.availability === RuntimeAvailabilityStatus.FALLBACK_MODEL_DOWNLOADING
  ) {
    const pct =
      typeof status.downloadProgressPercent === 'number'
        ? ` (${status.downloadProgressPercent}%)`
        : '';
    return { value: `downloading${pct}`, tone: 'warn' };
  }
  if (status.availability === RuntimeAvailabilityStatus.TEMPORARILY_UNAVAILABLE) {
    return { value: 'temporarily unavailable', tone: 'warn' };
  }
  if (status.availability === RuntimeAvailabilityStatus.UNSUPPORTED_DEVICE) {
    return { value: 'nano unsupported · local rules ready', tone: 'neutral' };
  }
  return { value: 'local rules ready', tone };
}

export function DashboardScreen({
  runtimeStatus,
  aiReady,
  recentAnalyses,
  hasActiveUnsavedReport = false,
  activeReportTitle,
  onResumeActiveReport,
  onTryLiveDemo,
  onStartNewAnalysis,
  onOpenAiSetup,
  onOpenHistory,
  onOpenSettings,
  onSelectAnalysis,
}: DashboardScreenProps) {
  const greeting = getContextualGreeting();
  const stateReadout = formatStateReadout(runtimeStatus);

  return (
    <div className="space-y-8">
      {/* Resume Active Unsaved Investigation Banner */}
      {hasActiveUnsavedReport && onResumeActiveReport && (
        <div className="surface-card p-3.5 sm:px-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-[color-mix(in_srgb,var(--accent-primary)_38%,transparent)] bg-[var(--accent-soft)]">
          <div className="space-y-0.5 min-w-0">
            <div className="text-xs font-mono text-[var(--accent-primary)]">
              Active unsaved investigation
            </div>
            <div className="text-sm font-semibold text-[var(--text-primary)] truncate">
              {activeReportTitle || 'Diagnosis report ready to inspect or save'}
            </div>
          </div>
          <Button size="sm" onClick={onResumeActiveReport} className="shrink-0">
            <span>Resume report</span>
            <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
          </Button>
        </div>
      )}

      {/* Primary Hero Section with faint dot-grid header background */}
      <section className="relative overflow-hidden -mx-4 px-4 sm:-mx-6 sm:px-6 lg:-mx-8 lg:px-8 -mt-5 lg:-mt-8 pt-6 lg:pt-9 pb-2 space-y-5">
        <div className="logan-dots absolute inset-x-0 top-0 h-[260px]" aria-hidden="true" />

        <div className="relative space-y-2 max-w-2xl">
          <p className="font-mono text-xs text-[var(--text-muted)]">{greeting}</p>
          <h1 className="font-display text-[26px] sm:text-[32px] font-semibold tracking-[-0.03em] leading-[1.14] text-balance text-[var(--text-primary)]">
            Understand what broke.
          </h1>
          <p className="text-sm sm:text-[15px] text-[var(--text-secondary)] max-w-xl leading-relaxed">
            Analyze logs privately and get actionable debugging insights.
          </p>
        </div>

        <div className="relative flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center gap-2.5">
          <Button size="lg" onClick={onStartNewAnalysis} className="w-full sm:w-auto">
            <span>Investigate logs</span>
            <ArrowRight className="w-4 h-4" aria-hidden="true" />
          </Button>
          {onTryLiveDemo && (
            <Button
              size="lg"
              variant="secondary"
              onClick={onTryLiveDemo}
              className="w-full sm:w-auto"
            >
              <Play className="w-3.5 h-3.5 text-[var(--accent-primary)]" aria-hidden="true" />
              <span>Try instant demo</span>
            </Button>
          )}
          <div className="grid grid-cols-2 sm:flex items-center gap-2.5">
            {!aiReady && (
              <Button
                size="lg"
                variant="secondary"
                onClick={onOpenAiSetup}
                className="w-full sm:w-auto px-2.5 sm:px-5 text-xs sm:text-sm"
              >
                <Sparkles className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" aria-hidden="true" />
                <span>Set up AI runtime</span>
              </Button>
            )}
            <Button
              size="lg"
              variant="secondary"
              onClick={onOpenHistory}
              className={`w-full sm:w-auto px-2.5 sm:px-5 text-xs sm:text-sm ${aiReady ? 'col-span-2 sm:col-span-1' : ''}`}
            >
              <Clock className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" aria-hidden="true" />
              <span>View history</span>
            </Button>
          </div>
        </div>
      </section>

      {/* Runtime Status & Terminal Readout (engine & state derived from RuntimeStatus) */}
      <section aria-label="Local AI runtime status" className="space-y-3">
        <SectionHeader
          title="Runtime"
          right={
            <Button
              size="sm"
              variant={aiReady ? 'secondary' : 'primary'}
              onClick={aiReady ? onOpenSettings : onOpenAiSetup}
            >
              <SlidersHorizontal className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{aiReady ? 'Model & privacy' : 'Set up AI'}</span>
            </Button>
          }
        />

        <div className="surface-card p-4 space-y-3.5">
          <StatusIndicator status={runtimeStatus} />
          <TermReadout>
            <TermRow
              label="engine"
              value={formatEngineReadout(runtimeStatus)}
              dotTone={stateReadout.tone}
            />
            <TermRow
              label="state"
              value={stateReadout.value}
              dotTone={stateReadout.tone}
            />
          </TermReadout>
        </div>
      </section>

      {/* Recent Analyses Section */}
      <section aria-labelledby="recent-analyses-heading" className="space-y-3">
        <SectionHeader
          id="recent-analyses-heading"
          title="Recent analyses"
          right={
            recentAnalyses.length > 0 ? (
              <button
                type="button"
                onClick={onOpenHistory}
                className="min-h-[36px] max-md:min-h-[44px] inline-flex items-center gap-1 rounded-[7px] px-2.5 text-xs font-medium text-[var(--accent-primary)] hover:bg-[var(--bg-elevated)] active:bg-[var(--bg-elevated)] logan-focus-ring cursor-pointer transition-colors"
              >
                <span>View all</span>
                <ChevronRight className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            ) : undefined
          }
        />

        {recentAnalyses.length === 0 ? (
          <EmptyState
            icon={<FileSearch className="w-5 h-5" aria-hidden="true" />}
            title="No saved analyses yet"
            description="Paste an application log or stack trace to scan for sensitive tokens locally and generate a structured diagnostic report."
            actionLabel="Analyze logs"
            onAction={onStartNewAnalysis}
          />
        ) : (
          <div className="surface-list divide-y divide-[var(--border-subtle)]">
            {recentAnalyses.slice(0, 5).map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectAnalysis(item)}
                className="w-full px-4 py-3.5 min-h-[64px] text-left hover:bg-[var(--bg-elevated)]/60 active:bg-[var(--bg-elevated)] transition-colors flex items-center justify-between gap-3 cursor-pointer logan-focus-ring"
              >
                <div className="min-w-0 space-y-1.5 flex-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-semibold text-[var(--text-primary)] truncate">
                      {item.title}
                    </span>
                    <span className="font-mono text-[11px] text-[var(--text-muted)] tabular-nums shrink-0">
                      {formatRelativeOrDate(item.createdAt)}
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-[var(--text-secondary)]">
                    <SeverityBadge severity={item.severity} />
                    <span className="font-mono text-[11.5px]">{item.category}</span>
                    <span aria-hidden="true" className="text-[var(--text-muted)]">
                      ·
                    </span>
                    <span className="font-mono text-[11.5px] text-[var(--text-muted)]">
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
