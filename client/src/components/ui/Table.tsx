import React from 'react';
import { cn } from '../../lib/utils';

export type TableProps = React.TableHTMLAttributes<HTMLTableElement>;

export const Table: React.FC<TableProps> = ({ className, ...props }) => (
  <div className="w-full overflow-x-auto border border-hairline rounded-sm bg-canvas">
    <table className={cn('w-full caption-bottom text-sm', className)} {...props} />
  </div>
);

export const TableHeader: React.FC<React.HTMLAttributes<HTMLTableSectionElement>> = ({
  className,
  ...props
}) => <thead className={cn('bg-canvas-soft border-b border-hairline', className)} {...props} />;

export const TableBody: React.FC<React.HTMLAttributes<HTMLTableSectionElement>> = ({
  className,
  ...props
}) => <tbody className={cn('[&_tr:last-child]:border-0', className)} {...props} />;

export const TableRow: React.FC<React.HTMLAttributes<HTMLTableRowElement>> = ({
  className,
  ...props
}) => (
  <tr
    className={cn('border-b border-hairline hover:bg-white/[0.02] transition-colors', className)}
    {...props}
  />
);

export const TableHead: React.FC<React.ThHTMLAttributes<HTMLTableCellElement>> = ({
  className,
  ...props
}) => (
  <th
    className={cn(
      'h-10 px-4 text-left align-middle text-xs uppercase tracking-caption-mono font-mono text-mute select-none',
      className,
    )}
    {...props}
  />
);

export const TableCell: React.FC<React.TdHTMLAttributes<HTMLTableCellElement>> = ({
  className,
  ...props
}) => <td className={cn('p-4 align-middle text-sm text-body font-sans', className)} {...props} />;
