import { ShieldCheck, Lock, Cpu, EyeOff, ArrowRight, Download } from 'lucide-react';
import { RuntimeAvailabilityStatus, type RuntimeStatus } from '../../core/domain/types';
import { Button } from '../../components/ui/Button';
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
    <div className="min-h-dvh bg-[var(--bg-canvas)] text-[var(--text-primary)] flex flex-col justify-center px-5 py-8 sm:py-12 pt-safe pb-safe">
      <div className="w-full max-w-lg mx-auto space-y-8">
        <div className="flex items-center gap-2 text-sm">
          <ShieldCheck
            className="w-4 h-4 text-[#0e7c66] dark:text-[#259d84] shrink-0"
            aria-hidden="true"
          />
          <span className="font-display font-semibold tracking-tight">logan</span>
          <span className="text-[var(--text-muted)]" aria-hidden="true">
            ·
          </span>
          <span className="text-xs text-[var(--text-secondary)]">Debug smarter. Leak less.</span>
        </div>

        <div className="space-y-3">
          <h1 className="font-display text-2xl sm:text-[28px] font-semibold tracking-[-0.025em] leading-[1.2] text-balance">
            Your logs. Your device. Your control.
          </h1>
          <p className="text-sm sm:text-[15px] text-[var(--text-secondary)] leading-relaxed">
            Understand errors, detect exposed secrets, and debug with AI while keeping your data private by default.
          </p>
        </div>

        <div className="divide-y divide-[var(--border-subtle)] border-y border-[var(--border-subtle)]">
          <div className="py-3.5 flex items-start gap-3">
            <Lock
              className="w-4 h-4 mt-0.5 text-[#0e7c66] dark:text-[#259d84] shrink-0"
              aria-hidden="true"
            />
            <div className="space-y-0.5">
              <div className="text-[13px] font-medium text-[var(--text-primary)]">
                Local-first analysis
              </div>
              <p className="text-[13px] text-[var(--text-secondary)] leading-relaxed">
                Logs are parsed, fingerprinted, and analyzed on your device without mandatory accounts or cloud uploads.
              </p>
            </div>
          </div>

          <div className="py-3.5 flex items-start gap-3">
            <EyeOff
              className="w-4 h-4 mt-0.5 text-amber-600 dark:text-amber-400 shrink-0"
              aria-hidden="true"
            />
            <div className="space-y-0.5">
              <div className="text-[13px] font-medium text-[var(--text-primary)]">
                Automatic sensitive-data detection
              </div>
              <p className="text-[13px] text-[var(--text-secondary)] leading-relaxed">
                Scans locally for API keys, tokens, credentials, and internal URLs with an interactive redaction preview.
              </p>
            </div>
          </div>

          <div className="py-3.5 flex items-start gap-3">
            <Cpu
              className="w-4 h-4 mt-0.5 text-[#0e7c66] dark:text-[#259d84] shrink-0"
              aria-hidden="true"
            />
            <div className="space-y-0.5">
              <div className="text-[13px] font-medium text-[var(--text-primary)]">
                Gemini Nano on supported Android devices
              </div>
              <p className="text-[13px] text-[var(--text-secondary)] leading-relaxed">
                Uses on-device AI when supported, with deterministic local diagnostics everywhere and optional consent-gated hybrid inference.
              </p>
            </div>
          </div>
        </div>

        <div className="space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center gap-2.5">
            <Button size="lg" fullWidth onClick={onComplete} className="sm:w-auto">
              <span>Get started</span>
              <ArrowRight className="w-4 h-4" aria-hidden="true" />
            </Button>

            {canOptionalDownload && (
              <Button
                size="lg"
                variant="secondary"
                disabled={isDownloading}
                onClick={onDownloadModel}
                className="sm:w-auto"
              >
                <Download className="w-4 h-4" aria-hidden="true" />
                <span>
                  {isDownloading
                    ? `Downloading${downloadProgress !== null ? ` (${downloadProgress}%)` : '...'}`
                    : 'Download model (optional)'}
                </span>
              </Button>
            )}
          </div>

          <div className="pt-4 border-t border-[var(--border-subtle)] space-y-3">
            <StatusIndicator status={runtimeStatus} />
            <p className="text-xs text-[var(--text-muted)] leading-relaxed">
              Privacy guarantee: Raw logs and detected secret values stay on your device by default and are never sent to external services without explicit permission.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
