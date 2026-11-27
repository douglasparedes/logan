import { useState } from 'react';
import { Download, Trash2, RefreshCw, Plus, X } from 'lucide-react';
import {
  InferenceMode,
  RuntimeAvailabilityStatus,
  type AppSettings,
  type RuntimeStatus,
  type ThemePreference,
} from '../../core/domain/types';
import type { StorageStats } from '../../core/interfaces/storage';
import { Button } from '../../components/ui/Button';
import { SegmentedControl } from '../../components/ui/SegmentedControl';
import { ConfirmDialog } from '../../components/ui/ConfirmDialog';

interface SettingsScreenProps {
  settings: AppSettings;
  runtimeStatus: RuntimeStatus | null;
  downloadProgress: number | null;
  storageStats: StorageStats | null;
  onUpdateSettings: (next: AppSettings) => void;
  onRefreshRuntime: () => Promise<void> | void;
  onDownloadModel: () => Promise<void> | void;
  onWarmUpModel: () => Promise<void> | void;
  onOpenAiSetup: () => void;
  onExportAllData: () => void;
  onClearHistory: () => void;
  onDeleteAllLocalData: () => void;
}

function formatAvailabilityLabel(availability?: RuntimeAvailabilityStatus): string {
  if (!availability) return 'Checking...';
  switch (availability) {
    case RuntimeAvailabilityStatus.AVAILABLE:
      return 'Ready on device';
    case RuntimeAvailabilityStatus.DOWNLOAD_REQUIRED:
      return 'Download available';
    case RuntimeAvailabilityStatus.DOWNLOADING:
      return 'Downloading';
    case RuntimeAvailabilityStatus.DETERMINISTIC_ONLY:
      return 'Deterministic local';
    case RuntimeAvailabilityStatus.UNSUPPORTED_DEVICE:
      return 'Unsupported device';
    case RuntimeAvailabilityStatus.TEMPORARILY_UNAVAILABLE:
      return 'Temporarily unavailable';
  }
}

export function SettingsScreen({
  settings,
  runtimeStatus,
  downloadProgress,
  storageStats,
  onUpdateSettings,
  onRefreshRuntime,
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
  const [isDownloadingModel, setIsDownloadingModel] = useState(false);
  const [isWarmingUpModel, setIsWarmingUpModel] = useState(false);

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

  const canDownloadModel =
    runtimeStatus?.availability === RuntimeAvailabilityStatus.DOWNLOAD_REQUIRED;
  const canWarmUp =
    runtimeStatus?.availability === RuntimeAvailabilityStatus.AVAILABLE;
  const hasSavedAnalyses = (storageStats?.analysisCount ?? 0) > 0;

  return (
    <div className="space-y-10">
      <div className="space-y-1">
        <h1 className="font-display text-xl sm:text-2xl font-semibold tracking-[-0.02em]">
          Settings & privacy
        </h1>
        <p className="text-sm text-[var(--text-secondary)]">
          Manage appearance, local AI runtime, redaction patterns, and device storage.
        </p>
      </div>

      {/* General */}
      <section aria-labelledby="settings-general" className="space-y-3">
        <h2 id="settings-general" className="text-sm font-medium text-[var(--text-primary)]">
          General
        </h2>
        <div className="border-y border-[var(--border-subtle)] divide-y divide-[var(--border-subtle)]">
          <div className="py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <div className="text-[13px] font-medium text-[var(--text-primary)]">Theme</div>
              <div className="text-xs text-[var(--text-secondary)]">
                Choose System, Dark graphite, or Light neutral theme.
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
              <div className="text-[13px] font-medium text-[var(--text-primary)]">logan</div>
              <div className="text-xs text-[var(--text-secondary)]">
                Privacy-first AI debugging assistant · Debug smarter. Leak less.
              </div>
            </div>
            <span className="font-mono text-xs text-[var(--text-muted)] tabular-nums">v1.0.0</span>
          </div>
        </div>
      </section>

      {/* AI and model */}
      <section aria-labelledby="settings-ai" className="space-y-3">
        <h2 id="settings-ai" className="text-sm font-medium text-[var(--text-primary)]">
          AI and model
        </h2>
        <div className="border-y border-[var(--border-subtle)] py-4 space-y-3.5">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-[13px] font-medium text-[var(--text-primary)]">
                Gemini Nano status
              </span>
              <span className="text-xs font-medium text-[var(--text-muted)]">
                {formatAvailabilityLabel(runtimeStatus?.availability)}
              </span>
            </div>
            <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
              {runtimeStatus?.statusMessage || 'Inspecting local device runtime...'}
            </p>
            {runtimeStatus?.modelName && (
              <p className="text-xs font-mono text-[var(--text-muted)]">
                Model: {runtimeStatus.modelName} {runtimeStatus.modelVersion ? `(${runtimeStatus.modelVersion})` : ''}
              </p>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant="primary"
              size="sm"
              onClick={onOpenAiSetup}
            >
              {settings.geminiApiKey?.trim() ? 'Manage AI Setup & API Key' : 'Set up AI / Gemini API Key'}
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
              <span>{isRefreshingRuntime ? 'Checking...' : 'Retry check'}</span>
            </Button>
            <Button
              variant="secondary"
              size="sm"
              disabled={!canDownloadModel || isDownloadingModel}
              onClick={handleDownloadClick}
            >
              {isDownloadingModel
                ? `Downloading${downloadProgress !== null ? ` (${downloadProgress}%)` : '...'}`
                : 'Download model'}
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
          {settings.geminiApiKey?.trim() && (
            <p className="text-xs text-[#0e7c66] dark:text-[#259d84]">
              Gemini API key configured for sanitized cloud analysis (gemini-2.5-flash).
            </p>
          )}
        </div>
      </section>

      {/* Privacy & custom redaction */}
      <section aria-labelledby="settings-privacy" className="space-y-3">
        <h2 id="settings-privacy" className="text-sm font-medium text-[var(--text-primary)]">
          Privacy
        </h2>
        <div className="border-y border-[var(--border-subtle)] divide-y divide-[var(--border-subtle)]">
          <div className="py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <div className="text-[13px] font-medium text-[var(--text-primary)]">Default inference mode</div>
              <div className="text-xs text-[var(--text-secondary)]">
                Local only keeps all log data on this device.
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
                { value: InferenceMode.HYBRID_ALLOWED, label: 'Hybrid' },
              ]}
            />
          </div>

          <label className="py-3.5 min-h-[52px] flex items-start justify-between gap-4 cursor-pointer">
            <div className="space-y-0.5">
              <div className="text-[13px] font-medium text-[var(--text-primary)]">
                Allow cloud fallback permission prompt
              </div>
              <div className="text-xs text-[var(--text-secondary)] leading-relaxed">
                Even when enabled, logan still requires explicit confirmation per hybrid run and sends only sanitized text.
              </div>
            </div>
            <input
              type="checkbox"
              aria-label="Allow cloud fallback permission"
              checked={settings.cloudFallbackPermitted}
              onChange={(e) =>
                onUpdateSettings({ ...settings, cloudFallbackPermitted: e.target.checked })
              }
              className="mt-0.5 w-5 h-5 sm:w-4 sm:h-4 accent-[#0e7c66] dark:accent-[#259d84] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0e7c66] dark:focus-visible:ring-[#259d84] cursor-pointer shrink-0"
            />
          </label>

          <label className="py-3.5 min-h-[52px] flex items-start justify-between gap-4 cursor-pointer">
            <div className="space-y-0.5">
              <div className="text-[13px] font-medium text-[var(--text-primary)]">
                Store original unredacted log locally when saving
              </div>
              <div className="text-xs text-[var(--text-secondary)] leading-relaxed">
                Off by default. On Android, stored originals are protected with SQLCipher + Android Keystore.
              </div>
            </div>
            <input
              type="checkbox"
              aria-label="Store original unredacted log locally"
              checked={settings.saveOriginalLogsLocally}
              onChange={(e) =>
                onUpdateSettings({ ...settings, saveOriginalLogsLocally: e.target.checked })
              }
              className="mt-0.5 w-5 h-5 sm:w-4 sm:h-4 accent-[#0e7c66] dark:accent-[#259d84] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0e7c66] dark:focus-visible:ring-[#259d84] cursor-pointer shrink-0"
            />
          </label>

          <div className="py-4 space-y-3">
            <div className="space-y-0.5">
              <div className="text-[13px] font-medium text-[var(--text-primary)]">
                Custom local redaction patterns
              </div>
              <div className="text-xs text-[var(--text-secondary)]">
                Add organization-specific regex patterns (e.g., internal tenant IDs) to flag during local scans.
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
                      className="min-h-[44px] min-w-[44px] sm:min-h-0 sm:min-w-0 inline-flex items-center justify-center rounded p-1 text-[var(--text-muted)] hover:text-red-600 dark:hover:text-red-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0e7c66] dark:focus-visible:ring-[#259d84] cursor-pointer shrink-0"
                    >
                      <X className="w-4 h-4 sm:w-3.5 sm:h-3.5" aria-hidden="true" />
                    </button>
                  </li>
                ))}
              </ul>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
              <input
                type="text"
                enterKeyHint="next"
                aria-label="Custom pattern label"
                value={newPatternLabel}
                onChange={(e) => setNewPatternLabel(e.target.value)}
                placeholder="Label (e.g. Tenant ID)"
                className="sm:col-span-4 min-h-[44px] sm:min-h-[34px] px-3 sm:px-2.5 py-1 rounded-md bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-base sm:text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[#0e7c66] dark:focus:border-[#259d84]"
              />
              <input
                type="text"
                enterKeyHint="done"
                aria-label="Custom pattern regex"
                value={newPatternRegex}
                onChange={(e) => setNewPatternRegex(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') handleAddCustomPattern();
                }}
                placeholder="Regex (e.g. TN-\d{6})"
                className="sm:col-span-6 min-h-[44px] sm:min-h-[34px] px-3 sm:px-2.5 py-1 rounded-md bg-[var(--bg-surface)] border border-[var(--border-subtle)] font-mono text-base sm:text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[#0e7c66] dark:focus:border-[#259d84]"
              />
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
            <div className="font-medium text-[var(--text-primary)]">Data boundary summary</div>
            <p>
              Processed strictly locally: raw logs, line parsing, secret detection, redaction mappings, and saved history.
            </p>
            <p>
              May leave device only with explicit permission in Hybrid mode: sanitized log text and your optional diagnostic question (with App Check verification on Android).
            </p>
          </div>
        </div>
      </section>

      {/* Storage */}
      <section aria-labelledby="settings-storage" className="space-y-3">
        <h2 id="settings-storage" className="text-sm font-medium text-[var(--text-primary)]">
          Storage
        </h2>
        <div className="border-y border-[var(--border-subtle)] divide-y divide-[var(--border-subtle)]">
          <div className="py-3.5 grid grid-cols-2 sm:grid-cols-4 gap-4 text-xs">
            <div>
              <div className="text-[var(--text-muted)]">Local engine</div>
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
              <div className="text-[var(--text-muted)]">Estimated usage</div>
              <div className="mt-0.5 font-mono text-[var(--text-primary)] tabular-nums">
                {storageStats ? `${(storageStats.estimatedBytes / 1024).toFixed(1)} KB` : '0.0 KB'}
              </div>
            </div>
          </div>

          <div className="py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <label htmlFor="retention-select" className="text-[13px] font-medium text-[var(--text-primary)]">
                History retention
              </label>
              <div className="text-xs text-[var(--text-secondary)]">
                Automatically prune saved analyses older than the selected window.
              </div>
            </div>
            <select
              id="retention-select"
              value={settings.retentionDays}
              onChange={(e) =>
                onUpdateSettings({
                  ...settings,
                  retentionDays: Number(e.target.value) as AppSettings['retentionDays'],
                })
              }
              className="w-full sm:w-auto min-h-[44px] sm:min-h-[34px] px-3 sm:px-2.5 py-1 rounded-md bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-base sm:text-xs text-[var(--text-primary)] focus:outline-none focus:border-[#0e7c66] dark:focus:border-[#259d84] transition-colors"
            >
              <option value={7}>7 days</option>
              <option value={30}>30 days</option>
              <option value={90}>90 days</option>
              <option value={0}>Keep indefinitely</option>
            </select>
          </div>

          <div className="py-3.5 flex flex-wrap items-center gap-2">
            <Button
              variant="secondary"
              size="sm"
              disabled={!hasSavedAnalyses}
              onClick={onExportAllData}
            >
              <Download className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Export sanitized data</span>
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
