import { useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  ChevronDown,
  ChevronUp,
  Cloud,
  Cpu,
  Download,
  Lock,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import {
  CLOUD_INVESTIGATOR_MODELS,
  CLOUD_MODEL_CARBON,
  CLOUD_MODEL_HYDROGEN,
  DEFAULT_REMOTE_AI_CONFIG,
  InferenceMode,
  RuntimeAvailabilityStatus,
  isCarbonDeepModel,
  type RuntimeStatus,
} from '../../core/domain/types';
import {
  buildEvidenceWorkspace,
  buildInitialCloudTriageBundle,
} from '../../processing';
import { Alert } from '../../components/feedback/Alert';
import { Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';

interface DiagnosisConfigScreenProps {
  selectedMode: InferenceMode;
  explicitCloudConsent: boolean;
  cloudFallbackPermitted: boolean;
  hasGeminiApiKey: boolean;
  preferredCloudModel?: string;
  runtimeStatus: RuntimeStatus | null;
  cloudSafeLog: string;
  sourceName?: string;
  activeRedactionCount: number;
  restoredCount: number;
  falsePositiveCount: number;
  downloadProgress?: number | null;
  onSelectMode: (mode: InferenceMode) => void;
  onSelectCloudModel?: (modelId: string) => void;
  onToggleCloudConsent: (accepted: boolean) => void;
  onPrepareModel?: () => Promise<void> | void;
  onOpenAiSetup: () => void;
  onOpenSettings: () => void;
  onBackToReview: () => void;
  onRunAnalysis: () => void;
}

export function DiagnosisConfigScreen({
  selectedMode,
  explicitCloudConsent,
  cloudFallbackPermitted,
  hasGeminiApiKey,
  preferredCloudModel,
  runtimeStatus,
  cloudSafeLog,
  sourceName,
  activeRedactionCount,
  restoredCount,
  falsePositiveCount,
  downloadProgress = null,
  onSelectMode,
  onSelectCloudModel,
  onToggleCloudConsent,
  onPrepareModel,
  onOpenAiSetup,
  onOpenSettings,
  onBackToReview,
  onRunAnalysis,
}: DiagnosisConfigScreenProps) {
  const [showOutboundPreview, setShowOutboundPreview] = useState(false);
  const [isPreparing, setIsPreparing] = useState(false);

  const isLocalOnly = selectedMode === InferenceMode.LOCAL_ONLY;
  const isCloudMode =
    selectedMode === InferenceMode.CLOUD_ONLY || selectedMode === InferenceMode.HYBRID_ALLOWED;

  const nanoAvailable = runtimeStatus?.availability === RuntimeAvailabilityStatus.AVAILABLE;
  const nanoDownloadable =
    runtimeStatus?.availability === RuntimeAvailabilityStatus.DOWNLOAD_REQUIRED;
  const nanoDownloading =
    runtimeStatus?.availability === RuntimeAvailabilityStatus.DOWNLOADING ||
    downloadProgress !== null;
  const gemmaFallbackReady =
    runtimeStatus?.availability === RuntimeAvailabilityStatus.FALLBACK_MODEL_READY ||
    Boolean(runtimeStatus?.localMediaPipeReady);
  const isAndroid = runtimeStatus?.platform === 'android-capacitor';

  const activeCloudModel =
    preferredCloudModel?.trim() ||
    runtimeStatus?.remoteModelName ||
    DEFAULT_REMOTE_AI_CONFIG.cloudModelName;

  const cloudBackendReady = Boolean(runtimeStatus?.hybridAvailable || hasGeminiApiKey);
  const primaryDisabled =
    isCloudMode && (!cloudFallbackPermitted || !explicitCloudConsent || !cloudBackendReady);

  const outboundPreviewText = useMemo(() => {
    if (!isCloudMode) return '';
    const ws = buildEvidenceWorkspace({
      sourceId: 'src_primary',
      sourceName: sourceName || 'pasted-log.txt',
      sanitizedLog: cloudSafeLog,
    });
    return buildInitialCloudTriageBundle(ws);
  }, [isCloudMode, cloudSafeLog, sourceName]);

  const localSubtitle = nanoAvailable
    ? isAndroid
      ? 'Runs single-pass structured diagnosis strictly on-device via Android AICore Gemini Nano (ONLY_ON_DEVICE). Zero data leaves this phone.'
      : 'Runs single-pass structured diagnosis strictly locally via Chrome Built-in Gemini Nano (ONLY_ON_DEVICE). Zero data leaves this browser.'
    : gemmaFallbackReady
      ? `AICore Gemini Nano is unsupported on this hardware; runs local Gemma 3 1B (${runtimeStatus?.localMediaPipeBackend || 'GPU/CPU'}) 100% offline.`
      : isAndroid
        ? 'Native on-device AI model is not currently ready on this device. Runs instant deterministic local triage 100% offline without uploading logs.'
        : 'Native Android on-device AI is unavailable in browser preview. Runs deterministic local triage 100% offline without simulating Gemini Nano or uploading logs.';

  const localBadge = nanoAvailable
    ? isAndroid
      ? 'Gemini Nano · AICore'
      : 'Gemini Nano · Chrome'
    : gemmaFallbackReady
      ? 'Gemma 3 1B · On-device'
      : 'Offline deterministic';

  const cloudBadge = cloudBackendReady
    ? `ONLY_IN_CLOUD · ${activeCloudModel}`
    : 'AI setup required';

  const handlePrepareLocal = async () => {
    if (!onPrepareModel) return;
    setIsPreparing(true);
    try {
      await onPrepareModel();
    } finally {
      setIsPreparing(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="space-y-1">
        <h1 className="font-display text-xl sm:text-2xl font-semibold">
          Choose investigation mode
        </h1>
        <p className="text-sm text-[var(--text-secondary)] leading-relaxed">
          Local evidence prepared ({activeRedactionCount} sensitive exposure
          {activeRedactionCount === 1 ? '' : 's'} masked
          {restoredCount > 0 ? `, ${restoredCount} local-only` : ''}
          {falsePositiveCount > 0 ? `, ${falsePositiveCount} false positive` : ''}).
        </p>
      </div>

      <div role="radiogroup" aria-label="Investigation mode" className="space-y-3">
        {/* Mode A: Private Local Investigation */}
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
                <span className="text-sm font-semibold text-[var(--text-primary)]">
                  Private local investigation
                </span>
              </div>
              <Badge tone="accent">{localBadge}</Badge>
            </div>
            <p className="text-xs sm:text-sm text-[var(--text-secondary)] leading-relaxed">
              {localSubtitle}
            </p>
          </div>
        </button>

        {/* Mode B: Deep Cloud Investigation */}
        <button
          type="button"
          role="radio"
          aria-checked={isCloudMode}
          onClick={() => onSelectMode(InferenceMode.CLOUD_ONLY)}
          className={`w-full text-left p-4 rounded-md border transition-colors cursor-pointer flex items-start gap-3.5 ${
            isCloudMode
              ? 'border-[#0e7c66] dark:border-[#259d84] bg-[#0e7c66]/[0.05] dark:bg-[#259d84]/[0.07]'
              : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] hover:bg-[var(--bg-elevated)]/40'
          }`}
        >
          <span
            aria-hidden="true"
            className={`mt-1 w-4 h-4 rounded-full border flex items-center justify-center shrink-0 ${
              isCloudMode
                ? 'border-[#0e7c66] dark:border-[#259d84]'
                : 'border-[var(--border-strong)]'
            }`}
          >
            {isCloudMode && (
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
                  Deep cloud investigation
                </span>
              </div>
              <Badge tone="neutral" mono>
                {cloudBadge}
              </Badge>
            </div>
            <p className="text-xs sm:text-sm text-[var(--text-secondary)] leading-relaxed">
              Multi-step evidence investigator using controlled read-only tools (search, bounded line reads, stack trace &amp; correlation checks) on sanitized data only, verified by deterministic local code.
            </p>
          </div>
        </button>
      </div>

      {/* Local Runtime Readiness & Preparation Details */}
      {isLocalOnly && (
        <div className="surface-card p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex items-center gap-1.5 font-medium text-[var(--text-primary)]">
              <Cpu className="w-3.5 h-3.5 text-[#0e7c66] dark:text-[#259d84]" aria-hidden="true" />
              <span>Local runtime readiness</span>
            </div>
            <span className="font-mono text-[var(--text-muted)]">
              {nanoAvailable || gemmaFallbackReady
                ? `${runtimeStatus?.modelName || 'on-device'}${
                    runtimeStatus?.warmedUp ? ' · warmed up' : ' · ready'
                  }`
                : 'On-device LLM unavailable · deterministic mode'}
            </span>
          </div>

          <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
            {runtimeStatus?.statusMessage ||
              'Local mode enforces strict ONLY_ON_DEVICE execution and never uploads data.'}
          </p>

          {(nanoDownloadable || (!nanoAvailable && !gemmaFallbackReady)) && (
            <div className="flex flex-wrap items-center gap-2 pt-0.5">
              {nanoDownloadable && onPrepareModel && (
                <Button
                  size="sm"
                  variant="secondary"
                  disabled={isPreparing || nanoDownloading}
                  onClick={handlePrepareLocal}
                >
                  <Download className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>
                    {nanoDownloading
                      ? `Downloading${downloadProgress !== null ? ` (${downloadProgress}%)` : '...'}`
                      : isPreparing
                        ? 'Preparing...'
                        : 'Download & warm up Gemini Nano'}
                  </span>
                </Button>
              )}
              <Button size="sm" variant="ghost" onClick={onOpenAiSetup}>
                <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
                <span>AI runtime options</span>
              </Button>
            </div>
          )}
        </div>
      )}

      {/* Cloud Consent, Sanitized Payload Inspection & Privacy Gates */}
      {isCloudMode && (
        <div className="surface-card p-4 space-y-3.5">
          {!cloudFallbackPermitted ? (
            <div className="space-y-3">
              <div className="flex items-start gap-2.5 text-xs sm:text-sm text-amber-700 dark:text-amber-400">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                <span className="leading-relaxed">
                  Outbound cloud permission is currently disabled in Privacy settings. Enable it in Settings or AI Setup, or run Private local investigation.
                </span>
              </div>
              <div className="flex flex-wrap gap-2">
                <Button variant="secondary" size="sm" onClick={onOpenSettings}>
                  Open Privacy settings
                </Button>
                <Button variant="ghost" size="sm" onClick={onOpenAiSetup}>
                  AI runtime options
                </Button>
              </div>
            </div>
          ) : (
            <>
              {/* Cloud Reasoning Depth / Model Tier Selector (Hydrogen vs Carbon) */}
              <div className="space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-1.5">
                  <span className="text-xs font-semibold text-[var(--text-primary)]">
                    Cloud investigator model
                  </span>
                  <span className="text-[11px] text-[var(--text-muted)]">
                    Manual selection · never auto-escalates
                  </span>
                </div>

                <div
                  role="radiogroup"
                  aria-label="Cloud investigator model"
                  className="grid grid-cols-1 sm:grid-cols-2 gap-2"
                >
                  {CLOUD_INVESTIGATOR_MODELS.map((option) => {
                    const isSelectedModel = activeCloudModel === option.id;
                    const isCarbonOption = option.id === CLOUD_MODEL_CARBON;
                    return (
                      <button
                        key={option.id}
                        type="button"
                        role="radio"
                        aria-checked={isSelectedModel}
                        onClick={() => {
                          if (option.id !== activeCloudModel) {
                            onSelectCloudModel?.(option.id);
                            if (explicitCloudConsent && isCarbonOption) {
                              onToggleCloudConsent(false);
                            }
                          }
                        }}
                        className={`min-h-[48px] text-left p-3 rounded-md border transition-colors cursor-pointer space-y-1 ${
                          isSelectedModel
                            ? 'border-[#0e7c66] dark:border-[#259d84] bg-[#0e7c66]/[0.06] dark:bg-[#259d84]/[0.09]'
                            : 'border-[var(--border-subtle)] bg-[var(--bg-canvas)] hover:bg-[var(--bg-elevated)]/50'
                        }`}
                      >
                        <div className="flex flex-wrap items-center justify-between gap-1.5">
                          <span className="text-xs font-semibold text-[var(--text-primary)] flex items-center gap-1.5">
                            {isCarbonOption && (
                              <Sparkles
                                className="w-3.5 h-3.5 text-[#0e7c66] dark:text-[#259d84] shrink-0"
                                aria-hidden="true"
                              />
                            )}
                            <span>{option.title}</span>
                          </span>
                          <Badge tone={isCarbonOption && isSelectedModel ? 'accent' : 'neutral'}>
                            {option.tierLabel}
                          </Badge>
                        </div>
                        <div className="font-mono text-[11px] text-[var(--text-muted)]">
                          {option.id}
                        </div>
                        <p className="text-[11px] text-[var(--text-secondary)] leading-relaxed">
                          {option.description}
                        </p>
                      </button>
                    );
                  })}
                </div>

                {activeCloudModel !== CLOUD_MODEL_HYDROGEN &&
                  activeCloudModel !== CLOUD_MODEL_CARBON && (
                    <div className="flex items-center justify-between gap-2 rounded bg-[var(--bg-canvas)] border border-[var(--border-subtle)] px-3 py-2 text-xs">
                      <span className="text-[var(--text-secondary)]">
                        Custom model ID active:{' '}
                        <strong className="font-mono text-[var(--text-primary)]">
                          {activeCloudModel}
                        </strong>
                      </span>
                      <button
                        type="button"
                        onClick={() => onSelectCloudModel?.(CLOUD_MODEL_HYDROGEN)}
                        className="text-xs font-medium text-[#0e7c66] dark:text-[#259d84] hover:underline cursor-pointer"
                      >
                        Use Hydrogen
                      </button>
                    </div>
                  )}
              </div>

              {!cloudBackendReady && (
                <Alert tone="warning" title="Cloud provider not configured">
                  <div className="space-y-2">
                    <p>
                      Connect Firebase AI Logic (with App Check) or save a Gemini API key in AI Setup before starting Deep Cloud Investigation.
                    </p>
                    <Button size="sm" variant="secondary" onClick={onOpenAiSetup}>
                      Open AI Setup
                    </Button>
                  </div>
                </Alert>
              )}

              {restoredCount > 0 && (
                <Alert tone="info">
                  {restoredCount} locally inspected secret{restoredCount === 1 ? ' is' : 's are'}{' '}
                  automatically re-masked in the outbound cloud evidence bundle.
                </Alert>
              )}

              {falsePositiveCount > 0 && (
                <Alert tone="warning">
                  You marked {falsePositiveCount} item{falsePositiveCount === 1 ? '' : 's'} as not
                  a secret (false positive); {falsePositiveCount === 1 ? 'it' : 'they'} will remain
                  unmasked in the sanitized evidence.
                </Alert>
              )}

              {/* Outbound Sanitized Data Preview */}
              <div className="rounded-md border border-[var(--border-subtle)] bg-[var(--bg-canvas)] overflow-hidden">
                <button
                  type="button"
                  onClick={() => setShowOutboundPreview((v) => !v)}
                  aria-expanded={showOutboundPreview}
                  className="w-full min-h-[44px] px-3 py-2 flex items-center justify-between gap-2 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-elevated)]/50 cursor-pointer transition-colors"
                >
                  <span className="flex items-center gap-1.5">
                    <ShieldCheck
                      className="w-3.5 h-3.5 text-[#0e7c66] dark:text-[#259d84] shrink-0"
                      aria-hidden="true"
                    />
                    <span>Inspect sanitized evidence summary to be sent</span>
                  </span>
                  <span className="inline-flex items-center gap-1 text-[var(--text-muted)]">
                    <span>{showOutboundPreview ? 'Hide' : 'Preview'}</span>
                    {showOutboundPreview ? (
                      <ChevronUp className="w-3.5 h-3.5" aria-hidden="true" />
                    ) : (
                      <ChevronDown className="w-3.5 h-3.5" aria-hidden="true" />
                    )}
                  </span>
                </button>

                {showOutboundPreview && (
                  <div className="border-t border-[var(--border-subtle)] p-3 space-y-2">
                    <p className="text-[11px] text-[var(--text-muted)]">
                      Initial triage payload + read-only tool access are restricted strictly to
                      sanitized lines of <span className="font-mono">{sourceName || 'pasted-log.txt'}</span>.
                    </p>
                    <pre className="font-mono text-[11px] leading-relaxed text-[var(--text-primary)] max-h-[210px] overflow-auto whitespace-pre-wrap break-words log-scroll">
                      {outboundPreviewText}
                    </pre>
                  </div>
                )}
              </div>

              <label className="flex items-start gap-3 py-1 cursor-pointer min-h-[44px]">
                <input
                  type="checkbox"
                  checked={explicitCloudConsent}
                  onChange={(e) => onToggleCloudConsent(e.target.checked)}
                  className="mt-0.5 w-5 h-5 rounded accent-[#0e7c66] dark:accent-[#259d84] shrink-0"
                />
                <span className="text-xs sm:text-sm text-[var(--text-primary)] leading-relaxed">
                  I have reviewed the redactions and confirm sending only the approved sanitized
                  evidence to <span className="font-mono">{activeCloudModel}</span> for this cloud
                  investigation.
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
          <span>
            {isLocalOnly
              ? nanoAvailable || gemmaFallbackReady
                ? 'Investigate privately on device'
                : 'Run offline deterministic triage'
              : isCarbonDeepModel(activeCloudModel)
                ? 'Start deep Carbon investigation'
                : 'Start cloud investigation'}
          </span>
        </Button>
      </div>

      {/* Mobile sticky bottom action bar */}
      <div className="md:hidden fixed bottom-0 left-0 right-0 z-40 bg-[var(--bg-surface)] border-t border-[var(--border-subtle)] px-4 pt-2.5 pb-[calc(0.625rem+max(env(safe-area-inset-bottom,0px),var(--safe-area-inset-bottom,0px)))] flex items-center gap-2">
        <Button variant="secondary" size="md" onClick={onBackToReview}>
          <ArrowLeft className="w-4 h-4" aria-hidden="true" />
          <span>Back</span>
        </Button>
        <Button size="md" disabled={primaryDisabled} onClick={onRunAnalysis} className="flex-1">
          <span>
            {isLocalOnly
              ? nanoAvailable || gemmaFallbackReady
                ? 'Investigate locally'
                : 'Run offline triage'
              : isCarbonDeepModel(activeCloudModel)
                ? 'Start Carbon investigation'
                : 'Start cloud investigation'}
          </span>
        </Button>
      </div>
    </div>
  );
}
