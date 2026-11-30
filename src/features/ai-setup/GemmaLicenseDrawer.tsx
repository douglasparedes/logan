import { Download, ExternalLink, Eye, EyeOff, FolderOpen } from 'lucide-react';
import { Alert } from '../../components/feedback/Alert';
import { Button } from '../../components/ui/Button';
import { Drawer } from '../../components/ui/Drawer';
import { Input } from '../../components/ui/Input';
import { GEMMA_HF_REPO_URL, GEMMA_HF_TOKEN_URL } from './GemmaFallbackSection';

interface GemmaLicenseDrawerProps {
  open: boolean;
  gemmaError: string | null;
  hfTokenInput: string;
  showHfToken: boolean;
  localDownloading: boolean;
  isImportingLocal: boolean;
  gemmaProgress: number;
  onClose: () => void;
  onChangeHfToken: (val: string) => void;
  onToggleShowHfToken: () => void;
  onOpenExternalUrl: (url: string) => Promise<void> | void;
  onDownloadWithToken: (token: string) => void;
  onImportLocal: () => void;
}

export function GemmaLicenseDrawer({
  open,
  gemmaError,
  hfTokenInput,
  showHfToken,
  localDownloading,
  isImportingLocal,
  gemmaProgress,
  onClose,
  onChangeHfToken,
  onToggleShowHfToken,
  onOpenExternalUrl,
  onDownloadWithToken,
  onImportLocal,
}: GemmaLicenseDrawerProps) {
  return (
    <Drawer open={open} title="Accept Gemma 3 License & Download" onClose={onClose}>
      <div className="space-y-4 pt-1 text-xs text-[var(--text-secondary)] leading-relaxed">
        {gemmaError && (
          <Alert tone="warning" title="Download blocked by Hugging Face">
            <p className="break-words leading-relaxed">{gemmaError}</p>
          </Alert>
        )}

        <p>
          Google distributes <strong className="text-[var(--text-primary)]">Gemma 3 1B IT</strong>{' '}
          weights under the{' '}
          <strong className="text-[var(--text-primary)]">Gemma Terms of Use</strong> inside the
          gated Hugging Face repository{' '}
          <span className="font-mono break-all text-[var(--text-primary)]">
            litert-community/Gemma3-1B-IT
          </span>
          . Because Hugging Face requires your account to accept Google&apos;s license before
          downloading, follow these two steps once:
        </p>

        <div className="surface-card p-3.5 space-y-2.5">
          <div className="font-semibold text-[var(--text-primary)]">
            Step 1 · Accept Google&apos;s Gemma license
          </div>
          <p>
            Open the model page in your browser, sign in to Hugging Face, read the Gemma Terms of
            Use, and tap <strong>&ldquo;Agree and access repository&rdquo;</strong>.
          </p>
          <Button
            size="sm"
            variant="secondary"
            fullWidth
            onClick={() => onOpenExternalUrl(GEMMA_HF_REPO_URL)}
          >
            <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Open Gemma 3 page on Hugging Face</span>
          </Button>
        </div>

        <div className="surface-card p-3.5 space-y-2.5">
          <div className="font-semibold text-[var(--text-primary)]">
            Step 2 · Paste a Hugging Face Read token
          </div>
          <p>
            Create a free Hugging Face <strong>Read</strong> token (if Using Fine-grained tokens,
            enable <em>&ldquo;Read access to contents of all public gated repos you can access&rdquo;</em>
            ) and paste it below. Your token is used once for this download and is never saved.
          </p>
          <Button
            size="sm"
            variant="secondary"
            fullWidth
            onClick={() => onOpenExternalUrl(GEMMA_HF_TOKEN_URL)}
          >
            <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Create Read token on Hugging Face</span>
          </Button>

          <Input
            id="drawer-hf-token-input"
            mono
            type={showHfToken ? 'text' : 'password'}
            value={hfTokenInput}
            onChange={(e) => onChangeHfToken(e.target.value)}
            placeholder="Paste hf_... token here"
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

          <Button
            size="md"
            fullWidth
            disabled={!hfTokenInput.trim() || localDownloading}
            onClick={() => onDownloadWithToken(hfTokenInput)}
          >
            <Download className="w-4 h-4" aria-hidden="true" />
            <span>
              {localDownloading
                ? `Downloading (${gemmaProgress}%)...`
                : 'Download Gemma 3 1B (~530 MB)'}
            </span>
          </Button>
        </div>

        <div className="surface-card p-3.5 space-y-2.5">
          <div className="font-semibold text-[var(--text-primary)]">
            Alternative · Import a downloaded .task file
          </div>
          <p>
            If you downloaded the <span className="font-mono">.task</span> file directly in Chrome
            from the Hugging Face Files tab after accepting the license, select it from your
            phone&apos;s Downloads folder instead—no token needed.
          </p>
          <Button
            size="sm"
            variant="secondary"
            fullWidth
            disabled={localDownloading || isImportingLocal}
            onClick={onImportLocal}
          >
            <FolderOpen className="w-3.5 h-3.5" aria-hidden="true" />
            <span>{isImportingLocal ? 'Importing...' : 'Import .task / .litertlm file'}</span>
          </Button>
        </div>
      </div>
    </Drawer>
  );
}
