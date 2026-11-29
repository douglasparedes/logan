import { Download, Lock, Trash2 } from 'lucide-react';
import type { AppSettings } from '../../core/domain/types';
import type { StorageStats } from '../../core/interfaces/storage';
import { Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { KeyValueRow } from '../../components/ui/KeyValueRow';
import { SectionHeader } from '../../components/ui/SectionHeader';
import { Select } from '../../components/ui/Select';

interface StorageSectionProps {
  settings: AppSettings;
  storageStats: StorageStats | null;
  hasSavedAnalyses: boolean;
  onUpdateSettings: (next: AppSettings) => void;
  onExportAllData: () => void;
  onRequestClearHistory: () => void;
  onRequestDeleteAll: () => void;
}

export function StorageSection({
  settings,
  storageStats,
  hasSavedAnalyses,
  onUpdateSettings,
  onExportAllData,
  onRequestClearHistory,
  onRequestDeleteAll,
}: StorageSectionProps) {
  return (
    <section aria-labelledby="settings-storage" className="space-y-3">
      <SectionHeader id="settings-storage" title="Storage" />

      <div className="surface-list">
        {/* Local database stats (only displays "Encrypted" when storageStats.encryptedAtRest === true) */}
        <div className="px-4 py-3.5">
          <KeyValueRow
            label="Local database"
            value={
              <span className="inline-flex items-center gap-1.5 justify-end flex-wrap">
                <span>{storageStats?.engine || 'IndexedDB'}</span>
                {storageStats?.encryptedAtRest === true && (
                  <Badge tone="ok">
                    <Lock className="w-2.5 h-2.5" aria-hidden="true" />
                    <span>Encrypted</span>
                  </Badge>
                )}
              </span>
            }
          />
          <KeyValueRow label="Saved reports" value={storageStats?.analysisCount ?? 0} mono />
          <KeyValueRow label="Redaction records" value={storageStats?.redactionCount ?? 0} mono />
          <KeyValueRow
            label="Storage usage"
            value={
              storageStats ? `${(storageStats.estimatedBytes / 1024).toFixed(1)} KB` : '0.0 KB'
            }
            mono
          />
        </div>

        {/* Retention preference */}
        <div className="px-4 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="space-y-0.5">
            <label
              htmlFor="retention-select"
              className="text-[13.5px] font-medium text-[var(--text-primary)] block"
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

        {/* Export & destructive actions */}
        <div className="px-4 py-3.5 flex flex-wrap items-center gap-2">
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
            onClick={onRequestClearHistory}
          >
            <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Clear analysis history</span>
          </Button>
          <Button variant="danger" size="sm" onClick={onRequestDeleteAll}>
            Delete all local data
          </Button>
        </div>
      </div>
    </section>
  );
}
