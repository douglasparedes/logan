import { Download, Loader2, ShieldCheck, Smartphone } from 'lucide-react';
import {
  RuntimeAvailabilityStatus,
  type RuntimeStatus,
} from '../../core/domain/types';

export interface RuntimeDisplayDescriptor {
  stateLabel: string;
  detailText: string;
  tone: 'ready' | 'action' | 'neutral' | 'warning';
}

/**
 * Maps RuntimeStatus into the 6 canonical local AI states defined in the spec,
 * while strictly separating real Gemini Nano (AICore / Chrome) from the
 * optional MediaPipe Gemma 3 fallback and deterministic local rules.
 */
export function describeLocalRuntime(status: RuntimeStatus | null): RuntimeDisplayDescriptor {
  if (!status) {
    return {
      stateLabel: 'Checking local AI runtime...',
      detailText: 'Deterministic local analysis is available immediately.',
      tone: 'neutral',
    };
  }

  switch (status.availability) {
    case RuntimeAvailabilityStatus.AVAILABLE:
      return {
        stateLabel: 'Gemini Nano available',
        detailText:
          status.platform === 'android-capacitor'
            ? 'Android AICore on-device inference ready — zero data leaves this device.'
            : 'Chrome Built-in Gemini Nano ready — zero data leaves this browser.',
        tone: 'ready',
      };

    case RuntimeAvailabilityStatus.DOWNLOAD_REQUIRED:
      return {
        stateLabel: 'Model download required',
        detailText:
          'Gemini Nano is supported on this device. Optional model download available; deterministic local analysis is ready now.',
        tone: 'action',
      };

    case RuntimeAvailabilityStatus.DOWNLOADING:
      return {
        stateLabel: 'Model downloading',
        detailText: `Gemini Nano weights downloading${
          typeof status.downloadProgressPercent === 'number'
            ? ` (${status.downloadProgressPercent}%)`
            : ''
        }. Deterministic local analysis remains ready.`,
        tone: 'action',
      };

    case RuntimeAvailabilityStatus.FALLBACK_MODEL_READY:
      return {
        stateLabel: 'Device not supported for Gemini Nano · Gemma 3 fallback ready',
        detailText: `Running Google Gemma 3 1B locally via MediaPipe (${status.localMediaPipeBackend || 'GPU/CPU'}) — 100% offline.`,
        tone: 'ready',
      };

    case RuntimeAvailabilityStatus.FALLBACK_MODEL_DOWNLOADING:
      return {
        stateLabel: 'Downloading local Gemma 3 fallback',
        detailText: `Downloading optional Gemma 3 1B model${
          typeof status.downloadProgressPercent === 'number'
            ? ` (${status.downloadProgressPercent}%)`
            : ''
        }. Deterministic local analysis remains ready.`,
        tone: 'action',
      };

    case RuntimeAvailabilityStatus.TEMPORARILY_UNAVAILABLE:
      return {
        stateLabel: 'Local AI temporarily unavailable',
        detailText:
          status.statusMessage ||
          'AICore is initializing or busy. Deterministic local analysis is ready.',
        tone: 'warning',
      };

    case RuntimeAvailabilityStatus.UNSUPPORTED_DEVICE:
      return {
        stateLabel: 'Device not supported for Gemini Nano',
        detailText:
          status.platform === 'android-capacitor'
            ? 'Deterministic local analysis is ready now. Optional Gemma 3 1B local model (~530 MB) or Hybrid AI available.'
            : 'Deterministic local analysis is ready now. Optional Hybrid AI available.',
        tone: 'neutral',
      };

    case RuntimeAvailabilityStatus.DETERMINISTIC_ONLY:
    default:
      return {
        stateLabel: 'Deterministic local analysis available',
        detailText:
          status.platform === 'browser-preview'
            ? 'Native Android Gemini Nano is unavailable in browser preview. Local log parsing, redaction, and rule-based diagnostics are ready.'
            : 'Local deterministic parsing, secret redaction, and rule-based diagnostics are ready offline.',
        tone: 'ready',
      };
  }
}

export function StatusIndicator({ status }: { status: RuntimeStatus | null }) {
  const info = describeLocalRuntime(status);

  const dotClass =
    info.tone === 'ready'
      ? 'logan-dot-ok'
      : info.tone === 'action' || info.tone === 'warning'
        ? 'bg-[var(--status-warn)]'
        : 'bg-[var(--text-muted)]';

  const tileClass =
    info.tone === 'ready'
      ? 'bg-[var(--accent-soft)] text-[var(--accent-primary)] border-[color-mix(in_srgb,var(--accent-primary)_28%,transparent)]'
      : info.tone === 'action' || info.tone === 'warning'
        ? 'bg-[var(--status-warn-soft)] text-[var(--status-warn)] border-[color-mix(in_srgb,var(--status-warn)_28%,transparent)]'
        : 'bg-[var(--bg-elevated)] text-[var(--text-secondary)] border-[var(--border-subtle)]';

  const Icon =
    status?.availability === RuntimeAvailabilityStatus.DOWNLOADING ||
    status?.availability === RuntimeAvailabilityStatus.FALLBACK_MODEL_DOWNLOADING
      ? Loader2
      : status?.availability === RuntimeAvailabilityStatus.DOWNLOAD_REQUIRED
        ? Download
        : status?.availability === RuntimeAvailabilityStatus.AVAILABLE ||
            status?.availability === RuntimeAvailabilityStatus.FALLBACK_MODEL_READY
          ? Smartphone
          : ShieldCheck;

  const isSpinning =
    status?.availability === RuntimeAvailabilityStatus.DOWNLOADING ||
    status?.availability === RuntimeAvailabilityStatus.FALLBACK_MODEL_DOWNLOADING;

  return (
    <div className="flex items-start gap-3 min-w-0">
      <div
        className={`w-9 h-9 rounded-[9px] border flex items-center justify-center shrink-0 mt-0.5 ${tileClass}`}
      >
        <Icon
          className={`w-[18px] h-[18px] ${isSpinning ? 'animate-spin motion-reduce:animate-none' : ''}`}
          aria-hidden="true"
        />
      </div>
      <div className="min-w-0 space-y-1">
        <div className="flex items-center gap-2">
          <span className={`w-2 h-2 rounded-full shrink-0 ${dotClass}`} aria-hidden="true" />
          <span className="text-[13px] font-semibold text-[var(--text-primary)] leading-snug">
            {info.stateLabel}
          </span>
        </div>
        <p className="text-xs text-[var(--text-secondary)] leading-relaxed">{info.detailText}</p>
      </div>
    </div>
  );
}
