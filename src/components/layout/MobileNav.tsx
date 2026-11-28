import { Home, Plus, Clock, Settings } from 'lucide-react';
import type { AppRoute } from '../../app/routes';

interface MobileNavProps {
  currentRoute: AppRoute;
  activeSection?: 'dashboard' | 'new-analysis' | 'history' | 'settings';
  onNavigate: (route: AppRoute) => void;
}

const MOBILE_TABS: Array<{ route: 'dashboard' | 'history' | 'settings'; label: string; icon: typeof Home }> = [
  { route: 'dashboard', label: 'Home', icon: Home },
  { route: 'history', label: 'History', icon: Clock },
  { route: 'settings', label: 'Settings', icon: Settings },
];

export function MobileNav({ currentRoute, activeSection, onNavigate }: MobileNavProps) {
  return (
    <nav
      aria-label="Mobile bottom navigation"
      className="md:hidden fixed bottom-0 left-0 right-0 z-40 bg-[var(--bg-surface)] border-t border-[var(--border-subtle)] pb-safe px-safe"
    >
      <div className="h-16 px-3 flex items-center justify-between gap-2">
        <div className="flex-1 grid grid-cols-3">
          {MOBILE_TABS.map((item) => {
            const Icon = item.icon;
            const active = activeSection ? activeSection === item.route : currentRoute === item.route;
            return (
              <button
                key={item.route}
                type="button"
                onClick={() => onNavigate(item.route)}
                aria-current={active ? 'page' : undefined}
                className={`min-h-[48px] flex flex-col items-center justify-center gap-1 text-xs font-medium transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#0e7c66] dark:focus-visible:ring-[#259d84] cursor-pointer ${
                  active
                    ? 'text-[#0e7c66] dark:text-[#259d84]'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                <Icon className="w-[18px] h-[18px]" aria-hidden="true" />
                <span className="whitespace-nowrap text-[11px] leading-none">{item.label}</span>
              </button>
            );
          })}
        </div>

        {/* Highly visible primary New analysis action */}
        <button
          type="button"
          onClick={() => onNavigate('new-analysis')}
          className="min-h-[44px] px-3.5 inline-flex items-center justify-center gap-1.5 rounded-md bg-[#0e7c66] text-white dark:bg-[#259d84] dark:text-[#0b0e0f] text-xs font-semibold whitespace-nowrap shrink-0 hover:bg-[#0a6654] dark:hover:bg-[#2cb195] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0e7c66] dark:focus-visible:ring-[#259d84] cursor-pointer active:translate-y-[0.5px]"
        >
          <Plus className="w-4 h-4" aria-hidden="true" />
          <span>New analysis</span>
        </button>
      </div>
    </nav>
  );
}
