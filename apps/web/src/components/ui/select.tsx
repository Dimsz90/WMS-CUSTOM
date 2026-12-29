import * as React from 'react';
import { cn } from '@/lib/utils';

export type SelectProps = React.SelectHTMLAttributes<HTMLSelectElement>;

export const Select = React.forwardRef<HTMLSelectElement, SelectProps>(
  ({ className, id, children, ...props }, ref) => {
    const generatedId = React.useId();
    const resolvedId = id ?? (props.name ? undefined : generatedId);
    return (
      <select
        ref={ref}
        id={resolvedId}
        className={cn(
          'flex h-10 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-1.5 text-sm font-medium text-slate-950 shadow-[0_1px_2px_rgba(15,23,42,0.04)] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/20 focus-visible:border-blue-600 disabled:cursor-not-allowed disabled:bg-slate-100 disabled:text-slate-500 sm:h-9',
          className,
        )}
        {...props}
      >
        {children}
      </select>
    );
  },
);
Select.displayName = 'Select';
