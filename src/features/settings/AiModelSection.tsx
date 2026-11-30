import { useEffect, useState } from 'react';
import {
  ChevronRight,
  Cpu,
  Download,
  LogIn,
  LogOut,
  RefreshCw,
  UserCheck,
} from 'lucide-react';
import {
  CLOUD_INVESTIGATOR_MODELS,
  CLOUD_MODEL_HYDROGEN,
  RuntimeAvailabilityStatus,
  isCarbonDeepModel,
  type AppSettings,
  type FirebaseEcosystemStatus,
  type RuntimeStatus,
} from '../../core/domain/types';
import { getAllowedJudgeEmail } from '../../firebase/firebaseClient';
import { Alert } from '../../components/feedback/Alert';
import { Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { Input } from '../../components/ui/Input';
import { SectionHeader } from '../../components/ui/SectionHeader';

interface AiModelSectionProps {
  settings: AppSettings;
  runtimeStatus: RuntimeStatus | null;
  firebaseStatus: FirebaseEcosystemStatus;
  downloadProgress: number | null;
  activeCloudModel: string;
  canDownloadModel: boolean;
  canWarmUp: boolean;
  isRefreshingRuntime: boolean;
  isRefreshingRemote: boolean;
  isDownloadingModel: boolean;
  isWarmingUpModel: boolean;
  isAuthBusy: boolean;
  judgeAuthRequired?: boolean;
  onUpdateSettings: (next: AppSettings) => void;
  onOpenAiSetup: () => void;
  onRefreshRuntime: () => void;
  onDownloadModel: () => void;
  onWarmUpModel: () => void;
  onRefreshRemoteConfig: () => void;
  onSignInEmailPassword?: (email: string, password: string) => Promise<void>;
  onSignInGoogle: () => void;
  onSignOutFirebase: () => void;
}

function formatNanoAvailability(availability?: RuntimeAvailabilityStatus): string {
  if (!availability) return 'Checking...';
  switch (availability) {
    case RuntimeAvailabilityStatus.AVAILABLE:
      return 'Gemini Nano available';
    case RuntimeAvailabilityStatus.DOWNLOAD_REQUIRED:
      return 'Model download required';
    case RuntimeAvailabilityStatus.DOWNLOADING:
      return 'Model downloading';
    case RuntimeAvailabilityStatus.FALLBACK_MODEL_READY:
    case RuntimeAvailabilityStatus.FALLBACK_MODEL_DOWNLOADING:
    case RuntimeAvailabilityStatus.UNSUPPORTED_DEVICE:
      return 'Device not supported for Nano';
    case RuntimeAvailabilityStatus.TEMPORARILY_UNAVAILABLE:
      return 'Temporarily unavailable';
    case RuntimeAvailabilityStatus.DETERMINISTIC_ONLY:
      return 'Deterministic local';
  }
}

export function AiModelSection({
  settings,
  runtimeStatus,
  firebaseStatus,
  downloadProgress,
  activeCloudModel,
  canDownloadModel,
  canWarmUp,
  isRefreshingRuntime,
  isRefreshingRemote,
  isDownloadingModel,
  isWarmingUpModel,
  isAuthBusy,
  judgeAuthRequired = false,
  onUpdateSettings,
  onOpenAiSetup,
  onRefreshRuntime,
  onDownloadModel,
  onWarmUpModel,
  onRefreshRemoteConfig,
  onSignInEmailPassword,
  onSignInGoogle,
  onSignOutFirebase,
}: AiModelSectionProps) {
  const isNanoReady = runtimeStatus?.availability === RuntimeAvailabilityStatus.AVAILABLE;
  const [draftCloudModel, setDraftCloudModel] = useState(settings.preferredCloudModel ?? '');
  const defaultJudgeEmail = getAllowedJudgeEmail();
  const [authEmail, setAuthEmail] = useState(defaultJudgeEmail);
  const [authPassword, setAuthPassword] = useState('');
  const [authError, setAuthError] = useState<string | null>(null);

  const handleEmailSignIn = async () => {
    if (!onSignInEmailPassword) return;
    setAuthError(null);
    try {
      await onSignInEmailPassword(authEmail.trim(), authPassword);
      setAuthPassword('');
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Sign-in failed.');
    }
  };

  useEffect(() => {
    setDraftCloudModel(settings.preferredCloudModel ?? '');
  }, [settings.preferredCloudModel]);

  const commitDraftCloudModel = () => {
    const trimmed = draftCloudModel.trim();
    if (trimmed !== (settings.preferredCloudModel ?? '').trim()) {
      onUpdateSettings({
        ...settings,
        preferredCloudModel: trimmed,
      });
    }
  };

  return (
    <section aria-labelledby="settings-ai" className="space-y-3">
      <SectionHeader id="settings-ai" title="AI and model" />

      <div className="surface-list">
        {/* Gemini Nano availability & controls */}
        <div className="px-4 py-4 space-y-3.5">
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <span
                  className="w-7 h-7 rounded-[7px] border flex items-center justify-center shrink-0"
                  style={{
                    backgroundColor: 'color-mix(in srgb, var(--accent-primary) 12%, transparent)',
                    borderColor: 'color-mix(in srgb, var(--accent-primary) 28%, transparent)',
                    color: 'var(--accent-primary)',
                  }}
                >
                  <Cpu className="w-3.5 h-3.5" aria-hidden="true" />
                </span>
                <span className="text-[13.5px] font-medium text-[var(--text-primary)]">
                  Gemini Nano availability
                </span>
              </div>
              <Badge tone={isNanoReady ? 'ok' : 'neutral'}>
                {formatNanoAvailability(runtimeStatus?.availability)}
              </Badge>
            </div>

            <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
              {runtimeStatus?.statusMessage || 'Inspecting local device runtime...'}
            </p>
            {runtimeStatus?.modelName && (
              <p className="text-[11px] font-mono text-[var(--text-muted)] break-words">
                Active local engine: {runtimeStatus.localEngine || 'DETERMINISTIC_RULES'} ·{' '}
                {runtimeStatus.modelName}
                {runtimeStatus.modelVersion ? ` (${runtimeStatus.modelVersion})` : ''}
              </p>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button variant="primary" size="sm" onClick={onOpenAiSetup}>
              <span>AI runtime options</span>
              <ChevronRight className="w-3.5 h-3.5" aria-hidden="true" />
            </Button>
            <Button
              variant="secondary"
              size="sm"
              disabled={isRefreshingRuntime}
              onClick={onRefreshRuntime}
            >
              <RefreshCw
                className={`w-3.5 h-3.5 ${isRefreshingRuntime ? 'animate-spin motion-reduce:animate-none' : ''}`}
                aria-hidden="true"
              />
              <span>{isRefreshingRuntime ? 'Checking...' : 'Retry model initialization'}</span>
            </Button>
            <Button
              variant="secondary"
              size="sm"
              disabled={!canDownloadModel || isDownloadingModel}
              onClick={onDownloadModel}
            >
              <Download className="w-3.5 h-3.5" aria-hidden="true" />
              <span>
                {isDownloadingModel
                  ? `Downloading${downloadProgress !== null ? ` (${downloadProgress}%)` : '...'}`
                  : 'Download model'}
              </span>
            </Button>
            <Button
              variant="secondary"
              size="sm"
              disabled={!canWarmUp || isWarmingUpModel}
              onClick={onWarmUpModel}
            >
              {isWarmingUpModel ? 'Warming up...' : 'Warm up model'}
            </Button>
          </div>
        </div>

        {/* Configurable Cloud Investigator Model ID */}
        <div className="px-4 py-4 space-y-3">
          <div className="space-y-2.5">
            <div className="space-y-0.5">
              <label
                htmlFor="preferred-cloud-model-input"
                className="text-[13.5px] font-medium text-[var(--text-primary)] block"
              >
                Default cloud investigator model
              </label>
              <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
                <span className="font-mono">gemini-4-hydrogen</span> is the default cloud route
                (included on the free tier). <span className="font-mono">gemini-4-carbon</span>{' '}
                (10-step deep reasoning) works only when you supply your own paid Gemini API key.
              </p>
            </div>

            <div className="flex items-center gap-2">
              <div className="flex-1 min-w-0">
                <Input
                  id="preferred-cloud-model-input"
                  type="text"
                  mono
                  value={draftCloudModel}
                  onChange={(e) => setDraftCloudModel(e.target.value)}
                  onBlur={commitDraftCloudModel}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.currentTarget.blur();
                    }
                  }}
                  placeholder={activeCloudModel}
                />
              </div>
              {Boolean(settings.preferredCloudModel?.trim()) &&
                settings.preferredCloudModel?.trim() !== CLOUD_MODEL_HYDROGEN && (
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() =>
                      onUpdateSettings({
                        ...settings,
                        preferredCloudModel: CLOUD_MODEL_HYDROGEN,
                      })
                    }
                  >
                    Reset
                  </Button>
                )}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-1 gap-2">
            {CLOUD_INVESTIGATOR_MODELS.map((opt) => {
              const selected =
                (settings.preferredCloudModel?.trim() || CLOUD_MODEL_HYDROGEN) === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() =>
                    onUpdateSettings({
                      ...settings,
                      preferredCloudModel: opt.id,
                    })
                  }
                  className={`min-h-[48px] text-left px-3 py-2.5 rounded-[9px] border transition-colors cursor-pointer flex items-center justify-between gap-2 logan-focus-ring ${
                    selected
                      ? 'border-[var(--status-info)] bg-[var(--status-info-soft)]'
                      : 'border-[var(--border-subtle)] bg-[var(--bg-well)] hover:border-[var(--border-strong)] active:bg-[var(--bg-elevated)]'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-[var(--text-primary)]">
                      {opt.title}
                    </div>
                    <div className="font-mono text-[11px] text-[var(--text-muted)] truncate">
                      {opt.id}
                    </div>
                  </div>
                  <Badge tone={selected ? 'info' : 'neutral'}>{opt.tierLabel}</Badge>
                </button>
              );
            })}
          </div>

          {isCarbonDeepModel(settings.preferredCloudModel?.trim() || CLOUD_MODEL_HYDROGEN) &&
            !settings.geminiApiKey?.trim() && (
              <Alert tone="warning" title="Own/paid Gemini API key required for Carbon">
                <div className="space-y-2">
                  <p>
                    <span className="font-mono">gemini-4-carbon</span> is not available on the free
                    tier. Add your own paid Gemini API key in AI runtime options or keep{' '}
                    <span className="font-mono">gemini-4-hydrogen</span> as the default cloud route.
                  </p>
                  <div className="flex flex-wrap gap-2">
                    <Button size="sm" variant="secondary" onClick={onOpenAiSetup}>
                      Add own/paid API key
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() =>
                        onUpdateSettings({
                          ...settings,
                          preferredCloudModel: CLOUD_MODEL_HYDROGEN,
                        })
                      }
                    >
                      Use Hydrogen (default)
                    </Button>
                  </div>
                </div>
              </Alert>
            )}
        </div>

        {/* Remote Config dynamic parameters */}
        <div className="px-4 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="space-y-0.5 min-w-0">
            <div className="text-[13.5px] font-medium text-[var(--text-primary)]">
              Firebase Remote Config
            </div>
            <div className="text-xs text-[var(--text-secondary)] break-words">
              Cloud model: <span className="font-mono">{activeCloudModel}</span> · temp{' '}
              <span className="font-mono">
                {Number(firebaseStatus.remoteConfig.temperature.toFixed(2))}
              </span>{' '}
              · source: <span className="font-mono">{firebaseStatus.remoteConfig.source}</span>
            </div>
          </div>
          <Button
            variant="secondary"
            size="sm"
            disabled={isRefreshingRemote}
            onClick={onRefreshRemoteConfig}
            className="shrink-0 self-start sm:self-center"
          >
            <RefreshCw
              className={`w-3.5 h-3.5 ${isRefreshingRemote ? 'animate-spin motion-reduce:animate-none' : ''}`}
              aria-hidden="true"
            />
            <span>{isRefreshingRemote ? 'Syncing...' : 'Fetch Remote Config'}</span>
          </Button>
        </div>

        {/* Firebase Authentication Session */}
        {firebaseStatus.configured && (
          <div className="px-4 py-3.5 space-y-2.5">
            <div className="space-y-0.5">
              <div className="flex items-center gap-1.5 text-[13.5px] font-medium text-[var(--text-primary)]">
                <UserCheck
                  className="w-3.5 h-3.5 text-[var(--accent-primary)] shrink-0"
                  aria-hidden="true"
                />
                <span>
                  {judgeAuthRequired ? 'Authenticated Judge Session' : 'Optional Firebase Sync Session'}
                </span>
              </div>
              <div className="text-xs text-[var(--text-secondary)]">
                {firebaseStatus.authUser ? (
                  firebaseStatus.authUser.isAnonymous ? (
                    <>
                      Anonymous session · UID{' '}
                      <span className="font-mono">{firebaseStatus.authUser.uid.slice(0, 10)}…</span>
                    </>
                  ) : (
                    <>
                      Signed in as{' '}
                      <span className="font-medium text-[var(--text-primary)]">
                        {firebaseStatus.authUser.email || firebaseStatus.authUser.displayName}
                      </span>
                    </>
                  )
                ) : (
                  'Not signed in (no account is required to use logan).'
                )}
              </div>
            </div>

            {!judgeAuthRequired &&
              (!firebaseStatus.authUser || firebaseStatus.authUser.isAnonymous) &&
              onSignInEmailPassword && (
                <div className="space-y-2 pt-1">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <Input
                      type="email"
                      aria-label="Evaluator email"
                      value={authEmail}
                      onChange={(e) => setAuthEmail(e.target.value)}
                      placeholder={defaultJudgeEmail || 'judges@logan-eval.app'}
                      autoComplete="username"
                      spellCheck={false}
                    />
                    <Input
                      type="password"
                      aria-label="Evaluator password"
                      value={authPassword}
                      onChange={(e) => setAuthPassword(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') void handleEmailSignIn();
                      }}
                      placeholder="Temporary password"
                      autoComplete="current-password"
                    />
                  </div>
                  {authError && (
                    <p role="alert" className="text-xs text-[var(--status-error)]">
                      {authError}
                    </p>
                  )}
                </div>
              )}

            <div className="flex flex-wrap items-center gap-2">
              {!judgeAuthRequired &&
                (!firebaseStatus.authUser || firebaseStatus.authUser.isAnonymous) &&
                onSignInEmailPassword && (
                  <Button
                    variant="secondary"
                    size="sm"
                    disabled={isAuthBusy || !authEmail.trim() || !authPassword}
                    onClick={() => void handleEmailSignIn()}
                  >
                    <LogIn className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>{isAuthBusy ? 'Signing in...' : 'Sign in'}</span>
                  </Button>
                )}
              {!judgeAuthRequired &&
                runtimeStatus?.platform !== 'android-capacitor' &&
                (!firebaseStatus.authUser || firebaseStatus.authUser.isAnonymous) && (
                  <Button
                    variant="secondary"
                    size="sm"
                    disabled={isAuthBusy}
                    onClick={onSignInGoogle}
                  >
                    <LogIn className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Google Sign-In</span>
                  </Button>
                )}
              {firebaseStatus.authUser && (
                <Button
                  variant="ghost"
                  size="sm"
                  disabled={isAuthBusy}
                  onClick={onSignOutFirebase}
                >
                  <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Sign out</span>
                </Button>
              )}
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
