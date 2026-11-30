import {
  CLOUD_INVESTIGATOR_MODELS,
  CLOUD_MODEL_HYDROGEN,
  type AppSettings,
} from '../../core/domain/types';
import { Badge } from '../../components/ui/Badge';
import { SectionHeader } from '../../components/ui/SectionHeader';

interface CloudModelTierSectionProps {
  settings: AppSettings;
  activeCloudModel: string;
  onUpdateSettings: (next: AppSettings) => Promise<void> | void;
}

export function CloudModelTierSection({
  settings,
  activeCloudModel,
  onUpdateSettings,
}: CloudModelTierSectionProps) {
  return (
    <section aria-labelledby="setup-cloud-tier-heading" className="surface-card p-4 sm:p-5 space-y-3.5">
      <SectionHeader
        id="setup-cloud-tier-heading"
        title="Cloud investigator model (Option 2 & Option 3)"
        subtitle="Select your default cloud reasoning tier—you can also switch between Hydrogen and Carbon before each investigation."
        right={
          <Badge tone="info" mono>
            {activeCloudModel}
          </Badge>
        }
      />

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
              className={`min-h-[52px] text-left p-3.5 rounded-[10px] border transition-colors cursor-pointer space-y-1 logan-focus-ring ${
                selected
                  ? 'border-[var(--status-info)] bg-[var(--status-info-soft)]'
                  : 'border-[var(--border-subtle)] bg-[var(--bg-well)] hover:border-[var(--border-strong)] active:bg-[var(--bg-elevated)]'
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-1.5">
                <span className="text-xs font-semibold text-[var(--text-primary)]">{opt.title}</span>
                <Badge tone={selected ? 'info' : 'neutral'}>{opt.tierLabel}</Badge>
              </div>
              <div className="font-mono text-[11px] text-[var(--text-muted)]">{opt.id}</div>
              <p className="text-[11.5px] text-[var(--text-secondary)] leading-relaxed">
                {opt.description}
              </p>
            </button>
          );
        })}
      </div>
    </section>
  );
}
