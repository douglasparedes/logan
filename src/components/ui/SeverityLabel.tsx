import { AlertCircle, AlertTriangle, Info, ShieldAlert } from 'lucide-react';
import { InferenceSource, SeverityLevel } from '../../core/domain/types';

export function SeverityText({ severity }: { severity: SeverityLevel }) {
  switch (severity) {
    case SeverityLevel.CRITICAL:
      return (
        <span className="inline-flex items-center gap-1 text-xs font-medium text-red-600 dark:text-red-400 whitespace-nowrap">
          <ShieldAlert className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          Critical
        </span>
      );
    case SeverityLevel.HIGH:
      return (
        <span className="inline-flex items-center gap-1 text-xs font-medium text-red-600 dark:text-red-400 whitespace-nowrap">
          <AlertCircle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          High
        </span>
      );
    case SeverityLevel.MEDIUM:
      return (
        <span className="inline-flex items-center gap-1 text-xs font-medium text-amber-700 dark:text-amber-400 whitespace-nowrap">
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

export function formatInferenceSource(source: InferenceSource): string {
  switch (source) {
    case InferenceSource.ON_DEVICE:
      return 'On-device (Gemini Nano)';
    case InferenceSource.IN_CLOUD:
      return 'Cloud (Firebase AI Logic)';
    case InferenceSource.LOCAL_RULES:
      return 'Local rules';
  }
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
