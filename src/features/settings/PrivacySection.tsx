import { Cloud, Plus, X } from 'lucide-react';
import {
  InferenceMode,
  type AppSettings,
  type FirebaseEcosystemStatus,
} from '../../core/domain/types';
import { Alert } from '../../components/feedback/Alert';
import { Button } from '../../components/ui/Button';
import { Input } from '../../components/ui/Input';
import { SectionHeader } from '../../components/ui/SectionHeader';
import { SegmentedControl } from '../../components/ui/SegmentedControl';

interface PrivacySectionProps {
  isAndroid?: boolean;
  settings: AppSettings;
  firebaseStatus: FirebaseEcosystemStatus;
  newPatternLabel: string;
  newPatternRegex: string;
  patternError: string | null;
  isSyncingCloud: boolean;
  onUpdateSettings: (next: AppSettings) => void;
  onPullCloudHistory: () => void;
  onChangePatternLabel: (val: string) => void;
  onChangePatternRegex: (val: string) => void;
  onAddCustomPattern: () => void;
  onRemoveCustomPattern: (id: string) => void;
}

/**
 * Visual switch styling (B36) wrapping a real native <input type="checkbox">
 * so keyboard navigation, screen readers, and label semantics stay intact.
 */
function SwitchControl({
  ariaLabel,
  checked,
  onChange,
}: {
  ariaLabel: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
}) {
  return (
    <span className="relative inline-flex items-center shrink-0 mt-0.5">
      <input
        type="checkbox"
        aria-label={ariaLabel}
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
        className="sr-only peer"
      />
      <span
        aria-hidden="true"
        className={`w-11 h-6 rounded-full border transition-colors duration-150 relative peer-focus-visible:outline-none peer-focus-visible:ring-2 peer-focus-visible:ring-[var(--ring-accent)] peer-focus-visible:ring-offset-2 peer-focus-visible:ring-offset-[var(--bg-surface)] ${
          checked
            ? 'bg-[var(--accent-primary)] border-[var(--accent-primary)]'
            : 'bg-[var(--bg-elevated)] border-[var(--border-strong)]'
        }`}
      >
        <span
          className={`absolute top-[2px] left-[2px] w-[18px] h-[18px] rounded-full transition-transform duration-150 ${
            checked
              ? 'translate-x-5 bg-[var(--on-accent)]'
              : 'translate-x-0 bg-[var(--bg-surface)] dark:bg-[var(--text-secondary)] border border-[var(--border-strong)] dark:border-transparent'
          }`}
        />
      </span>
    </span>
  );
}

export function PrivacySection({
  isAndroid = false,
  settings,
  firebaseStatus,
  newPatternLabel,
  newPatternRegex,
  patternError,
  isSyncingCloud,
  onUpdateSettings,
  onPullCloudHistory,
  onChangePatternLabel,
  onChangePatternRegex,
  onAddCustomPattern,
  onRemoveCustomPattern,
}: PrivacySectionProps) {
  return (
    <section aria-labelledby="settings-privacy" className="space-y-3">
      <SectionHeader id="settings-privacy" title="Privacy" />

      <div className="surface-list">
        {/* Default inference mode */}
        <div className="px-4 py-3.5 flex flex-col gap-3">
          <div className="space-y-0.5">
            <div className="text-[13.5px] font-medium text-[var(--text-primary)]">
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
              { value: InferenceMode.HYBRID_ALLOWED, label: 'Hybrid' },
              { value: InferenceMode.CLOUD_ONLY, label: 'Deep cloud' },
            ]}
          />
        </div>

        {/* Cloud fallback permission */}
        <label className="px-4 py-3.5 min-h-[56px] flex items-start justify-between gap-4 cursor-pointer hover:bg-[var(--bg-elevated)]/35 active:bg-[var(--bg-elevated)]/60 transition-colors">
          <div className="space-y-0.5">
            <div className="text-[13.5px] font-medium text-[var(--text-primary)]">
              Deep cloud investigation permission
            </div>
            <div className="text-xs text-[var(--text-secondary)] leading-relaxed">
              Allows selecting Deep cloud mode (<span className="font-mono">ONLY_IN_CLOUD</span>).
              Even when enabled, logan requires local redaction review, outbound payload preview,
              and explicit per-run confirmation.
            </div>
          </div>
          <SwitchControl
            ariaLabel="Allow cloud fallback permission"
            checked={settings.cloudFallbackPermitted}
            onChange={(cloudFallbackPermitted) =>
              onUpdateSettings({ ...settings, cloudFallbackPermitted })
            }
          />
        </label>

        {/* Store original log locally */}
        <label className="px-4 py-3.5 min-h-[56px] flex items-start justify-between gap-4 cursor-pointer hover:bg-[var(--bg-elevated)]/35 active:bg-[var(--bg-elevated)]/60 transition-colors">
          <div className="space-y-0.5">
            <div className="text-[13.5px] font-medium text-[var(--text-primary)]">
              Store original unredacted log locally when saving
            </div>
            <div className="text-xs text-[var(--text-secondary)] leading-relaxed">
              Off by default.{' '}
              {isAndroid
                ? 'On Android, stored originals are encrypted at rest via SQLCipher + Android Keystore and never leave this device.'
                : 'In browser mode, stored originals are kept strictly in local IndexedDB (unencrypted browser storage) and never leave this device.'}
            </div>
          </div>
          <SwitchControl
            ariaLabel="Store original unredacted log locally"
            checked={settings.saveOriginalLogsLocally}
            onChange={(saveOriginalLogsLocally) =>
              onUpdateSettings({ ...settings, saveOriginalLogsLocally })
            }
          />
        </label>

        {/* Optional sanitized Firestore sync */}
        <div className="px-4 py-3.5 space-y-2.5">
          <label className="min-h-[48px] flex items-start justify-between gap-4 cursor-pointer">
            <div className="space-y-0.5">
              <div className="text-[13.5px] font-medium text-[var(--text-primary)]">
                Optional sanitized report sync (Cloud Firestore)
              </div>
              <div className="text-xs text-[var(--text-secondary)] leading-relaxed">
                Off by default. Syncs strictly sanitized reports; raw logs, redaction mappings, and
                keys are blocked locally and by <span className="font-mono">firestore.rules</span>.
              </div>
            </div>
            <SwitchControl
              ariaLabel="Sync sanitized reports to Cloud Firestore"
              checked={Boolean(settings.cloudSyncEnabled)}
              onChange={(cloudSyncEnabled) => onUpdateSettings({ ...settings, cloudSyncEnabled })}
            />
          </label>

          {firebaseStatus.configured && settings.cloudSyncEnabled && (
            <div>
              <Button
                variant="secondary"
                size="sm"
                disabled={isSyncingCloud}
                onClick={onPullCloudHistory}
              >
                <Cloud className="w-3.5 h-3.5" aria-hidden="true" />
                <span>
                  {isSyncingCloud ? 'Syncing...' : 'Pull sanitized reports from Firestore'}
                </span>
              </Button>
            </div>
          )}
        </div>

        {/* Custom local redaction patterns */}
        <div className="px-4 py-4 space-y-3">
          <div className="space-y-0.5">
            <div className="text-[13.5px] font-medium text-[var(--text-primary)]">
              Custom local redaction patterns
            </div>
            <div className="text-xs text-[var(--text-secondary)]">
              Add organization-specific regular expressions (e.g., internal tenant IDs) to flag
              during local scans.
            </div>
          </div>

          {settings.customPatterns.length > 0 && (
            <ul className="rounded-[9px] border border-[var(--border-subtle)] bg-[var(--bg-well)] divide-y divide-[var(--border-subtle)]">
              {settings.customPatterns.map((pat) => (
                <li
                  key={pat.id}
                  className="flex items-center justify-between gap-2 px-3 py-2 text-xs"
                >
                  <div className="min-w-0 truncate">
                    <span className="font-medium text-[var(--text-primary)]">{pat.label}</span>
                    <span className="mx-2 text-[var(--text-muted)]">·</span>
                    <code className="font-mono text-[var(--text-secondary)]">{pat.pattern}</code>
                  </div>
                  <button
                    type="button"
                    onClick={() => onRemoveCustomPattern(pat.id)}
                    aria-label={`Remove pattern ${pat.label}`}
                    className="min-h-[44px] min-w-[44px] sm:min-h-[34px] sm:min-w-[34px] inline-flex items-center justify-center rounded-[7px] text-[var(--text-muted)] hover:text-[var(--status-error)] hover:bg-[var(--status-error-soft)] active:bg-[var(--status-error-soft)] logan-focus-ring cursor-pointer shrink-0 transition-colors"
                  >
                    <X className="w-4 h-4 sm:w-3.5 sm:h-3.5" aria-hidden="true" />
                  </button>
                </li>
              ))}
            </ul>
          )}

          <div className="space-y-2">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <Input
                type="text"
                enterKeyHint="next"
                aria-label="Custom pattern label"
                value={newPatternLabel}
                onChange={(e) => onChangePatternLabel(e.target.value)}
                placeholder="Label (e.g. Tenant ID)"
              />
              <Input
                type="text"
                mono
                enterKeyHint="done"
                aria-label="Custom pattern regex"
                value={newPatternRegex}
                onChange={(e) => onChangePatternRegex(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') onAddCustomPattern();
                }}
                placeholder="Regex (e.g. TN-\d{6})"
              />
            </div>
            <div className="flex justify-end">
              <Button variant="secondary" size="sm" onClick={onAddCustomPattern}>
                <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Add</span>
              </Button>
            </div>
          </div>
          {patternError && (
            <p role="alert" className="text-xs text-[var(--status-error)]">
              {patternError}
            </p>
          )}
        </div>
      </div>

      {/* Privacy boundaries guarantee */}
      <Alert tone="info" title="What stays local vs. what may leave this device">
        <div className="space-y-1.5">
          <p>
            <strong className="text-[var(--text-primary)]">Processed strictly locally:</strong> Raw
            logs, line parsing, secret detection, original-to-placeholder mappings, on-device AICore
            Gemini Nano / Gemma 3 inference, and encrypted SQLCipher / IndexedDB persistence.
          </p>
          <p>
            <strong className="text-[var(--text-primary)]">
              May leave only with explicit permission:
            </strong>{' '}
            Sanitized log text (with all detected secrets replaced by placeholders) when you
            explicitly confirm a cloud or hybrid analysis request.
          </p>
        </div>
      </Alert>
    </section>
  );
}
