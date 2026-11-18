import type { ComponentPropsWithRef, ReactNode } from 'react';

export interface ButtonProps extends ComponentPropsWithRef<'button'> {
  variant?: 'primary' | 'secondary' | 'ghost' | 'danger';
  size?: 'sm' | 'md' | 'lg';
  fullWidth?: boolean;
  children: ReactNode;
}

export function Button({
  variant = 'primary',
  size = 'md',
  fullWidth = false,
  className = '',
  children,
  type = 'button',
  ...props
}: ButtonProps) {
  const base =
    'inline-flex items-center justify-center gap-1.5 font-medium rounded-md transition-colors duration-150 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0e7c66] dark:focus-visible:ring-[#259d84] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--bg-canvas)] disabled:opacity-45 disabled:pointer-events-none cursor-pointer active:translate-y-[0.5px]';

  const variants: Record<NonNullable<ButtonProps['variant']>, string> = {
    primary:
      'bg-[#0e7c66] text-white hover:bg-[#0a6654] dark:bg-[#259d84] dark:text-[#0b0e0f] dark:hover:bg-[#2cb195]',
    secondary:
      'bg-[var(--bg-surface)] text-[var(--text-primary)] border border-[var(--border-subtle)] hover:bg-[var(--bg-elevated)]',
    ghost:
      'bg-transparent text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-elevated)]/70',
    danger:
      'bg-red-600 text-white hover:bg-red-700 dark:bg-red-600/90 dark:text-white dark:hover:bg-red-600',
  };

  const sizes: Record<NonNullable<ButtonProps['size']>, string> = {
    sm: 'min-h-[34px] max-md:min-h-[44px] px-2.5 max-md:px-3 py-1 text-xs',
    md: 'min-h-[38px] max-md:min-h-[46px] px-3.5 max-md:px-4 py-1.5 text-[13px] max-md:text-sm',
    lg: 'min-h-[42px] max-md:min-h-[48px] px-4 py-2 text-sm',
  };

  return (
    <button
      type={type}
      className={`${base} ${variants[variant]} ${sizes[size]} ${fullWidth ? 'w-full' : ''} ${className}`}
      {...props}
    >
      {children}
    </button>
  );
}
