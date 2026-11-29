import { Cloud, Lock, Smartphone } from 'lucide-react';
import {
  InferenceSource,
  SeverityLevel,
  type LocalAiEngine,
} from '../../core/domain/types';

interface SeverityMeta {
  label: string;
  shapeClass: string;
  textClass: string;
  badgeClass: string;
}

function getSeverityMeta(severity: SeverityLevel): SeverityMeta {
  switch (severity) {
    case SeverityLevel.CRITICAL:
      return {
        label: 'Critical',
        shapeClass: 'logan-sev-shape logan-sev-crit',
        textClass: 'text-[var(--status-error)]',
        badgeClass:
          'bg-[var(--status-error-soft)] text-[var(--status-error)] border border-[color-mix(in_srgb,var(--status-error)_26%,transparent)]',
      };
    case SeverityLevel.HIGH:
      return {
        label: 'High',
        shapeClass: 'logan-sev-shape logan-sev-high',
        textClass: 'text-[var(--status-high)]',
        badgeClass:
          'bg-[var(--status-high-soft)] text-[var(--status-high)] border border-[color-mix(in_srgb,var(--status-high)_26%,transparent)]',
      };
    case SeverityLevel.MEDIUM:
      return {
        label: 'Medium',
        shapeClass: 'logan-sev-shape logan-sev-med',
        textClass: 'text-[var(--status-warn)]',
        badgeClass:
          'bg-[var(--status-warn-soft)] text-[var(--status-warn)] border border-[color-mix(in_srgb,var(--status-warn)_26%,transparent)]',
      };
    case SeverityLevel.LOW:
      return {
        label: 'Low',
        shapeClass: 'logan-sev-shape logan-sev-low',
        textClass: 'text-[var(--status-info)]',
        badgeClass:
          'bg-[var(--status-info-soft)] text-[var(--status-info)] border border-[color-mix(in_srgb,var(--status-info)_24%,transparent)]',
      };
    default:
      return {
        label: 'Info',
        shapeClass: 'logan-sev-shape logan-sev-info',
        textClass: 'text-[var(--text-muted)]',
        badgeClass:
          'bg-[var(--bg-elevated)] text-[var(--text-secondary)] border border-[var(--border-subtle)]',
      };
  }
}

export function SeverityText({ severity }: { severity: SeverityLevel }) {
  const meta = getSeverityMeta(severity);
  return (
    <span
      className={`inline-flex items-center gap-2 font-mono text-[10.5px] font-semibold uppercase tracking-[0.09em] whitespace-nowrap ${meta.textClass}`}
    >
      <span className={meta.shapeClass} aria-hidden="true" />
      <span>{meta.label}</span>
    </span>
  );
}

export function SeverityBadge({ severity }: { severity: SeverityLevel }) {
  const meta = getSeverityMeta(severity);
  return (
    <span
      className={`inline-flex items-center gap-2 min-h-[22px] px-2 py-0.5 rounded-[5px] font-mono text-[10.5px] font-semibold uppercase tracking-[0.08em] whitespace-nowrap ${meta.badgeClass}`}
    >
      <span className={meta.shapeClass} aria-hidden="true" />
      <span>{meta.label}</span>
    </span>
  );
}

export function formatInferenceSource(
  source: InferenceSource,
  localEngine?: LocalAiEngine,
  modelName?: string | null
): string {
  switch (source) {
    case InferenceSource.ON_DEVICE: {
      if (localEngine === 'MEDIAPIPE_GEMMA' || (modelName && modelName.toLowerCase().includes('gemma'))) {
        return 'On-device · Gemma 3';
      }
      if (localEngine === 'AICORE_GEMINI_NANO') {
        return 'On-device · Gemini Nano';
      }
      if (localEngine === 'CHROME_GEMINI_NANO') {
        return 'On-device · Gemini Nano (Chrome)';
      }
      return 'On-device AI';
    }
    case InferenceSource.IN_CLOUD:
      return 'Cloud Gemini';
    case InferenceSource.LOCAL_RULES:
      return 'Local rules';
  }
}

export function InferenceSourceBadge({
  source,
  localEngine,
  modelName,
}: {
  source: InferenceSource;
  localEngine?: LocalAiEngine;
  modelName?: string | null;
}) {
  const isCloud = source === InferenceSource.IN_CLOUD;
  const Icon =
    source === InferenceSource.ON_DEVICE
      ? Smartphone
      : isCloud
        ? Cloud
        : Lock;

  return (
    <span
      className={`inline-flex items-center gap-1.5 min-h-[22px] px-2 py-0.5 rounded-[5px] text-[11px] font-semibold tracking-[0.01em] whitespace-nowrap border ${
        isCloud
          ? 'bg-[var(--status-info-soft)] text-[var(--status-info)] border-[color-mix(in_srgb,var(--status-info)_24%,transparent)]'
          : 'bg-[var(--accent-soft)] text-[var(--accent-primary)] border-[color-mix(in_srgb,var(--accent-primary)_24%,transparent)]'
      }`}
    >
      <Icon className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
      <span>{formatInferenceSource(source, localEngine, modelName)}</span>
    </span>
  );
}

export function formatRelativeOrDate(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}
