'use client';

import * as React from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import {
  Boxes,
  ChevronRight,
  ClipboardCheck,
  ClipboardList,
  Loader2,
  PackageCheck,
  RefreshCw,
  ScanBarcode,
  Trash2,
  Wifi,
  WifiOff,
  Wrench,
} from 'lucide-react';
import { toast } from 'sonner';
import { BarcodeScanInput, triggerScanHaptic } from '@/components/shared/barcode-scanner';
import { PageHeader } from '@/components/shared/page-header';
import { AsyncSearchableSelect } from '@/components/ui/async-searchable-select';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useAuth } from '@/hooks/use-auth';
import { apiClient, ApiError } from '@/lib/api-client';
import {
  enqueueOfflineMutation,
  flushOfflineQueue,
  listOfflineMutations,
  removeOfflineMutation,
  type OfflineMutationItem,
} from '@/lib/offline-queue';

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
  const canInventoryUpdate = hasAnyPermission(['inventory:update']);
  const canReceiving = hasAnyPermission(['receiving:read']);
  const canStocktake = hasAnyPermission(['stocktake:read']);
  const canWorkshop = hasAnyPermission(['workshop:read']);
  const canOutbound = hasAnyPermission(['outbound:read']);

  const [isOnline, setIsOnline] = React.useState(true);
  const [queue, setQueue] = React.useState<OfflineMutationItem[]>([]);
  const [syncing, setSyncing] = React.useState(false);

  // Quick offline-capable bin transfer
  const [showQuickTransfer, setShowQuickTransfer] = React.useState(false);
  const [trfItemId, setTrfItemId] = React.useState('');
  const [trfFromBinId, setTrfFromBinId] = React.useState('');
  const [trfToBinId, setTrfToBinId] = React.useState('');
  const [trfQty, setTrfQty] = React.useState('1');
  const [submittingTrf, setSubmittingTrf] = React.useState(false);

  const refreshQueue = React.useCallback(async () => {
    try {
      const items = await listOfflineMutations();
      setQueue(items);
    } catch {
      // Ignore IndexedDB unavailability
    }
  }, []);

  const handleSyncQueue = React.useCallback(async () => {
    if (syncing) return;
    setSyncing(true);
    try {
      const res = await flushOfflineQueue();
      await refreshQueue();
      if (res.synced > 0) {
        toast.success(`${res.synced} antrean tersinkron.`);
      }
      if (res.failed > 0) {
        toast.error(`${res.failed} antrean gagal sinkron.`);
      }
    } finally {
      setSyncing(false);
    }
  }, [syncing, refreshQueue]);

  React.useEffect(() => {
    if (typeof window === 'undefined') return;
    setIsOnline(navigator.onLine);
    void refreshQueue();

    const onOnline = () => {
      setIsOnline(true);
      void handleSyncQueue();
    };
    const onOffline = () => setIsOnline(false);

    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, [refreshQueue, handleSyncQueue]);

  const waitingWoQuery = useQuery({
    queryKey: ['handheld-waiting-wo'],
    queryFn: () =>
      apiClient.getPaginated<WaitingWoRow>('/work-orders', {
        page: 1,
        limit: 20,
        status: 'WAITING_PARTS',
      }),
    enabled: canWorkshop && isOnline,
    staleTime: 20 * 1000,
    refetchInterval: 30 * 1000,
  });

  const myTasksQuery = useQuery({
    queryKey: ['my-tasks', user?.id],
    queryFn: () =>
      apiClient.get<{
        badges: { workshop: number; receiving: number; purchasing: number; finance: number };
      }>('/my-tasks'),
    enabled: Boolean(user?.id) && user?.role?.code !== 'BARRACK_PIC' && isOnline,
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

  const handleQuickTransferSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const qtyNum = Number(trfQty);
    if (!trfItemId || !trfFromBinId || !trfToBinId || qtyNum <= 0) {
      toast.error('Lengkapi item, bin asal/tujuan, dan qty.');
      return;
    }
    const payload = {
      itemId: trfItemId,
      fromBinId: trfFromBinId,
      toBinId: trfToBinId,
      qty: qtyNum,
      referenceType: 'HANDHELD_TRANSFER',
      referenceId: `HH-${Date.now()}`,
      notes: 'Transfer cepat handheld',
    };

    setSubmittingTrf(true);
    try {
      if (!navigator.onLine) {
        await enqueueOfflineMutation({
          method: 'POST',
          path: '/inventory/transfer',
          body: payload,
          label: `Transfer qty ${qtyNum}`,
        });
        await refreshQueue();
        toast.info('Offline: disimpan ke antrean sinkron.');
        setTrfQty('1');
        setShowQuickTransfer(false);
        return;
      }

      await apiClient.post('/inventory/transfer', payload);
      toast.success('Transfer stok disimpan.');
      setTrfQty('1');
      setShowQuickTransfer(false);
    } catch (err) {
      if (!navigator.onLine || !(err instanceof ApiError)) {
        await enqueueOfflineMutation({
          method: 'POST',
          path: '/inventory/transfer',
          body: payload,
          label: `Transfer qty ${qtyNum}`,
        });
        await refreshQueue();
        toast.info('Jaringan putus: disimpan ke antrean offline.');
        setShowQuickTransfer(false);
      } else {
        toast.error(err.message);
      }
    } finally {
      setSubmittingTrf(false);
    }
  };

  return (
    <div className="mx-auto max-w-xl space-y-4">
      <PageHeader
        title="Mode Handheld"
        meta={
          <div className="flex items-center gap-1.5">
            {user?.role ? (
              <Badge variant="outline">{user.role.name || user.role.code}</Badge>
            ) : null}
            <Badge variant={isOnline ? 'success' : 'warning'}>
              {isOnline ? <Wifi className="mr-1 h-3 w-3" /> : <WifiOff className="mr-1 h-3 w-3" />}
              {isOnline ? 'Online' : 'Offline'}
            </Badge>
          </div>
        }
        actions={
          <Link href="/?desktop=1">
            <Button variant="outline" size="sm">
              Dashboard
            </Button>
          </Link>
        }
      />

      {queue.length > 0 ? (
        <div className="rounded-lg border border-amber-200 bg-amber-50 p-3.5">
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs font-medium text-amber-900">
              {queue.length} transaksi menunggu sinkron
            </p>
            <Button
              size="sm"
              variant="outline"
              onClick={() => void handleSyncQueue()}
              disabled={!isOnline || syncing}
            >
              {syncing ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RefreshCw className="h-3.5 w-3.5" />}
              Sinkronkan
            </Button>
          </div>
          <div className="mt-2 divide-y divide-amber-200/70">
            {queue.map((q) => (
              <div key={q.id} className="flex items-center justify-between gap-2 py-1.5 text-xs">
                <div className="min-w-0">
                  <p className="truncate font-medium text-amber-950">{q.label}</p>
                  {q.lastError ? <p className="truncate text-[11px] text-rose-700">{q.lastError}</p> : null}
                </div>
                <button
                  type="button"
                  onClick={async () => {
                    await removeOfflineMutation(q.id);
                    await refreshQueue();
                  }}
                  className="text-amber-700 hover:text-rose-700 cursor-pointer"
                  aria-label="Hapus antrean"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            ))}
          </div>
        </div>
      ) : null}

      <div className="rounded-lg border border-slate-200 bg-white p-4">
        <BarcodeScanInput
          autoFocus
          allowSoftKeyboardToggle
          defaultHideSoftKeyboard
          placeholder="Scan SKU, bin, atau No. WO…"
          onScan={handleQuickScan}
        />
      </div>

      {canInventoryUpdate ? (
        <div className="rounded-lg border border-slate-200 bg-white">
          <button
            type="button"
            onClick={() => setShowQuickTransfer((prev) => !prev)}
            className="flex w-full items-center justify-between px-4 py-3 text-left text-sm font-medium text-slate-900 hover:bg-slate-50 cursor-pointer"
          >
            <span>Transfer Cepat (Dukung Offline)</span>
            <ChevronRight className={`h-4 w-4 text-slate-400 transition-transform ${showQuickTransfer ? 'rotate-90' : ''}`} />
          </button>
          {showQuickTransfer ? (
            <form onSubmit={handleQuickTransferSubmit} className="space-y-3 border-t border-slate-200 p-4">
              <div>
                <Label>Item *</Label>
                <AsyncSearchableSelect<{ id: string; sku: string; name: string }>
                  value={trfItemId}
                  onChange={(v) => setTrfItemId(v)}
                  endpoint="/items"
                  placeholder="Pilih item..."
                  required
                  mapOption={(i) => ({ value: i.id, label: `${i.sku} — ${i.name}` })}
                />
              </div>
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <Label>Bin Asal *</Label>
                  <AsyncSearchableSelect<{ id: string; code: string; warehouse: { code: string } }>
                    value={trfFromBinId}
                    onChange={(v) => setTrfFromBinId(v)}
                    endpoint="/warehouse-bins"
                    placeholder="Asal..."
                    required
                    mapOption={(b) => ({ value: b.id, label: `${b.warehouse.code}/${b.code}` })}
                  />
                </div>
                <div>
                  <Label>Bin Tujuan *</Label>
                  <AsyncSearchableSelect<{ id: string; code: string; warehouse: { code: string } }>
                    value={trfToBinId}
                    onChange={(v) => setTrfToBinId(v)}
                    endpoint="/warehouse-bins"
                    placeholder="Tujuan..."
                    required
                    mapOption={(b) => ({ value: b.id, label: `${b.warehouse.code}/${b.code}` })}
                  />
                </div>
              </div>
              <div className="flex items-end gap-2">
                <div className="w-28">
                  <Label>Qty *</Label>
                  <Input
                    type="number"
                    min="0.001"
                    step="any"
                    value={trfQty}
                    onChange={(e) => setTrfQty(e.target.value)}
                    required
                  />
                </div>
                <Button type="submit" disabled={submittingTrf} className="flex-1">
                  {submittingTrf ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
                  {isOnline ? 'Kirim Transfer' : 'Simpan ke Antrean'}
                </Button>
              </div>
            </form>
          ) : null}
        </div>
      ) : null}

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
        {canOutbound ? (
          <Link
            href="/outbound/picking"
            className="flex items-center justify-between gap-3 px-4 py-3.5 transition-colors hover:bg-slate-50 active:bg-slate-100"
          >
            <div className="flex items-center gap-3">
              <ClipboardCheck className="h-4 w-4 shrink-0 text-slate-400" />
              <span className="text-sm font-medium text-slate-900">Pick &amp; Pack</span>
            </div>
            <ChevronRight className="h-4 w-4 text-slate-400" />
          </Link>
        ) : null}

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
