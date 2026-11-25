import { forwardRef, type LabelHTMLAttributes } from 'react';
import { cn } from '../../lib/utils';

export interface LabelProps extends LabelHTMLAttributes<HTMLLabelElement> {
  required?: boolean;
}

export const Label = forwardRef<HTMLLabelElement, LabelProps>(
  ({ className, required, children, ...props }, ref) => {
    return (
      <label
        ref={ref}
        className={cn(
          'text-xs uppercase tracking-caption-mono font-mono text-mute select-none',
          className,
        )}
        {...props}
      >
        {children}
        {required && <span className="ml-1 text-accent-sunset">*</span>}
      </label>
    );
  },
);

Label.displayName = 'Label';
