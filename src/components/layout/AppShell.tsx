import type { ReactNode } from 'react';
import { ArrowLeft, ShieldCheck } from 'lucide-react';
import type { AppRoute } from '../../app/routes';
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
  children,
}: AppShellProps) {
  return (
    <div className="min-h-dvh bg-[var(--bg-canvas)] text-[var(--text-primary)] flex flex-col md:flex-row">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-[70] focus:px-3 focus:py-2 focus:rounded-md focus:bg-[var(--bg-surface)] focus:border focus:border-[#0e7c66] dark:focus:border-[#259d84] focus:text-xs focus:font-medium focus:text-[var(--text-primary)]"
      >
        Skip to main content
      </a>

      <Sidebar currentRoute={currentRoute} activeSection={activeSection} onNavigate={onNavigate} />

      <div className="flex-1 flex flex-col min-w-0">
        {/* Safe-area-aware mobile top bar */}
        <header className="md:hidden sticky top-0 z-30 bg-[var(--bg-canvas)] border-b border-[var(--border-subtle)] pt-safe px-safe">
          <div className="h-13 px-2 flex items-center justify-between gap-2">
            {onMobileBack ? (
              <div className="flex items-center gap-1 min-w-0">
                <button
                  type="button"
                  onClick={onMobileBack}
                  aria-label="Go back"
                  className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-md text-[var(--text-secondary)] hover:text-[var(--text-primary)] active:bg-[var(--bg-elevated)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0e7c66] dark:focus-visible:ring-[#259d84] cursor-pointer shrink-0 transition-colors"
                >
                  <ArrowLeft className="w-5 h-5" aria-hidden="true" />
                </button>
                <span className="font-display text-[15px] font-semibold text-[var(--text-primary)] truncate">
                  {mobileTitle || 'logan'}
                </span>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => onNavigate('dashboard')}
                className="min-h-[44px] px-2.5 flex items-center gap-2 rounded-md font-display text-[15px] font-semibold text-[var(--text-primary)] whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0e7c66] dark:focus-visible:ring-[#259d84] cursor-pointer"
              >
                <ShieldCheck className="w-4 h-4 text-[#0e7c66] dark:text-[#259d84]" aria-hidden="true" />
                <span>logan</span>
              </button>
            )}

            {pipelineStep ? (
              <div
                aria-label={`Step ${pipelineStep} of 3`}
                className="pr-2.5 flex items-center gap-1.5 shrink-0"
              >
                {PIPELINE_STEPS.map((s) => {
                  const isDone = s.step < pipelineStep;
                  const isCurrent = s.step === pipelineStep;
                  return (
                    <div key={s.step} className="flex items-center gap-1">
                      <span
                        className={`h-1.5 rounded-full transition-all duration-200 ${
                          isCurrent
                            ? 'w-5 bg-[#0e7c66] dark:bg-[#259d84]'
                            : isDone
                              ? 'w-2.5 bg-[#0e7c66]/55 dark:bg-[#259d84]/55'
                              : 'w-2 bg-[var(--border-strong)]'
                        }`}
                      />
                    </div>
                  );
                })}
                <span className="ml-1 text-[11px] font-medium text-[var(--text-muted)] tabular-nums">
                  {pipelineStep}/3
                </span>
              </div>
            ) : (
              mobileTitle &&
              !onMobileBack && (
                <span className="pr-2.5 text-xs font-medium text-[var(--text-muted)] truncate">
                  {mobileTitle}
                </span>
              )
            )}
          </div>
        </header>

        <main
          id="main-content"
          tabIndex={-1}
          className={`flex-1 w-full mx-auto px-4 sm:px-8 lg:px-10 pt-5 md:py-10 px-safe focus:outline-none ${
            wide ? 'max-w-5xl' : 'max-w-3xl'
          } ${
            hideMobileNav
              ? 'pb-[calc(6.75rem+max(env(safe-area-inset-bottom,0px),var(--safe-area-inset-bottom,0px)))]'
              : 'pb-[calc(6rem+max(env(safe-area-inset-bottom,0px),var(--safe-area-inset-bottom,0px)))]'
          }`}
        >
          {children}
        </main>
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
