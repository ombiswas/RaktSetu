import React from 'react';
import { Label } from './Label';
import { cn } from '../../lib/utils';

export interface FormFieldProps {
  id?: string;
  label?: string;
  error?: string;
  hint?: string;
  required?: boolean;
  className?: string;
  children: React.ReactNode;
}

export const FormField: React.FC<FormFieldProps> = ({
  id,
  label,
  error,
  hint,
  required,
  className,
  children,
}) => {
  return (
    <div className={cn('flex flex-col gap-1.5', className)}>
      {label && (
        <Label htmlFor={id} required={required}>
          {label}
        </Label>
      )}
      {children}
      {hint && !error && <p className="text-xs text-mute font-sans">{hint}</p>}
      {error && (
        <p className="text-xs text-accent-sunset font-sans flex items-center gap-1" role="alert">
          <span>{error}</span>
        </p>
      )}
    </div>
  );
};
