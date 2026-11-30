import type { ReactNode } from 'react';
import { ChevronLeft, LogOut } from 'lucide-react';
import type { AppRoute } from '../../app/routes';
import { Mark, Wordmark } from '../ui/Brand';
import { Sidebar } from './Sidebar';
import { MobileNav } from './MobileNav';

interface AppShellProps {
  currentRoute: AppRoute;
  activeSection?: 'dashboard' | 'new-analysis' | 'history' | 'settings';
  onNavigate: (route: AppRoute) => void;
  mobileTitle?: string;
  onMobileBack?: () => void;
  hideMobileNav?: boolean;
  pipelineStep?: 1 | 2 | 3 | null;
  wide?: boolean;
  judgeSessionEmail?: string | null;
  onJudgeSignOut?: () => void;
  children: ReactNode;
}

const PIPELINE_STEPS: Array<{ step: 1 | 2 | 3; label: string }> = [
  { step: 1, label: 'Input' },
  { step: 2, label: 'Redact' },
  { step: 3, label: 'Diagnose' },
];

export function AppShell({
  currentRoute,
  activeSection,
  onNavigate,
  mobileTitle,
  onMobileBack,
  hideMobileNav = false,
  pipelineStep = null,
  wide = false,
  judgeSessionEmail,
  onJudgeSignOut,
  children,
}: AppShellProps) {
  return (
    <div className="min-h-dvh bg-[var(--bg-canvas)] text-[var(--text-primary)] flex flex-col lg:flex-row">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-[70] focus:px-3 focus:py-2 focus:rounded-[8px] focus:bg-[var(--bg-surface)] focus:border focus:border-[var(--accent-primary)] focus:text-xs focus:font-medium focus:text-[var(--text-primary)]"
      >
        Skip to main content
      </a>

      <Sidebar
        currentRoute={currentRoute}
        activeSection={activeSection}
        onNavigate={onNavigate}
        judgeSessionEmail={judgeSessionEmail}
        onJudgeSignOut={onJudgeSignOut}
      />

      <div className="flex-1 flex flex-col min-w-0">
        {/* Safe-area-aware mobile & tablet top bar (<1024px) */}
        <header className="lg:hidden sticky top-0 z-30 bg-[var(--bg-canvas)] border-b border-[var(--border-subtle)] pt-safe px-safe">
          <div className="min-h-[56px] px-3 sm:px-5 flex items-center justify-between gap-2">
            {onMobileBack ? (
              <div className="flex items-center gap-1 min-w-0">
                <button
                  type="button"
                  onClick={onMobileBack}
                  aria-label="Go back"
                  className="min-h-[44px] min-w-[44px] -ml-1.5 inline-flex items-center justify-center rounded-[8px] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-elevated)] active:bg-[var(--bg-elevated)] logan-focus-ring cursor-pointer shrink-0 transition-colors"
                >
                  <ChevronLeft className="w-5 h-5" aria-hidden="true" />
                </button>
                <span className="font-display text-[17px] font-semibold tracking-[-0.02em] text-[var(--text-primary)] truncate">
                  {mobileTitle || 'logan'}
                </span>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => onNavigate('dashboard')}
                className="min-h-[44px] px-1.5 -ml-1.5 flex items-center gap-2.5 rounded-[8px] whitespace-nowrap shrink-0 logan-focus-ring active:bg-[var(--bg-elevated)] cursor-pointer transition-colors"
              >
                <Mark />
                <Wordmark />
              </button>
            )}

            {pipelineStep ? (
              <div
                aria-label={`Step ${pipelineStep} of 3`}
                className="flex items-center gap-2 shrink-0"
              >
                <div className="flex items-center gap-1" aria-hidden="true">
                  {PIPELINE_STEPS.map((s) => {
                    const isDone = s.step < pipelineStep;
                    const isCurrent = s.step === pipelineStep;
                    return (
                      <span
                        key={s.step}
                        className={`h-1.5 rounded-full transition-all duration-200 ${
                          isCurrent
                            ? 'w-5 bg-[var(--accent-primary)]'
                            : isDone
                              ? 'w-2.5 bg-[color-mix(in_srgb,var(--accent-primary)_55%,transparent)]'
                              : 'w-2 bg-[var(--border-strong)]'
                        }`}
                      />
                    );
                  })}
                </div>
                <span className="px-2 py-0.5 rounded-[5px] bg-[var(--bg-elevated)] border border-[var(--border-subtle)] font-mono text-[11px] font-medium text-[var(--text-secondary)] tabular-nums">
                  {pipelineStep}/3
                </span>
              </div>
            ) : (
              <div className="flex items-center gap-2 shrink-0 min-w-0">
                {mobileTitle && !onMobileBack && (
                  <span className="font-mono text-[11px] uppercase tracking-[0.07em] text-[var(--text-muted)] truncate">
                    {mobileTitle}
                  </span>
                )}
                {judgeSessionEmail && onJudgeSignOut && (
                  <button
                    type="button"
                    onClick={onJudgeSignOut}
                    aria-label={`Sign out (${judgeSessionEmail})`}
                    title={`Signed in as ${judgeSessionEmail} — Sign out`}
                    className="min-h-[44px] px-2.5 inline-flex items-center gap-1.5 rounded-[8px] text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-elevated)] active:bg-[var(--bg-elevated)] logan-focus-ring cursor-pointer transition-colors shrink-0"
                  >
                    <LogOut className="w-4 h-4 shrink-0" aria-hidden="true" />
                    <span className="hidden sm:inline">Sign out</span>
                  </button>
                )}
              </div>
            )}
          </div>
        </header>

        <div className="flex-1 flex flex-col px-safe min-w-0">
          <main
            id="main-content"
            tabIndex={-1}
            className={`flex-1 w-full mx-auto px-4 sm:px-6 lg:px-8 pt-5 lg:py-8 focus:outline-none ${
              wide ? 'max-w-[1240px]' : 'max-w-4xl'
            } ${
              hideMobileNav
                ? 'pb-[calc(7rem+max(env(safe-area-inset-bottom,0px),var(--safe-area-inset-bottom,0px)))] lg:pb-10'
                : 'pb-[calc(6rem+max(env(safe-area-inset-bottom,0px),var(--safe-area-inset-bottom,0px)))] lg:pb-10'
            }`}
          >
            {children}
          </main>
        </div>
      </div>

      {!hideMobileNav && (
        <MobileNav
          currentRoute={currentRoute}
          activeSection={activeSection}
          onNavigate={onNavigate}
        />
      )}
    </div>
  );
}
