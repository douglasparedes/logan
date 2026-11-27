import { useState } from 'react';
import {
  ArrowRight,
  CheckCircle2,
  Cpu,
  Download,
  ExternalLink,
  Eye,
  EyeOff,
  FolderOpen,
  KeyRound,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Trash2,
} from 'lucide-react';
import {
  InferenceMode,
  RuntimeAvailabilityStatus,
  isAiConfigured,
  type AppSettings,
  type RuntimeStatus,
} from '../../core/domain/types';
import type { LocalModelDownloadProgress } from '../../platform/native-ai/nativeContract';
import { verifyGeminiApiKey } from '../../ai/gemini/geminiApiClient';
import { Button } from '../../components/ui/Button';

interface AiSetupScreenProps {
  settings: AppSettings;
  runtimeStatus: RuntimeStatus | null;
  downloadProgress: number | null;
  localModelProgress: LocalModelDownloadProgress | null;
  onRefreshRuntime: () => Promise<void> | void;
  onDownloadModel: () => Promise<void> | void;
  onDownloadLocalModel: () => Promise<void> | void;
  onImportLocalModel: () => Promise<void> | void;
  onDeleteLocalModel: () => Promise<void> | void;
  onWarmUpModel: () => Promise<void> | void;
  onOpenAiCorePlayStore: () => Promise<void> | void;
  onUpdateSettings: (next: AppSettings) => Promise<void> | void;
  onContinueToAnalysis: () => void;
  onBackToDashboard: () => void;
}

function getStatusBadge(availability?: RuntimeAvailabilityStatus): {
  label: string;
  tone: 'ready' | 'action' | 'warn';
} {
  switch (availability) {
    case RuntimeAvailabilityStatus.AVAILABLE:
      return { label: 'Ready on device', tone: 'ready' };
    case RuntimeAvailabilityStatus.DOWNLOAD_REQUIRED:
      return { label: 'Download required', tone: 'action' };
    case RuntimeAvailabilityStatus.DOWNLOADING:
      return { label: 'Downloading', tone: 'action' };
    case RuntimeAvailabilityStatus.UNSUPPORTED_DEVICE:
      return { label: 'Unsupported hardware', tone: 'warn' };
    case RuntimeAvailabilityStatus.TEMPORARILY_UNAVAILABLE:
      return { label: 'Unavailable', tone: 'warn' };
    case RuntimeAvailabilityStatus.DETERMINISTIC_ONLY:
    default:
      return { label: 'Not active', tone: 'warn' };
  }
}

export function AiSetupScreen({
  settings,
  runtimeStatus,
  downloadProgress,
  localModelProgress,
  onRefreshRuntime,
  onDownloadModel,
  onDownloadLocalModel,
  onImportLocalModel,
  onDeleteLocalModel,
  onWarmUpModel,
  onOpenAiCorePlayStore,
  onUpdateSettings,
  onContinueToAnalysis,
  onBackToDashboard,
}: AiSetupScreenProps) {
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [isDownloading, setIsDownloading] = useState(false);
  const [isDownloadingLocal, setIsDownloadingLocal] = useState(false);
  const [isImportingLocal, setIsImportingLocal] = useState(false);
  const [isWarmingUp, setIsWarmingUp] = useState(false);

  const [apiKeyInput, setApiKeyInput] = useState(settings.geminiApiKey || '');
  const [showKey, setShowKey] = useState(false);
  const [isVerifyingKey, setIsVerifyingKey] = useState(false);
  const [keyError, setKeyError] = useState<string | null>(null);
  const [keySuccess, setKeySuccess] = useState<string | null>(null);

  const aiReady = isAiConfigured(settings, runtimeStatus);
  const nanoAvailable = runtimeStatus?.availability === RuntimeAvailabilityStatus.AVAILABLE;
  const localMediaPipeReady = Boolean(runtimeStatus?.localMediaPipeReady);
  const nanoDownloadable =
    runtimeStatus?.availability === RuntimeAvailabilityStatus.DOWNLOAD_REQUIRED;
  const nanoDownloading =
    isDownloading || runtimeStatus?.availability === RuntimeAvailabilityStatus.DOWNLOADING;
  const localDownloading = isDownloadingLocal || localModelProgress !== null;
  const hasSavedKey = Boolean(settings.geminiApiKey && settings.geminiApiKey.trim().length > 0);

  const badge = getStatusBadge(runtimeStatus?.availability);
  const effectiveProgress =
    localModelProgress?.percent ?? downloadProgress ?? runtimeStatus?.downloadProgressPercent ?? 0;

  const handleRefresh = async () => {
    setIsRefreshing(true);
    try {
      await onRefreshRuntime();
    } finally {
      setIsRefreshing(false);
    }
  };

  const handleDownloadAndPrepare = async () => {
    setIsDownloading(true);
    try {
      await onDownloadModel();
      await onWarmUpModel();
    } finally {
      setIsDownloading(false);
    }
  };

  const handleWarmUp = async () => {
    setIsWarmingUp(true);
    try {
      await onWarmUpModel();
    } finally {
      setIsWarmingUp(false);
    }
  };

  const handleDownloadLocal = async () => {
    setIsDownloadingLocal(true);
    try {
      await onDownloadLocalModel();
    } finally {
      setIsDownloadingLocal(false);
    }
  };

  const handleImportLocal = async () => {
    setIsImportingLocal(true);
    try {
      await onImportLocalModel();
    } finally {
      setIsImportingLocal(false);
    }
  };

  const handleVerifyAndSaveKey = async () => {
    setKeyError(null);
    setKeySuccess(null);
    const trimmed = apiKeyInput.trim();
    if (!trimmed) {
      setKeyError('Enter your Gemini API key from Google AI Studio.');
      return;
    }

    setIsVerifyingKey(true);
    try {
      const check = await verifyGeminiApiKey(trimmed);
      if (!check.valid) {
        setKeyError(check.error || 'Could not verify this Gemini API key.');
        return;
      }

      await onUpdateSettings({
        ...settings,
        geminiApiKey: trimmed,
        cloudFallbackPermitted: true,
        defaultInferenceMode: nanoAvailable
          ? settings.defaultInferenceMode
          : InferenceMode.HYBRID_ALLOWED,
      });
      setKeySuccess('Gemini API key verified and saved encrypted on this device.');
    } finally {
      setIsVerifyingKey(false);
    }
  };

  const handleRemoveKey = async () => {
    setKeyError(null);
    setKeySuccess(null);
    setApiKeyInput('');
    await onUpdateSettings({
      ...settings,
      geminiApiKey: '',
      defaultInferenceMode: InferenceMode.LOCAL_ONLY,
    });
  };

  return (
    <div className="space-y-8">
      <div className="space-y-1.5">
        <div className="inline-flex items-center gap-1.5 text-xs font-medium text-[#0e7c66] dark:text-[#259d84]">
          <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
          <span>AI Setup Required</span>
        </div>
        <h1 className="font-display text-xl sm:text-2xl font-semibold tracking-[-0.02em]">
          Set up AI before analyzing logs
        </h1>
        <p className="text-sm text-[var(--text-secondary)] leading-relaxed">
          To guarantee real AI diagnostics (instead of regex fallback rules), connect either On-Device Gemini Nano or a Gemini API key before running your first analysis.
        </p>
      </div>

      {/* Option 1: On-Device Offline AI */}
      <section aria-labelledby="setup-nano-heading" className="border border-[var(--border-subtle)] rounded-lg p-4 sm:p-5 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="flex items-start gap-2.5 min-w-0">
            <Cpu className="w-4 h-4 mt-0.5 text-[#0e7c66] dark:text-[#259d84] shrink-0" aria-hidden="true" />
            <div className="space-y-0.5">
              <h2 id="setup-nano-heading" className="text-sm font-semibold text-[var(--text-primary)]">
                Option 1 · On-Device Offline AI (No AICore required)
              </h2>
              <p className="text-xs text-[var(--text-secondary)]">
                100% offline on your phone. Uses MediaPipe LLM (<span className="font-mono">Qwen 2.5 1.5B</span>) on any Android device, or Gemini Nano when AICore is supported.
              </p>
            </div>
          </div>
          <span
            className={`text-xs font-medium px-2 py-0.5 rounded-full whitespace-nowrap ${
              badge.tone === 'ready'
                ? 'bg-[#0e7c66]/15 text-[#0e7c66] dark:text-[#259d84]'
                : badge.tone === 'action'
                  ? 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                  : 'bg-[var(--bg-elevated)] text-[var(--text-muted)]'
            }`}
          >
            {badge.label}
          </span>
        </div>

        <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
          {runtimeStatus?.statusMessage || 'Checking on-device AI availability...'}
        </p>

        {(nanoDownloading || localDownloading) && (
          <div className="space-y-1.5" aria-live="polite">
            <div className="flex items-center justify-between text-xs text-[var(--text-secondary)] tabular-nums">
              <span>
                {localDownloading && localModelProgress && localModelProgress.totalMb > 0
                  ? `Downloading offline model (${localModelProgress.downloadedMb} / ${localModelProgress.totalMb} MB)...`
                  : 'Downloading on-device model weights...'}
              </span>
              <span className="font-mono">{effectiveProgress}%</span>
            </div>
            <div className="h-1.5 w-full rounded-full bg-[var(--bg-elevated)] overflow-hidden">
              <div
                className="h-full bg-[#0e7c66] dark:bg-[#259d84] transition-all duration-200"
                style={{ width: `${Math.max(4, effectiveProgress)}%` }}
              />
            </div>
          </div>
        )}

        <div className="flex flex-wrap items-center gap-2">
          {nanoDownloadable && (
            <Button
              size="sm"
              disabled={nanoDownloading}
              onClick={handleDownloadAndPrepare}
            >
              <Download className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{nanoDownloading ? 'Downloading...' : 'Download & Set Up Gemini Nano'}</span>
            </Button>
          )}

          {runtimeStatus?.platform === 'android-capacitor' && !nanoAvailable && !nanoDownloadable && (
            <>
              <Button
                size="sm"
                disabled={localDownloading || isImportingLocal}
                onClick={handleDownloadLocal}
              >
                <Download className="w-3.5 h-3.5" aria-hidden="true" />
                <span>
                  {localDownloading
                    ? `Downloading (${effectiveProgress}%)`
                    : 'Download Offline Model (~1.6 GB)'}
                </span>
              </Button>
              <Button
                size="sm"
                variant="secondary"
                disabled={localDownloading || isImportingLocal}
                onClick={handleImportLocal}
              >
                <FolderOpen className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{isImportingLocal ? 'Importing...' : 'Import .task file'}</span>
              </Button>
            </>
          )}

          {nanoAvailable && (
            <Button
              size="sm"
              variant="secondary"
              disabled={isWarmingUp}
              onClick={handleWarmUp}
            >
              <CheckCircle2 className="w-3.5 h-3.5 text-[#0e7c66] dark:text-[#259d84]" aria-hidden="true" />
              <span>{isWarmingUp ? 'Warming up...' : 'Warm up & verify'}</span>
            </Button>
          )}

          {localMediaPipeReady && (
            <Button
              size="sm"
              variant="ghost"
              onClick={() => onDeleteLocalModel()}
            >
              <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Remove offline model</span>
            </Button>
          )}

          <Button
            size="sm"
            variant="secondary"
            disabled={isRefreshing || localDownloading}
            onClick={handleRefresh}
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isRefreshing ? 'animate-spin' : ''}`} aria-hidden="true" />
            <span>{isRefreshing ? 'Checking...' : 'Check device'}</span>
          </Button>
        </div>
      </section>

      {/* Option 2: Gemini API Key */}
      <section aria-labelledby="setup-apikey-heading" className="border border-[var(--border-subtle)] rounded-lg p-4 sm:p-5 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="flex items-start gap-2.5 min-w-0">
            <KeyRound className="w-4 h-4 mt-0.5 text-[#0e7c66] dark:text-[#259d84] shrink-0" aria-hidden="true" />
            <div className="space-y-0.5">
              <h2 id="setup-apikey-heading" className="text-sm font-semibold text-[var(--text-primary)]">
                Option 2 · Gemini API Key (Any Android device)
              </h2>
              <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
                Works on every Android phone &amp; browser. Uses <span className="font-mono">gemini-2.5-flash</span> on sanitized logs only (all secrets are redacted on your device before sending).
              </p>
            </div>
          </div>
          {hasSavedKey && (
            <span className="text-xs font-medium px-2 py-0.5 rounded-full bg-[#0e7c66]/15 text-[#0e7c66] dark:text-[#259d84] whitespace-nowrap">
              Connected
            </span>
          )}
        </div>

        <div className="space-y-2">
          <label htmlFor="gemini-api-key-input" className="block text-xs font-medium text-[var(--text-primary)]">
            Gemini API Key
          </label>
          <div className="flex flex-col sm:flex-row gap-2">
            <div className="relative flex-1">
              <input
                id="gemini-api-key-input"
                type={showKey ? 'text' : 'password'}
                value={apiKeyInput}
                onChange={(e) => setApiKeyInput(e.target.value)}
                placeholder="AIza..."
                autoComplete="off"
                spellCheck={false}
                className="w-full h-10 pl-3 pr-10 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-xs font-mono text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0e7c66] dark:focus-visible:ring-[#259d84]"
              />
              <button
                type="button"
                onClick={() => setShowKey((prev) => !prev)}
                aria-label={showKey ? 'Hide API key' : 'Show API key'}
                className="absolute right-2 top-1/2 -translate-y-1/2 p-1 text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
              >
                {showKey ? <EyeOff className="w-4 h-4" aria-hidden="true" /> : <Eye className="w-4 h-4" aria-hidden="true" />}
              </button>
            </div>
            <Button
              size="md"
              disabled={isVerifyingKey}
              onClick={handleVerifyAndSaveKey}
            >
              {isVerifyingKey ? 'Verifying...' : 'Verify & Save'}
            </Button>
          </div>
          <p className="text-[11px] text-[var(--text-muted)]">
            Create a free key at <span className="font-mono">aistudio.google.com/apikey</span>. Stored encrypted on this device.
          </p>
          {keyError && (
            <p className="text-xs text-red-600 dark:text-red-400" role="alert">
              {keyError}
            </p>
          )}
          {keySuccess && (
            <p className="text-xs text-[#0e7c66] dark:text-[#259d84]" role="status">
              {keySuccess}
            </p>
          )}
        </div>

        {hasSavedKey && (
          <div>
            <Button variant="ghost" size="sm" onClick={handleRemoveKey}>
              <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Remove saved API key</span>
            </Button>
          </div>
        )}
      </section>

      <div className="flex items-start gap-2 text-xs text-[var(--text-muted)]">
        <ShieldCheck className="w-4 h-4 text-[#0e7c66] dark:text-[#259d84] shrink-0 mt-0.5" aria-hidden="true" />
        <span>
          Secret detection and redaction always run locally on your device before any AI model sees your logs.
        </span>
      </div>

      <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-2.5 pt-2 border-t border-[var(--border-subtle)]">
        <Button variant="secondary" size="md" onClick={onBackToDashboard}>
          Back to dashboard
        </Button>
        <Button size="md" disabled={!aiReady} onClick={onContinueToAnalysis}>
          <span>{aiReady ? 'Continue to log analysis' : 'Complete AI setup to continue'}</span>
          <ArrowRight className="w-4 h-4" aria-hidden="true" />
        </Button>
      </div>
    </div>
  );
}
