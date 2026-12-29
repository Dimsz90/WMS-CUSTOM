'use client';

import * as React from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import {
  Boxes,
  ChevronRight,
  ClipboardList,
  PackageCheck,
  ScanBarcode,
  Wrench,
} from 'lucide-react';
import { toast } from 'sonner';
import { BarcodeScanInput, triggerScanHaptic } from '@/components/shared/barcode-scanner';
import { PageHeader } from '@/components/shared/page-header';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { useAuth } from '@/hooks/use-auth';
import { apiClient } from '@/lib/api-client';

interface WaitingWoRow {
  id: string;
  woNumber: string;
  customer: { code: string; name: string };
  itemUnit?: { vinNo: string; plateNumber?: string | null } | null;
  partRequests?: Array<{ id: string; status: string }>;
}

export default function HandheldHubPage() {
  const router = useRouter();
  const { user, hasAnyPermission } = useAuth();

  const canInventory = hasAnyPermission(['inventory:read']);
  const canReceiving = hasAnyPermission(['receiving:read']);
  const canStocktake = hasAnyPermission(['stocktake:read']);
  const canWorkshop = hasAnyPermission(['workshop:read']);

  const waitingWoQuery = useQuery({
    queryKey: ['handheld-waiting-wo'],
    queryFn: () =>
      apiClient.getPaginated<WaitingWoRow>('/work-orders', {
        page: 1,
        limit: 20,
        status: 'WAITING_PARTS',
      }),
    enabled: canWorkshop,
    staleTime: 20 * 1000,
    refetchInterval: 30 * 1000,
  });

  const myTasksQuery = useQuery({
    queryKey: ['my-tasks', user?.id],
    queryFn: () =>
      apiClient.get<{
        badges: { workshop: number; receiving: number; purchasing: number; finance: number };
      }>('/my-tasks'),
    enabled: Boolean(user?.id) && user?.role?.code !== 'BARRACK_PIC',
    staleTime: 30 * 1000,
  });

  const waitingWos = waitingWoQuery.data?.data ?? [];
  const badges = myTasksQuery.data?.badges ?? {
    workshop: 0,
    receiving: 0,
    purchasing: 0,
    finance: 0,
  };

  const handleQuickScan = (rawCode: string) => {
    const code = rawCode.trim();
    if (!code) return;
    triggerScanHaptic('success');
    if (code.toUpperCase().startsWith('WO-')) {
      toast.success(`Membuka ${code}`);
      router.push(`/workshop?search=${encodeURIComponent(code)}`);
      return;
    }
    if (canInventory) {
      toast.success(`Mencari ${code}`);
      router.push(`/inventory?search=${encodeURIComponent(code)}`);
      return;
    }
    toast.info(`Kode: ${code}`);
  };

  return (
    <div className="mx-auto max-w-xl space-y-4">
      <PageHeader
        title="Mode Handheld"
        meta={
          user?.role ? (
            <Badge variant="outline">{user.role.name || user.role.code}</Badge>
          ) : null
        }
        actions={
          <Link href="/?desktop=1">
            <Button variant="outline" size="sm">
              Dashboard
            </Button>
          </Link>
        }
      />

      <div className="rounded-lg border border-slate-200 bg-white p-4">
        <BarcodeScanInput
          autoFocus
          allowSoftKeyboardToggle
          defaultHideSoftKeyboard
          placeholder="Scan SKU, bin, atau No. WO…"
          onScan={handleQuickScan}
        />
      </div>

      {canWorkshop ? (
        <div className="overflow-hidden rounded-lg border border-slate-200 bg-white">
          <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3">
            <div className="flex items-center gap-2">
              <Wrench className="h-4 w-4 text-slate-400" />
              <h2 className="text-sm font-semibold text-slate-900">Antrean Picking WO</h2>
            </div>
            <Badge variant={waitingWos.length > 0 ? 'warning' : 'secondary'}>
              {waitingWos.length}
            </Badge>
          </div>

          <div className="divide-y divide-slate-200">
            {waitingWoQuery.isLoading ? (
              <p className="px-4 py-5 text-center text-xs text-slate-500">Memuat…</p>
            ) : waitingWos.length === 0 ? (
              <p className="px-4 py-5 text-center text-xs text-slate-500">
                Tidak ada WO menunggu part.
              </p>
            ) : (
              waitingWos.map((wo) => {
                const pendingCount = (wo.partRequests ?? []).filter(
                  (r) => r.status === 'PENDING',
                ).length;
                return (
                  <Link
                    key={wo.id}
                    href={`/workshop/detail?id=${wo.id}`}
                    className="flex items-center justify-between gap-3 px-4 py-3 transition-colors hover:bg-slate-50 active:bg-slate-100"
                  >
                    <div className="min-w-0">
                      <p className="font-mono text-sm font-semibold text-blue-600">{wo.woNumber}</p>
                      <p className="truncate text-xs text-slate-700">
                        {wo.customer.name}
                        {wo.itemUnit?.plateNumber ? ` · ${wo.itemUnit.plateNumber}` : ''}
                      </p>
                      {pendingCount > 0 ? (
                        <p className="mt-0.5 text-xs font-medium text-amber-700">
                          {pendingCount} part menunggu
                        </p>
                      ) : null}
                    </div>
                    <ChevronRight className="h-4 w-4 shrink-0 text-slate-400" />
                  </Link>
                );
              })
            )}
          </div>
        </div>
      ) : null}

      <div className="divide-y divide-slate-200 overflow-hidden rounded-lg border border-slate-200 bg-white">
        {canReceiving ? (
          <Link
            href="/receiving"
            className="flex items-center justify-between gap-3 px-4 py-3.5 transition-colors hover:bg-slate-50 active:bg-slate-100"
          >
            <div className="flex items-center gap-3">
              <PackageCheck className="h-4 w-4 shrink-0 text-slate-400" />
              <span className="text-sm font-medium text-slate-900">Penerimaan (GRN)</span>
            </div>
            <div className="flex items-center gap-2">
              {badges.receiving > 0 ? <Badge variant="warning">{badges.receiving}</Badge> : null}
              <ChevronRight className="h-4 w-4 text-slate-400" />
            </div>
          </Link>
        ) : null}

        {canInventory ? (
          <Link
            href="/inventory"
            className="flex items-center justify-between gap-3 px-4 py-3.5 transition-colors hover:bg-slate-50 active:bg-slate-100"
          >
            <div className="flex items-center gap-3">
              <Boxes className="h-4 w-4 shrink-0 text-slate-400" />
              <span className="text-sm font-medium text-slate-900">Saldo &amp; Mutasi Stok</span>
            </div>
            <ChevronRight className="h-4 w-4 text-slate-400" />
          </Link>
        ) : null}

        {canStocktake ? (
          <Link
            href="/stocktake"
            className="flex items-center justify-between gap-3 px-4 py-3.5 transition-colors hover:bg-slate-50 active:bg-slate-100"
          >
            <div className="flex items-center gap-3">
              <ClipboardList className="h-4 w-4 shrink-0 text-slate-400" />
              <span className="text-sm font-medium text-slate-900">Stocktake</span>
            </div>
            <ChevronRight className="h-4 w-4 text-slate-400" />
          </Link>
        ) : null}

        {canWorkshop ? (
          <Link
            href="/workshop"
            className="flex items-center justify-between gap-3 px-4 py-3.5 transition-colors hover:bg-slate-50 active:bg-slate-100"
          >
            <div className="flex items-center gap-3">
              <ScanBarcode className="h-4 w-4 shrink-0 text-slate-400" />
              <span className="text-sm font-medium text-slate-900">Work Order</span>
            </div>
            <div className="flex items-center gap-2">
              {badges.workshop > 0 ? <Badge variant="warning">{badges.workshop}</Badge> : null}
              <ChevronRight className="h-4 w-4 text-slate-400" />
            </div>
          </Link>
        ) : null}
      </div>
    </div>
  );
}
