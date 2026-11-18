import { Lock, Cloud, ArrowLeft, AlertCircle } from 'lucide-react';
import {
  InferenceMode,
  RuntimeAvailabilityStatus,
  type RuntimeStatus,
} from '../../core/domain/types';
import { Button } from '../../components/ui/Button';

interface DiagnosisConfigScreenProps {
  selectedMode: InferenceMode;
  explicitCloudConsent: boolean;
  cloudFallbackPermitted: boolean;
  runtimeStatus: RuntimeStatus | null;
  activeRedactionCount: number;
  restoredCount: number;
  onSelectMode: (mode: InferenceMode) => void;
  onToggleCloudConsent: (accepted: boolean) => void;
  onOpenSettings: () => void;
  onBackToReview: () => void;
  onRunAnalysis: () => void;
}

export function DiagnosisConfigScreen({
  selectedMode,
  explicitCloudConsent,
  cloudFallbackPermitted,
  runtimeStatus,
  activeRedactionCount,
  restoredCount,
  onSelectMode,
  onToggleCloudConsent,
  onOpenSettings,
  onBackToReview,
  onRunAnalysis,
}: DiagnosisConfigScreenProps) {
  const isLocalOnly = selectedMode === InferenceMode.LOCAL_ONLY;
  const isHybrid = selectedMode === InferenceMode.HYBRID_ALLOWED;
  const nanoAvailable = runtimeStatus?.availability === RuntimeAvailabilityStatus.AVAILABLE;

  const primaryDisabled = isHybrid && (!cloudFallbackPermitted || !explicitCloudConsent);

  return (
    <div className="space-y-7">
      <div className="space-y-1">
        <h1 className="font-display text-xl sm:text-2xl font-semibold tracking-[-0.02em]">
          Diagnosis mode
        </h1>
        <p className="text-sm text-[var(--text-secondary)]">
          Choose how logan should analyze your sanitized log ({activeRedactionCount} redacted{restoredCount > 0 ? `, ${restoredCount} restored` : ''}).
        </p>
      </div>

      <div
        role="radiogroup"
        aria-label="AI diagnosis mode"
        className="border-y border-[var(--border-subtle)] divide-y divide-[var(--border-subtle)]"
      >
        <button
          type="button"
          role="radio"
          aria-checked={isLocalOnly}
          onClick={() => onSelectMode(InferenceMode.LOCAL_ONLY)}
          className="w-full text-left py-4 px-2 hover:bg-[var(--bg-elevated)]/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#0e7c66] dark:focus-visible:ring-[#259d84] transition-colors cursor-pointer flex items-start gap-3"
        >
          <span
            aria-hidden="true"
            className={`mt-1 w-4 h-4 rounded-full border flex items-center justify-center shrink-0 ${
              isLocalOnly
                ? 'border-[#0e7c66] dark:border-[#259d84]'
                : 'border-[var(--border-subtle)]'
            }`}
          >
            {isLocalOnly && (
              <span className="w-2 h-2 rounded-full bg-[#0e7c66] dark:bg-[#259d84]" />
            )}
          </span>
          <div className="space-y-1 min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
              <Lock className="w-3.5 h-3.5 text-[#0e7c66] dark:text-[#259d84] shrink-0" aria-hidden="true" />
              <span className="text-[13px] font-semibold text-[var(--text-primary)]">Local only</span>
              <span className="text-xs text-[#0e7c66] dark:text-[#259d84] font-medium">
                Default · Offline
              </span>
            </div>
            <p className="text-xs sm:text-[13px] text-[var(--text-secondary)] leading-relaxed">
              {nanoAvailable
                ? 'Uses Gemini Nano on your Android device. Nothing leaves this device.'
                : 'Uses deterministic local log parsing and diagnostic rules on this device. Nothing leaves this device.'}
            </p>
          </div>
        </button>

        <button
          type="button"
          role="radio"
          aria-checked={isHybrid}
          onClick={() => onSelectMode(InferenceMode.HYBRID_ALLOWED)}
          className="w-full text-left py-4 px-2 hover:bg-[var(--bg-elevated)]/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#0e7c66] dark:focus-visible:ring-[#259d84] transition-colors cursor-pointer flex items-start gap-3"
        >
          <span
            aria-hidden="true"
            className={`mt-1 w-4 h-4 rounded-full border flex items-center justify-center shrink-0 ${
              isHybrid
                ? 'border-[#0e7c66] dark:border-[#259d84]'
                : 'border-[var(--border-subtle)]'
            }`}
          >
            {isHybrid && (
              <span className="w-2 h-2 rounded-full bg-[#0e7c66] dark:bg-[#259d84]" />
            )}
          </span>
          <div className="space-y-1 min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
              <Cloud className="w-3.5 h-3.5 text-[var(--text-secondary)] shrink-0" aria-hidden="true" />
              <span className="text-[13px] font-semibold text-[var(--text-primary)]">Hybrid analysis</span>
              <span className="text-xs text-[var(--text-muted)]">
                Sanitized payload only · Permission required
              </span>
            </div>
            <p className="text-xs sm:text-[13px] text-[var(--text-secondary)] leading-relaxed">
              Uses Firebase AI Logic on Android to run Gemini Nano locally when ready or fall back to cloud Gemini with sanitized log content only. Never activates silently.
            </p>
          </div>
        </button>
      </div>

      {isHybrid && (
        <div className="py-3.5 border-b border-[var(--border-subtle)] space-y-3">
          {!cloudFallbackPermitted ? (
            <div className="space-y-2.5">
              <div className="flex items-start gap-2 text-xs text-amber-700 dark:text-amber-400">
                <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" aria-hidden="true" />
                <span className="leading-relaxed">
                  Cloud fallback permission prompts are currently turned off in Privacy settings. Enable them in Settings to permit hybrid cloud analysis, or switch back to Local only.
                </span>
              </div>
              <Button variant="secondary" size="sm" onClick={onOpenSettings}>
                Open Privacy settings
              </Button>
            </div>
          ) : (
            <>
              {!runtimeStatus?.hybridAvailable && (
                <div className="flex items-start gap-2 text-xs text-amber-700 dark:text-amber-400">
                  <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" aria-hidden="true" />
                  <span className="leading-relaxed">
                    Firebase AI Logic hybrid inference requires the native Android Capacitor build with App Check configured. In browser preview, attempting hybrid analysis will report native plugin unavailability and let you switch cleanly to deterministic local rules.
                  </span>
                </div>
              )}

              {restoredCount > 0 && (
                <p className="text-xs text-amber-700 dark:text-amber-400">
                  Note: You restored {restoredCount} previously flagged value{restoredCount === 1 ? '' : 's'}. Review carefully before permitting cloud inference.
                </p>
              )}

              <label className="flex items-start gap-3 py-1 cursor-pointer min-h-[44px]">
                <input
                  type="checkbox"
                  checked={explicitCloudConsent}
                  onChange={(e) => onToggleCloudConsent(e.target.checked)}
                  className="mt-0.5 w-5 h-5 sm:w-4 sm:h-4 rounded accent-[#0e7c66] dark:accent-[#259d84] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0e7c66] dark:focus-visible:ring-[#259d84] shrink-0"
                />
                <span className="text-xs sm:text-[13px] text-[var(--text-primary)] leading-relaxed">
                  I permit sending only the sanitized log text above for cloud AI diagnosis if on-device Gemini Nano is unavailable.
                </span>
              </label>
            </>
          )}
        </div>
      )}

      {/* Desktop action footer */}
      <div className="hidden md:flex items-center justify-between gap-2.5 pt-1">
        <Button variant="secondary" size="md" onClick={onBackToReview}>
          <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
          <span>Back to review</span>
        </Button>
        <Button size="md" disabled={primaryDisabled} onClick={onRunAnalysis}>
          {isLocalOnly ? 'Analyze privately' : 'Continue with hybrid analysis'}
        </Button>
      </div>

      {/* Mobile thumb-reachable bottom action bar */}
      <div className="md:hidden fixed bottom-0 left-0 right-0 z-40 bg-[var(--bg-canvas)]/95 backdrop-blur-sm border-t border-[var(--border-subtle)] px-4 pt-2.5 pb-[calc(0.625rem+env(safe-area-inset-bottom,0px))] flex items-center gap-2">
        <Button variant="secondary" size="md" onClick={onBackToReview}>
          <ArrowLeft className="w-4 h-4" aria-hidden="true" />
          <span>Back</span>
        </Button>
        <Button size="md" disabled={primaryDisabled} onClick={onRunAnalysis} className="flex-1">
          {isLocalOnly ? 'Analyze privately' : 'Continue hybrid'}
        </Button>
      </div>
    </div>
  );
}
