'use client';

import * as React from 'react';
import { useRouter } from 'next/navigation';
import { Loader2 } from 'lucide-react';
import { DashboardShell } from '@/components/layout/dashboard-shell';
import { useAuth } from '@/hooks/use-auth';

export default function DashboardLayout({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const { isHydrated, isLoading, isAuthenticated } = useAuth();

  React.useEffect(() => {
    if (isHydrated && !isLoading && !isAuthenticated) {
      router.replace('/login');
    }
  }, [isHydrated, isLoading, isAuthenticated, router]);

  if (!isHydrated || isLoading || !isAuthenticated) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-3 bg-slate-50">
        <Loader2 className="h-8 w-8 animate-spin text-slate-700" />
        <p className="text-sm font-medium text-slate-600">Memuat sesi pengguna...</p>
      </div>
    );
  }

  return <DashboardShell>{children}</DashboardShell>;
}
