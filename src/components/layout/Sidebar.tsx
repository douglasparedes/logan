import { Home, LogOut, Plus, Clock, ShieldCheck, SlidersHorizontal } from 'lucide-react';
import type { AppRoute } from '../../app/routes';
import { Mark, Wordmark } from '../ui/Brand';

interface SidebarProps {
  currentRoute: AppRoute;
  activeSection?: 'dashboard' | 'new-analysis' | 'history' | 'settings';
  onNavigate: (route: AppRoute) => void;
  judgeSessionEmail?: string | null;
  onJudgeSignOut?: () => void;
}

const NAV_ITEMS: Array<{ route: AppRoute; label: string; icon: typeof Home }> = [
  { route: 'dashboard', label: 'Dashboard', icon: Home },
  { route: 'history', label: 'History', icon: Clock },
  { route: 'settings', label: 'Settings', icon: SlidersHorizontal },
];

export function Sidebar({
  currentRoute,
  activeSection,
  onNavigate,
  judgeSessionEmail,
  onJudgeSignOut,
}: SidebarProps) {
  const isAnalysisFlow =
    currentRoute === 'new-analysis' ||
    currentRoute === 'security-scan' ||
    currentRoute === 'redaction-review' ||
    currentRoute === 'diagnosis-config' ||
    currentRoute === 'analysis-progress' ||
    currentRoute === 'diagnosis-report';

  const newAnalysisActive = activeSection
    ? activeSection === 'new-analysis'
    : currentRoute === 'new-analysis' || isAnalysisFlow;

  return (
    <aside
      aria-label="Primary desktop navigation"
      className="hidden lg:flex lg:flex-col lg:w-[224px] lg:shrink-0 border-r border-[var(--border-subtle)] bg-[var(--bg-surface)] min-h-dvh sticky top-0 h-dvh"
    >
      <div className="px-5 h-16 flex items-center gap-2.5">
        <Mark />
        <Wordmark />
      </div>

      <div className="px-3 pb-3">
        <button
          type="button"
          onClick={() => onNavigate('new-analysis')}
          aria-current={newAnalysisActive ? 'page' : undefined}
          className="logan-btn-primary logan-focus-ring w-full min-h-[42px] px-3.5 inline-flex items-center justify-center gap-2 rounded-[9px] text-[13px] font-semibold whitespace-nowrap cursor-pointer active:translate-y-[0.5px] select-none"
        >
          <Plus className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span>New analysis</span>
        </button>
      </div>

      <nav className="flex-1 px-3 py-1 space-y-1">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const active = activeSection
            ? activeSection === item.route
            : currentRoute === item.route;
          return (
            <button
              key={item.route}
              type="button"
              onClick={() => onNavigate(item.route)}
              aria-current={active ? 'page' : undefined}
              className={`w-full min-h-[40px] flex items-center gap-2.5 px-3 rounded-[8px] text-[13px] font-medium transition-colors duration-150 whitespace-nowrap shrink-0 logan-focus-ring cursor-pointer active:bg-[var(--bg-elevated)] select-none ${
                active
                  ? 'bg-[var(--bg-elevated)] text-[var(--text-primary)] shadow-[inset_0_1px_0_var(--surface-highlight)]'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-elevated)]/60'
              }`}
            >
              <Icon
                className={`w-4 h-4 shrink-0 ${
                  active ? 'text-[var(--accent-primary)]' : 'text-[var(--text-muted)]'
                }`}
                aria-hidden="true"
              />
              <span>{item.label}</span>
            </button>
          );
        })}
      </nav>

      {judgeSessionEmail && (
        <div className="px-3 pb-3">
          <div className="rounded-[9px] border border-[var(--border-subtle)] bg-[var(--bg-well)] p-2.5 space-y-2">
            <div className="flex items-center gap-1.5 min-w-0">
              <ShieldCheck
                className="w-3.5 h-3.5 text-[var(--accent-primary)] shrink-0"
                aria-hidden="true"
              />
              <span
                title={judgeSessionEmail}
                className="font-mono text-[11px] text-[var(--text-secondary)] truncate"
              >
                {judgeSessionEmail}
              </span>
            </div>
            {onJudgeSignOut && (
              <button
                type="button"
                onClick={onJudgeSignOut}
                className="w-full min-h-[34px] px-2.5 rounded-[7px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] hover:bg-[var(--bg-elevated)] text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] inline-flex items-center justify-center gap-1.5 cursor-pointer logan-focus-ring transition-colors"
              >
                <LogOut className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>Sign out</span>
              </button>
            )}
          </div>
        </div>
      )}

      <div className="px-5 py-4 border-t border-[var(--border-subtle)] font-mono text-[11px] text-[var(--text-muted)]">
        Debug smarter. Leak less.
      </div>
    </aside>
  );
}
