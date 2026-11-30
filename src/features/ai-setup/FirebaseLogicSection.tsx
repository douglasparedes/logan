import { Cloud } from 'lucide-react';
import type { FirebaseEcosystemStatus } from '../../core/domain/types';
import { Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { Input } from '../../components/ui/Input';
import { KeyValueRow } from '../../components/ui/KeyValueRow';
import { Textarea } from '../../components/ui/Textarea';

interface FirebaseLogicSectionProps {
  isAndroid: boolean;
  firebaseStatus: FirebaseEcosystemStatus;
  firebaseHybridReady: boolean;
  option2AppCheckReady: boolean;
  activeCloudModel: string;
  fbConfigInput: string;
  siteKeyInput: string;
  debugTokenInput: string;
  isConnectingFirebase: boolean;
  fbError: string | null;
  fbSuccess: string | null;
  onChangeFbConfig: (val: string) => void;
  onChangeSiteKey: (val: string) => void;
  onChangeDebugToken: (val: string) => void;
  onSaveFirebaseWeb: () => void;
}

export function FirebaseLogicSection({
  isAndroid,
  firebaseStatus,
  firebaseHybridReady,
  option2AppCheckReady,
  activeCloudModel,
  fbConfigInput,
  siteKeyInput,
  debugTokenInput,
  isConnectingFirebase,
  fbError,
  fbSuccess,
  onChangeFbConfig,
  onChangeSiteKey,
  onChangeDebugToken,
  onSaveFirebaseWeb,
}: FirebaseLogicSectionProps) {
  return (
    <section aria-labelledby="setup-firebase-heading" className="surface-card p-4 sm:p-5 space-y-4">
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
            <Cloud className="w-4 h-4" aria-hidden="true" />
          </div>
          <div className="space-y-0.5 min-w-0">
            <h2
              id="setup-firebase-heading"
              className="text-sm font-semibold text-[var(--text-primary)]"
            >
              Option 2 · Firebase AI Logic Hybrid &amp; App Check
            </h2>
            <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
              Uses Firebase AI Logic (<span className="font-mono">ONLY_ON_DEVICE</span> for Gemini
              Nano &amp; <span className="font-mono">ONLY_IN_CLOUD</span> for{' '}
              <span className="font-mono">{activeCloudModel}</span>) with limited-use App Check
              replay protection, Remote Config, and optional sanitized Firestore sync.
            </p>
          </div>
        </div>
        <Badge tone={option2AppCheckReady ? 'ok' : firebaseHybridReady ? 'warning' : 'neutral'}>
          {option2AppCheckReady
            ? 'App Check Ready'
            : firebaseHybridReady
              ? 'Configured (App Check needed)'
              : 'Not configured'}
        </Badge>
      </div>

      {isAndroid ? (
        <div className="space-y-3">
          {firebaseHybridReady && (
            <div className="rounded-[10px] border border-[var(--border-subtle)] bg-[var(--bg-well)] px-3.5 py-2.5">
              <KeyValueRow label="Runtime" value="Android Native" />
              <KeyValueRow
                label="App Check"
                value={option2AppCheckReady ? 'Play Integrity / Debug Active' : 'Unconfigured'}
              />
              <KeyValueRow label="Model" value={activeCloudModel} mono />
            </div>
          )}
          <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
            {firebaseHybridReady
              ? `Android google-services.json detected. Firebase AI Logic (${activeCloudModel}) and App Check are active.`
              : 'Place google-services.json in android/app/ (and optional APP_CHECK_DEBUG_TOKEN in android/local.properties) to enable Android Firebase AI Logic Hybrid.'}
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {firebaseStatus.configured && (
            <div className="rounded-[10px] border border-[var(--border-subtle)] bg-[var(--bg-well)] px-3.5 py-2.5">
              <KeyValueRow label="Project" value={firebaseStatus.projectId || 'Configured'} mono />
              <KeyValueRow
                label="App Check"
                value={
                  firebaseStatus.appCheckReady
                    ? firebaseStatus.appCheckDebugMode
                      ? 'Debug Token Active'
                      : 'reCAPTCHA Enterprise'
                    : 'Unconfigured'
                }
              />
              <KeyValueRow
                label="Remote Config"
                value={firebaseStatus.remoteConfig.cloudModelName}
                mono
              />
            </div>
          )}

          <div className="space-y-1.5">
            <label
              htmlFor="firebase-web-config-input"
              className="block text-xs font-medium text-[var(--text-primary)]"
            >
              Firebase Web Config JSON (or set <span className="font-mono">VITE_FIREBASE_*</span> in{' '}
              <span className="font-mono">.env.local</span>)
            </label>
            <Textarea
              id="firebase-web-config-input"
              mono
              rows={3}
              value={fbConfigInput}
              onChange={(e) => onChangeFbConfig(e.target.value)}
              placeholder='{"apiKey":"...","authDomain":"...","projectId":"...","appId":"..."}'
              spellCheck={false}
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-1 gap-2.5">
            <div className="space-y-1">
              <label
                htmlFor="appcheck-sitekey-input"
                className="block text-[11px] font-medium text-[var(--text-secondary)]"
              >
                reCAPTCHA Enterprise Site Key
              </label>
              <Input
                id="appcheck-sitekey-input"
                mono
                value={siteKeyInput}
                onChange={(e) => onChangeSiteKey(e.target.value)}
                placeholder="6Lc..."
                autoComplete="off"
                spellCheck={false}
              />
            </div>

            <div className="space-y-1">
              <label
                htmlFor="appcheck-debug-input"
                className="block text-[11px] font-medium text-[var(--text-secondary)]"
              >
                App Check Debug Token UUID (local dev)
              </label>
              <Input
                id="appcheck-debug-input"
                mono
                type="password"
                value={debugTokenInput}
                onChange={(e) => onChangeDebugToken(e.target.value)}
                placeholder="Auto-generated in dev console if blank"
                autoComplete="off"
                spellCheck={false}
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button size="sm" disabled={isConnectingFirebase} onClick={onSaveFirebaseWeb}>
              {isConnectingFirebase ? 'Connecting...' : 'Connect Firebase AI Logic'}
            </Button>
            <span className="text-[11px] text-[var(--text-muted)]">
              Provision via{' '}
              <span className="font-mono">npx -y firebase-tools@latest init ailogic</span>
            </span>
          </div>

          {fbError && (
            <p className="text-xs text-[var(--status-error)]" role="alert">
              {fbError}
            </p>
          )}
          {fbSuccess && (
            <p className="text-xs text-[var(--status-ok)]" role="status">
              {fbSuccess}
            </p>
          )}
        </div>
      )}
    </section>
  );
}
