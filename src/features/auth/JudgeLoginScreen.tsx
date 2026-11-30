import { useState, type FormEvent } from 'react';
import { Eye, EyeOff, KeyRound, Lock, Mail, ShieldCheck } from 'lucide-react';
import { Alert } from '../../components/feedback/Alert';
import { Badge } from '../../components/ui/Badge';
import { Mark, Wordmark } from '../../components/ui/Brand';
import { Button } from '../../components/ui/Button';
import { Input } from '../../components/ui/Input';

interface JudgeLoginScreenProps {
  projectId?: string | null;
  firebaseConfigured: boolean;
  allowedJudgeEmail?: string;
  onSignIn: (email: string, password: string) => Promise<void>;
}

export function JudgeLoginScreen({
  projectId,
  firebaseConfigured,
  allowedJudgeEmail,
  onSignIn,
}: JudgeLoginScreenProps) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setErrorMessage(null);

    const trimmedEmail = email.trim();
    if (!trimmedEmail || !password) {
      setErrorMessage('Enter both the temporary judge email and password.');
      return;
    }

    setIsSubmitting(true);
    try {
      await onSignIn(trimmedEmail, password);
    } catch (err) {
      setErrorMessage(
        err instanceof Error && err.message
          ? err.message
          : 'Unable to sign in. Verify the evaluator credentials and try again.'
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="relative min-h-dvh bg-[var(--bg-canvas)] text-[var(--text-primary)] flex flex-col justify-center px-4 py-10 sm:px-6 overflow-x-hidden">
      <div
        aria-hidden="true"
        className="logan-dots pointer-events-none absolute inset-x-0 top-0 h-[300px]"
      />
      <main
        className="relative z-10 w-full max-w-[440px] mx-auto space-y-5"
        aria-labelledby="judge-login-heading"
      >
        <div className="flex items-center justify-between gap-3 px-1">
          <div className="flex items-center gap-2.5">
            <Mark />
            <Wordmark />
          </div>
          <Badge tone="accent">Judge Access Only</Badge>
        </div>

        <div className="surface-card p-5 sm:p-6 space-y-5">
          <div className="space-y-1.5">
            <div className="flex items-center gap-2">
              <span
                className="w-8 h-8 rounded-[8px] border flex items-center justify-center shrink-0"
                style={{
                  backgroundColor: 'color-mix(in srgb, var(--accent-primary) 12%, transparent)',
                  borderColor: 'color-mix(in srgb, var(--accent-primary) 28%, transparent)',
                  color: 'var(--accent-primary)',
                }}
              >
                <Lock className="w-4 h-4" aria-hidden="true" />
              </span>
              <h1
                id="judge-login-heading"
                className="font-display text-lg sm:text-xl font-semibold tracking-[-0.02em] text-[var(--text-primary)]"
              >
                Hackathon Evaluator Sign-In
              </h1>
            </div>
            <p className="text-xs sm:text-[13px] text-[var(--text-secondary)] leading-relaxed">
              Sign in with the temporary judge test credentials provided in the hackathon submission
              notes to access the live <span className="font-mono">logan</span> web workspace.
            </p>
          </div>

          {!firebaseConfigured && (
            <Alert tone="warning" title="Firebase Web credentials missing">
              Configure <span className="font-mono">VITE_FIREBASE_*</span> for{' '}
              <span className="font-mono">logan-423da</span> before signing in.
            </Alert>
          )}

          {errorMessage && (
            <Alert tone="error" title="Authentication failed">
              {errorMessage}
            </Alert>
          )}

          <form onSubmit={handleSubmit} className="space-y-4" noValidate>
            <div className="space-y-1.5">
              <label
                htmlFor="judge-email-input"
                className="block text-xs font-medium text-[var(--text-primary)]"
              >
                Evaluator email
              </label>
              <Input
                id="judge-email-input"
                type="email"
                inputMode="email"
                autoComplete="username"
                spellCheck={false}
                required
                disabled={isSubmitting || !firebaseConfigured}
                value={email}
                onChange={(e) => {
                  setEmail(e.target.value);
                  if (errorMessage) setErrorMessage(null);
                }}
                placeholder={allowedJudgeEmail || 'judges@logan-eval.app'}
                leadingIcon={<Mail className="w-4 h-4" />}
              />
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="judge-password-input"
                className="block text-xs font-medium text-[var(--text-primary)]"
              >
                Temporary password
              </label>
              <Input
                id="judge-password-input"
                type={showPassword ? 'text' : 'password'}
                autoComplete="current-password"
                required
                disabled={isSubmitting || !firebaseConfigured}
                value={password}
                onChange={(e) => {
                  setPassword(e.target.value);
                  if (errorMessage) setErrorMessage(null);
                }}
                placeholder="Enter evaluator password"
                leadingIcon={<KeyRound className="w-4 h-4" />}
                trailingAction={
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    className="min-h-[36px] min-w-[36px] inline-flex items-center justify-center rounded-[6px] text-[var(--text-muted)] hover:text-[var(--text-primary)] active:bg-[var(--bg-elevated)] logan-focus-ring cursor-pointer transition-colors"
                  >
                    {showPassword ? (
                      <EyeOff className="w-4 h-4" aria-hidden="true" />
                    ) : (
                      <Eye className="w-4 h-4" aria-hidden="true" />
                    )}
                  </button>
                }
              />
            </div>

            <Button
              type="submit"
              size="lg"
              fullWidth
              loading={isSubmitting}
              disabled={!firebaseConfigured || isSubmitting}
            >
              <span>{isSubmitting ? 'Verifying judge session...' : 'Sign in to workspace'}</span>
            </Button>
          </form>

          <div className="pt-3 border-t border-[var(--border-subtle)] space-y-1.5 text-[11.5px] text-[var(--text-muted)] leading-relaxed">
            <div className="flex items-start gap-2">
              <ShieldCheck
                className="w-4 h-4 text-[var(--accent-primary)] shrink-0 mt-0.5"
                aria-hidden="true"
              />
              <span>
                Public sign-ups and anonymous access are disabled. Secret detection and redaction
                run locally in your browser before any sanitized cloud analysis (
                <span className="font-mono">gemini-4-hydrogen</span> default).
              </span>
            </div>
            {projectId && (
              <div className="font-mono text-[11px] text-[var(--text-muted)] pl-6">
                Project: {projectId}
              </div>
            )}
          </div>
        </div>
      </main>
    </div>
  );
}
