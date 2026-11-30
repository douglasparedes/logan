import { useMemo, useState } from 'react';
import {
  ArrowLeft,
  ChevronDown,
  ChevronUp,
  Cloud,
  Cpu,
  Download,
  GitBranch,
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
import { KeyValueRow } from '../../components/ui/KeyValueRow';
import { SectionHeader } from '../../components/ui/SectionHeader';

interface DiagnosisConfigScreenProps {
  selectedMode: InferenceMode;
  explicitCloudConsent: boolean;
  cloudFallbackPermitted: boolean;
  hasGeminiApiKey: boolean;
  isFirebaseAuthenticated?: boolean;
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
  isFirebaseAuthenticated = true,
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
  const isHybrid = selectedMode === InferenceMode.HYBRID_ALLOWED;
  const isStrictCloud = selectedMode === InferenceMode.CLOUD_ONLY;
  const isCloudMode = isStrictCloud || isHybrid;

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

  const firebaseHybridConfigured = Boolean(runtimeStatus?.hybridAvailable);
  const cloudBackendReady = Boolean(firebaseHybridConfigured || hasGeminiApiKey);
  const carbonRequiresPaidApiKey = isCarbonDeepModel(activeCloudModel) && !hasGeminiApiKey;
  const androidCloudAuthMissing =
    isAndroid && firebaseHybridConfigured && !hasGeminiApiKey && !isFirebaseAuthenticated;
  const primaryDisabled =
    isCloudMode &&
    (!cloudFallbackPermitted ||
      !explicitCloudConsent ||
      !cloudBackendReady ||
      carbonRequiresPaidApiKey ||
      androidCloudAuthMissing);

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

  const hybridBadge = firebaseHybridConfigured
    ? 'PREFER_ON_DEVICE · Hybrid'
    : cloudBackendReady
      ? `API Key · ${activeCloudModel}`
      : 'Firebase AI Logic';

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
    <div className="max-w-3xl space-y-6">
      <div className="space-y-1">
        <h1 className="font-display text-xl sm:text-2xl font-semibold text-[var(--text-primary)]">
          Choose investigation mode
        </h1>
        <p className="text-sm text-[var(--text-secondary)] leading-relaxed">
          Local evidence prepared ({activeRedactionCount} sensitive exposure
          {activeRedactionCount === 1 ? '' : 's'} masked
          {restoredCount > 0 ? `, ${restoredCount} local-only` : ''}
          {falsePositiveCount > 0 ? `, ${falsePositiveCount} false positive` : ''}).
        </p>
      </div>

      {/* Mode Selection Cards: Local = Teal, Cloud = Blue */}
      <div role="radiogroup" aria-label="Investigation mode" className="space-y-3">
        {/* Mode A: Private Local Investigation */}
        <button
          type="button"
          role="radio"
          aria-checked={isLocalOnly}
          onClick={() => onSelectMode(InferenceMode.LOCAL_ONLY)}
          className={`w-full text-left p-4 rounded-[12px] border transition-colors cursor-pointer flex items-start gap-3.5 logan-focus-ring shadow-[inset_0_1px_0_var(--surface-highlight)] ${
            isLocalOnly
              ? 'border-[var(--accent-primary)] bg-[var(--accent-soft)]'
              : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] hover:bg-[var(--bg-elevated)]/50 active:bg-[var(--bg-elevated)]'
          }`}
        >
          <span
            aria-hidden="true"
            className={`mt-0.5 w-5 h-5 rounded-full border-2 flex items-center justify-center shrink-0 ${
              isLocalOnly
                ? 'border-[var(--accent-primary)]'
                : 'border-[var(--border-strong)]'
            }`}
          >
            {isLocalOnly && (
              <span className="w-2.5 h-2.5 rounded-full bg-[var(--accent-primary)]" />
            )}
          </span>
          <div className="space-y-1.5 min-w-0 flex-1">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Lock
                  className="w-4 h-4 text-[var(--accent-primary)] shrink-0"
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

        {/* Mode B: Firebase AI Logic Hybrid Inference (PREFER_ON_DEVICE) */}
        <button
          type="button"
          role="radio"
          aria-checked={isHybrid}
          onClick={() => onSelectMode(InferenceMode.HYBRID_ALLOWED)}
          className={`w-full text-left p-4 rounded-[12px] border transition-colors cursor-pointer flex items-start gap-3.5 logan-focus-ring shadow-[inset_0_1px_0_var(--surface-highlight)] ${
            isHybrid
              ? 'border-[var(--accent-primary)] bg-[var(--accent-soft)]'
              : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] hover:bg-[var(--bg-elevated)]/50 active:bg-[var(--bg-elevated)]'
          }`}
        >
          <span
            aria-hidden="true"
            className={`mt-0.5 w-5 h-5 rounded-full border-2 flex items-center justify-center shrink-0 ${
              isHybrid
                ? 'border-[var(--accent-primary)]'
                : 'border-[var(--border-strong)]'
            }`}
          >
            {isHybrid && (
              <span className="w-2.5 h-2.5 rounded-full bg-[var(--accent-primary)]" />
            )}
          </span>
          <div className="space-y-1.5 min-w-0 flex-1">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <GitBranch
                  className="w-4 h-4 text-[var(--accent-primary)] shrink-0"
                  aria-hidden="true"
                />
                <span className="text-sm font-semibold text-[var(--text-primary)]">
                  Firebase AI Logic hybrid inference
                </span>
              </div>
              <Badge tone={firebaseHybridConfigured ? 'accent' : 'neutral'} mono>
                {hybridBadge}
              </Badge>
            </div>
            <p className="text-xs sm:text-sm text-[var(--text-secondary)] leading-relaxed">
              Uses Firebase AI Logic <span className="font-mono">PREFER_ON_DEVICE</span>: executes on-device Gemini Nano first when available, and seamlessly falls back to App Check–protected cloud Gemini on sanitized logs when local Nano is unavailable.
            </p>
          </div>
        </button>

        {/* Mode C: Deep Cloud Investigation (ONLY_IN_CLOUD) */}
        <button
          type="button"
          role="radio"
          aria-checked={isStrictCloud}
          onClick={() => onSelectMode(InferenceMode.CLOUD_ONLY)}
          className={`w-full text-left p-4 rounded-[12px] border transition-colors cursor-pointer flex items-start gap-3.5 logan-focus-ring shadow-[inset_0_1px_0_var(--surface-highlight)] ${
            isStrictCloud
              ? 'border-[var(--status-info)] bg-[var(--status-info-soft)]'
              : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] hover:bg-[var(--bg-elevated)]/50 active:bg-[var(--bg-elevated)]'
          }`}
        >
          <span
            aria-hidden="true"
            className={`mt-0.5 w-5 h-5 rounded-full border-2 flex items-center justify-center shrink-0 ${
              isStrictCloud
                ? 'border-[var(--status-info)]'
                : 'border-[var(--border-strong)]'
            }`}
          >
            {isStrictCloud && (
              <span className="w-2.5 h-2.5 rounded-full bg-[var(--status-info)]" />
            )}
          </span>
          <div className="space-y-1.5 min-w-0 flex-1">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Cloud
                  className="w-4 h-4 text-[var(--status-info)] shrink-0"
                  aria-hidden="true"
                />
                <span className="text-sm font-semibold text-[var(--text-primary)]">
                  Deep cloud investigation
                </span>
              </div>
              <Badge tone={cloudBackendReady ? 'info' : 'warning'} mono>
                {cloudBadge}
              </Badge>
            </div>
            <p className="text-xs sm:text-sm text-[var(--text-secondary)] leading-relaxed">
              Multi-step evidence investigator (<span className="font-mono">ONLY_IN_CLOUD</span>) using controlled read-only tools (search, bounded line reads, stack trace &amp; correlation checks) on sanitized data only, verified by deterministic local code.
            </p>
          </div>
        </button>
      </div>

      {/* Local Runtime Readiness & Preparation Details */}
      {isLocalOnly && (
        <section aria-label="Local runtime readiness" className="surface-card p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Cpu className="w-4 h-4 text-[var(--accent-primary)] shrink-0" aria-hidden="true" />
              <span className="logan-section-label">Local runtime readiness</span>
            </div>
            <span className="font-mono text-xs text-[var(--text-muted)]">
              {nanoAvailable || gemmaFallbackReady
                ? `${runtimeStatus?.modelName || 'on-device'}${
                    runtimeStatus?.warmedUp ? ' · warmed up' : ' · ready'
                  }`
                : 'On-device LLM unavailable · deterministic mode'}
            </span>
          </div>

          <p className="text-xs sm:text-[13px] text-[var(--text-secondary)] leading-relaxed">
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
                  loading={isPreparing || nanoDownloading}
                  onClick={handlePrepareLocal}
                >
                  {!isPreparing && !nanoDownloading && (
                    <Download className="w-3.5 h-3.5" aria-hidden="true" />
                  )}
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
        </section>
      )}

      {/* Cloud Consent, Model Tier, Sanitized Payload Inspection & Privacy Gates */}
      {isCloudMode && (
        <div className="surface-card p-4 space-y-4">
          {!cloudFallbackPermitted ? (
            <Alert tone="warning" title="Cloud permission disabled">
              <div className="space-y-3">
                <p>
                  Outbound cloud permission is currently disabled in Privacy settings. Enable it in Settings or AI Setup, or run Private local investigation.
                </p>
                <div className="flex flex-wrap gap-2">
                  <Button variant="secondary" size="sm" onClick={onOpenSettings}>
                    Open Privacy settings
                  </Button>
                  <Button variant="ghost" size="sm" onClick={onOpenAiSetup}>
                    AI runtime options
                  </Button>
                </div>
              </div>
            </Alert>
          ) : (
            <>
              {/* Cloud Reasoning Depth / Model Tier Selector (Hydrogen vs Carbon) */}
              <div className="space-y-2.5">
                <SectionHeader
                  title="Cloud investigator model"
                  right={
                    <span className="font-mono text-[11px] text-[var(--text-muted)]">
                      Manual selection · never auto-escalates
                    </span>
                  }
                />

                <div
                  role="radiogroup"
                  aria-label="Cloud investigator model"
                  className="grid grid-cols-1 sm:grid-cols-2 gap-2.5"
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
                        className={`min-h-[52px] text-left p-3.5 rounded-[10px] border transition-colors cursor-pointer space-y-1.5 logan-focus-ring ${
                          isSelectedModel
                            ? 'border-[var(--status-info)] bg-[var(--status-info-soft)]'
                            : 'border-[var(--border-subtle)] bg-[var(--bg-well)] hover:bg-[var(--bg-elevated)]/60 active:bg-[var(--bg-elevated)]'
                        }`}
                      >
                        <div className="flex flex-wrap items-center justify-between gap-1.5">
                          <span className="text-[13px] font-semibold text-[var(--text-primary)] flex items-center gap-1.5">
                            {isCarbonOption && (
                              <Sparkles
                                className="w-3.5 h-3.5 text-[var(--status-info)] shrink-0"
                                aria-hidden="true"
                              />
                            )}
                            <span>{option.title}</span>
                          </span>
                          <Badge tone={isSelectedModel ? 'info' : 'neutral'}>
                            {option.tierLabel}
                          </Badge>
                        </div>
                        <div className="font-mono text-[11px] text-[var(--text-muted)]">
                          {option.id}
                        </div>
                        <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
                          {option.description}
                        </p>
                      </button>
                    );
                  })}
                </div>

                {activeCloudModel !== CLOUD_MODEL_HYDROGEN &&
                  activeCloudModel !== CLOUD_MODEL_CARBON && (
                    <div className="flex items-center justify-between gap-2 rounded-[9px] bg-[var(--bg-well)] border border-[var(--border-subtle)] px-3 py-2 text-xs">
                      <span className="text-[var(--text-secondary)]">
                        Custom model ID active:{' '}
                        <strong className="font-mono text-[var(--text-primary)]">
                          {activeCloudModel}
                        </strong>
                      </span>
                      <button
                        type="button"
                        onClick={() => onSelectCloudModel?.(CLOUD_MODEL_HYDROGEN)}
                        className="text-xs font-medium text-[var(--accent-primary)] hover:underline cursor-pointer logan-focus-ring rounded px-1"
                      >
                        Use Hydrogen
                      </button>
                    </div>
                  )}

                {carbonRequiresPaidApiKey && (
                  <Alert tone="warning" title="Gemini 4 Carbon requires your own paid API key">
                    <div className="space-y-2.5">
                      <p>
                        <span className="font-mono">gemini-4-hydrogen</span> is the default cloud
                        model included on this deployment. <span className="font-mono">gemini-4-carbon</span>{' '}
                        works only when you configure your own paid Gemini API key in AI Setup.
                      </p>
                      <div className="flex flex-wrap gap-2">
                        <Button
                          size="sm"
                          variant="secondary"
                          onClick={() => onSelectCloudModel?.(CLOUD_MODEL_HYDROGEN)}
                        >
                          Use Gemini 4 Hydrogen (default)
                        </Button>
                        <Button size="sm" variant="ghost" onClick={onOpenAiSetup}>
                          Add own/paid API key
                        </Button>
                      </div>
                    </div>
                  </Alert>
                )}
              </div>

              {!cloudBackendReady && (
                <Alert tone="warning" title="Cloud provider not configured">
                  <div className="space-y-2.5">
                    <p>
                      Connect Firebase AI Logic (with App Check) or save a Gemini API key in AI Setup before starting Deep Cloud Investigation.
                    </p>
                    <Button size="sm" variant="secondary" onClick={onOpenAiSetup}>
                      Open AI Setup
                    </Button>
                  </div>
                </Alert>
              )}

              {androidCloudAuthMissing && (
                <Alert tone="warning" title="Evaluator sign-in required for cloud Gemini">
                  <div className="space-y-2.5">
                    <p>
                      Cloud inference on <span className="font-mono">logan-423da</span> requires
                      signing in with your evaluator email and password (or adding your own Gemini
                      API key). Local on-device diagnosis works offline without signing in.
                    </p>
                    <div className="flex flex-wrap gap-2">
                      <Button size="sm" variant="secondary" onClick={onOpenAiSetup}>
                        Sign in in AI Setup
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => onSelectMode(InferenceMode.LOCAL_ONLY)}
                      >
                        Run local diagnosis instead
                      </Button>
                    </div>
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

              {/* Outbound Sanitized Data Summary & Collapsible Preview */}
              <div className="rounded-[10px] border border-[var(--border-subtle)] bg-[var(--bg-well)] overflow-hidden">
                <div className="px-3.5 py-2.5 border-b border-[var(--border-subtle)] bg-[var(--bg-surface)]">
                  <KeyValueRow
                    label="Source"
                    value={`${sourceName || 'pasted-log.txt'} (sanitized)`}
                    mono
                  />
                  <KeyValueRow
                    label="Initial payload"
                    value={`${outboundPreviewText.length.toLocaleString()} chars`}
                    mono
                  />
                  <KeyValueRow
                    label="Masked values"
                    value={
                      restoredCount > 0
                        ? `${activeRedactionCount + restoredCount} (incl. ${restoredCount} re-masked)`
                        : String(activeRedactionCount)
                    }
                    mono
                  />
                </div>

                <button
                  type="button"
                  onClick={() => setShowOutboundPreview((v) => !v)}
                  aria-expanded={showOutboundPreview}
                  className="w-full min-h-[44px] px-3.5 py-2 flex items-center justify-between gap-2 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-elevated)]/50 active:bg-[var(--bg-elevated)] logan-focus-ring cursor-pointer transition-colors"
                >
                  <span className="flex items-center gap-2">
                    <ShieldCheck
                      className="w-4 h-4 text-[var(--accent-primary)] shrink-0"
                      aria-hidden="true"
                    />
                    <span>Inspect sanitized evidence summary to be sent</span>
                  </span>
                  <span className="inline-flex items-center gap-1 text-[var(--text-muted)] shrink-0">
                    <span>{showOutboundPreview ? 'Hide' : 'Preview'}</span>
                    {showOutboundPreview ? (
                      <ChevronUp className="w-4 h-4" aria-hidden="true" />
                    ) : (
                      <ChevronDown className="w-4 h-4" aria-hidden="true" />
                    )}
                  </span>
                </button>

                {showOutboundPreview && (
                  <div className="border-t border-[var(--border-subtle)] p-3.5 space-y-2">
                    <p className="text-[11px] text-[var(--text-muted)]">
                      Initial triage payload + read-only tool access are restricted strictly to
                      sanitized lines of{' '}
                      <span className="font-mono text-[var(--text-secondary)]">
                        {sourceName || 'pasted-log.txt'}
                      </span>
                      .
                    </p>
                    <pre className="font-mono text-[11.5px] leading-[1.6] text-[var(--text-primary)] max-h-[220px] overflow-auto whitespace-pre-wrap break-words log-scroll">
                      {outboundPreviewText}
                    </pre>
                  </div>
                )}
              </div>

              {/* Explicit Per-Run Consent Gate */}
              <label className="flex items-start gap-3 py-1 cursor-pointer min-h-[44px]">
                <input
                  type="checkbox"
                  checked={explicitCloudConsent}
                  onChange={(e) => onToggleCloudConsent(e.target.checked)}
                  className="mt-0.5 w-5 h-5 rounded accent-[var(--accent-primary)] shrink-0 cursor-pointer"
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

      {/* Desktop action footer (>= 1024px) */}
      <div className="hidden lg:flex items-center justify-between gap-3 pt-3 border-t border-[var(--border-subtle)]">
        <Button variant="secondary" size="md" onClick={onBackToReview}>
          <ArrowLeft className="w-4 h-4" aria-hidden="true" />
          <span>Back to review</span>
        </Button>
        <Button size="lg" disabled={primaryDisabled} onClick={onRunAnalysis}>
          <span>
            {isLocalOnly
              ? nanoAvailable || gemmaFallbackReady
                ? 'Investigate privately on device'
                : 'Run offline deterministic triage'
              : isHybrid
                ? 'Start Firebase hybrid inference'
                : isCarbonDeepModel(activeCloudModel)
                  ? 'Start deep Carbon investigation'
                  : 'Start cloud investigation'}
          </span>
        </Button>
      </div>

      {/* Mobile & Tablet sticky bottom action bar (< 1024px) */}
      <div className="lg:hidden fixed bottom-0 left-0 right-0 z-40 bg-[var(--bg-surface)] border-t border-[var(--border-subtle)] px-4 sm:px-6 pt-2.5 pb-[calc(0.625rem+max(env(safe-area-inset-bottom,0px),var(--safe-area-inset-bottom,0px)))]">
        <div className="max-w-2xl mx-auto flex items-center gap-2">
          <Button variant="secondary" size="md" onClick={onBackToReview}>
            <ArrowLeft className="w-4 h-4" aria-hidden="true" />
            <span>Back</span>
          </Button>
          <Button size="lg" disabled={primaryDisabled} onClick={onRunAnalysis} className="flex-1">
            <span>
              {isLocalOnly
                ? nanoAvailable || gemmaFallbackReady
                  ? 'Investigate locally'
                  : 'Run offline triage'
                : isHybrid
                  ? 'Start hybrid inference'
                  : isCarbonDeepModel(activeCloudModel)
                    ? 'Start Carbon investigation'
                    : 'Start cloud investigation'}
            </span>
          </Button>
        </div>
      </div>
    </div>
  );
}
