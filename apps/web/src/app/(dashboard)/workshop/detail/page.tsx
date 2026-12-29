'use client';

import * as React from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import { AlertCircle, ArrowLeft, Loader2, RefreshCw } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  WorkOrderDetailView,
  type WoDetailRecord,
} from '@/components/workshop/wo-detail-view';
import { apiClient, ApiError } from '@/lib/api-client';

function WorkOrderDetailContent() {
  const searchParams = useSearchParams();
  const woId = searchParams.get('id') ?? '';

  const woQuery = useQuery({
    queryKey: ['work-order', woId],
    queryFn: () => apiClient.get<WoDetailRecord>(`/work-orders/${woId}`),
    enabled: Boolean(woId),
  });

  if (!woId) {
    return (
      <div className="mx-auto max-w-lg rounded-lg border border-slate-200 bg-white p-6 text-center">
        <AlertCircle className="mx-auto h-8 w-8 text-amber-500" />
        <h2 className="mt-2.5 text-sm font-semibold text-slate-900">Work Order tidak dipilih</h2>
        <div className="mt-4">
          <Link href="/workshop">
            <Button variant="outline" size="sm">
              <ArrowLeft className="h-3.5 w-3.5" />
              Kembali
            </Button>
          </Link>
        </div>
      </div>
    );
  }

  if (woQuery.isLoading) {
    return (
      <div className="flex min-h-[50vh] flex-col items-center justify-center gap-2 text-slate-500">
        <Loader2 className="h-6 w-6 animate-spin text-slate-400" />
        <p className="text-xs">Memuat Work Order…</p>
      </div>
    );
  }

  if (woQuery.isError || !woQuery.data) {
    const errMsg =
      woQuery.error instanceof ApiError
        ? woQuery.error.message
        : 'Work Order tidak ditemukan.';
    return (
      <div className="mx-auto max-w-lg rounded-lg border border-slate-200 bg-white p-6 text-center">
        <AlertCircle className="mx-auto h-8 w-8 text-rose-500" />
        <h2 className="mt-2.5 text-sm font-semibold text-slate-900">Gagal memuat Work Order</h2>
        <p className="mt-1 text-xs text-slate-500">{errMsg}</p>
        <div className="mt-4 flex items-center justify-center gap-2">
          <Link href="/workshop">
            <Button variant="outline" size="sm">
              <ArrowLeft className="h-3.5 w-3.5" />
              Kembali
            </Button>
          </Link>
          <Button size="sm" onClick={() => woQuery.refetch()}>
            <RefreshCw className="h-3.5 w-3.5" />
            Coba Lagi
          </Button>
        </div>
      </div>
    );
  }

  return <WorkOrderDetailView wo={woQuery.data} />;
}

export default function WorkOrderDetailPage() {
  return (
    <React.Suspense
      fallback={
        <div className="flex min-h-[50vh] flex-col items-center justify-center gap-2 text-slate-500">
          <Loader2 className="h-6 w-6 animate-spin text-slate-400" />
          <p className="text-xs">Memuat Work Order…</p>
        </div>
      }
    >
      <WorkOrderDetailContent />
    </React.Suspense>
  );
}
