import type { ReactNode } from 'react';

export interface SectionHeaderProps {
  id?: string;
  title: string;
  subtitle?: string;
  right?: ReactNode;
  as?: 'h2' | 'h3' | 'span';
  className?: string;
}

export function SectionHeader({
  id,
  title,
  subtitle,
  right,
  as = 'h2',
  className = '',
}: SectionHeaderProps) {
  const Tag = as;
  return (
    <div className={`space-y-1 ${className}`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Tag id={id} className="logan-section-label min-w-0">
          {title}
        </Tag>
        {right && <div className="flex flex-wrap items-center gap-2 shrink-0">{right}</div>}
      </div>
      {subtitle && (
        <p className="text-xs text-[var(--text-muted)] leading-relaxed">{subtitle}</p>
      )}
    </div>
  );
}
