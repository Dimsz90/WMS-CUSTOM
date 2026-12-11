import * as React from 'react';
import { cn } from '@/lib/utils';

export type TextareaProps = React.TextareaHTMLAttributes<HTMLTextAreaElement>;

export const Textarea = React.forwardRef<HTMLTextAreaElement, TextareaProps>(
  ({ className, ...props }, ref) => {
    return (
      <textarea
        ref={ref}
        className={cn(
          'flex min-h-[84px] w-full rounded-lg border border-slate-400/80 bg-white px-3 py-2 text-sm font-medium text-slate-950 placeholder:text-slate-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-500 focus-visible:border-slate-700 disabled:cursor-not-allowed disabled:bg-slate-100 disabled:text-slate-600',
          className,
        )}
        {...props}
      />
    );
  },
);
Textarea.displayName = 'Textarea';
