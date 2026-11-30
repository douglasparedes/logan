import { useState } from 'react';
import { ArrowRight, ShieldCheck, Sparkles } from 'lucide-react';
import {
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
import { Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { CloudModelTierSection } from './CloudModelTierSection';
import { EvaluatorGuideCard } from './EvaluatorGuideCard';
import { FirebaseLogicSection } from './FirebaseLogicSection';
import { GeminiApiKeySection } from './GeminiApiKeySection';
import { GeminiNanoSection } from './GeminiNanoSection';
import { GemmaFallbackSection } from './GemmaFallbackSection';
import { GemmaLicenseDrawer } from './GemmaLicenseDrawer';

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
  onSignInEmailPassword?: (email: string, password: string) => Promise<void>;
  onSignOutFirebase?: () => Promise<void>;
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

export function AiSetupScreen({
  settings,
  runtimeStatus,
  firebaseStatus,
  downloadProgress,
  localModelProgress,
  onRefreshRuntime,
  onConnectFirebaseWeb,
  onSignInEmailPassword,
  onSignOutFirebase,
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
          : InferenceMode.CLOUD_ONLY,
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
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1.5 min-w-0">
          <div className="inline-flex items-center gap-1.5 font-mono text-[11px] uppercase tracking-[0.07em] text-[var(--accent-primary)]">
            <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
            <span>{aiReady ? 'AI Runtime Connected' : 'AI Setup Required'}</span>
          </div>
          <h1 className="font-display text-xl sm:text-2xl font-semibold tracking-[-0.02em] text-[var(--text-primary)]">
            {aiReady ? 'AI runtime configuration' : 'Set up AI before analyzing logs'}
          </h1>
          <p className="text-sm text-[var(--text-secondary)] leading-relaxed max-w-2xl">
            Connect On-Device Gemini Nano, the separate offline Gemma 3 1B model, Firebase AI
            Logic, or a Gemini API key to run AI log diagnostics.
          </p>
        </div>

        <Badge tone="outline" className="mt-0.5">
          {isAndroid ? 'Android native' : 'Browser preview'}
        </Badge>
      </div>

      {/* Collapsible Evaluator Quickstart Banner */}
      <EvaluatorGuideCard
        open={judgeGuideOpen}
        onToggle={() => setJudgeGuideOpen((prev) => !prev)}
      />

      {/* Cloud Investigator Model Preset Selector */}
      <CloudModelTierSection
        settings={settings}
        activeCloudModel={activeCloudModel}
        onUpdateSettings={onUpdateSettings}
      />

      {/* Runtime Integration Cards (1-col mobile/tablet → balanced 2-col desktop grid) */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 items-start">
        <div className="lg:col-start-1 lg:row-start-1 min-w-0">
          <GeminiNanoSection
            isAndroid={isAndroid}
            runtimeStatus={runtimeStatus}
            nanoAvailable={nanoAvailable}
            nanoDownloadable={nanoDownloadable}
            nanoDownloading={nanoDownloading}
            nanoProgress={nanoProgress}
            showAiCoreTroubleshooting={showAiCoreTroubleshooting}
            isWarmingUp={isWarmingUp}
            isRefreshing={isRefreshing}
            onDownloadAndPrepare={handleDownloadAndPrepare}
            onWarmUp={handleWarmUp}
            onRefresh={handleRefresh}
            onOpenAiCorePlayStore={onOpenAiCorePlayStore}
          />
        </div>

        {isAndroid && !nanoAvailable && (
          <div className="lg:col-start-1 min-w-0">
            <GemmaFallbackSection
              runtimeStatus={runtimeStatus}
              gemmaReady={gemmaReady}
              localDownloading={localDownloading}
              isImportingLocal={isImportingLocal}
              isWarmingUp={isWarmingUp}
              localModelProgress={localModelProgress}
              gemmaProgress={gemmaProgress}
              gemmaError={gemmaError}
              hfTokenInput={hfTokenInput}
              showHfToken={showHfToken}
              onChangeHfToken={setHfTokenInput}
              onToggleShowHfToken={() => setShowHfToken((s) => !s)}
              onOpenExternalUrl={onOpenExternalUrl}
              onOpenGuide={() => setGemmaGuideOpen(true)}
              onDownload={() => executeGemmaDownload()}
              onImport={handleImportLocal}
              onWarmUp={handleWarmUp}
              onDelete={onDeleteLocalModel}
            />
          </div>
        )}

        <div className="lg:col-start-2 lg:row-start-1 lg:row-span-3 min-w-0">
          <FirebaseLogicSection
            isAndroid={isAndroid}
            firebaseStatus={firebaseStatus}
            firebaseHybridReady={firebaseHybridReady}
            option2AppCheckReady={option2AppCheckReady}
            activeCloudModel={activeCloudModel}
            fbConfigInput={fbConfigInput}
            siteKeyInput={siteKeyInput}
            debugTokenInput={debugTokenInput}
            isConnectingFirebase={isConnectingFirebase}
            fbError={fbError}
            fbSuccess={fbSuccess}
            onChangeFbConfig={setFbConfigInput}
            onChangeSiteKey={setSiteKeyInput}
            onChangeDebugToken={setDebugTokenInput}
            onSaveFirebaseWeb={handleSaveFirebaseWeb}
            onSignInEmailPassword={onSignInEmailPassword}
            onSignOutFirebase={onSignOutFirebase}
          />
        </div>

        <div className="lg:col-start-1 min-w-0">
          <GeminiApiKeySection
            isAndroid={isAndroid}
            activeCloudModel={activeCloudModel}
            hasSavedKey={hasSavedKey}
            apiKeyInput={apiKeyInput}
            showKey={showKey}
            isVerifyingKey={isVerifyingKey}
            keyError={keyError}
            keySuccess={keySuccess}
            onChangeApiKey={setApiKeyInput}
            onToggleShowKey={() => setShowKey((prev) => !prev)}
            onVerifyAndSave={handleVerifyAndSaveKey}
            onRemoveKey={handleRemoveKey}
            onOpenExternalUrl={onOpenExternalUrl}
          />
        </div>
      </div>

      {/* Privacy guarantee line */}
      <div className="flex items-start gap-2 text-xs text-[var(--text-muted)]">
        <ShieldCheck
          className="w-4 h-4 text-[var(--status-ok)] shrink-0 mt-0.5"
          aria-hidden="true"
        />
        <span>
          Secret detection and redaction always execute locally on your device before any AI model
          sees your logs.
        </span>
      </div>

      {/* Footer navigation */}
      <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-2.5 pt-3 border-t border-[var(--border-subtle)]">
        <Button variant="secondary" size="md" onClick={onBackToDashboard}>
          Back to dashboard
        </Button>
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
          {!aiReady && (
            <Button variant="secondary" size="md" onClick={onContinueToAnalysis}>
              <span>Continue with offline local rules</span>
              <ArrowRight className="w-4 h-4" aria-hidden="true" />
            </Button>
          )}
          {aiReady && (
            <Button size="md" onClick={onContinueToAnalysis}>
              <span>Continue to log analysis</span>
              <ArrowRight className="w-4 h-4" aria-hidden="true" />
            </Button>
          )}
        </div>
      </div>

      {/* Gemma 3 License & Download Guide Drawer */}
      <GemmaLicenseDrawer
        open={gemmaGuideOpen}
        gemmaError={gemmaError}
        hfTokenInput={hfTokenInput}
        showHfToken={showHfToken}
        localDownloading={localDownloading}
        isImportingLocal={isImportingLocal}
        gemmaProgress={gemmaProgress}
        onClose={() => setGemmaGuideOpen(false)}
        onChangeHfToken={setHfTokenInput}
        onToggleShowHfToken={() => setShowHfToken((s) => !s)}
        onOpenExternalUrl={onOpenExternalUrl}
        onDownloadWithToken={(token) => executeGemmaDownload(token)}
        onImportLocal={handleImportLocal}
      />
    </div>
  );
}
