import {
  CheckCircle2,
  Download,
  ExternalLink,
  Eye,
  EyeOff,
  FileCheck2,
  FolderOpen,
  HardDrive,
  Trash2,
} from 'lucide-react';
import type { RuntimeStatus } from '../../core/domain/types';
import type { LocalModelDownloadProgress } from '../../platform/native-ai/nativeContract';
import { Alert } from '../../components/feedback/Alert';
import { Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { Input } from '../../components/ui/Input';

export const GEMMA_HF_REPO_URL = 'https://huggingface.co/litert-community/Gemma3-1B-IT';
export const GEMMA_HF_TOKEN_URL =
  'https://huggingface.co/settings/tokens/new?tokenType=read&tokenName=logan-gemma3';

interface GemmaFallbackSectionProps {
  runtimeStatus: RuntimeStatus | null;
  gemmaReady: boolean;
  localDownloading: boolean;
  isImportingLocal: boolean;
  isWarmingUp: boolean;
  localModelProgress: LocalModelDownloadProgress | null;
  gemmaProgress: number;
  gemmaError: string | null;
  hfTokenInput: string;
  showHfToken: boolean;
  onChangeHfToken: (val: string) => void;
  onToggleShowHfToken: () => void;
  onOpenExternalUrl: (url: string) => Promise<void> | void;
  onOpenGuide: () => void;
  onDownload: () => void;
  onImport: () => void;
  onWarmUp: () => void;
  onDelete: () => Promise<void> | void;
}

export function GemmaFallbackSection({
  runtimeStatus,
  gemmaReady,
  localDownloading,
  isImportingLocal,
  isWarmingUp,
  localModelProgress,
  gemmaProgress,
  gemmaError,
  hfTokenInput,
  showHfToken,
  onChangeHfToken,
  onToggleShowHfToken,
  onOpenExternalUrl,
  onOpenGuide,
  onDownload,
  onImport,
  onWarmUp,
  onDelete,
}: GemmaFallbackSectionProps) {
  return (
    <section aria-labelledby="setup-gemma-heading" className="surface-card p-4 sm:p-5 space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-2.5">
        <div className="flex items-start gap-3 min-w-0">
          <div
            className="w-8 h-8 rounded-[8px] border flex items-center justify-center shrink-0 mt-0.5"
            style={{
              backgroundColor: 'color-mix(in srgb, var(--accent-primary) 12%, transparent)',
              borderColor: 'color-mix(in srgb, var(--accent-primary) 28%, transparent)',
              color: 'var(--accent-primary)',
            }}
          >
            <HardDrive className="w-4 h-4" aria-hidden="true" />
          </div>
          <div className="space-y-0.5 min-w-0">
            <h2
              id="setup-gemma-heading"
              className="text-sm font-semibold text-[var(--text-primary)]"
            >
              Non-AICore Fallback · Google Gemma 3 1B IT (MediaPipe Local)
            </h2>
            <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
              Separate from Gemini Nano: runs 4-bit quantized{' '}
              <span className="font-mono">gemma-3-1b-it-int4</span> (~530 MB) 100% offline with GPU
              acceleration on phones without Android AICore.
            </p>
          </div>
        </div>
        <Badge tone={gemmaReady ? 'ok' : 'neutral'}>
          {gemmaReady
            ? `Gemma 3 ready (${runtimeStatus?.localMediaPipeBackend || 'GPU/CPU'})`
            : 'License required'}
        </Badge>
      </div>

      {gemmaError && (
        <Alert tone="warning" title="Gemma 3 download requires license acceptance">
          <div className="space-y-2 break-words leading-relaxed">
            <p>{gemmaError}</p>
            <div className="flex flex-wrap gap-2 pt-1">
              <Button
                size="sm"
                variant="secondary"
                onClick={() => onOpenExternalUrl(GEMMA_HF_REPO_URL)}
              >
                <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Open Gemma license page</span>
              </Button>
              <Button size="sm" variant="secondary" onClick={onOpenGuide}>
                <FileCheck2 className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Read full setup steps</span>
              </Button>
            </div>
          </div>
        </Alert>
      )}

      {localDownloading && (
        <div className="space-y-1.5" aria-live="polite">
          <div className="flex items-center justify-between text-xs text-[var(--text-secondary)] tabular-nums">
            <span>
              {localModelProgress && localModelProgress.totalMb > 0
                ? `Downloading Gemma 3 1B (${localModelProgress.downloadedMb} / ${localModelProgress.totalMb} MB)...`
                : 'Downloading Gemma 3 1B (.task)...'}
            </span>
            <span className="font-mono">{gemmaProgress}%</span>
          </div>
          <div className="logan-pbar" aria-label={`Download ${gemmaProgress}%`}>
            <div className="logan-pbar-fill" style={{ width: `${Math.max(4, gemmaProgress)}%` }} />
          </div>
        </div>
      )}

      {!gemmaReady && (
        <div className="rounded-[10px] bg-[var(--bg-well)] border border-[var(--border-subtle)] p-3.5 space-y-3">
          <div className="space-y-1 text-xs text-[var(--text-secondary)] leading-relaxed">
            <p className="font-medium text-[var(--text-primary)]">
              Why is license acceptance required?
            </p>
            <p>
              Google distributes Gemma 3 weights under the <strong>Gemma Terms of Use</strong> on a
              gated Hugging Face repository (
              <span className="font-mono break-all">litert-community/Gemma3-1B-IT</span>). Accept
              Google&apos;s license once in your browser, then either paste a Hugging Face Read
              token below or import a downloaded <span className="font-mono">.task</span> file.
            </p>
          </div>

          <div className="flex flex-wrap gap-2">
            <Button
              size="sm"
              variant="secondary"
              onClick={() => onOpenExternalUrl(GEMMA_HF_REPO_URL)}
            >
              <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
              <span>1. Accept Gemma license on Hugging Face</span>
            </Button>
            <Button
              size="sm"
              variant="secondary"
              onClick={() => onOpenExternalUrl(GEMMA_HF_TOKEN_URL)}
            >
              <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
              <span>2. Get Read token (hf_...)</span>
            </Button>
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="hf-token-input"
              className="block text-xs font-medium text-[var(--text-primary)]"
            >
              Hugging Face Read token{' '}
              <span className="font-normal text-[var(--text-muted)]">
                (used once for download, never stored)
              </span>
            </label>
            <Input
              id="hf-token-input"
              mono
              type={showHfToken ? 'text' : 'password'}
              value={hfTokenInput}
              onChange={(e) => onChangeHfToken(e.target.value)}
              placeholder="hf_..."
              autoComplete="off"
              spellCheck={false}
              trailingAction={
                <button
                  type="button"
                  onClick={onToggleShowHfToken}
                  aria-label={showHfToken ? 'Hide token' : 'Show token'}
                  className="min-h-[36px] min-w-[36px] inline-flex items-center justify-center rounded-[6px] text-[var(--text-muted)] hover:text-[var(--text-primary)] active:bg-[var(--bg-elevated)] logan-focus-ring cursor-pointer transition-colors"
                >
                  {showHfToken ? (
                    <EyeOff className="w-4 h-4" aria-hidden="true" />
                  ) : (
                    <Eye className="w-4 h-4" aria-hidden="true" />
                  )}
                </button>
              }
            />
          </div>
        </div>
      )}

      <div className="flex flex-wrap items-center gap-2">
        {!gemmaReady && (
          <>
            <Button size="sm" disabled={localDownloading || isImportingLocal} onClick={onDownload}>
              <Download className="w-3.5 h-3.5" aria-hidden="true" />
              <span>
                {localDownloading
                  ? `Downloading (${gemmaProgress}%)`
                  : hfTokenInput.trim()
                    ? 'Download Gemma 3 1B (~530 MB)'
                    : 'Accept License & Download Gemma 3'}
              </span>
            </Button>
            <Button
              size="sm"
              variant="secondary"
              disabled={localDownloading || isImportingLocal}
              onClick={onImport}
            >
              <FolderOpen className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{isImportingLocal ? 'Importing...' : 'Import .task / .litertlm file'}</span>
            </Button>
          </>
        )}

        {gemmaReady && (
          <>
            <Button size="sm" variant="secondary" disabled={isWarmingUp} onClick={onWarmUp}>
              <CheckCircle2 className="w-3.5 h-3.5 text-[var(--status-ok)]" aria-hidden="true" />
              <span>{isWarmingUp ? 'Warming up...' : 'Warm up Gemma 3'}</span>
            </Button>
            <Button size="sm" variant="danger" onClick={() => onDelete()}>
              <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Remove Gemma 3 model</span>
            </Button>
          </>
        )}
      </div>
    </section>
  );
}
