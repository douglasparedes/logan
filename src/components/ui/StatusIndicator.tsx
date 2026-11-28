import { Cpu, Download, Loader2, ShieldCheck } from 'lucide-react';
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
      ? 'bg-[#0e7c66] dark:bg-[#259d84]'
      : info.tone === 'action'
        ? 'bg-amber-500'
        : info.tone === 'warning'
          ? 'bg-amber-500'
          : 'bg-[var(--text-muted)]';

  const Icon =
    status?.availability === RuntimeAvailabilityStatus.DOWNLOADING ||
    status?.availability === RuntimeAvailabilityStatus.FALLBACK_MODEL_DOWNLOADING
      ? Loader2
      : status?.availability === RuntimeAvailabilityStatus.DOWNLOAD_REQUIRED
        ? Download
        : status?.availability === RuntimeAvailabilityStatus.AVAILABLE ||
            status?.availability === RuntimeAvailabilityStatus.FALLBACK_MODEL_READY
          ? Cpu
          : ShieldCheck;

  const isSpinning =
    status?.availability === RuntimeAvailabilityStatus.DOWNLOADING ||
    status?.availability === RuntimeAvailabilityStatus.FALLBACK_MODEL_DOWNLOADING;

  return (
    <div className="flex items-start gap-3 min-w-0">
      <div className="w-8 h-8 rounded-md bg-[var(--bg-elevated)] border border-[var(--border-subtle)] flex items-center justify-center shrink-0 mt-0.5">
        <Icon
          className={`w-4 h-4 text-[#0e7c66] dark:text-[#259d84] ${
            isSpinning ? 'animate-spin' : ''
          }`}
          aria-hidden="true"
        />
      </div>
      <div className="min-w-0 space-y-0.5">
        <div className="flex items-center gap-2">
          <span className={`w-2 h-2 rounded-full shrink-0 ${dotClass}`} aria-hidden="true" />
          <span className="text-xs sm:text-[13px] font-semibold text-[var(--text-primary)] truncate">
            {info.stateLabel}
          </span>
        </div>
        <p className="text-xs text-[var(--text-secondary)] leading-relaxed">{info.detailText}</p>
      </div>
    </div>
  );
}
