import {
  AlertCircle,
  AlertTriangle,
  Cloud,
  Cpu,
  Info,
  Lock,
  ShieldAlert,
} from 'lucide-react';
import {
  InferenceSource,
  SeverityLevel,
  type LocalAiEngine,
} from '../../core/domain/types';

export function SeverityText({ severity }: { severity: SeverityLevel }) {
  switch (severity) {
    case SeverityLevel.CRITICAL:
      return (
        <span className="inline-flex items-center gap-1 text-xs font-semibold text-red-600 dark:text-red-400 whitespace-nowrap">
          <ShieldAlert className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          Critical
        </span>
      );
    case SeverityLevel.HIGH:
      return (
        <span className="inline-flex items-center gap-1 text-xs font-semibold text-red-600 dark:text-red-400 whitespace-nowrap">
          <AlertCircle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          High
        </span>
      );
    case SeverityLevel.MEDIUM:
      return (
        <span className="inline-flex items-center gap-1 text-xs font-semibold text-amber-700 dark:text-amber-400 whitespace-nowrap">
          <AlertTriangle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          Medium
        </span>
      );
    case SeverityLevel.LOW:
      return (
        <span className="inline-flex items-center gap-1 text-xs font-medium text-[var(--text-secondary)] whitespace-nowrap">
          <Info className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          Low
        </span>
      );
    default:
      return (
        <span className="inline-flex items-center gap-1 text-xs font-medium text-[var(--text-secondary)] whitespace-nowrap">
          <Info className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          Info
        </span>
      );
  }
}

export function SeverityBadge({ severity }: { severity: SeverityLevel }) {
  switch (severity) {
    case SeverityLevel.CRITICAL:
      return (
        <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded text-xs font-semibold bg-red-500/14 text-red-700 dark:text-red-300 border border-red-500/25 whitespace-nowrap">
          <ShieldAlert className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          Critical
        </span>
      );
    case SeverityLevel.HIGH:
      return (
        <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded text-xs font-semibold bg-red-500/12 text-red-700 dark:text-red-300 border border-red-500/20 whitespace-nowrap">
          <AlertCircle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          High
        </span>
      );
    case SeverityLevel.MEDIUM:
      return (
        <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded text-xs font-semibold bg-amber-500/14 text-amber-800 dark:text-amber-300 border border-amber-500/25 whitespace-nowrap">
          <AlertTriangle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          Medium
        </span>
      );
    case SeverityLevel.LOW:
      return (
        <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded text-xs font-medium bg-[var(--bg-elevated)] text-[var(--text-secondary)] border border-[var(--border-subtle)] whitespace-nowrap">
          <Info className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          Low
        </span>
      );
    default:
      return (
        <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded text-xs font-medium bg-[var(--bg-elevated)] text-[var(--text-secondary)] border border-[var(--border-subtle)] whitespace-nowrap">
          <Info className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          Info
        </span>
      );
  }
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
  const Icon =
    source === InferenceSource.ON_DEVICE
      ? Cpu
      : source === InferenceSource.IN_CLOUD
        ? Cloud
        : Lock;

  return (
    <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded text-xs font-medium bg-[var(--bg-elevated)] text-[var(--text-primary)] border border-[var(--border-subtle)] whitespace-nowrap">
      <Icon
        className={`w-3.5 h-3.5 shrink-0 ${
          source === InferenceSource.IN_CLOUD
            ? 'text-amber-600 dark:text-amber-400'
            : 'text-[#0e7c66] dark:text-[#259d84]'
        }`}
        aria-hidden="true"
      />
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
