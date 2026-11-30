import { Home, Plus, Clock, SlidersHorizontal } from 'lucide-react';
import type { AppRoute } from '../../app/routes';

interface MobileNavProps {
  currentRoute: AppRoute;
  activeSection?: 'dashboard' | 'new-analysis' | 'history' | 'settings';
  onNavigate: (route: AppRoute) => void;
}

const MOBILE_TABS: Array<{
  route: 'dashboard' | 'history' | 'settings';
  label: string;
  icon: typeof Home;
}> = [
  { route: 'dashboard', label: 'Home', icon: Home },
  { route: 'history', label: 'History', icon: Clock },
  { route: 'settings', label: 'Settings', icon: SlidersHorizontal },
];

export function MobileNav({ currentRoute, activeSection, onNavigate }: MobileNavProps) {
  return (
    <nav
      aria-label="Mobile bottom navigation"
      className="lg:hidden fixed bottom-0 left-0 right-0 z-40 bg-[var(--bg-surface)] border-t border-[var(--border-subtle)] px-safe pb-[max(0.5rem,env(safe-area-inset-bottom,0px),var(--safe-area-inset-bottom,0px))]"
    >
      <div className="min-h-[60px] pt-1.5 px-3 sm:px-5 flex items-center justify-between gap-2 max-w-2xl mx-auto">
        <div className="flex-1 grid grid-cols-3">
          {MOBILE_TABS.map((item) => {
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
                className={`min-h-[48px] flex flex-col items-center justify-center gap-1 rounded-[8px] text-[11px] font-medium transition-colors duration-150 logan-focus-ring cursor-pointer active:bg-[var(--bg-elevated)] select-none ${
                  active
                    ? 'text-[var(--accent-primary)]'
                    : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                }`}
              >
                <Icon
                  className={`w-[18px] h-[18px] ${
                    active ? 'drop-shadow-[0_0_6px_var(--ring-accent)]' : ''
                  }`}
                  aria-hidden="true"
                />
                <span className="whitespace-nowrap leading-none">{item.label}</span>
              </button>
            );
          })}
        </div>

        <button
          type="button"
          onClick={() => onNavigate('new-analysis')}
          className="logan-btn-primary logan-focus-ring min-h-[44px] px-3.5 inline-flex items-center justify-center gap-1.5 rounded-[9px] text-[13px] font-semibold whitespace-nowrap shrink-0 cursor-pointer active:translate-y-[0.5px] select-none"
        >
          <Plus className="w-4 h-4" aria-hidden="true" />
          <span>New analysis</span>
        </button>
      </div>
    </nav>
  );
}
