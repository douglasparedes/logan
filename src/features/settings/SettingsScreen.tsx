import { useState } from 'react';
import { Cloud, Download, LogIn, LogOut, Plus, RefreshCw, ShieldCheck, Trash2, UserCheck, X } from 'lucide-react';
import {
  CLOUD_INVESTIGATOR_MODELS,
  CLOUD_MODEL_HYDROGEN,
  DEFAULT_REMOTE_AI_CONFIG,
  InferenceMode,
  RuntimeAvailabilityStatus,
  type AppSettings,
  type FirebaseEcosystemStatus,
  type RuntimeStatus,
  type ThemePreference,
} from '../../core/domain/types';
import type { StorageStats } from '../../core/interfaces/storage';
import { Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { ConfirmDialog } from '../../components/ui/ConfirmDialog';
import { Input } from '../../components/ui/Input';
import { SegmentedControl } from '../../components/ui/SegmentedControl';
import { Select } from '../../components/ui/Select';

interface SettingsScreenProps {
  settings: AppSettings;
  runtimeStatus: RuntimeStatus | null;
  firebaseStatus: FirebaseEcosystemStatus;
  downloadProgress: number | null;
  storageStats: StorageStats | null;
  onUpdateSettings: (next: AppSettings) => void;
  onRefreshRuntime: () => Promise<void> | void;
  onRefreshRemoteConfig: () => Promise<void> | void;
  onSignInAnonymous: () => Promise<void> | void;
  onSignInGoogle: () => Promise<void> | void;
  onSignOutFirebase: () => Promise<void> | void;
  onPullCloudHistory: () => Promise<void> | void;
  onDownloadModel: () => Promise<void> | void;
  onWarmUpModel: () => Promise<void> | void;
  onOpenAiSetup: () => void;
  onExportAllData: () => void;
  onClearHistory: () => void;
  onDeleteAllLocalData: () => void;
}

function formatNanoAvailability(availability?: RuntimeAvailabilityStatus): string {
  if (!availability) return 'Checking...';
  switch (availability) {
    case RuntimeAvailabilityStatus.AVAILABLE:
      return 'Gemini Nano available';
    case RuntimeAvailabilityStatus.DOWNLOAD_REQUIRED:
      return 'Model download required';
    case RuntimeAvailabilityStatus.DOWNLOADING:
      return 'Model downloading';
    case RuntimeAvailabilityStatus.FALLBACK_MODEL_READY:
    case RuntimeAvailabilityStatus.FALLBACK_MODEL_DOWNLOADING:
    case RuntimeAvailabilityStatus.UNSUPPORTED_DEVICE:
      return 'Device not supported for Nano';
    case RuntimeAvailabilityStatus.TEMPORARILY_UNAVAILABLE:
      return 'Temporarily unavailable';
    case RuntimeAvailabilityStatus.DETERMINISTIC_ONLY:
      return 'Deterministic local';
  }
}

export function SettingsScreen({
  settings,
  runtimeStatus,
  firebaseStatus,
  downloadProgress,
  storageStats,
  onUpdateSettings,
  onRefreshRuntime,
  onRefreshRemoteConfig,
  onSignInAnonymous,
  onSignInGoogle,
  onSignOutFirebase,
  onPullCloudHistory,
  onDownloadModel,
  onWarmUpModel,
  onOpenAiSetup,
  onExportAllData,
  onClearHistory,
  onDeleteAllLocalData,
}: SettingsScreenProps) {
  const [confirmClearOpen, setConfirmClearOpen] = useState(false);
  const [confirmWipeOpen, setConfirmWipeOpen] = useState(false);
  const [newPatternLabel, setNewPatternLabel] = useState('');
  const [newPatternRegex, setNewPatternRegex] = useState('');
  const [patternError, setPatternError] = useState<string | null>(null);
  const [isRefreshingRuntime, setIsRefreshingRuntime] = useState(false);
  const [isRefreshingRemote, setIsRefreshingRemote] = useState(false);
  const [isDownloadingModel, setIsDownloadingModel] = useState(false);
  const [isWarmingUpModel, setIsWarmingUpModel] = useState(false);
  const [isSyncingCloud, setIsSyncingCloud] = useState(false);
  const [isAuthBusy, setIsAuthBusy] = useState(false);

  const handleAddCustomPattern = () => {
    setPatternError(null);
    const label = newPatternLabel.trim();
    const pattern = newPatternRegex.trim();
    if (!label || !pattern) {
      setPatternError('Provide both a pattern label and a regular expression.');
      return;
    }
    try {
      new RegExp(pattern);
    } catch {
      setPatternError('Invalid regular expression syntax.');
      return;
    }

    onUpdateSettings({
      ...settings,
      customPatterns: [
        ...settings.customPatterns,
        {
          id: `pat_${Date.now()}`,
          label,
          pattern,
          enabled: true,
        },
      ],
    });
    setNewPatternLabel('');
    setNewPatternRegex('');
  };

  const handleRemoveCustomPattern = (id: string) => {
    onUpdateSettings({
      ...settings,
      customPatterns: settings.customPatterns.filter((p) => p.id !== id),
    });
  };

  const handleRefreshClick = async () => {
    setIsRefreshingRuntime(true);
    try {
      await onRefreshRuntime();
    } finally {
      setIsRefreshingRuntime(false);
    }
  };

  const handleRefreshRemoteClick = async () => {
    setIsRefreshingRemote(true);
    try {
      await onRefreshRemoteConfig();
    } finally {
      setIsRefreshingRemote(false);
    }
  };

  const handleDownloadClick = async () => {
    setIsDownloadingModel(true);
    try {
      await onDownloadModel();
    } finally {
      setIsDownloadingModel(false);
    }
  };

  const handleWarmUpClick = async () => {
    setIsWarmingUpModel(true);
    try {
      await onWarmUpModel();
    } finally {
      setIsWarmingUpModel(false);
    }
  };

  const handlePullCloudClick = async () => {
    setIsSyncingCloud(true);
    try {
      await onPullCloudHistory();
    } finally {
      setIsSyncingCloud(false);
    }
  };

  const handleAuthAction = async (fn: () => Promise<void> | void) => {
    setIsAuthBusy(true);
    try {
      await fn();
    } finally {
      setIsAuthBusy(false);
    }
  };

  const canDownloadModel =
    runtimeStatus?.availability === RuntimeAvailabilityStatus.DOWNLOAD_REQUIRED;
  const canWarmUp =
    runtimeStatus?.availability === RuntimeAvailabilityStatus.AVAILABLE ||
    runtimeStatus?.availability === RuntimeAvailabilityStatus.FALLBACK_MODEL_READY;
  const hasSavedAnalyses = (storageStats?.analysisCount ?? 0) > 0;
  const activeCloudModel =
    runtimeStatus?.remoteModelName ||
    firebaseStatus.remoteConfig.cloudModelName ||
    DEFAULT_REMOTE_AI_CONFIG.cloudModelName;

  return (
    <div className="space-y-10">
      <div className="space-y-1">
        <h1 className="font-display text-xl sm:text-2xl font-semibold">Settings &amp; privacy</h1>
        <p className="text-sm text-[var(--text-secondary)]">
          Manage theme, local AI models, redaction privacy boundaries, and local storage.
        </p>
      </div>

      {/* 1. General */}
      <section aria-labelledby="settings-general" className="space-y-3">
        <h2 id="settings-general" className="text-sm font-semibold text-[var(--text-primary)]">
          General
        </h2>
        <div className="border-y border-[var(--border-subtle)] divide-y divide-[var(--border-subtle)]">
          <div className="py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <div className="text-[13px] font-medium text-[var(--text-primary)]">Theme</div>
              <div className="text-xs text-[var(--text-secondary)]">
                Choose System, Dark graphite, or Light neutral appearance.
              </div>
            </div>
            <SegmentedControl<ThemePreference>
              ariaLabel="Theme preference"
              value={settings.theme}
              fullWidthOnMobile
              onChange={(theme) => onUpdateSettings({ ...settings, theme })}
              options={[
                { value: 'system', label: 'System' },
                { value: 'dark', label: 'Dark' },
                { value: 'light', label: 'Light' },
              ]}
            />
          </div>

          <div className="py-3.5 flex items-center justify-between gap-4">
            <div>
              <div className="text-[13px] font-medium text-[var(--text-primary)]">About logan</div>
              <div className="text-xs text-[var(--text-secondary)]">
                Privacy-first AI debugging assistant · Debug smarter. Leak less.
              </div>
            </div>
            <span className="font-mono text-xs text-[var(--text-muted)] tabular-nums">v1.1.0</span>
          </div>
        </div>
      </section>

      {/* 2. AI and Model */}
      <section aria-labelledby="settings-ai" className="space-y-3">
        <h2 id="settings-ai" className="text-sm font-semibold text-[var(--text-primary)]">
          AI and model
        </h2>
        <div className="border-y border-[var(--border-subtle)] divide-y divide-[var(--border-subtle)]">
          <div className="py-4 space-y-3.5">
            <div className="space-y-1.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-[13px] font-medium text-[var(--text-primary)]">
                  Gemini Nano availability
                </span>
                <Badge
                  tone={
                    runtimeStatus?.availability === RuntimeAvailabilityStatus.AVAILABLE
                      ? 'accent'
                      : 'neutral'
                  }
                >
                  {formatNanoAvailability(runtimeStatus?.availability)}
                </Badge>
              </div>
              <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
                {runtimeStatus?.statusMessage || 'Inspecting local device runtime...'}
              </p>
              {runtimeStatus?.modelName && (
                <p className="text-xs font-mono text-[var(--text-muted)]">
                  Active local engine: {runtimeStatus.localEngine || 'DETERMINISTIC_RULES'} ·{' '}
                  {runtimeStatus.modelName}
                  {runtimeStatus.modelVersion ? ` (${runtimeStatus.modelVersion})` : ''}
                </p>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <Button variant="primary" size="sm" onClick={onOpenAiSetup}>
                AI runtime options
              </Button>
              <Button
                variant="secondary"
                size="sm"
                disabled={isRefreshingRuntime}
                onClick={handleRefreshClick}
              >
                <RefreshCw
                  className={`w-3.5 h-3.5 ${isRefreshingRuntime ? 'animate-spin' : ''}`}
                  aria-hidden="true"
                />
                <span>{isRefreshingRuntime ? 'Checking...' : 'Retry model initialization'}</span>
              </Button>
              <Button
                variant="secondary"
                size="sm"
                disabled={!canDownloadModel || isDownloadingModel}
                onClick={handleDownloadClick}
              >
                <Download className="w-3.5 h-3.5" aria-hidden="true" />
                <span>
                  {isDownloadingModel
                    ? `Downloading${downloadProgress !== null ? ` (${downloadProgress}%)` : '...'}`
                    : 'Download model'}
                </span>
              </Button>
              <Button
                variant="secondary"
                size="sm"
                disabled={!canWarmUp || isWarmingUpModel}
                onClick={handleWarmUpClick}
              >
                {isWarmingUpModel ? 'Warming up...' : 'Warm up model'}
              </Button>
            </div>
          </div>

          {/* Configurable Cloud Investigator Model ID */}
          <div className="py-4 space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="space-y-0.5 max-w-md">
                <label
                  htmlFor="preferred-cloud-model-input"
                  className="text-[13px] font-medium text-[var(--text-primary)]"
                >
                  Default cloud investigator model
                </label>
                <div className="text-xs text-[var(--text-secondary)] leading-relaxed">
                  Choose between <span className="font-mono">gemini-4-hydrogen</span> (fast 6-step default) and{' '}
                  <span className="font-mono">gemini-4-carbon</span> (advanced 10-step deep reasoning). You can also switch per run on the investigation screen—never auto-escalates.
                </div>
              </div>

              <div className="flex items-center gap-2 w-full sm:w-72">
                <Input
                  id="preferred-cloud-model-input"
                  type="text"
                  mono
                  value={settings.preferredCloudModel ?? ''}
                  onChange={(e) =>
                    onUpdateSettings({
                      ...settings,
                      preferredCloudModel: e.target.value,
                    })
                  }
                  placeholder={activeCloudModel}
                />
                {Boolean(settings.preferredCloudModel?.trim()) &&
                  settings.preferredCloudModel?.trim() !== CLOUD_MODEL_HYDROGEN && (
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() =>
                        onUpdateSettings({
                          ...settings,
                          preferredCloudModel: CLOUD_MODEL_HYDROGEN,
                        })
                      }
                    >
                      Reset
                    </Button>
                  )}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {CLOUD_INVESTIGATOR_MODELS.map((opt) => {
                const selected =
                  (settings.preferredCloudModel?.trim() || CLOUD_MODEL_HYDROGEN) === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() =>
                      onUpdateSettings({
                        ...settings,
                        preferredCloudModel: opt.id,
                      })
                    }
                    className={`min-h-[44px] text-left px-3 py-2.5 rounded-md border transition-colors cursor-pointer flex items-center justify-between gap-2 ${
                      selected
                        ? 'border-[#0e7c66] dark:border-[#259d84] bg-[#0e7c66]/[0.06] dark:bg-[#259d84]/[0.09]'
                        : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] hover:bg-[var(--bg-elevated)]/50'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-[var(--text-primary)]">
                        {opt.title}
                      </div>
                      <div className="font-mono text-[11px] text-[var(--text-muted)]">{opt.id}</div>
                    </div>
                    <Badge tone={selected ? 'accent' : 'neutral'}>{opt.tierLabel}</Badge>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Remote Config dynamic parameters */}
          <div className="py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="space-y-0.5">
              <div className="text-[13px] font-medium text-[var(--text-primary)]">
                Firebase Remote Config
              </div>
              <div className="text-xs text-[var(--text-secondary)]">
                Cloud model: <span className="font-mono">{activeCloudModel}</span> · temp{' '}
                <span className="font-mono">
                  {Number(firebaseStatus.remoteConfig.temperature.toFixed(2))}
                </span>{' '}
                · source: <span className="font-mono">{firebaseStatus.remoteConfig.source}</span>
              </div>
            </div>
            <Button
              variant="secondary"
              size="sm"
              disabled={isRefreshingRemote}
              onClick={handleRefreshRemoteClick}
            >
              <RefreshCw
                className={`w-3.5 h-3.5 ${isRefreshingRemote ? 'animate-spin' : ''}`}
                aria-hidden="true"
              />
              <span>{isRefreshingRemote ? 'Syncing...' : 'Fetch Remote Config'}</span>
            </Button>
          </div>

          {/* Optional Firebase Authentication for Sanitized Sync */}
          {firebaseStatus.configured && (
            <div className="py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="space-y-0.5">
                <div className="flex items-center gap-1.5 text-[13px] font-medium text-[var(--text-primary)]">
                  <UserCheck
                    className="w-3.5 h-3.5 text-[#0e7c66] dark:text-[#259d84]"
                    aria-hidden="true"
                  />
                  <span>Optional Firebase Sync Session</span>
                </div>
                <div className="text-xs text-[var(--text-secondary)]">
                  {firebaseStatus.authUser ? (
                    firebaseStatus.authUser.isAnonymous ? (
                      <>
                        Anonymous session · UID{' '}
                        <span className="font-mono">{firebaseStatus.authUser.uid.slice(0, 10)}…</span>
                      </>
                    ) : (
                      <>
                        Signed in as{' '}
                        <span className="font-medium text-[var(--text-primary)]">
                          {firebaseStatus.authUser.email || firebaseStatus.authUser.displayName}
                        </span>
                      </>
                    )
                  ) : (
                    'Not signed in (no account is required to use logan).'
                  )}
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {!firebaseStatus.authUser && (
                  <Button
                    variant="secondary"
                    size="sm"
                    disabled={isAuthBusy}
                    onClick={() => handleAuthAction(onSignInAnonymous)}
                  >
                    <ShieldCheck className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Anonymous Auth</span>
                  </Button>
                )}
                {runtimeStatus?.platform !== 'android-capacitor' &&
                  (!firebaseStatus.authUser || firebaseStatus.authUser.isAnonymous) && (
                    <Button
                      variant="secondary"
                      size="sm"
                      disabled={isAuthBusy}
                      onClick={() => handleAuthAction(onSignInGoogle)}
                    >
                      <LogIn className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Google Sign-In</span>
                    </Button>
                  )}
                {firebaseStatus.authUser && (
                  <Button
                    variant="ghost"
                    size="sm"
                    disabled={isAuthBusy}
                    onClick={() => handleAuthAction(onSignOutFirebase)}
                  >
                    <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Sign out</span>
                  </Button>
                )}
              </div>
            </div>
          )}
        </div>
      </section>

      {/* 3. Privacy */}
      <section aria-labelledby="settings-privacy" className="space-y-3">
        <h2 id="settings-privacy" className="text-sm font-semibold text-[var(--text-primary)]">
          Privacy
        </h2>
        <div className="border-y border-[var(--border-subtle)] divide-y divide-[var(--border-subtle)]">
          <div className="py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <div className="text-[13px] font-medium text-[var(--text-primary)]">
                Default inference mode
              </div>
              <div className="text-xs text-[var(--text-secondary)]">
                Local only keeps all log data strictly on this device.
              </div>
            </div>
            <SegmentedControl<InferenceMode>
              ariaLabel="Default inference mode"
              value={settings.defaultInferenceMode}
              fullWidthOnMobile
              onChange={(defaultInferenceMode) =>
                onUpdateSettings({ ...settings, defaultInferenceMode })
              }
              options={[
                { value: InferenceMode.LOCAL_ONLY, label: 'Local only' },
                { value: InferenceMode.CLOUD_ONLY, label: 'Deep cloud' },
                ...(settings.defaultInferenceMode === InferenceMode.HYBRID_ALLOWED
                  ? [{ value: InferenceMode.HYBRID_ALLOWED, label: 'Hybrid' }]
                  : []),
              ]}
            />
          </div>

          <label className="py-3.5 min-h-[52px] flex items-start justify-between gap-4 cursor-pointer">
            <div className="space-y-0.5">
              <div className="text-[13px] font-medium text-[var(--text-primary)]">
                Deep cloud investigation permission
              </div>
              <div className="text-xs text-[var(--text-secondary)] leading-relaxed">
                Allows selecting Deep cloud mode (<span className="font-mono">ONLY_IN_CLOUD</span>). Even when enabled, logan requires local redaction review, outbound payload preview, and explicit per-run confirmation.
              </div>
            </div>
            <input
              type="checkbox"
              aria-label="Allow cloud fallback permission"
              checked={settings.cloudFallbackPermitted}
              onChange={(e) =>
                onUpdateSettings({ ...settings, cloudFallbackPermitted: e.target.checked })
              }
              className="mt-0.5 w-5 h-5 sm:w-4 sm:h-4 accent-[#0e7c66] dark:accent-[#259d84] cursor-pointer shrink-0"
            />
          </label>

          <label className="py-3.5 min-h-[52px] flex items-start justify-between gap-4 cursor-pointer">
            <div className="space-y-0.5">
              <div className="text-[13px] font-medium text-[var(--text-primary)]">
                Store original unredacted log locally when saving
              </div>
              <div className="text-xs text-[var(--text-secondary)] leading-relaxed">
                Off by default. On Android, stored originals are encrypted via SQLCipher + Android Keystore and never leave this device.
              </div>
            </div>
            <input
              type="checkbox"
              aria-label="Store original unredacted log locally"
              checked={settings.saveOriginalLogsLocally}
              onChange={(e) =>
                onUpdateSettings({ ...settings, saveOriginalLogsLocally: e.target.checked })
              }
              className="mt-0.5 w-5 h-5 sm:w-4 sm:h-4 accent-[#0e7c66] dark:accent-[#259d84] cursor-pointer shrink-0"
            />
          </label>

          <div className="py-3.5 space-y-2.5">
            <label className="min-h-[44px] flex items-start justify-between gap-4 cursor-pointer">
              <div className="space-y-0.5">
                <div className="text-[13px] font-medium text-[var(--text-primary)]">
                  Optional sanitized report sync (Cloud Firestore)
                </div>
                <div className="text-xs text-[var(--text-secondary)] leading-relaxed">
                  Off by default. Syncs strictly sanitized reports; raw logs, redaction mappings, and keys are blocked locally and by <span className="font-mono">firestore.rules</span>.
                </div>
              </div>
              <input
                type="checkbox"
                aria-label="Sync sanitized reports to Cloud Firestore"
                checked={Boolean(settings.cloudSyncEnabled)}
                onChange={(e) =>
                  onUpdateSettings({ ...settings, cloudSyncEnabled: e.target.checked })
                }
                className="mt-0.5 w-5 h-5 sm:w-4 sm:h-4 accent-[#0e7c66] dark:accent-[#259d84] cursor-pointer shrink-0"
              />
            </label>

            {firebaseStatus.configured && settings.cloudSyncEnabled && (
              <div>
                <Button
                  variant="secondary"
                  size="sm"
                  disabled={isSyncingCloud}
                  onClick={handlePullCloudClick}
                >
                  <Cloud className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>
                    {isSyncingCloud ? 'Syncing...' : 'Pull sanitized reports from Firestore'}
                  </span>
                </Button>
              </div>
            )}
          </div>

          {/* Custom redaction patterns */}
          <div className="py-4 space-y-3">
            <div className="space-y-0.5">
              <div className="text-[13px] font-medium text-[var(--text-primary)]">
                Custom local redaction patterns
              </div>
              <div className="text-xs text-[var(--text-secondary)]">
                Add organization-specific regular expressions (e.g., internal tenant IDs) to flag during local scans.
              </div>
            </div>

            {settings.customPatterns.length > 0 && (
              <ul className="border-t border-[var(--border-subtle)] divide-y divide-[var(--border-subtle)]">
                {settings.customPatterns.map((pat) => (
                  <li
                    key={pat.id}
                    className="flex items-center justify-between gap-2 py-2 text-xs"
                  >
                    <div className="min-w-0">
                      <span className="font-medium text-[var(--text-primary)]">{pat.label}</span>
                      <span className="mx-2 text-[var(--text-muted)]">·</span>
                      <code className="font-mono text-[var(--text-secondary)]">{pat.pattern}</code>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleRemoveCustomPattern(pat.id)}
                      aria-label={`Remove pattern ${pat.label}`}
                      className="min-h-[44px] min-w-[44px] sm:min-h-[32px] sm:min-w-[32px] inline-flex items-center justify-center rounded text-[var(--text-muted)] hover:text-red-600 dark:hover:text-red-400 cursor-pointer shrink-0"
                    >
                      <X className="w-4 h-4 sm:w-3.5 sm:h-3.5" aria-hidden="true" />
                    </button>
                  </li>
                ))}
              </ul>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
              <div className="sm:col-span-4">
                <Input
                  type="text"
                  enterKeyHint="next"
                  aria-label="Custom pattern label"
                  value={newPatternLabel}
                  onChange={(e) => setNewPatternLabel(e.target.value)}
                  placeholder="Label (e.g. Tenant ID)"
                />
              </div>
              <div className="sm:col-span-6">
                <Input
                  type="text"
                  mono
                  enterKeyHint="done"
                  aria-label="Custom pattern regex"
                  value={newPatternRegex}
                  onChange={(e) => setNewPatternRegex(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') handleAddCustomPattern();
                  }}
                  placeholder="Regex (e.g. TN-\d{6})"
                />
              </div>
              <Button
                variant="secondary"
                size="sm"
                onClick={handleAddCustomPattern}
                className="sm:col-span-2"
              >
                <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Add</span>
              </Button>
            </div>
            {patternError && (
              <p role="alert" className="text-xs text-red-600 dark:text-red-400">
                {patternError}
              </p>
            )}
          </div>

          <div className="py-3.5 space-y-1.5 text-xs text-[var(--text-secondary)] leading-relaxed">
            <div className="font-medium text-[var(--text-primary)]">
              What stays local vs. what may leave this device
            </div>
            <p>
              <strong>Processed strictly locally:</strong> Raw logs, line parsing, secret detection, original-to-placeholder mappings, on-device AICore Gemini Nano / Gemma 3 inference, and encrypted SQLCipher / IndexedDB persistence.
            </p>
            <p>
              <strong>May leave only with explicit permission:</strong> Sanitized log text (with all detected secrets replaced by placeholders) when you explicitly confirm a Hybrid analysis request.
            </p>
          </div>
        </div>
      </section>

      {/* 4. Storage */}
      <section aria-labelledby="settings-storage" className="space-y-3">
        <h2 id="settings-storage" className="text-sm font-semibold text-[var(--text-primary)]">
          Storage
        </h2>
        <div className="border-y border-[var(--border-subtle)] divide-y divide-[var(--border-subtle)]">
          <div className="py-3.5 grid grid-cols-2 sm:grid-cols-4 gap-4 text-xs">
            <div>
              <div className="text-[var(--text-muted)]">Local database</div>
              <div className="mt-0.5 font-medium text-[var(--text-primary)]">
                {storageStats?.engine || 'IndexedDB'}
              </div>
            </div>
            <div>
              <div className="text-[var(--text-muted)]">Saved reports</div>
              <div className="mt-0.5 font-mono text-[var(--text-primary)] tabular-nums">
                {storageStats?.analysisCount ?? 0}
              </div>
            </div>
            <div>
              <div className="text-[var(--text-muted)]">Redaction records</div>
              <div className="mt-0.5 font-mono text-[var(--text-primary)] tabular-nums">
                {storageStats?.redactionCount ?? 0}
              </div>
            </div>
            <div>
              <div className="text-[var(--text-muted)]">Storage usage</div>
              <div className="mt-0.5 font-mono text-[var(--text-primary)] tabular-nums">
                {storageStats ? `${(storageStats.estimatedBytes / 1024).toFixed(1)} KB` : '0.0 KB'}
              </div>
            </div>
          </div>

          <div className="py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <label
                htmlFor="retention-select"
                className="text-[13px] font-medium text-[var(--text-primary)]"
              >
                Retention preference
              </label>
              <div className="text-xs text-[var(--text-secondary)]">
                Automatically prune saved analyses older than the selected window.
              </div>
            </div>
            <Select
              id="retention-select"
              value={settings.retentionDays}
              onChange={(e) =>
                onUpdateSettings({
                  ...settings,
                  retentionDays: Number(e.target.value) as AppSettings['retentionDays'],
                })
              }
              className="w-full sm:w-auto"
            >
              <option value={7}>7 days</option>
              <option value={30}>30 days</option>
              <option value={90}>90 days</option>
              <option value={0}>Keep indefinitely</option>
            </Select>
          </div>

          <div className="py-3.5 flex flex-wrap items-center gap-2">
            <Button
              variant="secondary"
              size="sm"
              disabled={!hasSavedAnalyses}
              onClick={onExportAllData}
            >
              <Download className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Export data</span>
            </Button>
            <Button
              variant="secondary"
              size="sm"
              disabled={!hasSavedAnalyses}
              onClick={() => setConfirmClearOpen(true)}
            >
              <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Clear analysis history</span>
            </Button>
            <Button variant="danger" size="sm" onClick={() => setConfirmWipeOpen(true)}>
              Delete all local data
            </Button>
          </div>
        </div>
      </section>

      <ConfirmDialog
        open={confirmClearOpen}
        title="Clear analysis history?"
        description="This permanently removes all saved diagnostic reports and redaction mappings from this device while preserving your preferences."
        confirmLabel="Clear history"
        destructive
        onCancel={() => setConfirmClearOpen(false)}
        onConfirm={() => {
          setConfirmClearOpen(false);
          onClearHistory();
        }}
      />

      <ConfirmDialog
        open={confirmWipeOpen}
        title="Delete all local data?"
        description="This permanently deletes all saved analyses, redaction records, custom patterns, and settings from local storage."
        confirmLabel="Delete everything"
        destructive
        onCancel={() => setConfirmWipeOpen(false)}
        onConfirm={() => {
          setConfirmWipeOpen(false);
          onDeleteAllLocalData();
        }}
      />
    </div>
  );
}
