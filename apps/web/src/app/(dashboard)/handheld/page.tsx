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
  Smartphone,
  Wrench,
} from 'lucide-react';
import { toast } from 'sonner';
import { BarcodeScanInput, triggerScanHaptic } from '@/components/shared/barcode-scanner';
import { Badge } from '@/components/ui/badge';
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
      toast.success(`Membuka ${code}...`);
      router.push(`/workshop?search=${encodeURIComponent(code)}`);
      return;
    }
    if (canInventory) {
      toast.success(`Mencari "${code}" di Stok...`);
      router.push(`/inventory?search=${encodeURIComponent(code)}`);
      return;
    }
    toast.info(`Kode terpindai: ${code}`);
  };

  return (
    <div className="mx-auto max-w-xl space-y-4">
      {/* Compact Handheld Header */}
      <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-[0_1px_3px_rgba(15,23,42,0.06)]">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-blue-600 text-white">
              <Smartphone className="h-5 w-5" />
            </span>
            <div className="leading-tight">
              <h1 className="text-base font-bold text-slate-900">Mode Handheld</h1>
              <p className="text-xs text-slate-500">
                Fokus scan cepat · 1 kolom · ramah jempol
              </p>
            </div>
          </div>
          <Badge variant="outline" className="text-[10px]">
            {user?.role?.name || user?.role?.code}
          </Badge>
        </div>

        <div className="mt-4">
          <BarcodeScanInput
            autoFocus
            allowSoftKeyboardToggle
            defaultHideSoftKeyboard
            placeholder="Scan barcode SKU / Bin / No. WO..."
            onScan={handleQuickScan}
          />
          <p className="mt-1.5 text-[11px] text-slate-500">
            Ketuk ikon keyboard di kanan jika ingin mengetik manual di layar.
          </p>
        </div>
      </div>

      {/* Picking Queue: WO Waiting Parts */}
      {canWorkshop ? (
        <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-[0_1px_3px_rgba(15,23,42,0.06)]">
          <div className="flex items-center justify-between border-b border-slate-200/80 bg-amber-50/70 px-4 py-3">
            <div className="flex items-center gap-2">
              <Wrench className="h-4 w-4 text-amber-700" />
              <h2 className="text-sm font-bold text-slate-900">Antrean Picking WO</h2>
            </div>
            <Badge variant={waitingWos.length > 0 ? 'warning' : 'outline'}>
              {waitingWos.length} menunggu
            </Badge>
          </div>

          <div className="divide-y divide-slate-100">
            {waitingWoQuery.isLoading ? (
              <p className="px-4 py-5 text-center text-xs text-slate-500">Memuat antrean WO...</p>
            ) : waitingWos.length === 0 ? (
              <p className="px-4 py-5 text-center text-xs text-slate-500">
                Tidak ada WO yang menunggu pengambilan sparepart saat ini.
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
                    className="flex items-center justify-between gap-3 px-4 py-3.5 transition-colors active:bg-blue-50 hover:bg-slate-50"
                  >
                    <div className="min-w-0">
                      <p className="font-mono text-sm font-bold text-blue-700">{wo.woNumber}</p>
                      <p className="truncate text-xs font-medium text-slate-700">
                        {wo.customer.name}
                        {wo.itemUnit?.plateNumber ? ` · ${wo.itemUnit.plateNumber}` : ''}
                      </p>
                      <p className="mt-0.5 text-[11px] font-medium text-amber-700">
                        {pendingCount > 0
                          ? `${pendingCount} item menunggu scan & serah terima`
                          : 'Menunggu proses gudang'}
                      </p>
                    </div>
                    <ChevronRight className="h-5 w-5 shrink-0 text-slate-400" />
                  </Link>
                );
              })
            )}
          </div>
        </div>
      ) : null}

      {/* Big Single-Column Operational Tiles */}
      <div className="space-y-2.5">
        {canReceiving ? (
          <Link
            href="/receiving"
            className="flex items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-[0_1px_3px_rgba(15,23,42,0.06)] active:bg-blue-50"
          >
            <div className="flex items-center gap-3">
              <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-emerald-50 text-emerald-700">
                <PackageCheck className="h-5 w-5" />
              </span>
              <div>
                <p className="text-sm font-bold text-slate-900">Penerimaan Barang (GRN)</p>
                <p className="text-xs text-slate-500">Scan barang masuk sesuai PO &amp; QC</p>
              </div>
            </div>
            <div className="flex items-center gap-2">
              {badges.receiving > 0 ? <Badge variant="warning">{badges.receiving}</Badge> : null}
              <ChevronRight className="h-5 w-5 text-slate-400" />
            </div>
          </Link>
        ) : null}

        {canInventory ? (
          <Link
            href="/inventory"
            className="flex items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-[0_1px_3px_rgba(15,23,42,0.06)] active:bg-blue-50"
          >
            <div className="flex items-center gap-3">
              <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-blue-50 text-blue-700">
                <Boxes className="h-5 w-5" />
              </span>
              <div>
                <p className="text-sm font-bold text-slate-900">Cek Stok &amp; Pindah Rak</p>
                <p className="text-xs text-slate-500">Lihat saldo per bin &amp; mutasi lokasi</p>
              </div>
            </div>
            <ChevronRight className="h-5 w-5 text-slate-400" />
          </Link>
        ) : null}

        {canStocktake ? (
          <Link
            href="/stocktake"
            className="flex items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-[0_1px_3px_rgba(15,23,42,0.06)] active:bg-blue-50"
          >
            <div className="flex items-center gap-3">
              <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-indigo-50 text-indigo-700">
                <ClipboardList className="h-5 w-5" />
              </span>
              <div>
                <p className="text-sm font-bold text-slate-900">Stocktake (Audit Fisik)</p>
                <p className="text-xs text-slate-500">Hitung stok opname &amp; selisih rak</p>
              </div>
            </div>
            <ChevronRight className="h-5 w-5 text-slate-400" />
          </Link>
        ) : null}

        {canWorkshop ? (
          <Link
            href="/workshop"
            className="flex items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-[0_1px_3px_rgba(15,23,42,0.06)] active:bg-blue-50"
          >
            <div className="flex items-center gap-3">
              <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-slate-100 text-slate-700">
                <ScanBarcode className="h-5 w-5" />
              </span>
              <div>
                <p className="text-sm font-bold text-slate-900">Semua Work Order</p>
                <p className="text-xs text-slate-500">Daftar WO, foto before/after &amp; BAST</p>
              </div>
            </div>
            <div className="flex items-center gap-2">
              {badges.workshop > 0 ? <Badge variant="warning">{badges.workshop}</Badge> : null}
              <ChevronRight className="h-5 w-5 text-slate-400" />
            </div>
          </Link>
        ) : null}
      </div>
    </div>
  );
}
