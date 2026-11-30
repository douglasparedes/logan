import type { ComponentPropsWithRef, ReactNode } from 'react';
import { Loader2 } from 'lucide-react';

export interface ButtonProps extends ComponentPropsWithRef<'button'> {
  variant?: 'primary' | 'secondary' | 'ghost' | 'danger';
  size?: 'sm' | 'md' | 'lg';
  fullWidth?: boolean;
  loading?: boolean;
  children: ReactNode;
}

export function Button({
  variant = 'primary',
  size = 'md',
  fullWidth = false,
  loading = false,
  disabled,
  className = '',
  children,
  type = 'button',
  ...props
}: ButtonProps) {
  const base =
    'inline-flex items-center justify-center gap-2 font-semibold rounded-[9px] transition-colors duration-150 whitespace-nowrap shrink-0 logan-focus-ring disabled:opacity-45 disabled:pointer-events-none cursor-pointer active:translate-y-[0.5px] select-none';

  const variants: Record<NonNullable<ButtonProps['variant']>, string> = {
    primary: 'logan-btn-primary',
    secondary: 'logan-btn-secondary',
    ghost:
      'bg-transparent border border-transparent text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-elevated)]/80 active:bg-[var(--bg-elevated)]',
    danger: 'logan-btn-danger',
  };

  const sizes: Record<NonNullable<ButtonProps['size']>, string> = {
    sm: 'min-h-[36px] max-md:min-h-[44px] px-3 py-1.5 text-[13px]',
    md: 'min-h-[42px] max-md:min-h-[48px] px-4 py-2 text-sm',
    lg: 'min-h-[46px] max-md:min-h-[52px] px-4 py-2.5 text-sm sm:text-[15px]',
  };

  return (
    <button
      type={type}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      className={`${base} ${variants[variant]} ${sizes[size]} ${fullWidth ? 'w-full' : ''} ${className}`}
      {...props}
    >
      {loading && (
        <Loader2
          className="w-4 h-4 animate-spin motion-reduce:animate-none shrink-0"
          aria-hidden="true"
        />
      )}
      {children}
    </button>
  );
}
