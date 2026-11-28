import { useState } from 'react';
import {
  ArrowRight,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Cloud,
  Cpu,
  Download,
  ExternalLink,
  Eye,
  EyeOff,
  FileCheck2,
  FolderOpen,
  HardDrive,
  KeyRound,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Trash2,
} from 'lucide-react';
import {
  CLOUD_INVESTIGATOR_MODELS,
  CLOUD_MODEL_HYDROGEN,
  DEFAULT_REMOTE_AI_CONFIG,
  InferenceMode,
  RuntimeAvailabilityStatus,
  isAiConfigured,
  type AppSettings,
  type FirebaseEcosystemStatus,
  type RuntimeStatus,
} from '../../core/domain/types';
import type { LocalModelDownloadProgress } from '../../platform/native-ai/nativeContract';
import { parseFirebaseConfigInput } from '../../firebase/firebaseClient';
import { verifyGeminiApiKey } from '../../ai/gemini/geminiApiClient';
import { Alert } from '../../components/feedback/Alert';
import { Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { Drawer } from '../../components/ui/Drawer';
import { Input } from '../../components/ui/Input';
import { Textarea } from '../../components/ui/Textarea';

const GEMMA_HF_REPO_URL = 'https://huggingface.co/litert-community/Gemma3-1B-IT';
const GEMMA_HF_TOKEN_URL =
  'https://huggingface.co/settings/tokens/new?tokenType=read&tokenName=logan-gemma3';

interface AiSetupScreenProps {
  settings: AppSettings;
  runtimeStatus: RuntimeStatus | null;
  firebaseStatus: FirebaseEcosystemStatus;
  downloadProgress: number | null;
  localModelProgress: LocalModelDownloadProgress | null;
  onRefreshRuntime: () => Promise<void> | void;
  onConnectFirebaseWeb: (payload: {
    firebaseWebConfigJson: string;
    appCheckSiteKey: string;
    appCheckDebugToken: string;
  }) => Promise<void>;
  onDownloadModel: () => Promise<void> | void;
  onDownloadLocalModel: (hfToken?: string) => Promise<void> | void;
  onImportLocalModel: () => Promise<void> | void;
  onDeleteLocalModel: () => Promise<void> | void;
  onWarmUpModel: () => Promise<void> | void;
  onOpenAiCorePlayStore: () => Promise<void> | void;
  onOpenExternalUrl: (url: string) => Promise<void> | void;
  onUpdateSettings: (next: AppSettings) => Promise<void> | void;
  onContinueToAnalysis: () => void;
  onBackToDashboard: () => void;
}

function getNanoBadge(availability?: RuntimeAvailabilityStatus): {
  label: string;
  tone: 'accent' | 'warning' | 'neutral';
} {
  switch (availability) {
    case RuntimeAvailabilityStatus.AVAILABLE:
      return { label: 'Gemini Nano ready', tone: 'accent' };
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

export function AiSetupScreen({
  settings,
  runtimeStatus,
  firebaseStatus,
  downloadProgress,
  localModelProgress,
  onRefreshRuntime,
  onConnectFirebaseWeb,
  onDownloadModel,
  onDownloadLocalModel,
  onImportLocalModel,
  onDeleteLocalModel,
  onWarmUpModel,
  onOpenAiCorePlayStore,
  onOpenExternalUrl,
  onUpdateSettings,
  onContinueToAnalysis,
  onBackToDashboard,
}: AiSetupScreenProps) {
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [isDownloading, setIsDownloading] = useState(false);
  const [isDownloadingLocal, setIsDownloadingLocal] = useState(false);
  const [isImportingLocal, setIsImportingLocal] = useState(false);
  const [isWarmingUp, setIsWarmingUp] = useState(false);

  // Ephemeral Hugging Face read token + Gemma license guide drawer/error state
  const [hfTokenInput, setHfTokenInput] = useState('');
  const [showHfToken, setShowHfToken] = useState(false);
  const [gemmaGuideOpen, setGemmaGuideOpen] = useState(false);
  const [gemmaError, setGemmaError] = useState<string | null>(null);

  // Firebase Web AI Logic + App Check state
  const [fbConfigInput, setFbConfigInput] = useState(settings.firebaseWebConfigJson || '');
  const [siteKeyInput, setSiteKeyInput] = useState(settings.appCheckSiteKey || '');
  const [debugTokenInput, setDebugTokenInput] = useState(settings.appCheckDebugToken || '');
  const [isConnectingFirebase, setIsConnectingFirebase] = useState(false);
  const [fbError, setFbError] = useState<string | null>(null);
  const [fbSuccess, setFbSuccess] = useState<string | null>(null);

  // Standalone Gemini API key fallback state
  const [apiKeyInput, setApiKeyInput] = useState(settings.geminiApiKey || '');
  const [showKey, setShowKey] = useState(false);
  const [isVerifyingKey, setIsVerifyingKey] = useState(false);
  const [keyError, setKeyError] = useState<string | null>(null);
  const [keySuccess, setKeySuccess] = useState<string | null>(null);
  const [judgeGuideOpen, setJudgeGuideOpen] = useState(false);

  const aiReady = isAiConfigured(settings, runtimeStatus);
  const isAndroid = runtimeStatus?.platform === 'android-capacitor';
  const nanoAvailable = runtimeStatus?.availability === RuntimeAvailabilityStatus.AVAILABLE;
  const gemmaReady =
    runtimeStatus?.availability === RuntimeAvailabilityStatus.FALLBACK_MODEL_READY ||
    Boolean(runtimeStatus?.localMediaPipeReady);
  const nanoDownloadable =
    runtimeStatus?.availability === RuntimeAvailabilityStatus.DOWNLOAD_REQUIRED;
  const nanoDownloading =
    isDownloading || runtimeStatus?.availability === RuntimeAvailabilityStatus.DOWNLOADING;
  const localDownloading =
    isDownloadingLocal ||
    localModelProgress !== null ||
    runtimeStatus?.availability === RuntimeAvailabilityStatus.FALLBACK_MODEL_DOWNLOADING;
  const hasSavedKey = Boolean(settings.geminiApiKey && settings.geminiApiKey.trim().length > 0);
  const firebaseHybridReady = Boolean(runtimeStatus?.hybridAvailable);
  const option2AppCheckReady = isAndroid
    ? Boolean(runtimeStatus?.appCheckConfigured)
    : firebaseStatus.appCheckReady;
  const activeCloudModel =
    settings.preferredCloudModel?.trim() ||
    runtimeStatus?.remoteModelName ||
    firebaseStatus.remoteConfig.cloudModelName ||
    DEFAULT_REMOTE_AI_CONFIG.cloudModelName;

  const nanoBadge = getNanoBadge(runtimeStatus?.availability);
  const nanoProgress = downloadProgress ?? runtimeStatus?.downloadProgressPercent ?? 0;
  const gemmaProgress = localModelProgress?.percent ?? runtimeStatus?.downloadProgressPercent ?? 0;

  const showAiCoreTroubleshooting =
    isAndroid &&
    !nanoAvailable &&
    (runtimeStatus?.aiCoreDiagnostic === 'STUB_OR_UNINITIALIZED' ||
      runtimeStatus?.aiCoreDiagnostic === 'DOWNLOADABLE' ||
      runtimeStatus?.availability === RuntimeAvailabilityStatus.TEMPORARILY_UNAVAILABLE);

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

  const executeGemmaDownload = async (tokenOverride?: string) => {
    const effectiveToken = (tokenOverride ?? hfTokenInput).trim();
    if (!effectiveToken) {
      setGemmaError(null);
      setGemmaGuideOpen(true);
      return;
    }

    setGemmaError(null);
    setIsDownloadingLocal(true);
    try {
      await onDownloadLocalModel(effectiveToken);
      setHfTokenInput('');
      setGemmaGuideOpen(false);
    } catch (err) {
      const message =
        err instanceof Error
          ? err.message
          : 'Failed to download Gemma 3 1B model. Check your Hugging Face license acceptance and token.';
      setGemmaError(message);
      setGemmaGuideOpen(true);
    } finally {
      setIsDownloadingLocal(false);
    }
  };

  const handleImportLocal = async () => {
    setGemmaError(null);
    setIsImportingLocal(true);
    try {
      await onImportLocalModel();
      setGemmaGuideOpen(false);
    } catch (err) {
      if (err instanceof Error && !err.message.toLowerCase().includes('cancelled')) {
        setGemmaError(err.message);
      }
    } finally {
      setIsImportingLocal(false);
    }
  };

  const handleSaveFirebaseWeb = async () => {
    setFbError(null);
    setFbSuccess(null);
    const parsed = parseFirebaseConfigInput(fbConfigInput);
    if (!parsed && !firebaseStatus.configured) {
      setFbError(
        'Paste a valid Firebase Web config object (containing apiKey, projectId, and appId) or configure VITE_FIREBASE_* in .env.local.'
      );
      return;
    }

    setIsConnectingFirebase(true);
    try {
      await onConnectFirebaseWeb({
        firebaseWebConfigJson: fbConfigInput.trim(),
        appCheckSiteKey: siteKeyInput.trim(),
        appCheckDebugToken: debugTokenInput.trim(),
      });
      setFbSuccess(
        'Firebase AI Logic, App Check, and Remote Config connected on this device.'
      );
    } catch (err) {
      setFbError(err instanceof Error ? err.message : 'Could not initialize Firebase AI Logic.');
    } finally {
      setIsConnectingFirebase(false);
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
      const check = await verifyGeminiApiKey(trimmed, activeCloudModel);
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
      setKeySuccess('Gemini API key verified and saved locally on this device.');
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
    <div className="space-y-7">
      <div className="space-y-1.5">
        <div className="inline-flex items-center gap-1.5 text-xs font-medium text-[#0e7c66] dark:text-[#259d84]">
          <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
          <span>{aiReady ? 'AI Runtime Connected' : 'AI Setup Required'}</span>
        </div>
        <h1 className="font-display text-xl sm:text-2xl font-semibold">
          {aiReady ? 'AI runtime configuration' : 'Set up AI before analyzing logs'}
        </h1>
        <p className="text-sm text-[var(--text-secondary)] leading-relaxed">
          Connect On-Device Gemini Nano, the separate offline Gemma 3 1B model, Firebase AI Logic, or a Gemini API key to run AI log diagnostics.
        </p>
      </div>

      {/* Collapsible Evaluator / Judge Quickstart Banner */}
      <div className="rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] overflow-hidden">
        <button
          type="button"
          onClick={() => setJudgeGuideOpen((prev) => !prev)}
          aria-expanded={judgeGuideOpen}
          className="w-full min-h-[44px] px-4 py-2.5 flex items-center justify-between gap-2 text-left text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-elevated)]/50 cursor-pointer transition-colors"
        >
          <span className="flex items-center gap-2">
            <Sparkles
              className="w-3.5 h-3.5 text-[#0e7c66] dark:text-[#259d84] shrink-0"
              aria-hidden="true"
            />
            <span>Quick evaluator setup guide (30-second API key or full Firebase AI Logic)</span>
          </span>
          {judgeGuideOpen ? (
            <ChevronUp className="w-4 h-4 text-[var(--text-muted)] shrink-0" aria-hidden="true" />
          ) : (
            <ChevronDown className="w-4 h-4 text-[var(--text-muted)] shrink-0" aria-hidden="true" />
          )}
        </button>

        {judgeGuideOpen && (
          <div className="border-t border-[var(--border-subtle)] px-4 py-3.5 space-y-2.5 text-xs text-[var(--text-secondary)] leading-relaxed">
            <p>
              <strong className="text-[var(--text-primary)]">1. Fastest Cloud Setup (30s):</strong>{' '}
              Paste a free Google AI Studio key in <strong>Option 3</strong> below (or set{' '}
              <span className="font-mono">VITE_GEMINI_API_KEY</span> in{' '}
              <span className="font-mono">.env.local</span>). Immediately enables multi-step cloud
              investigations with both <span className="font-mono">gemini-4-hydrogen</span> and{' '}
              <span className="font-mono">gemini-4-carbon</span> on Web and Android—no Firebase
              project needed.
            </p>
            <p>
              <strong className="text-[var(--text-primary)]">
                2. Full Firebase AI Logic + App Check (~3 min):
              </strong>{' '}
              Run <span className="font-mono">npx -y firebase-tools@latest init ailogic</span> in
              your Firebase project, paste the Web config snippet in <strong>Option 2</strong> (or
              place <span className="font-mono">google-services.json</span> in{' '}
              <span className="font-mono">android/app/</span>), and register your local App Check
              debug token in <em>Firebase Console → App Check → Apps → Manage debug tokens</em>.
            </p>
            <p>
              <strong className="text-[var(--text-primary)]">3. Zero-Setup Offline Triage:</strong>{' '}
              Local log parsing, secret redaction, synthetic sample logs, and deterministic triage
              work 100% offline with zero keys configured.
            </p>
          </div>
        )}
      </div>

      {/* Cloud Investigator Model Preset Selector (Hydrogen vs Carbon) */}
      <section
        aria-labelledby="setup-cloud-tier-heading"
        className="surface-card p-4 sm:p-5 space-y-3"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="space-y-0.5">
            <h2
              id="setup-cloud-tier-heading"
              className="text-sm font-semibold text-[var(--text-primary)]"
            >
              Cloud Investigator Model (Option 2 &amp; Option 3)
            </h2>
            <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
              Select your default cloud reasoning tier—you can also switch between Hydrogen and
              Carbon before each investigation.
            </p>
          </div>
          <Badge tone="neutral" mono>
            {activeCloudModel}
          </Badge>
        </div>

        <div
          role="radiogroup"
          aria-label="Default cloud investigator model"
          className="grid grid-cols-1 sm:grid-cols-2 gap-2.5"
        >
          {CLOUD_INVESTIGATOR_MODELS.map((opt) => {
            const selected =
              (settings.preferredCloudModel?.trim() || CLOUD_MODEL_HYDROGEN) === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                role="radio"
                aria-checked={selected}
                onClick={() =>
                  onUpdateSettings({
                    ...settings,
                    preferredCloudModel: opt.id,
                  })
                }
                className={`min-h-[48px] text-left p-3 rounded-md border transition-colors cursor-pointer space-y-1 ${
                  selected
                    ? 'border-[#0e7c66] dark:border-[#259d84] bg-[#0e7c66]/[0.06] dark:bg-[#259d84]/[0.09]'
                    : 'border-[var(--border-subtle)] bg-[var(--bg-canvas)] hover:bg-[var(--bg-elevated)]/50'
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-1.5">
                  <span className="text-xs font-semibold text-[var(--text-primary)]">
                    {opt.title}
                  </span>
                  <Badge tone={selected ? 'accent' : 'neutral'}>{opt.tierLabel}</Badge>
                </div>
                <div className="font-mono text-[11px] text-[var(--text-muted)]">{opt.id}</div>
                <p className="text-[11px] text-[var(--text-secondary)] leading-relaxed">
                  {opt.description}
                </p>
              </button>
            );
          })}
        </div>
      </section>

      {/* Section 1: Real Gemini Nano (Android AICore / Chrome) */}
      <section
        aria-labelledby="setup-nano-heading"
        className="surface-card p-4 sm:p-5 space-y-4"
      >
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="flex items-start gap-2.5 min-w-0">
            <Cpu
              className="w-4 h-4 mt-0.5 text-[#0e7c66] dark:text-[#259d84] shrink-0"
              aria-hidden="true"
            />
            <div className="space-y-0.5">
              <h2
                id="setup-nano-heading"
                className="text-sm font-semibold text-[var(--text-primary)]"
              >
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
            <div className="space-y-2">
              <p>
                On supported Pixel, Galaxy, or Snapdragon 8 Gen 3+ phones, open{' '}
                <strong>Settings → Developer options → AICore Settings</strong>, enable{' '}
                <strong>AICore Persistent</strong>, and ensure Android AICore is updated on Google Play over Wi-Fi.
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
            <div className="h-1.5 w-full rounded-full bg-[var(--bg-elevated)] overflow-hidden">
              <div
                className="h-full bg-[#0e7c66] dark:bg-[#259d84] transition-all duration-200"
                style={{ width: `${Math.max(4, nanoProgress)}%` }}
              />
            </div>
          </div>
        )}

        <div className="flex flex-wrap items-center gap-2">
          {nanoDownloadable && (
            <Button size="sm" disabled={nanoDownloading} onClick={handleDownloadAndPrepare}>
              <Download className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{nanoDownloading ? 'Downloading...' : 'Download Gemini Nano'}</span>
            </Button>
          )}

          {nanoAvailable && (
            <Button
              size="sm"
              variant="secondary"
              disabled={isWarmingUp}
              onClick={handleWarmUp}
            >
              <CheckCircle2
                className="w-3.5 h-3.5 text-[#0e7c66] dark:text-[#259d84]"
                aria-hidden="true"
              />
              <span>{isWarmingUp ? 'Warming up...' : 'Warm up Gemini Nano'}</span>
            </Button>
          )}

          <Button
            size="sm"
            variant="secondary"
            disabled={isRefreshing}
            onClick={handleRefresh}
          >
            <RefreshCw
              className={`w-3.5 h-3.5 ${isRefreshing ? 'animate-spin' : ''}`}
              aria-hidden="true"
            />
            <span>{isRefreshing ? 'Checking...' : 'Check device'}</span>
          </Button>
        </div>
      </section>

      {/* Section 2 (Android Only, Strictly Separate): Gemma 3 1B MediaPipe Non-Nano Option */}
      {isAndroid && !nanoAvailable && (
        <section
          aria-labelledby="setup-gemma-heading"
          className="surface-card p-4 sm:p-5 space-y-4"
        >
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div className="flex items-start gap-2.5 min-w-0">
              <HardDrive
                className="w-4 h-4 mt-0.5 text-[#0e7c66] dark:text-[#259d84] shrink-0"
                aria-hidden="true"
              />
              <div className="space-y-0.5">
                <h2
                  id="setup-gemma-heading"
                  className="text-sm font-semibold text-[var(--text-primary)]"
                >
                  Non-AICore Fallback · Google Gemma 3 1B IT (MediaPipe Local)
                </h2>
                <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
                  Separate from Gemini Nano: runs 4-bit quantized{' '}
                  <span className="font-mono">gemma-3-1b-it-int4</span> (~530 MB) 100% offline with GPU acceleration on phones without Android AICore.
                </p>
              </div>
            </div>
            <Badge tone={gemmaReady ? 'accent' : 'neutral'}>
              {gemmaReady
                ? `Gemma 3 ready (${runtimeStatus?.localMediaPipeBackend || 'GPU/CPU'})`
                : 'License required'}
            </Badge>
          </div>

          {gemmaError && (
            <Alert tone="warning" title="Gemma 3 download requires license acceptance">
              <div className="space-y-2 break-words leading-relaxed">
                <p>{gemmaError}</p>
                <div className="flex flex-wrap gap-2 pt-1">
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() => onOpenExternalUrl(GEMMA_HF_REPO_URL)}
                  >
                    <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Open Gemma license page</span>
                  </Button>
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() => setGemmaGuideOpen(true)}
                  >
                    <FileCheck2 className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Read full setup steps</span>
                  </Button>
                </div>
              </div>
            </Alert>
          )}

          {localDownloading && (
            <div className="space-y-1.5" aria-live="polite">
              <div className="flex items-center justify-between text-xs text-[var(--text-secondary)] tabular-nums">
                <span>
                  {localModelProgress && localModelProgress.totalMb > 0
                    ? `Downloading Gemma 3 1B (${localModelProgress.downloadedMb} / ${localModelProgress.totalMb} MB)...`
                    : 'Downloading Gemma 3 1B (.task)...'}
                </span>
                <span className="font-mono">{gemmaProgress}%</span>
              </div>
              <div className="h-1.5 w-full rounded-full bg-[var(--bg-elevated)] overflow-hidden">
                <div
                  className="h-full bg-[#0e7c66] dark:bg-[#259d84] transition-all duration-200"
                  style={{ width: `${Math.max(4, gemmaProgress)}%` }}
                />
              </div>
            </div>
          )}

          {!gemmaReady && (
            <div className="rounded-md bg-[var(--bg-canvas)] border border-[var(--border-subtle)] p-3.5 space-y-3">
              <div className="space-y-1 text-xs text-[var(--text-secondary)] leading-relaxed">
                <p className="font-medium text-[var(--text-primary)]">
                  Why is license acceptance required?
                </p>
                <p>
                  Google distributes Gemma 3 weights under the <strong>Gemma Terms of Use</strong> on a gated Hugging Face repository (<span className="font-mono break-all">litert-community/Gemma3-1B-IT</span>). Accept Google&apos;s license once in your browser, then either paste a Hugging Face Read token below or import a downloaded <span className="font-mono">.task</span> file.
                </p>
              </div>

              <div className="flex flex-wrap gap-2">
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => onOpenExternalUrl(GEMMA_HF_REPO_URL)}
                >
                  <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>1. Accept Gemma license on Hugging Face</span>
                </Button>
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => onOpenExternalUrl(GEMMA_HF_TOKEN_URL)}
                >
                  <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>2. Get Read token (hf_...)</span>
                </Button>
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="hf-token-input"
                  className="block text-xs font-medium text-[var(--text-primary)]"
                >
                  Hugging Face Read token{' '}
                  <span className="font-normal text-[var(--text-muted)]">
                    (used once for download, never stored)
                  </span>
                </label>
                <Input
                  id="hf-token-input"
                  mono
                  type={showHfToken ? 'text' : 'password'}
                  value={hfTokenInput}
                  onChange={(e) => setHfTokenInput(e.target.value)}
                  placeholder="hf_..."
                  autoComplete="off"
                  spellCheck={false}
                  trailingAction={
                    <button
                      type="button"
                      onClick={() => setShowHfToken((s) => !s)}
                      aria-label={showHfToken ? 'Hide token' : 'Show token'}
                      className="min-h-[34px] min-w-[34px] inline-flex items-center justify-center text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
                    >
                      {showHfToken ? (
                        <EyeOff className="w-4 h-4" aria-hidden="true" />
                      ) : (
                        <Eye className="w-4 h-4" aria-hidden="true" />
                      )}
                    </button>
                  }
                />
              </div>
            </div>
          )}

          <div className="flex flex-wrap items-center gap-2">
            {!gemmaReady && (
              <>
                <Button
                  size="sm"
                  disabled={localDownloading || isImportingLocal}
                  onClick={() => executeGemmaDownload()}
                >
                  <Download className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>
                    {localDownloading
                      ? `Downloading (${gemmaProgress}%)`
                      : hfTokenInput.trim()
                        ? 'Download Gemma 3 1B (~530 MB)'
                        : 'Accept License & Download Gemma 3'}
                  </span>
                </Button>
                <Button
                  size="sm"
                  variant="secondary"
                  disabled={localDownloading || isImportingLocal}
                  onClick={handleImportLocal}
                >
                  <FolderOpen className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>{isImportingLocal ? 'Importing...' : 'Import .task / .litertlm file'}</span>
                </Button>
              </>
            )}

            {gemmaReady && (
              <>
                <Button
                  size="sm"
                  variant="secondary"
                  disabled={isWarmingUp}
                  onClick={handleWarmUp}
                >
                  <CheckCircle2
                    className="w-3.5 h-3.5 text-[#0e7c66] dark:text-[#259d84]"
                    aria-hidden="true"
                  />
                  <span>{isWarmingUp ? 'Warming up...' : 'Warm up Gemma 3'}</span>
                </Button>
                <Button size="sm" variant="ghost" onClick={() => onDeleteLocalModel()}>
                  <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Remove Gemma 3 model</span>
                </Button>
              </>
            )}
          </div>
        </section>
      )}

      {/* Section 3: Firebase AI Logic + App Check + Remote Config */}
      <section
        aria-labelledby="setup-firebase-heading"
        className="surface-card p-4 sm:p-5 space-y-4"
      >
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="flex items-start gap-2.5 min-w-0">
            <Cloud
              className="w-4 h-4 mt-0.5 text-[#0e7c66] dark:text-[#259d84] shrink-0"
              aria-hidden="true"
            />
            <div className="space-y-0.5">
              <h2
                id="setup-firebase-heading"
                className="text-sm font-semibold text-[var(--text-primary)]"
              >
                Option 2 · Firebase AI Logic Hybrid &amp; App Check
              </h2>
              <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
                Uses Firebase AI Logic (<span className="font-mono">ONLY_ON_DEVICE</span> for Gemini Nano &amp; <span className="font-mono">ONLY_IN_CLOUD</span> for <span className="font-mono">{activeCloudModel}</span>) with limited-use App Check replay protection, Remote Config, and optional sanitized Firestore sync.
              </p>
            </div>
          </div>
          <Badge tone={option2AppCheckReady ? 'accent' : firebaseHybridReady ? 'warning' : 'neutral'}>
            {option2AppCheckReady
              ? 'App Check Ready'
              : firebaseHybridReady
                ? 'Configured (App Check needed)'
                : 'Not configured'}
          </Badge>
        </div>

        {isAndroid ? (
          <div className="space-y-2.5">
            {firebaseHybridReady && (
              <div className="rounded bg-[var(--bg-elevated)]/60 px-3 py-2 text-xs text-[var(--text-secondary)] flex flex-wrap items-center gap-x-3 gap-y-1">
                <span>
                  Runtime: <strong className="text-[var(--text-primary)]">Android Native</strong>
                </span>
                <span>·</span>
                <span>
                  App Check:{' '}
                  <strong className="text-[var(--text-primary)]">
                    {option2AppCheckReady ? 'Play Integrity / Debug Active' : 'Unconfigured'}
                  </strong>
                </span>
                <span>·</span>
                <span>
                  Model:{' '}
                  <strong className="font-mono text-[var(--text-primary)]">
                    {activeCloudModel}
                  </strong>
                </span>
              </div>
            )}
            <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
              {firebaseHybridReady
                ? `Android google-services.json detected. Firebase AI Logic (${activeCloudModel}) and App Check are active.`
                : 'Place google-services.json in android/app/ (and optional APP_CHECK_DEBUG_TOKEN in android/local.properties) to enable Android Firebase AI Logic Hybrid.'}
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            {firebaseStatus.configured && (
              <div className="rounded bg-[var(--bg-elevated)]/60 px-3 py-2 text-xs text-[var(--text-secondary)] flex flex-wrap items-center gap-x-3 gap-y-1">
                <span>
                  Project:{' '}
                  <strong className="font-mono text-[var(--text-primary)]">
                    {firebaseStatus.projectId}
                  </strong>
                </span>
                <span>·</span>
                <span>
                  App Check:{' '}
                  <strong className="text-[var(--text-primary)]">
                    {firebaseStatus.appCheckReady
                      ? firebaseStatus.appCheckDebugMode
                        ? 'Debug Token Active'
                        : 'reCAPTCHA Enterprise'
                      : 'Unconfigured'}
                  </strong>
                </span>
                <span>·</span>
                <span>
                  Remote Config:{' '}
                  <strong className="font-mono text-[var(--text-primary)]">
                    {firebaseStatus.remoteConfig.cloudModelName}
                  </strong>
                </span>
              </div>
            )}

            <div className="space-y-1.5">
              <label
                htmlFor="firebase-web-config-input"
                className="block text-xs font-medium text-[var(--text-primary)]"
              >
                Firebase Web Config JSON (or set <span className="font-mono">VITE_FIREBASE_*</span> in{' '}
                <span className="font-mono">.env.local</span>)
              </label>
              <Textarea
                id="firebase-web-config-input"
                mono
                rows={3}
                value={fbConfigInput}
                onChange={(e) => setFbConfigInput(e.target.value)}
                placeholder='{"apiKey":"...","authDomain":"...","projectId":"...","appId":"..."}'
                spellCheck={false}
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div className="space-y-1">
                <label
                  htmlFor="appcheck-sitekey-input"
                  className="block text-[11px] font-medium text-[var(--text-secondary)]"
                >
                  reCAPTCHA Enterprise Site Key
                </label>
                <Input
                  id="appcheck-sitekey-input"
                  mono
                  value={siteKeyInput}
                  onChange={(e) => setSiteKeyInput(e.target.value)}
                  placeholder="6Lc..."
                  autoComplete="off"
                  spellCheck={false}
                />
              </div>

              <div className="space-y-1">
                <label
                  htmlFor="appcheck-debug-input"
                  className="block text-[11px] font-medium text-[var(--text-secondary)]"
                >
                  App Check Debug Token UUID (local dev)
                </label>
                <Input
                  id="appcheck-debug-input"
                  mono
                  type="password"
                  value={debugTokenInput}
                  onChange={(e) => setDebugTokenInput(e.target.value)}
                  placeholder="Auto-generated in dev console if blank"
                  autoComplete="off"
                  spellCheck={false}
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <Button
                size="sm"
                disabled={isConnectingFirebase}
                onClick={handleSaveFirebaseWeb}
              >
                {isConnectingFirebase ? 'Connecting...' : 'Connect Firebase AI Logic'}
              </Button>
              <span className="text-[11px] text-[var(--text-muted)]">
                Provision via <span className="font-mono">npx -y firebase-tools@latest init ailogic</span>
              </span>
            </div>

            {fbError && (
              <p className="text-xs text-red-600 dark:text-red-400" role="alert">
                {fbError}
              </p>
            )}
            {fbSuccess && (
              <p className="text-xs text-[#0e7c66] dark:text-[#259d84]" role="status">
                {fbSuccess}
              </p>
            )}
          </div>
        )}
      </section>

      {/* Section 4: Standalone Gemini API Key */}
      <section
        aria-labelledby="setup-apikey-heading"
        className="surface-card p-4 sm:p-5 space-y-4"
      >
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="flex items-start gap-2.5 min-w-0">
            <KeyRound
              className="w-4 h-4 mt-0.5 text-[#0e7c66] dark:text-[#259d84] shrink-0"
              aria-hidden="true"
            />
            <div className="space-y-0.5">
              <h2
                id="setup-apikey-heading"
                className="text-sm font-semibold text-[var(--text-primary)]"
              >
                Option 3 · Gemini API Key (Any Android device or browser)
              </h2>
              <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
                Works on every phone &amp; browser without a Firebase project. Uses{' '}
                <span className="font-mono">{activeCloudModel}</span> on sanitized logs only.
              </p>
            </div>
          </div>
          {hasSavedKey && <Badge tone="accent">Connected</Badge>}
        </div>

        <div className="space-y-2">
          <label
            htmlFor="gemini-api-key-input"
            className="block text-xs font-medium text-[var(--text-primary)]"
          >
            Gemini API Key
          </label>
          <div className="flex flex-col sm:flex-row gap-2">
            <div className="flex-1">
              <Input
                id="gemini-api-key-input"
                mono
                type={showKey ? 'text' : 'password'}
                value={apiKeyInput}
                onChange={(e) => setApiKeyInput(e.target.value)}
                placeholder="AIza..."
                autoComplete="off"
                spellCheck={false}
                trailingAction={
                  <button
                    type="button"
                    onClick={() => setShowKey((prev) => !prev)}
                    aria-label={showKey ? 'Hide API key' : 'Show API key'}
                    className="min-h-[34px] min-w-[34px] inline-flex items-center justify-center text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
                  >
                    {showKey ? (
                      <EyeOff className="w-4 h-4" aria-hidden="true" />
                    ) : (
                      <Eye className="w-4 h-4" aria-hidden="true" />
                    )}
                  </button>
                }
              />
            </div>
            <Button size="md" disabled={isVerifyingKey} onClick={handleVerifyAndSaveKey}>
              {isVerifyingKey ? 'Verifying...' : 'Verify & Save'}
            </Button>
          </div>
          <p className="text-[11px] text-[var(--text-muted)]">
            Create a free key at{' '}
            <button
              type="button"
              onClick={() => onOpenExternalUrl('https://aistudio.google.com/apikey')}
              className="font-mono text-[#0e7c66] dark:text-[#259d84] hover:underline cursor-pointer"
            >
              aistudio.google.com/apikey
            </button>
            . Stored encrypted on this device.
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
        <ShieldCheck
          className="w-4 h-4 text-[#0e7c66] dark:text-[#259d84] shrink-0 mt-0.5"
          aria-hidden="true"
        />
        <span>
          Secret detection and redaction always execute locally on your device before any AI model sees your logs.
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

      {/* Full, Scrollable Gemma 3 License & Download Guide Drawer */}
      <Drawer
        open={gemmaGuideOpen}
        title="Accept Gemma 3 License & Download"
        onClose={() => setGemmaGuideOpen(false)}
      >
        <div className="space-y-4 pt-1 text-xs text-[var(--text-secondary)] leading-relaxed">
          {gemmaError && (
            <Alert tone="warning" title="Download blocked by Hugging Face">
              <p className="break-words leading-relaxed">{gemmaError}</p>
            </Alert>
          )}

          <p>
            Google distributes <strong>Gemma 3 1B IT</strong> weights under the{' '}
            <strong>Gemma Terms of Use</strong> inside the gated Hugging Face repository{' '}
            <span className="font-mono break-all text-[var(--text-primary)]">
              litert-community/Gemma3-1B-IT
            </span>
            . Because Hugging Face requires your account to accept Google&apos;s license before downloading, follow these two steps once:
          </p>

          <div className="rounded-md border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3 space-y-2">
            <div className="font-semibold text-[var(--text-primary)]">
              Step 1 · Accept Google&apos;s Gemma license
            </div>
            <p>
              Open the model page in your browser, sign in to Hugging Face, read the Gemma Terms of Use, and tap <strong>&ldquo;Agree and access repository&rdquo;</strong>.
            </p>
            <Button
              size="sm"
              variant="secondary"
              fullWidth
              onClick={() => onOpenExternalUrl(GEMMA_HF_REPO_URL)}
            >
              <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Open Gemma 3 page on Hugging Face</span>
            </Button>
          </div>

          <div className="rounded-md border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3 space-y-2.5">
            <div className="font-semibold text-[var(--text-primary)]">
              Step 2 · Paste a Hugging Face Read token
            </div>
            <p>
              Create a free Hugging Face <strong>Read</strong> token (if Using Fine-grained tokens, enable <em>&ldquo;Read access to contents of all public gated repos you can access&rdquo;</em>) and paste it below. Your token is used once for this download and is never saved.
            </p>
            <Button
              size="sm"
              variant="secondary"
              fullWidth
              onClick={() => onOpenExternalUrl(GEMMA_HF_TOKEN_URL)}
            >
              <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Create Read token on Hugging Face</span>
            </Button>

            <Input
              id="drawer-hf-token-input"
              mono
              type={showHfToken ? 'text' : 'password'}
              value={hfTokenInput}
              onChange={(e) => setHfTokenInput(e.target.value)}
              placeholder="Paste hf_... token here"
              autoComplete="off"
              spellCheck={false}
              trailingAction={
                <button
                  type="button"
                  onClick={() => setShowHfToken((s) => !s)}
                  aria-label={showHfToken ? 'Hide token' : 'Show token'}
                  className="min-h-[34px] min-w-[34px] inline-flex items-center justify-center text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
                >
                  {showHfToken ? (
                    <EyeOff className="w-4 h-4" aria-hidden="true" />
                  ) : (
                    <Eye className="w-4 h-4" aria-hidden="true" />
                  )}
                </button>
              }
            />

            <Button
              size="md"
              fullWidth
              disabled={!hfTokenInput.trim() || localDownloading}
              onClick={() => executeGemmaDownload(hfTokenInput)}
            >
              <Download className="w-4 h-4" aria-hidden="true" />
              <span>
                {localDownloading
                  ? `Downloading (${gemmaProgress}%)...`
                  : 'Download Gemma 3 1B (~530 MB)'}
              </span>
            </Button>
          </div>

          <div className="rounded-md border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3 space-y-2">
            <div className="font-semibold text-[var(--text-primary)]">
              Alternative · Import a downloaded .task file
            </div>
            <p>
              If you downloaded the <span className="font-mono">.task</span> file directly in Chrome from the Hugging Face Files tab after accepting the license, select it from your phone&apos;s Downloads folder instead—no token needed.
            </p>
            <Button
              size="sm"
              variant="secondary"
              fullWidth
              disabled={localDownloading || isImportingLocal}
              onClick={handleImportLocal}
            >
              <FolderOpen className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{isImportingLocal ? 'Importing...' : 'Import .task / .litertlm file'}</span>
            </Button>
          </div>
        </div>
      </Drawer>
    </div>
  );
}
