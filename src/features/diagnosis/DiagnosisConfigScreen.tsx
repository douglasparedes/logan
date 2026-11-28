import { Lock, Cloud, ArrowLeft, AlertCircle } from 'lucide-react';
import {
  DEFAULT_REMOTE_AI_CONFIG,
  InferenceMode,
  RuntimeAvailabilityStatus,
  type RuntimeStatus,
} from '../../core/domain/types';
import { Alert } from '../../components/feedback/Alert';
import { Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';

interface DiagnosisConfigScreenProps {
  selectedMode: InferenceMode;
  explicitCloudConsent: boolean;
  cloudFallbackPermitted: boolean;
  hasGeminiApiKey: boolean;
  runtimeStatus: RuntimeStatus | null;
  activeRedactionCount: number;
  restoredCount: number;
  falsePositiveCount: number;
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
  hasGeminiApiKey,
  runtimeStatus,
  activeRedactionCount,
  restoredCount,
  falsePositiveCount,
  onSelectMode,
  onToggleCloudConsent,
  onOpenSettings,
  onBackToReview,
  onRunAnalysis,
}: DiagnosisConfigScreenProps) {
  const isLocalOnly = selectedMode === InferenceMode.LOCAL_ONLY;
  const isHybrid = selectedMode === InferenceMode.HYBRID_ALLOWED;
  const nanoAvailable = runtimeStatus?.availability === RuntimeAvailabilityStatus.AVAILABLE;
  const gemmaFallbackReady =
    runtimeStatus?.availability === RuntimeAvailabilityStatus.FALLBACK_MODEL_READY ||
    Boolean(runtimeStatus?.localMediaPipeReady);
  const isAndroid = runtimeStatus?.platform === 'android-capacitor';
  const activeCloudModel =
    runtimeStatus?.remoteModelName || DEFAULT_REMOTE_AI_CONFIG.cloudModelName;

  const primaryDisabled = isHybrid && (!cloudFallbackPermitted || !explicitCloudConsent);

  const localSubtitle = nanoAvailable
    ? isAndroid
      ? 'Uses on-device Gemini Nano (Android AICore). Log content never leaves this device.'
      : 'Uses Chrome Built-in Gemini Nano locally. Log content never leaves this browser.'
    : gemmaFallbackReady
      ? `AICore Gemini Nano is unsupported on this device; runs local Gemma 3 1B via MediaPipe (${runtimeStatus?.localMediaPipeBackend || 'GPU/CPU'}) 100% offline.`
      : 'On-device AI model unavailable; provides instant deterministic local diagnostic insights without sending logs anywhere.';

  const localBadge = nanoAvailable
    ? isAndroid
      ? 'Gemini Nano · AICore'
      : 'Gemini Nano · Chrome'
    : gemmaFallbackReady
      ? 'Gemma 3 1B · Local'
      : 'Deterministic local';

  const hybridBadge = runtimeStatus?.hybridAvailable
    ? `Firebase AI · ${activeCloudModel}`
    : hasGeminiApiKey
      ? activeCloudModel
      : 'Permission required';

  return (
    <div className="space-y-6">
      <div className="space-y-1">
        <h1 className="font-display text-xl sm:text-2xl font-semibold">AI diagnosis mode</h1>
        <p className="text-sm text-[var(--text-secondary)] leading-relaxed">
          Sanitized log ready ({activeRedactionCount} masked
          {restoredCount > 0 ? `, ${restoredCount} local-only` : ''}
          {falsePositiveCount > 0 ? `, ${falsePositiveCount} false positive` : ''}).
        </p>
      </div>

      <div role="radiogroup" aria-label="AI diagnosis mode" className="space-y-3">
        {/* Option 1: Local only */}
        <button
          type="button"
          role="radio"
          aria-checked={isLocalOnly}
          onClick={() => onSelectMode(InferenceMode.LOCAL_ONLY)}
          className={`w-full text-left p-4 rounded-md border transition-colors cursor-pointer flex items-start gap-3.5 ${
            isLocalOnly
              ? 'border-[#0e7c66] dark:border-[#259d84] bg-[#0e7c66]/[0.05] dark:bg-[#259d84]/[0.07]'
              : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] hover:bg-[var(--bg-elevated)]/40'
          }`}
        >
          <span
            aria-hidden="true"
            className={`mt-1 w-4 h-4 rounded-full border flex items-center justify-center shrink-0 ${
              isLocalOnly
                ? 'border-[#0e7c66] dark:border-[#259d84]'
                : 'border-[var(--border-strong)]'
            }`}
          >
            {isLocalOnly && (
              <span className="w-2 h-2 rounded-full bg-[#0e7c66] dark:bg-[#259d84]" />
            )}
          </span>
          <div className="space-y-1.5 min-w-0 flex-1">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5">
                <Lock
                  className="w-4 h-4 text-[#0e7c66] dark:text-[#259d84] shrink-0"
                  aria-hidden="true"
                />
                <span className="text-sm font-semibold text-[var(--text-primary)]">Local only</span>
              </div>
              <Badge tone="accent">{localBadge}</Badge>
            </div>
            <p className="text-xs sm:text-sm text-[var(--text-secondary)] leading-relaxed">
              {localSubtitle}
            </p>
          </div>
        </button>

        {/* Option 2: Hybrid analysis */}
        <button
          type="button"
          role="radio"
          aria-checked={isHybrid}
          onClick={() => onSelectMode(InferenceMode.HYBRID_ALLOWED)}
          className={`w-full text-left p-4 rounded-md border transition-colors cursor-pointer flex items-start gap-3.5 ${
            isHybrid
              ? 'border-[#0e7c66] dark:border-[#259d84] bg-[#0e7c66]/[0.05] dark:bg-[#259d84]/[0.07]'
              : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] hover:bg-[var(--bg-elevated)]/40'
          }`}
        >
          <span
            aria-hidden="true"
            className={`mt-1 w-4 h-4 rounded-full border flex items-center justify-center shrink-0 ${
              isHybrid
                ? 'border-[#0e7c66] dark:border-[#259d84]'
                : 'border-[var(--border-strong)]'
            }`}
          >
            {isHybrid && (
              <span className="w-2 h-2 rounded-full bg-[#0e7c66] dark:bg-[#259d84]" />
            )}
          </span>
          <div className="space-y-1.5 min-w-0 flex-1">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5">
                <Cloud
                  className="w-4 h-4 text-[var(--text-secondary)] shrink-0"
                  aria-hidden="true"
                />
                <span className="text-sm font-semibold text-[var(--text-primary)]">
                  Hybrid analysis
                </span>
              </div>
              <Badge tone="neutral" mono>
                {hybridBadge}
              </Badge>
            </div>
            <p className="text-xs sm:text-sm text-[var(--text-secondary)] leading-relaxed">
              Uses sanitized content only. Prefers on-device Gemini Nano via Firebase AI Logic and can fall back to cloud Gemini with your explicit permission below, reporting the actual inference source afterward.
            </p>
          </div>
        </button>
      </div>

      {isHybrid && (
        <div className="surface-card p-4 space-y-3">
          {!cloudFallbackPermitted ? (
            <div className="space-y-3">
              <div className="flex items-start gap-2.5 text-xs sm:text-sm text-amber-700 dark:text-amber-400">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                <span className="leading-relaxed">
                  Cloud fallback permission is disabled in Privacy settings. Enable it in Settings or run Local only.
                </span>
              </div>
              <Button variant="secondary" size="sm" onClick={onOpenSettings}>
                Open Privacy settings
              </Button>
            </div>
          ) : (
            <>
              {!runtimeStatus?.hybridAvailable && !hasGeminiApiKey && (
                <Alert tone="warning">
                  Connect Firebase AI Logic or a Gemini API key in AI Options to run cloud-backed Hybrid inference, or select Local only.
                </Alert>
              )}

              {restoredCount > 0 && (
                <Alert tone="info">
                  {restoredCount} locally inspected secret{restoredCount === 1 ? ' is' : 's are'} automatically re-masked before sending the cloud payload.
                </Alert>
              )}

              {falsePositiveCount > 0 && (
                <Alert tone="warning">
                  You marked {falsePositiveCount} item{falsePositiveCount === 1 ? '' : 's'} as not a secret (false positive); {falsePositiveCount === 1 ? 'it' : 'they'} will remain unmasked in the sanitized payload.
                </Alert>
              )}

              <label className="flex items-start gap-3 py-1 cursor-pointer min-h-[44px]">
                <input
                  type="checkbox"
                  checked={explicitCloudConsent}
                  onChange={(e) => onToggleCloudConsent(e.target.checked)}
                  className="mt-0.5 w-5 h-5 rounded accent-[#0e7c66] dark:accent-[#259d84] shrink-0"
                />
                <span className="text-xs sm:text-sm text-[var(--text-primary)] leading-relaxed">
                  I permit sending only the sanitized log content for this hybrid diagnosis request.
                </span>
              </label>
            </>
          )}
        </div>
      )}

      {/* Desktop action footer */}
      <div className="hidden md:flex items-center justify-between gap-2.5 pt-2 border-t border-[var(--border-subtle)]">
        <Button variant="secondary" size="md" onClick={onBackToReview}>
          <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
          <span>Back to review</span>
        </Button>
        <Button size="md" disabled={primaryDisabled} onClick={onRunAnalysis}>
          <span>{isLocalOnly ? 'Analyze privately' : 'Continue with hybrid analysis'}</span>
        </Button>
      </div>

      {/* Mobile sticky bottom action bar */}
      <div className="md:hidden fixed bottom-0 left-0 right-0 z-40 bg-[var(--bg-surface)] border-t border-[var(--border-subtle)] px-4 pt-2.5 pb-[calc(0.625rem+env(safe-area-inset-bottom,0px))] flex items-center gap-2">
        <Button variant="secondary" size="md" onClick={onBackToReview}>
          <ArrowLeft className="w-4 h-4" aria-hidden="true" />
          <span>Back</span>
        </Button>
        <Button size="md" disabled={primaryDisabled} onClick={onRunAnalysis} className="flex-1">
          <span>{isLocalOnly ? 'Analyze privately' : 'Continue with hybrid analysis'}</span>
        </Button>
      </div>
    </div>
  );
}
