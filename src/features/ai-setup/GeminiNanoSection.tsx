import { CheckCircle2, Cpu, Download, ExternalLink, RefreshCw } from 'lucide-react';
import {
  RuntimeAvailabilityStatus,
  type RuntimeStatus,
} from '../../core/domain/types';
import { Alert } from '../../components/feedback/Alert';
import { Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';

interface GeminiNanoSectionProps {
  isAndroid: boolean;
  runtimeStatus: RuntimeStatus | null;
  nanoAvailable: boolean;
  nanoDownloadable: boolean;
  nanoDownloading: boolean;
  nanoProgress: number;
  showAiCoreTroubleshooting: boolean;
  isWarmingUp: boolean;
  isRefreshing: boolean;
  onDownloadAndPrepare: () => void;
  onWarmUp: () => void;
  onRefresh: () => void;
  onOpenAiCorePlayStore: () => Promise<void> | void;
}

function getNanoBadge(availability?: RuntimeAvailabilityStatus): {
  label: string;
  tone: 'ok' | 'warning' | 'neutral';
} {
  switch (availability) {
    case RuntimeAvailabilityStatus.AVAILABLE:
      return { label: 'Gemini Nano ready', tone: 'ok' };
    case RuntimeAvailabilityStatus.DOWNLOAD_REQUIRED:
      return { label: 'Download available', tone: 'warning' };
    case RuntimeAvailabilityStatus.DOWNLOADING:
      return { label: 'Downloading Nano', tone: 'warning' };
    case RuntimeAvailabilityStatus.TEMPORARILY_UNAVAILABLE:
      return { label: 'AICore initializing', tone: 'warning' };
    case RuntimeAvailabilityStatus.UNSUPPORTED_DEVICE:
    case RuntimeAvailabilityStatus.FALLBACK_MODEL_READY:
    case RuntimeAvailabilityStatus.FALLBACK_MODEL_DOWNLOADING:
      return { label: 'Nano unsupported', tone: 'neutral' };
    case RuntimeAvailabilityStatus.DETERMINISTIC_ONLY:
    default:
      return { label: 'Unavailable in browser', tone: 'neutral' };
  }
}

export function GeminiNanoSection({
  isAndroid,
  runtimeStatus,
  nanoAvailable,
  nanoDownloadable,
  nanoDownloading,
  nanoProgress,
  showAiCoreTroubleshooting,
  isWarmingUp,
  isRefreshing,
  onDownloadAndPrepare,
  onWarmUp,
  onRefresh,
  onOpenAiCorePlayStore,
}: GeminiNanoSectionProps) {
  const nanoBadge = getNanoBadge(runtimeStatus?.availability);

  return (
    <section aria-labelledby="setup-nano-heading" className="surface-card p-4 sm:p-5 space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-2.5">
        <div className="flex items-start gap-3 min-w-0">
          <div
            className="w-8 h-8 rounded-[8px] border flex items-center justify-center shrink-0 mt-0.5"
            style={{
              backgroundColor: 'color-mix(in srgb, var(--accent-primary) 12%, transparent)',
              borderColor: 'color-mix(in srgb, var(--accent-primary) 28%, transparent)',
              color: 'var(--accent-primary)',
            }}
          >
            <Cpu className="w-4 h-4" aria-hidden="true" />
          </div>
          <div className="space-y-0.5 min-w-0">
            <h2 id="setup-nano-heading" className="text-sm font-semibold text-[var(--text-primary)]">
              {isAndroid
                ? 'Option 1 · On-Device Gemini Nano (Android AICore)'
                : 'Option 1 · On-Device Gemini Nano (Chrome Built-in AI)'}
            </h2>
            <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
              {isAndroid
                ? 'Uses Android AICore via ML Kit GenAI Prompt API — 0 MB app overhead and works 100% offline.'
                : 'Uses Chrome Built-in Gemini Nano via Firebase AI Logic (ONLY_ON_DEVICE).'}
            </p>
          </div>
        </div>
        <Badge tone={nanoBadge.tone}>{nanoBadge.label}</Badge>
      </div>

      <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
        {runtimeStatus?.statusMessage || 'Checking Gemini Nano runtime availability...'}
      </p>

      {showAiCoreTroubleshooting && (
        <Alert tone="info" title="Supported flagship phone troubleshooting">
          <div className="space-y-2.5">
            <p>
              On supported Pixel, Galaxy, or Snapdragon 8 Gen 3+ phones, open{' '}
              <strong>Settings → Developer options → AICore Settings</strong>, enable{' '}
              <strong>AICore Persistent</strong>, and ensure Android AICore is updated on Google
              Play over Wi-Fi.
            </p>
            <Button size="sm" variant="secondary" onClick={() => onOpenAiCorePlayStore()}>
              <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Update Android AICore on Play Store</span>
            </Button>
          </div>
        </Alert>
      )}

      {nanoDownloading && (
        <div className="space-y-1.5" aria-live="polite">
          <div className="flex items-center justify-between text-xs text-[var(--text-secondary)] tabular-nums">
            <span>Downloading AICore Gemini Nano weights...</span>
            <span className="font-mono">{nanoProgress}%</span>
          </div>
          <div className="logan-pbar" aria-label={`Download ${nanoProgress}%`}>
            <div className="logan-pbar-fill" style={{ width: `${Math.max(4, nanoProgress)}%` }} />
          </div>
        </div>
      )}

      <div className="flex flex-wrap items-center gap-2">
        {nanoDownloadable && (
          <Button size="sm" disabled={nanoDownloading} onClick={onDownloadAndPrepare}>
            <Download className="w-3.5 h-3.5" aria-hidden="true" />
            <span>{nanoDownloading ? 'Downloading...' : 'Download Gemini Nano'}</span>
          </Button>
        )}

        {nanoAvailable && (
          <Button size="sm" variant="secondary" disabled={isWarmingUp} onClick={onWarmUp}>
            <CheckCircle2 className="w-3.5 h-3.5 text-[var(--status-ok)]" aria-hidden="true" />
            <span>{isWarmingUp ? 'Warming up...' : 'Warm up Gemini Nano'}</span>
          </Button>
        )}

        <Button size="sm" variant="secondary" disabled={isRefreshing} onClick={onRefresh}>
          <RefreshCw
            className={`w-3.5 h-3.5 ${isRefreshing ? 'animate-spin motion-reduce:animate-none' : ''}`}
            aria-hidden="true"
          />
          <span>{isRefreshing ? 'Checking...' : 'Check device'}</span>
        </Button>
      </div>
    </section>
  );
}
