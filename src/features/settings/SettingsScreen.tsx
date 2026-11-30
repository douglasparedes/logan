import { useState } from 'react';
import {
  DEFAULT_REMOTE_AI_CONFIG,
  RuntimeAvailabilityStatus,
  type AppSettings,
  type FirebaseEcosystemStatus,
  type RuntimeStatus,
} from '../../core/domain/types';
import type { StorageStats } from '../../core/interfaces/storage';
import { validateSafeCustomRegex } from '../../processing';
import { ConfirmDialog } from '../../components/ui/ConfirmDialog';
import { AiModelSection } from './AiModelSection';
import { GeneralSection } from './GeneralSection';
import { PrivacySection } from './PrivacySection';
import { StorageSection } from './StorageSection';

interface SettingsScreenProps {
  settings: AppSettings;
  runtimeStatus: RuntimeStatus | null;
  firebaseStatus: FirebaseEcosystemStatus;
  downloadProgress: number | null;
  storageStats: StorageStats | null;
  judgeAuthRequired?: boolean;
  onUpdateSettings: (next: AppSettings) => void;
  onRefreshRuntime: () => Promise<void> | void;
  onRefreshRemoteConfig: () => Promise<void> | void;
  onSignInEmailPassword?: (email: string, password: string) => Promise<void>;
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

export function SettingsScreen({
  settings,
  runtimeStatus,
  firebaseStatus,
  downloadProgress,
  storageStats,
  judgeAuthRequired = false,
  onUpdateSettings,
  onRefreshRuntime,
  onRefreshRemoteConfig,
  onSignInEmailPassword,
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
    if (settings.customPatterns.length >= 10) {
      setPatternError('Maximum of 10 custom patterns reached. Remove an existing pattern first.');
      return;
    }
    const validation = validateSafeCustomRegex(pattern);
    if (!validation.valid) {
      setPatternError(validation.error || 'Invalid regular expression syntax.');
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
    <div className="space-y-6">
      <div className="space-y-1">
        <h1 className="font-display text-xl sm:text-2xl font-semibold tracking-[-0.02em] text-[var(--text-primary)]">
          Settings &amp; privacy
        </h1>
        <p className="text-sm text-[var(--text-secondary)]">
          Manage theme, local AI models, redaction privacy boundaries, and local storage.
        </p>
      </div>

      {/* Responsive 1-col (mobile/tablet) → 2-col (desktop lg+) preserving canonical section order */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
        <div className="space-y-6 min-w-0">
          <GeneralSection settings={settings} onUpdateSettings={onUpdateSettings} />

          <AiModelSection
            settings={settings}
            runtimeStatus={runtimeStatus}
            firebaseStatus={firebaseStatus}
            downloadProgress={downloadProgress}
            activeCloudModel={activeCloudModel}
            canDownloadModel={canDownloadModel}
            canWarmUp={canWarmUp}
            isRefreshingRuntime={isRefreshingRuntime}
            isRefreshingRemote={isRefreshingRemote}
            isDownloadingModel={isDownloadingModel}
            isWarmingUpModel={isWarmingUpModel}
            isAuthBusy={isAuthBusy}
            judgeAuthRequired={judgeAuthRequired}
            onUpdateSettings={onUpdateSettings}
            onOpenAiSetup={onOpenAiSetup}
            onRefreshRuntime={handleRefreshClick}
            onDownloadModel={handleDownloadClick}
            onWarmUpModel={handleWarmUpClick}
            onRefreshRemoteConfig={handleRefreshRemoteClick}
            onSignInEmailPassword={
              onSignInEmailPassword
                ? async (email, password) => {
                    setIsAuthBusy(true);
                    try {
                      await onSignInEmailPassword(email, password);
                    } finally {
                      setIsAuthBusy(false);
                    }
                  }
                : undefined
            }
            onSignInGoogle={() => handleAuthAction(onSignInGoogle)}
            onSignOutFirebase={() => handleAuthAction(onSignOutFirebase)}
          />
        </div>

        <div className="space-y-6 min-w-0">
          <PrivacySection
            isAndroid={runtimeStatus?.platform === 'android-capacitor'}
            settings={settings}
            firebaseStatus={firebaseStatus}
            newPatternLabel={newPatternLabel}
            newPatternRegex={newPatternRegex}
            patternError={patternError}
            isSyncingCloud={isSyncingCloud}
            onUpdateSettings={onUpdateSettings}
            onPullCloudHistory={handlePullCloudClick}
            onChangePatternLabel={setNewPatternLabel}
            onChangePatternRegex={setNewPatternRegex}
            onAddCustomPattern={handleAddCustomPattern}
            onRemoveCustomPattern={handleRemoveCustomPattern}
          />

          <StorageSection
            settings={settings}
            storageStats={storageStats}
            hasSavedAnalyses={hasSavedAnalyses}
            onUpdateSettings={onUpdateSettings}
            onExportAllData={onExportAllData}
            onRequestClearHistory={() => setConfirmClearOpen(true)}
            onRequestDeleteAll={() => setConfirmWipeOpen(true)}
          />
        </div>
      </div>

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
