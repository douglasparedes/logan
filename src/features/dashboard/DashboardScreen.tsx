import { ArrowRight, Cpu, FileSearch, History, ShieldCheck, Sparkles } from 'lucide-react';
import {
  RuntimeAvailabilityStatus,
  type RuntimeStatus,
  type SavedAnalysis,
} from '../../core/domain/types';
import { Button } from '../../components/ui/Button';
import { EmptyState } from '../../components/ui/EmptyState';
import {
  SeverityText,
  formatInferenceSource,
  formatRelativeOrDate,
} from '../../components/ui/SeverityLabel';

interface DashboardScreenProps {
  runtimeStatus: RuntimeStatus | null;
  aiReady: boolean;
  hasGeminiApiKey: boolean;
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

function getRuntimeLabel(status: RuntimeStatus | null): { title: string; detail: string } {
  if (!status) {
    return {
      title: 'Checking local AI runtime',
      detail: 'Inspecting device capabilities for Gemini Nano and deterministic analysis.',
    };
  }
  switch (status.availability) {
    case RuntimeAvailabilityStatus.AVAILABLE:
      return {
        title: 'Gemini Nano available',
        detail: `On-device model ${status.modelName || 'ready'} can diagnose sanitized logs offline.`,
      };
    case RuntimeAvailabilityStatus.DOWNLOAD_REQUIRED:
      return {
        title: 'Model download required',
        detail: 'Gemini Nano is supported on this Android device. Download in Settings or use deterministic local analysis now.',
      };
    case RuntimeAvailabilityStatus.DOWNLOADING:
      return {
        title: 'Model downloading',
        detail: `Preparing on-device model (${status.downloadProgressPercent ?? 0}%). Deterministic local analysis remains available.`,
      };
    case RuntimeAvailabilityStatus.UNSUPPORTED_DEVICE:
      return {
        title: 'Device not supported for Gemini Nano',
        detail: 'Deterministic local analysis is available offline; hybrid cloud AI requires explicit permission.',
      };
    case RuntimeAvailabilityStatus.TEMPORARILY_UNAVAILABLE:
      return {
        title: 'Local AI temporarily unavailable',
        detail: 'Deterministic local analysis is active while AICore recovers.',
      };
    case RuntimeAvailabilityStatus.DETERMINISTIC_ONLY:
      return {
        title: 'Deterministic local analysis available',
        detail: status.statusMessage,
      };
  }
}

export function DashboardScreen({
  runtimeStatus,
  aiReady,
  hasGeminiApiKey,
  recentAnalyses,
  onStartNewAnalysis,
  onOpenAiSetup,
  onOpenHistory,
  onOpenSettings,
  onSelectAnalysis,
}: DashboardScreenProps) {
  const runtimeCopy = getRuntimeLabel(runtimeStatus);

  return (
    <div className="space-y-10">
      <section className="space-y-5">
        <div className="space-y-1.5">
          <p className="text-xs font-medium text-[var(--text-muted)]">{getContextualGreeting()}</p>
          <h1 className="font-display text-2xl sm:text-[28px] font-semibold tracking-[-0.025em] leading-[1.2] text-balance">
            Understand what broke.
          </h1>
          <p className="text-sm sm:text-[15px] text-[var(--text-secondary)] max-w-lg leading-relaxed">
            Analyze logs privately and get actionable debugging insights.
          </p>
        </div>

        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
          {aiReady ? (
            <Button size="md" onClick={onStartNewAnalysis}>
              <span>Analyze logs</span>
              <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
            </Button>
          ) : (
            <Button size="md" onClick={onOpenAiSetup}>
              <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Set up AI to analyze</span>
            </Button>
          )}
          <Button size="md" variant="secondary" onClick={onOpenHistory}>
            <History className="w-3.5 h-3.5" aria-hidden="true" />
            <span>View history</span>
          </Button>
        </div>
      </section>

      <section
        aria-label="Local AI availability"
        className="py-4 border-y border-[var(--border-subtle)] flex flex-col sm:flex-row sm:items-center justify-between gap-3"
      >
        <div className="flex items-start gap-2.5 min-w-0">
          <Cpu className="w-4 h-4 mt-0.5 text-[#0e7c66] dark:text-[#259d84] shrink-0" aria-hidden="true" />
          <div className="space-y-0.5 min-w-0">
            <div className="text-[13px] font-medium text-[var(--text-primary)]">
              {!aiReady
                ? 'AI setup required before analysis'
                : hasGeminiApiKey && runtimeStatus?.availability !== RuntimeAvailabilityStatus.AVAILABLE
                  ? 'Gemini API connected (gemini-2.5-flash)'
                  : runtimeCopy.title}
            </div>
            <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
              {!aiReady
                ? 'Connect On-Device Gemini Nano or a Gemini API key to enable real AI log diagnostics.'
                : hasGeminiApiKey && runtimeStatus?.availability !== RuntimeAvailabilityStatus.AVAILABLE
                  ? 'Sanitized logs are analyzed using your encrypted Gemini API key with explicit permission.'
                  : runtimeCopy.detail}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2 w-full sm:w-auto sm:self-center">
          <Button
            variant={aiReady ? 'secondary' : 'primary'}
            size="sm"
            onClick={aiReady ? onOpenSettings : onOpenAiSetup}
            className="w-full sm:w-auto"
          >
            {aiReady ? 'Model & privacy' : 'Set up AI'}
          </Button>
        </div>
      </section>

      <section aria-labelledby="recent-analyses-heading" className="space-y-3">
        <div className="flex items-center justify-between gap-4">
          <h2 id="recent-analyses-heading" className="text-sm font-medium text-[var(--text-primary)]">
            Recent analyses
          </h2>
          {recentAnalyses.length > 0 && (
            <button
              type="button"
              onClick={onOpenHistory}
              className="min-h-[40px] sm:min-h-0 inline-flex items-center rounded px-1 -mr-1 text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0e7c66] dark:focus-visible:ring-[#259d84] transition-colors whitespace-nowrap cursor-pointer"
            >
              All history
            </button>
          )}
        </div>

        {recentAnalyses.length === 0 ? (
          <EmptyState
            icon={<FileSearch className="w-5 h-5" aria-hidden="true" />}
            title="No saved analyses yet"
            description="Paste an application log or import a .log file to scan for sensitive data and generate a structured diagnosis locally."
            actionLabel="Start first analysis"
            onAction={onStartNewAnalysis}
          />
        ) : (
          <div className="border-y border-[var(--border-subtle)] divide-y divide-[var(--border-subtle)]">
            {recentAnalyses.slice(0, 5).map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectAnalysis(item)}
                className="w-full text-left py-3.5 sm:px-2 sm:-mx-2 rounded-md hover:bg-[var(--bg-elevated)]/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0e7c66] dark:focus-visible:ring-[#259d84] transition-colors flex flex-col sm:flex-row sm:items-center justify-between gap-1.5 cursor-pointer"
              >
                <div className="min-w-0 space-y-0.5">
                  <div className="text-[13px] font-medium text-[var(--text-primary)] truncate">
                    {item.title}
                  </div>
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-[var(--text-secondary)]">
                    <span>{item.category}</span>
                    <span aria-hidden="true">·</span>
                    <SeverityText severity={item.severity} />
                    <span aria-hidden="true">·</span>
                    <span>{formatInferenceSource(item.inferenceSource)}</span>
                  </div>
                </div>
                <div className="text-xs text-[var(--text-muted)] tabular-nums whitespace-nowrap shrink-0">
                  {formatRelativeOrDate(item.createdAt)}
                </div>
              </button>
            ))}
          </div>
        )}

        <div className="flex items-center gap-2 text-xs text-[var(--text-muted)] pt-2">
          <ShieldCheck className="w-3.5 h-3.5 text-[#0e7c66] dark:text-[#259d84] shrink-0" aria-hidden="true" />
          <span>All log parsing, secret detection, and saved history remain on this device by default.</span>
        </div>
      </section>
    </div>
  );
}
