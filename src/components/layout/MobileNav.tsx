import { Home, Plus, Clock, Settings } from 'lucide-react';
import type { AppRoute } from '../../app/routes';

interface MobileNavProps {
  currentRoute: AppRoute;
  activeSection?: 'dashboard' | 'new-analysis' | 'history' | 'settings';
  onNavigate: (route: AppRoute) => void;
}

const MOBILE_ITEMS: Array<{ route: AppRoute; label: string; icon: typeof Home }> = [
  { route: 'dashboard', label: 'Home', icon: Home },
  { route: 'new-analysis', label: 'Analyze', icon: Plus },
  { route: 'history', label: 'History', icon: Clock },
  { route: 'settings', label: 'Settings', icon: Settings },
];

export function MobileNav({ currentRoute, activeSection, onNavigate }: MobileNavProps) {
  const isAnalysisFlow =
    currentRoute === 'new-analysis' ||
    currentRoute === 'security-scan' ||
    currentRoute === 'redaction-review' ||
    currentRoute === 'diagnosis-config' ||
    currentRoute === 'analysis-progress' ||
    currentRoute === 'diagnosis-report';

  return (
    <nav
      aria-label="Mobile bottom navigation"
      className="md:hidden fixed bottom-0 left-0 right-0 z-40 bg-[var(--bg-canvas)]/95 backdrop-blur-sm border-t border-[var(--border-subtle)] pb-safe px-safe"
    >
      <div className="grid grid-cols-4 h-15">
        {MOBILE_ITEMS.map((item) => {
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
              className={`min-h-[48px] flex flex-col items-center justify-center gap-0.5 text-[11px] font-medium transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#0e7c66] dark:focus-visible:ring-[#259d84] cursor-pointer ${
                active
                  ? 'text-[#0e7c66] dark:text-[#259d84]'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              <span
                className={`px-3.5 py-0.5 rounded-md transition-colors ${
                  active ? 'bg-[#0e7c66]/12 dark:bg-[#259d84]/14' : ''
                }`}
              >
                <Icon className="w-[18px] h-[18px]" aria-hidden="true" />
              </span>
              <span className="whitespace-nowrap">{item.label}</span>
            </button>
          );
        })}
      </div>
    </nav>
  );
}
