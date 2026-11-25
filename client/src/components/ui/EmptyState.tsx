import React from 'react';
import { cn } from '../../lib/utils';

export interface EmptyStateProps {
  title: string;
  description?: string;
  action?: React.ReactNode;
  icon?: React.ReactNode;
  className?: string;
}

export const EmptyState: React.FC<EmptyStateProps> = ({
  title,
  description,
  action,
  icon,
  className,
}) => {
  return (
    <div
      className={cn(
        'flex flex-col items-center justify-center p-8 sm:p-12 text-center rounded-sm border border-hairline bg-canvas-card',
        className,
      )}
    >
      {icon && <div className="mb-3 text-mute">{icon}</div>}
      <h3 className="text-base font-sans text-ink">{title}</h3>
      {description && <p className="mt-1 text-xs text-mute font-sans max-w-sm">{description}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
};
