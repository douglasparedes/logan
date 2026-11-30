import { AlertTriangle, ArrowLeft, KeyRound, RotateCcw, WifiOff } from 'lucide-react';
import type { AIErrorCode } from '../../core/interfaces/ai';
import { Badge } from '../ui/Badge';
import { Button } from '../ui/Button';

export interface ErrorStateProps {
  code: AIErrorCode;
  message: string;
  onRetry: () => void;
  onFallbackLocal: () => void;
  onBack: () => void;
}

function getErrorGuidance(code: AIErrorCode): { title: string; hint: string } {
  switch (code) {
    case 'MODEL_UNAVAILABLE':
      return {
        title: 'AI model unavailable',
        hint: 'Check on-device model status in Settings, enable AICore Persistent in Android Developer Options on supported phones, or continue with deterministic local diagnostics.',
      };
    case 'MODEL_DOWNLOADING':
      return {
        title: 'Model download in progress',
        hint: 'On-device weights are still downloading. You can run deterministic local analysis immediately and retry AI inference once the download finishes.',
      };
    case 'MODEL_BUSY':
      return {
        title: 'On-device AI runtime is busy',
        hint: 'Another task is currently holding the local inference session. Wait a moment and retry, or run deterministic local analysis.',
      };
    case 'QUOTA_EXCEEDED':
      return {
        title: 'API quota or rate limit reached',
        hint: 'The cloud model rate limit was exceeded. Switch to Local Only mode to analyze immediately without quota limits.',
      };
    case 'REQUEST_TIMEOUT':
      return {
        title: 'Inference request timed out',
        hint: 'The model did not respond within the timeout window. Try analyzing a smaller log excerpt or run fast local rules.',
      };
    case 'OFFLINE_STATE':
      return {
        title: 'Device is currently offline',
        hint: 'Cloud inference requires an active network connection. Switch to Local Only mode to diagnose offline.',
      };
    case 'NATIVE_PLUGIN_UNAVAILABLE':
      return {
        title: 'Native Android AI bridge unavailable',
        hint: 'Native AICore Gemini Nano runs inside the Android app build. Use deterministic local analysis in browser preview or connect Firebase AI Logic.',
      };
    case 'CLOUD_CONSENT_REQUIRED':
      return {
        title: 'Explicit cloud permission required',
        hint: 'Cloud investigation requires reviewing the sanitized payload and checking explicit per-run confirmation before data can leave your device.',
      };
    case 'APP_CHECK_REJECTED':
      return {
        title: 'Firebase App Check rejected request',
        hint: 'Cloud investigation requires a valid Play Integrity, reCAPTCHA Enterprise, or registered App Check debug token. Verify App Check in AI Setup or run Local Investigation.',
      };
    case 'INVALID_RESPONSE':
    default:
      return {
        title: 'Invalid structured model response',
        hint: 'The model returned malformed output that failed schema validation. Retry inference or use deterministic local rules.',
      };
  }
}

export function ErrorState({
  code,
  message,
  onRetry,
  onFallbackLocal,
  onBack,
}: ErrorStateProps) {
  const guidance = getErrorGuidance(code);
  const Icon =
    code === 'OFFLINE_STATE'
      ? WifiOff
      : code === 'APP_CHECK_REJECTED'
        ? KeyRound
        : AlertTriangle;

  return (
    <div className="max-w-lg mx-auto py-4 space-y-4" role="alert">
      <div className="rounded-[12px] bg-[var(--status-error-soft)] border border-[color-mix(in_srgb,var(--status-error)_28%,transparent)] p-5 space-y-3.5">
        <div className="flex items-start gap-3">
          <div className="w-9 h-9 rounded-[9px] bg-[var(--bg-surface)] border border-[color-mix(in_srgb,var(--status-error)_28%,transparent)] flex items-center justify-center text-[var(--status-error)] shrink-0 mt-0.5">
            <Icon className="w-4 h-4" aria-hidden="true" />
          </div>
          <div className="space-y-1.5 min-w-0 flex-1">
            <Badge tone="danger" mono>
              {code}
            </Badge>
            <h1 className="font-display text-lg font-semibold text-[var(--text-primary)]">
              {guidance.title}
            </h1>
            <p className="text-sm text-[var(--text-secondary)] leading-relaxed break-words">
              {message}
            </p>
            <p className="text-xs text-[var(--text-muted)] leading-relaxed pt-1">
              {guidance.hint}
            </p>
          </div>
        </div>
      </div>

      <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
        <Button size="md" onClick={onRetry}>
          <RotateCcw className="w-4 h-4" aria-hidden="true" />
          <span>Retry analysis</span>
        </Button>
        <Button variant="secondary" size="md" onClick={onFallbackLocal}>
          Run local deterministic analysis
        </Button>
        <Button variant="ghost" size="md" onClick={onBack}>
          <ArrowLeft className="w-4 h-4" aria-hidden="true" />
          <span>Back</span>
        </Button>
      </div>
    </div>
  );
}
