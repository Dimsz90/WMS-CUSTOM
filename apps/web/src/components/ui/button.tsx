import * as React from 'react';
import { cn } from '@/lib/utils';

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'default' | 'secondary' | 'outline' | 'ghost' | 'destructive';
  size?: 'sm' | 'md' | 'lg' | 'icon';
}

const variantClasses: Record<NonNullable<ButtonProps['variant']>, string> = {
  default:
    'bg-gradient-to-r from-blue-600 to-blue-700 text-white hover:from-blue-700 hover:to-blue-800 active:from-blue-800 active:to-blue-900 border border-blue-600/30 shadow-xs shadow-blue-600/20',
  secondary:
    'bg-blue-50 text-blue-700 hover:bg-blue-100/80 border border-blue-200/70',
  outline:
    'border border-slate-200/90 bg-white text-slate-700 hover:bg-blue-50/60 hover:border-blue-300 hover:text-blue-700 shadow-[0_1px_2px_rgba(15,23,42,0.03)]',
  ghost: 'text-slate-700 hover:bg-blue-50/70 hover:text-blue-700',
  destructive: 'bg-rose-600 text-white hover:bg-rose-700 shadow-xs border border-rose-600/30',
};

const sizeClasses: Record<NonNullable<ButtonProps['size']>, string> = {
  sm: 'h-9 px-3.5 text-xs font-semibold rounded-full sm:h-8',
  md: 'h-10 px-4 text-xs font-semibold rounded-full sm:h-9',
  lg: 'h-11 px-5 text-sm font-semibold rounded-full',
  icon: 'h-10 w-10 rounded-full sm:h-9 sm:w-9',
};

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant = 'default', size = 'md', type = 'button', ...props }, ref) => {
    return (
      <button
        ref={ref}
        type={type}
        className={cn(
          'inline-flex touch-manipulation items-center justify-center gap-2 font-medium transition-all active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/40 disabled:pointer-events-none disabled:opacity-50 cursor-pointer',
          variantClasses[variant],
          sizeClasses[size],
          className,
        )}
        {...props}
      />
    );
  },
);
Button.displayName = 'Button';
