import { Eye, EyeOff, KeyRound, Trash2 } from 'lucide-react';
import { Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { Input } from '../../components/ui/Input';

interface GeminiApiKeySectionProps {
  isAndroid?: boolean;
  activeCloudModel: string;
  hasSavedKey: boolean;
  apiKeyInput: string;
  showKey: boolean;
  isVerifyingKey: boolean;
  keyError: string | null;
  keySuccess: string | null;
  onChangeApiKey: (val: string) => void;
  onToggleShowKey: () => void;
  onVerifyAndSave: () => void;
  onRemoveKey: () => void;
  onOpenExternalUrl: (url: string) => Promise<void> | void;
}

export function GeminiApiKeySection({
  isAndroid = false,
  activeCloudModel,
  hasSavedKey,
  apiKeyInput,
  showKey,
  isVerifyingKey,
  keyError,
  keySuccess,
  onChangeApiKey,
  onToggleShowKey,
  onVerifyAndSave,
  onRemoveKey,
  onOpenExternalUrl,
}: GeminiApiKeySectionProps) {
  return (
    <section aria-labelledby="setup-apikey-heading" className="surface-card p-4 sm:p-5 space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-2.5">
        <div className="flex items-start gap-3 min-w-0">
          <div
            className="w-8 h-8 rounded-[8px] border flex items-center justify-center shrink-0 mt-0.5"
            style={{
              backgroundColor: 'color-mix(in srgb, var(--status-info) 12%, transparent)',
              borderColor: 'color-mix(in srgb, var(--status-info) 28%, transparent)',
              color: 'var(--status-info)',
            }}
          >
            <KeyRound className="w-4 h-4" aria-hidden="true" />
          </div>
          <div className="space-y-0.5 min-w-0">
            <h2
              id="setup-apikey-heading"
              className="text-sm font-semibold text-[var(--text-primary)]"
            >
              Option 3 · Gemini API Key (Any Android device or browser)
            </h2>
            <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
              Works on every phone &amp; browser without a Firebase project.{' '}
              <span className="font-mono">gemini-4-hydrogen</span> is the free default cloud route;
              saving your own paid API key here also unlocks{' '}
              <span className="font-mono">gemini-4-carbon</span> (10-step deep reasoning) on
              sanitized logs only.
            </p>
          </div>
        </div>
        {hasSavedKey && <Badge tone="ok">Connected</Badge>}
      </div>

      <div className="space-y-2.5">
        <label
          htmlFor="gemini-api-key-input"
          className="block text-xs font-medium text-[var(--text-primary)]"
        >
          Gemini API Key
        </label>
        <div className="flex flex-col sm:flex-row lg:flex-col gap-2">
          <div className="flex-1 min-w-0">
            <Input
              id="gemini-api-key-input"
              mono
              type={showKey ? 'text' : 'password'}
              value={apiKeyInput}
              onChange={(e) => onChangeApiKey(e.target.value)}
              placeholder="AIza..."
              autoComplete="off"
              spellCheck={false}
              trailingAction={
                <button
                  type="button"
                  onClick={onToggleShowKey}
                  aria-label={showKey ? 'Hide API key' : 'Show API key'}
                  className="min-h-[36px] min-w-[36px] inline-flex items-center justify-center rounded-[6px] text-[var(--text-muted)] hover:text-[var(--text-primary)] active:bg-[var(--bg-elevated)] logan-focus-ring cursor-pointer transition-colors"
                >
                  {showKey ? (
                    <EyeOff className="w-4 h-4" aria-hidden="true" />
                  ) : (
                    <Eye className="w-4 h-4" aria-hidden="true" />
                  )}
                </button>
              }
            />
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button size="sm" disabled={isVerifyingKey} onClick={onVerifyAndSave}>
              {isVerifyingKey ? 'Verifying...' : 'Verify & Save'}
            </Button>
            {hasSavedKey && (
              <Button variant="danger" size="sm" onClick={onRemoveKey}>
                <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Remove saved API key</span>
              </Button>
            )}
          </div>
        </div>

        <p className="text-[11px] text-[var(--text-muted)] leading-relaxed">
          Create a free key at{' '}
          <button
            type="button"
            onClick={() => onOpenExternalUrl('https://aistudio.google.com/apikey')}
            className="font-mono text-[var(--accent-primary)] hover:underline logan-focus-ring rounded cursor-pointer"
          >
            aistudio.google.com/apikey
          </button>
          .{' '}
          {isAndroid
            ? 'Stored encrypted via SQLCipher + Android Keystore on this device.'
            : 'Stored locally in browser IndexedDB on this device (never uploaded).'}
        </p>

        {keyError && (
          <p className="text-xs text-[var(--status-error)]" role="alert">
            {keyError}
          </p>
        )}
        {keySuccess && (
          <p className="text-xs text-[var(--status-ok)]" role="status">
            {keySuccess}
          </p>
        )}
      </div>
    </section>
  );
}
