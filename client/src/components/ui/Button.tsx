import React, { forwardRef } from 'react';
import { cn } from '../../lib/utils';

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'primary' | 'outline' | 'outline-sm' | 'ghost' | 'danger';
  size?: 'sm' | 'md' | 'lg';
  isLoading?: boolean;
}

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(
  (
    {
      className,
      variant = 'outline',
      size = 'md',
      isLoading = false,
      disabled,
      children,
      ...props
    },
    ref,
  ) => {
    const baseStyles =
      'inline-flex items-center justify-center font-sans font-normal rounded-pill transition-colors duration-150 focus:outline-none focus-visible:ring-1 focus-visible:ring-white/50 focus-visible:ring-offset-2 focus-visible:ring-offset-canvas disabled:opacity-40 disabled:pointer-events-none select-none';

    const variantStyles = {
      // Rare white-filled pill
      primary: 'bg-primary text-primary-foreground border border-primary hover:bg-ink-hover',
      // Canonical translucent-white outline pill
      outline:
        'bg-canvas text-ink border border-white/20 hover:border-white/40 hover:bg-white/[0.04]',
      'outline-sm':
        'bg-canvas text-ink border border-white/20 hover:border-white/40 hover:bg-white/[0.04] text-xs',
      ghost: 'bg-transparent text-body hover:text-ink hover:bg-white/[0.04]',
      danger:
        'bg-canvas text-accent-sunset border border-accent-sunset/40 hover:border-accent-sunset hover:bg-accent-sunset/[0.06]',
    };

    const sizeStyles = {
      sm: 'text-xs px-3 py-1 min-h-[30px]',
      md: 'text-sm px-4 py-1.5 min-h-[36px]',
      lg: 'text-base px-6 py-2 min-h-[44px]',
    };

    return (
      <button
        ref={ref}
        className={cn(baseStyles, variantStyles[variant], sizeStyles[size], className)}
        disabled={disabled || isLoading}
        {...props}
      >
        {isLoading ? (
          <span className="flex items-center gap-2">
            <svg
              className="animate-spin h-3.5 w-3.5 text-current"
              xmlns="http://www.w3.org/2000/svg"
              fill="none"
              viewBox="0 0 24 24"
            >
              <circle
                className="opacity-25"
                cx="12"
                cy="12"
                r="10"
                stroke="currentColor"
                strokeWidth="4"
              ></circle>
              <path
                className="opacity-75"
                fill="currentColor"
                d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"
              ></path>
            </svg>
            <span>{children}</span>
          </span>
        ) : (
          children
        )}
      </button>
    );
  },
);

Button.displayName = 'Button';
