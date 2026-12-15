import * as React from 'react';
import { cn } from '@/lib/utils';

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'default' | 'secondary' | 'outline' | 'ghost' | 'destructive';
  size?: 'sm' | 'md' | 'lg' | 'icon';
}

const variantClasses: Record<NonNullable<ButtonProps['variant']>, string> = {
  default:
    'bg-gradient-to-r from-orange-500 to-orange-600 text-white hover:from-orange-600 hover:to-orange-700 active:from-orange-700 active:to-orange-800 border border-orange-500/30 shadow-xs shadow-orange-500/20',
  secondary:
    'bg-orange-50 text-orange-700 hover:bg-orange-100/80 border border-orange-200/70',
  outline:
    'border border-slate-200/90 bg-white text-slate-700 hover:bg-orange-50/60 hover:border-orange-300 hover:text-orange-700 shadow-[0_1px_2px_rgba(15,23,42,0.03)]',
  ghost: 'text-slate-700 hover:bg-orange-50/70 hover:text-orange-700',
  destructive: 'bg-rose-600 text-white hover:bg-rose-700 shadow-xs border border-rose-600/30',
};

const sizeClasses: Record<NonNullable<ButtonProps['size']>, string> = {
  sm: 'h-8 px-3.5 text-xs font-semibold rounded-full',
  md: 'h-9 px-4 text-xs font-semibold rounded-full',
  lg: 'h-11 px-5 text-sm font-semibold rounded-full',
  icon: 'h-9 w-9 rounded-full',
};

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant = 'default', size = 'md', type = 'button', ...props }, ref) => {
    return (
      <button
        ref={ref}
        type={type}
        className={cn(
          'inline-flex items-center justify-center gap-2 font-medium transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-400/50 disabled:pointer-events-none disabled:opacity-50 cursor-pointer',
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
