import { Home, Plus, Clock, Settings, ShieldCheck } from 'lucide-react';
import type { AppRoute } from '../../app/routes';

interface SidebarProps {
  currentRoute: AppRoute;
  activeSection?: 'dashboard' | 'new-analysis' | 'history' | 'settings';
  onNavigate: (route: AppRoute) => void;
}

const NAV_ITEMS: Array<{ route: AppRoute; label: string; icon: typeof Home }> = [
  { route: 'dashboard', label: 'Dashboard', icon: Home },
  { route: 'new-analysis', label: 'New analysis', icon: Plus },
  { route: 'history', label: 'History', icon: Clock },
  { route: 'settings', label: 'Settings', icon: Settings },
];

export function Sidebar({ currentRoute, activeSection, onNavigate }: SidebarProps) {
  const isAnalysisFlow =
    currentRoute === 'new-analysis' ||
    currentRoute === 'security-scan' ||
    currentRoute === 'redaction-review' ||
    currentRoute === 'diagnosis-config' ||
    currentRoute === 'analysis-progress' ||
    currentRoute === 'diagnosis-report';

  return (
    <aside
      aria-label="Primary desktop navigation"
      className="hidden md:flex md:flex-col md:w-56 md:shrink-0 border-r border-[var(--border-subtle)] bg-[var(--bg-canvas)] min-h-screen sticky top-0 h-screen"
    >
      <div className="px-5 h-14 flex items-center gap-2">
        <ShieldCheck className="w-4 h-4 text-[#0e7c66] dark:text-[#259d84] shrink-0" aria-hidden="true" />
        <span className="font-display text-sm font-semibold tracking-tight text-[var(--text-primary)] whitespace-nowrap">
          logan
        </span>
      </div>

      <nav className="flex-1 px-3 py-2 space-y-0.5">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const active = activeSection
            ? activeSection === item.route
            : currentRoute === item.route || (item.route === 'new-analysis' && isAnalysisFlow);
          return (
            <button
              key={item.route}
              type="button"
              onClick={() => onNavigate(item.route)}
              aria-current={active ? 'page' : undefined}
              className={`w-full h-9 flex items-center gap-2.5 px-2.5 rounded-md text-[13px] font-medium transition-colors duration-150 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0e7c66] dark:focus-visible:ring-[#259d84] cursor-pointer ${
                active
                  ? 'bg-[var(--bg-elevated)] text-[var(--text-primary)]'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-elevated)]/50'
              }`}
            >
              <Icon
                className={`w-3.5 h-3.5 shrink-0 ${
                  active ? 'text-[#0e7c66] dark:text-[#259d84]' : 'text-[var(--text-muted)]'
                }`}
                aria-hidden="true"
              />
              <span>{item.label}</span>
            </button>
          );
        })}
      </nav>

      <div className="px-5 py-4 text-[11px] text-[var(--text-muted)]">
        Debug smarter. Leak less.
      </div>
    </aside>
  );
}
