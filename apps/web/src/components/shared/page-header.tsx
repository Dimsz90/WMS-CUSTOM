import * as React from 'react';
import { cn } from '@/lib/utils';

interface PageHeaderProps {
  title: React.ReactNode;
  /** One short line, only when the title alone is ambiguous. */
  description?: React.ReactNode;
  /** Inline badges / status next to the title. */
  meta?: React.ReactNode;
  /** Primary actions, right-aligned on desktop. */
  actions?: React.ReactNode;
  /** Optional back link / breadcrumb rendered above the title. */
  back?: React.ReactNode;
  className?: string;
}

export function PageHeader({ title, description, meta, actions, back, className }: PageHeaderProps) {
  return (
    <div className={cn('flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between', className)}>
      <div className="min-w-0">
        {back ? <div className="mb-1">{back}</div> : null}
        <div className="flex flex-wrap items-center gap-2">
          <h1 className="text-lg font-semibold tracking-tight text-slate-900">{title}</h1>
          {meta}
        </div>
        {description ? <p className="mt-0.5 text-sm text-slate-500">{description}</p> : null}
      </div>
      {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
    </div>
  );
}
