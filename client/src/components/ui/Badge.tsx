import React from 'react';
import { cn } from '../../lib/utils';

export interface BadgeProps extends React.HTMLAttributes<HTMLSpanElement> {
  variant?: 'default' | 'outline' | 'success' | 'warning' | 'danger';
}

export const Badge: React.FC<BadgeProps> = ({
  className,
  variant = 'default',
  children,
  ...props
}) => {
  const baseStyles =
    'inline-flex items-center px-2.5 py-0.5 rounded-pill text-xs font-mono tracking-caption-mono-sm uppercase border select-none transition-colors';

  const variantStyles = {
    default: 'bg-canvas-soft text-ink border-hairline',
    outline: 'bg-transparent text-ink border-white/20',
    success: 'bg-canvas text-accent-twilight border-accent-twilight/40',
    warning: 'bg-canvas text-accent-sunset-soft border-accent-sunset-soft/40',
    danger: 'bg-canvas text-accent-sunset border-accent-sunset/40',
  };

  return (
    <span className={cn(baseStyles, variantStyles[variant], className)} {...props}>
      {children}
    </span>
  );
};
