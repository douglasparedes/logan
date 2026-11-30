import type { ReactNode } from 'react';

export interface EvidenceCardProps {
  id?: string;
  highlighted?: boolean;
  headerLeft: ReactNode;
  headerRight?: ReactNode;
  collapsed?: boolean;
  children?: ReactNode;
  className?: string;
}

export function EvidenceCard({
  id,
  highlighted = false,
  headerLeft,
  headerRight,
  collapsed = false,
  children,
  className = '',
}: EvidenceCardProps) {
  return (
    <div
      id={id}
      className={`rounded-[12px] border bg-[var(--bg-surface)] shadow-[inset_0_1px_0_var(--surface-highlight)] overflow-hidden transition-colors duration-200 ${
        highlighted
          ? 'border-[var(--accent-primary)] ring-2 ring-[var(--ring-accent)]'
          : 'border-[var(--border-subtle)]'
      } ${className}`}
    >
      <div className="px-3.5 py-2.5 bg-[var(--bg-elevated)]/45 border-b border-[var(--border-subtle)] flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2 min-w-0 text-xs">{headerLeft}</div>
        {headerRight && (
          <div className="flex items-center gap-1 shrink-0">{headerRight}</div>
        )}
      </div>
      {!collapsed && children && <div className="p-2.5 space-y-2">{children}</div>}
    </div>
  );
}
