import { ArrowRight, Cpu, Download, EyeOff, Lock } from 'lucide-react';
import { RuntimeAvailabilityStatus, type RuntimeStatus } from '../../core/domain/types';
import { Mark, Wordmark } from '../../components/ui/Brand';
import { Button } from '../../components/ui/Button';
import { SectionHeader } from '../../components/ui/SectionHeader';
import { StatusIndicator } from '../../components/ui/StatusIndicator';

interface OnboardingScreenProps {
  runtimeStatus: RuntimeStatus | null;
  downloadProgress: number | null;
  onDownloadModel?: () => void;
  onComplete: () => void;
}

export function OnboardingScreen({
  runtimeStatus,
  downloadProgress,
  onDownloadModel,
  onComplete,
}: OnboardingScreenProps) {
  const canOptionalDownload =
    runtimeStatus?.availability === RuntimeAvailabilityStatus.DOWNLOAD_REQUIRED &&
    Boolean(onDownloadModel);
  const isDownloading =
    downloadProgress !== null ||
    runtimeStatus?.availability === RuntimeAvailabilityStatus.DOWNLOADING;

  return (
    <div className="relative min-h-dvh bg-[var(--bg-canvas)] text-[var(--text-primary)] flex flex-col pt-safe pb-safe px-safe overflow-x-hidden">
      {/* Faint dot-grid exclusively behind the Onboarding header */}
      <div
        aria-hidden="true"
        className="logan-dots pointer-events-none absolute inset-x-0 top-0 h-[300px]"
      />

      <div className="relative z-10 flex-1 flex flex-col justify-center px-5 py-8 sm:py-12">
        <div className="w-full max-w-lg mx-auto space-y-7">
        {/* Identity */}
        <div className="flex flex-wrap items-center gap-2.5">
          <Mark />
          <Wordmark />
          <span className="text-[var(--text-muted)]" aria-hidden="true">
            ·
          </span>
          <span className="font-mono text-xs text-[var(--text-secondary)]">
            Debug smarter. Leak less.
          </span>
        </div>

        {/* Hero copy */}
        <div className="space-y-2.5">
          <h1 className="font-display text-2xl sm:text-[28px] font-semibold tracking-[-0.03em] leading-[1.18] text-balance text-[var(--text-primary)]">
            Your logs. Your device. Your control.
          </h1>
          <p className="text-sm sm:text-[15px] text-[var(--text-secondary)] leading-relaxed">
            Understand errors, detect exposed secrets, and debug with AI while keeping your data
            private by default.
          </p>
        </div>

        {/* 3 Value Pillars */}
        <div className="surface-list">
          <div className="px-4 py-3.5 flex items-start gap-3">
            <div
              className="w-8 h-8 rounded-[8px] border flex items-center justify-center shrink-0 mt-0.5"
              style={{
                backgroundColor: 'color-mix(in srgb, var(--accent-primary) 12%, transparent)',
                borderColor: 'color-mix(in srgb, var(--accent-primary) 28%, transparent)',
                color: 'var(--accent-primary)',
              }}
            >
              <Lock className="w-4 h-4" aria-hidden="true" />
            </div>
            <div className="space-y-0.5 min-w-0">
              <div className="text-[13.5px] font-medium text-[var(--text-primary)]">
                Local-first analysis
              </div>
              <p className="text-xs sm:text-[13px] text-[var(--text-secondary)] leading-relaxed">
                Logs are parsed, fingerprinted, and analyzed on your device without mandatory
                accounts or cloud uploads.
              </p>
            </div>
          </div>

          <div className="px-4 py-3.5 flex items-start gap-3">
            <div
              className="w-8 h-8 rounded-[8px] border flex items-center justify-center shrink-0 mt-0.5"
              style={{
                backgroundColor: 'var(--status-warn-soft)',
                borderColor: 'color-mix(in srgb, var(--status-warn) 30%, transparent)',
                color: 'var(--status-warn)',
              }}
            >
              <EyeOff className="w-4 h-4" aria-hidden="true" />
            </div>
            <div className="space-y-0.5 min-w-0">
              <div className="text-[13.5px] font-medium text-[var(--text-primary)]">
                Automatic sensitive-data detection
              </div>
              <p className="text-xs sm:text-[13px] text-[var(--text-secondary)] leading-relaxed">
                Scans locally for API keys, tokens, credentials, and internal URLs with an
                interactive redaction preview.
              </p>
            </div>
          </div>

          <div className="px-4 py-3.5 flex items-start gap-3">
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
              <div className="text-[13.5px] font-medium text-[var(--text-primary)]">
                Gemini Nano on supported Android devices
              </div>
              <p className="text-xs sm:text-[13px] text-[var(--text-secondary)] leading-relaxed">
                Uses on-device AI when supported, with deterministic local diagnostics everywhere
                and optional consent-gated hybrid inference.
              </p>
            </div>
          </div>
        </div>

        {/* This Device Runtime Status */}
        <section className="space-y-2.5" aria-label="This device">
          <SectionHeader as="h2" title="This device" />
          <div className="surface-card p-4 space-y-3">
            <StatusIndicator status={runtimeStatus} />

            {canOptionalDownload && (
              <div className="pt-1">
                <Button
                  size="md"
                  variant="secondary"
                  disabled={isDownloading}
                  onClick={onDownloadModel}
                  className="w-full sm:w-auto"
                >
                  <Download className="w-4 h-4" aria-hidden="true" />
                  <span>
                    {isDownloading
                      ? `Downloading${downloadProgress !== null ? ` (${downloadProgress}%)` : '...'}`
                      : 'Download model (optional)'}
                  </span>
                </Button>
              </div>
            )}
          </div>
        </section>

        {/* Primary CTA + Privacy Guarantee */}
        <div className="space-y-3 pt-1">
          <Button size="lg" fullWidth onClick={onComplete}>
            <span>Get started</span>
            <ArrowRight className="w-4 h-4" aria-hidden="true" />
          </Button>

          <p className="text-xs text-[var(--text-muted)] leading-relaxed text-center sm:text-left">
            Privacy guarantee: Raw logs and detected secret values stay on your device by default
            and are never sent to external services without explicit permission.
          </p>
        </div>
        </div>
      </div>
    </div>
  );
}
