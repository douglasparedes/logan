import type { AppSettings, ThemePreference } from '../../core/domain/types';
import { SectionHeader } from '../../components/ui/SectionHeader';
import { SegmentedControl } from '../../components/ui/SegmentedControl';

interface GeneralSectionProps {
  settings: AppSettings;
  onUpdateSettings: (next: AppSettings) => void;
}

export function GeneralSection({ settings, onUpdateSettings }: GeneralSectionProps) {
  return (
    <section aria-labelledby="settings-general" className="space-y-3">
      <SectionHeader id="settings-general" title="General" />

      <div className="surface-list">
        <div className="px-4 py-3.5 flex flex-col gap-3">
          <div className="space-y-0.5">
            <div className="text-[13.5px] font-medium text-[var(--text-primary)]">Theme</div>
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

        <div className="px-4 py-3.5 flex items-center justify-between gap-4">
          <div className="space-y-0.5">
            <div className="text-[13.5px] font-medium text-[var(--text-primary)]">About logan</div>
            <div className="text-xs text-[var(--text-secondary)]">
              Privacy-first AI debugging assistant · Debug smarter. Leak less.
            </div>
          </div>
          <span className="font-mono text-xs text-[var(--text-muted)] tabular-nums shrink-0">
            v1.1.1
          </span>
        </div>
      </div>
    </section>
  );
}
