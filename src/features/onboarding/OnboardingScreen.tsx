import { ShieldCheck, Lock, Cpu, EyeOff, ArrowRight } from 'lucide-react';
import { RuntimeAvailabilityStatus, type RuntimeStatus } from '../../core/domain/types';
import { Button } from '../../components/ui/Button';

interface OnboardingScreenProps {
  runtimeStatus: RuntimeStatus | null;
  onComplete: () => void;
}

function formatRuntimeSummary(status: RuntimeStatus | null): string {
  if (!status) return 'Checking local AI runtime availability...';
  switch (status.availability) {
    case RuntimeAvailabilityStatus.AVAILABLE:
      return `Gemini Nano ready on this device (${status.modelName || 'on-device'}).`;
    case RuntimeAvailabilityStatus.DOWNLOAD_REQUIRED:
      return 'Gemini Nano is supported and can be downloaded optionally in Settings.';
    case RuntimeAvailabilityStatus.DOWNLOADING:
      return 'Gemini Nano model is downloading in the background.';
    case RuntimeAvailabilityStatus.DETERMINISTIC_ONLY:
    case RuntimeAvailabilityStatus.UNSUPPORTED_DEVICE:
      return status.platform === 'browser-preview'
        ? 'Browser preview active — Gemini Nano requires a supported Android device. Deterministic local parsing and redaction are ready.'
        : 'Device does not support Gemini Nano. Deterministic local analysis is ready.';
    case RuntimeAvailabilityStatus.TEMPORARILY_UNAVAILABLE:
      return 'Local AI temporarily unavailable. Deterministic local analysis is ready.';
  }
}

export function OnboardingScreen({ runtimeStatus, onComplete }: OnboardingScreenProps) {
  return (
    <div className="min-h-dvh bg-[var(--bg-canvas)] text-[var(--text-primary)] flex flex-col justify-center px-5 py-8 sm:py-12 pt-safe pb-safe">
      <div className="w-full max-w-lg mx-auto space-y-8 sm:space-y-10">
        <div className="flex items-center gap-2 text-sm">
          <ShieldCheck className="w-4 h-4 text-[#0e7c66] dark:text-[#259d84] shrink-0" aria-hidden="true" />
          <span className="font-display font-semibold tracking-tight">logan</span>
          <span className="text-[var(--text-muted)]" aria-hidden="true">·</span>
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
            <Lock className="w-4 h-4 mt-0.5 text-[#0e7c66] dark:text-[#259d84] shrink-0" aria-hidden="true" />
            <div className="space-y-0.5">
              <div className="text-[13px] font-medium text-[var(--text-primary)]">Local-first analysis</div>
              <p className="text-[13px] text-[var(--text-secondary)] leading-relaxed">
                Logs are parsed, fingerprinted, and stored strictly on your device without mandatory accounts or cloud sync.
              </p>
            </div>
          </div>

          <div className="py-3.5 flex items-start gap-3">
            <EyeOff className="w-4 h-4 mt-0.5 text-amber-600 dark:text-amber-400 shrink-0" aria-hidden="true" />
            <div className="space-y-0.5">
              <div className="text-[13px] font-medium text-[var(--text-primary)]">Automatic sensitive-data detection</div>
              <p className="text-[13px] text-[var(--text-secondary)] leading-relaxed">
                Scans locally for API keys, JWTs, database URLs, and credentials with an interactive redaction preview before any AI step.
              </p>
            </div>
          </div>

          <div className="py-3.5 flex items-start gap-3">
            <Cpu className="w-4 h-4 mt-0.5 text-[#0e7c66] dark:text-[#259d84] shrink-0" aria-hidden="true" />
            <div className="space-y-0.5">
              <div className="text-[13px] font-medium text-[var(--text-primary)]">Gemini Nano on supported Android devices</div>
              <p className="text-[13px] text-[var(--text-secondary)] leading-relaxed">
                Runs on-device AI when available, with deterministic local diagnostics everywhere and explicit permission required for hybrid cloud AI.
              </p>
            </div>
          </div>
        </div>

        <div className="space-y-6">
          <Button size="lg" fullWidth onClick={onComplete} className="sm:w-auto">
            <span>Get started</span>
            <ArrowRight className="w-4 h-4" aria-hidden="true" />
          </Button>

          <div className="pt-4 border-t border-[var(--border-subtle)] space-y-1">
            <div className="text-xs font-medium text-[var(--text-primary)]">Local AI availability</div>
            <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
              {formatRuntimeSummary(runtimeStatus)}
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
