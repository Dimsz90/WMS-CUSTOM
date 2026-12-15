import * as React from 'react';
import { cn } from '@/lib/utils';

export interface BadgeProps extends React.HTMLAttributes<HTMLSpanElement> {
  variant?: 'default' | 'secondary' | 'success' | 'warning' | 'destructive' | 'outline';
}

const badgeVariants: Record<NonNullable<BadgeProps['variant']>, string> = {
  default: 'bg-gradient-to-r from-orange-500 to-orange-600 text-white',
  secondary: 'bg-sky-50 text-sky-700 ring-1 ring-inset ring-sky-500/20',
  success: 'bg-emerald-500/12 text-emerald-700 ring-1 ring-inset ring-emerald-500/25',
  warning: 'bg-amber-400/18 text-amber-800 ring-1 ring-inset ring-amber-500/30',
  destructive: 'bg-rose-500/12 text-rose-700 ring-1 ring-inset ring-rose-500/25',
  outline: 'bg-white text-slate-700 ring-1 ring-inset ring-slate-200',
};

export function Badge({ className, variant = 'default', ...props }: BadgeProps) {
  return (
    <span
      className={cn(
        'inline-flex items-center rounded-full px-2.5 py-0.5 text-[11px] font-semibold tracking-tight whitespace-nowrap',
        badgeVariants[variant],
        className,
      )}
      {...props}
    />
  );
}
