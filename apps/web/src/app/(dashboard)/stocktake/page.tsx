'use client';

import * as React from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { ColumnDef } from '@tanstack/react-table';
import { CheckCircle2, ClipboardEdit, Loader2, Plus, Snowflake } from 'lucide-react';
import { toast } from 'sonner';
import { StocktakeStatusEnum, type StocktakeStatusValue } from '@wms/shared';
import { BarcodeScanInput, triggerScanHaptic } from '@/components/shared/barcode-scanner';
import { DataTable } from '@/components/shared/data-table';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select } from '@/components/ui/select';
import { useAuth } from '@/hooks/use-auth';
import { apiClient, ApiError } from '@/lib/api-client';
import { formatDateTimeID, formatNumberID } from '@/lib/utils';

interface StocktakeItemRecord {
  id: string;
  binId: string;
  itemId: string;
  batchNo: string;
  vinNo: string;
  systemQty: string | number;
  physicalQty: string | number | null;
  varianceQty: string | number | null;
  bin: { id: string; code: string; isFrozen: boolean };
  item: { id: string; sku: string; barcode?: string | null; name: string };
}

interface StocktakeRecord {
  id: string;
  stNumber: string;
  warehouseId: string;
  freezeBins: boolean;
  status: StocktakeStatusValue;
  notes: string | null;
  createdAt: string;
  warehouse: { id: string; code: string; name: string };
  _count?: { items: number };
  items?: StocktakeItemRecord[];
}

interface WarehouseOption {
  id: string;
  code: string;
  name: string;
}

const ST_BADGE: Record<StocktakeStatusValue, 'default' | 'warning' | 'secondary' | 'success'> = {
  DRAFT: 'default',
  COUNTING: 'warning',
  REVIEW: 'secondary',
  APPROVED: 'success',
};

export default function StocktakePage() {
  const queryClient = useQueryClient();
  const { hasPermission } = useAuth();
  const canCreate = hasPermission('stocktake:create');
  const canUpdate = hasPermission('stocktake:update');

  const [page, setPage] = React.useState(1);
  const limit = 20;
  const [search, setSearch] = React.useState('');
  const [statusFilter, setStatusFilter] = React.useState('');

  const [createOpen, setCreateOpen] = React.useState(false);
  const [warehouseId, setWarehouseId] = React.useState('');
  const [freezeBins, setFreezeBins] = React.useState(true);
  const [notes, setNotes] = React.useState('');

  const [activeId, setActiveId] = React.useState<string | null>(null);
  const [counts, setCounts] = React.useState<Record<string, number>>({});
  const [sessionScanCount, setSessionScanCount] = React.useState(0);
  const [lastScannedItemId, setLastScannedItemId] = React.useState<string | null>(null);

  React.useEffect(() => {
    setSessionScanCount(0);
    setLastScannedItemId(null);
  }, [activeId]);

  const listQuery = useQuery({
    queryKey: ['stocktakes', { page, limit, search, statusFilter }],
    queryFn: () =>
      apiClient.getPaginated<StocktakeRecord>('/stocktakes', {
        page,
        limit,
        search: search || undefined,
        status: statusFilter || undefined,
      }),
  });

  const detailQuery = useQuery({
    queryKey: ['stocktakes', 'detail', activeId],
    queryFn: () => apiClient.get<StocktakeRecord>(`/stocktakes/${activeId}`),
    enabled: Boolean(activeId),
  });

  React.useEffect(() => {
    if (detailQuery.data?.items) {
      const next: Record<string, number> = {};
      detailQuery.data.items.forEach((it) => {
        next[it.id] = Number(it.physicalQty ?? it.systemQty);
      });
      setCounts(next);
    }
  }, [detailQuery.data]);

  const warehousesQuery = useQuery({
    queryKey: ['warehouses', 'all'],
    queryFn: () => apiClient.getPaginated<WarehouseOption>('/warehouses', { page: 1, limit: 100 }),
    enabled: createOpen,
  });

  const createMutation = useMutation({
    mutationFn: () =>
      apiClient.post<StocktakeRecord>('/stocktakes', {
        warehouseId,
        freezeBins,
        notes: notes || null,
      }),
    onSuccess: () => {
      toast.success('Sesi Stocktake berhasil dibuat.');
      queryClient.invalidateQueries({ queryKey: ['stocktakes'] });
      setCreateOpen(false);
      setNotes('');
    },
    onError: (err) => toast.error(err instanceof ApiError ? err.message : 'Gagal membuat Stocktake.'),
  });

  const saveCountsMutation = useMutation({
    mutationFn: (markReadyForReview: boolean) =>
      apiClient.put(`/stocktakes/${activeId}/counts`, {
        markReadyForReview,
        items: Object.entries(counts).map(([stocktakeItemId, physicalQty]) => ({
          stocktakeItemId,
          physicalQty,
        })),
      }),
    onSuccess: () => {
      toast.success('Hasil hitung fisik Stocktake disimpan.');
      queryClient.invalidateQueries({ queryKey: ['stocktakes'] });
    },
    onError: (err) => toast.error(err instanceof ApiError ? err.message : 'Gagal menyimpan hitungan.'),
  });

  const approveMutation = useMutation({
    mutationFn: (id: string) => apiClient.post(`/stocktakes/${id}/approve`),
    onSuccess: () => {
      toast.success('Stocktake di-approve, penyesuaian stok & unfreeze bin selesai.');
      queryClient.invalidateQueries({ queryKey: ['stocktakes'] });
      queryClient.invalidateQueries({ queryKey: ['stock-balances'] });
      setActiveId(null);
    },
    onError: (err) => toast.error(err instanceof ApiError ? err.message : 'Gagal approve Stocktake.'),
  });

  const columns: ColumnDef<StocktakeRecord>[] = [
    {
      accessorKey: 'stNumber',
      header: 'No. Stocktake',
      cell: ({ row }) => (
        <div>
          <p className="font-mono font-semibold text-slate-900">{row.original.stNumber}</p>
          <p className="text-xs text-slate-500">{formatDateTimeID(row.original.createdAt)}</p>
        </div>
      ),
    },
    {
      id: 'warehouse',
      header: 'Gudang',
      cell: ({ row }) => <span className="font-medium text-slate-800">{row.original.warehouse.name}</span>,
    },
    {
      accessorKey: 'freezeBins',
      header: 'Kunci Bin',
      cell: ({ row }) => {
        if (!row.original.freezeBins) {
          return <span className="text-xs text-zinc-500">Tanpa Freeze</span>;
        }
        if (row.original.status === 'APPROVED') {
          return <Badge variant="success">Dibuka (Unfrozen)</Badge>;
        }
        return (
          <Badge variant="warning">
            <Snowflake className="mr-1 h-3 w-3" />
            Freeze Aktif
          </Badge>
        );
      },
    },
    {
      id: 'itemsCount',
      header: 'Total Baris',
      cell: ({ row }) => <Badge variant="default">{row.original._count?.items ?? 0} item</Badge>,
    },
    {
      accessorKey: 'status',
      header: 'Status',
      cell: ({ row }) => <Badge variant={ST_BADGE[row.original.status]}>{row.original.status}</Badge>,
    },
    {
      id: 'actions',
      header: 'Aksi',
      cell: ({ row }) => (
        <Button variant="outline" size="sm" onClick={() => setActiveId(row.original.id)}>
          <ClipboardEdit className="h-3.5 w-3.5" />
          {row.original.status === 'APPROVED' ? 'Lihat Hasil' : 'Input / Review'}
        </Button>
      ),
    },
  ];

  const activeSt = detailQuery.data;

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Stocktake (Audit Fisik & Cycle Count)</h1>
          <p className="text-sm text-slate-500">
            Bekukan bin selama penghitungan, input qty fisik, dan finalisasi selisih stok secara atomik.
          </p>
        </div>
        {canCreate ? (
          <Button onClick={() => setCreateOpen(true)}>
            <Plus className="h-4 w-4" />
            Mulai Stocktake
          </Button>
        ) : null}
      </div>

      <DataTable
        columns={columns}
        data={listQuery.data?.data ?? []}
        meta={listQuery.data?.meta}
        isLoading={listQuery.isLoading}
        isError={listQuery.isError}
        onRetry={() => listQuery.refetch()}
        search={search}
        onSearchChange={(v) => {
          setSearch(v);
          setPage(1);
        }}
        searchPlaceholder="Cari No. Stocktake..."
        page={page}
        onPageChange={setPage}
        filters={
          <Select
            value={statusFilter}
            onChange={(e) => {
              setStatusFilter(e.target.value);
              setPage(1);
            }}
            className="w-40"
          >
            <option value="">Semua Status</option>
            {StocktakeStatusEnum.options.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </Select>
        }
      />

      {/* Modal Buat Stocktake */}
      <Dialog open={createOpen} onOpenChange={setCreateOpen} title="Buat Sesi Stocktake">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            createMutation.mutate();
          }}
          className="space-y-4"
        >
          <div>
            <Label>Gudang</Label>
            <Select value={warehouseId} onChange={(e) => setWarehouseId(e.target.value)} required>
              <option value="">Pilih Gudang...</option>
              {(warehousesQuery.data?.data ?? []).map((w) => (
                <option key={w.id} value={w.id}>
                  {w.code} — {w.name}
                </option>
              ))}
            </Select>
          </div>
          <label className="flex items-center gap-2 text-sm text-slate-700">
            <input
              type="checkbox"
              checked={freezeBins}
              onChange={(e) => setFreezeBins(e.target.checked)}
              className="h-4 w-4 rounded border-slate-300"
            />
            Bekukan semua bin aktif selama proses penghitungan (`is_frozen`)
          </label>
          <div>
            <Label>Catatan</Label>
            <Input value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Contoh: Cycle count bulanan..." />
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setCreateOpen(false)}>
              Batal
            </Button>
            <Button type="submit" disabled={createMutation.isPending}>
              {createMutation.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
              Mulai Stocktake
            </Button>
          </div>
        </form>
      </Dialog>

      {/* Modal Input & Approve Stocktake */}
      <Dialog
        open={Boolean(activeId)}
        onOpenChange={(open) => {
          if (!open) setActiveId(null);
        }}
        title={`Stocktake ${activeSt?.stNumber ?? ''}`}
        maxWidthClassName="max-w-3xl"
      >
        {detailQuery.isLoading || !activeSt ? (
          <div className="flex items-center justify-center py-8">
            <Loader2 className="h-6 w-6 animate-spin text-slate-400" />
          </div>
        ) : (
          <div className="space-y-4">
            {canUpdate && activeSt.status !== 'APPROVED' ? (
              <BarcodeScanInput
                label="Scan Barcode SKU / VIN / Batch (+1 Qty Fisik — Mode Beruntun)"
                autoFocus
                compact
                continuous
                allowSoftKeyboardToggle
                scanStatusText={`Total scan sesi ini: ${sessionScanCount}`}
                placeholder="Scan SKU, VIN, atau Batch beruntun tanpa tutup kamera..."
                onScan={(code) => {
                  const normalized = code.trim().toLowerCase();
                  const matched = (activeSt.items ?? []).find(
                    (it) =>
                      it.item.sku.toLowerCase() === normalized ||
                      (it.item.barcode && it.item.barcode.toLowerCase() === normalized) ||
                      (it.vinNo && it.vinNo.toLowerCase() === normalized) ||
                      (it.batchNo && it.batchNo.toLowerCase() === normalized),
                  );
                  if (!matched) {
                    triggerScanHaptic('error');
                    toast.error(`Kode "${code}" tidak ditemukan dalam daftar stocktake ini.`);
                    return;
                  }
                  triggerScanHaptic('success');
                  setSessionScanCount((c) => c + 1);
                  setLastScannedItemId(matched.id);
                  setCounts((prev) => {
                    const current = prev[matched.id] ?? Number(matched.systemQty);
                    return { ...prev, [matched.id]: current + 1 };
                  });
                  toast.success(`Qty fisik ${matched.item.sku} (${matched.bin.code}) ditambah +1.`);
                  window.setTimeout(() => {
                    setLastScannedItemId((curr) => (curr === matched.id ? null : curr));
                  }, 1800);
                }}
              />
            ) : null}
            <div className="overflow-x-auto rounded-lg border border-slate-200">
              <table className="w-full text-left text-sm">
                <thead className="bg-slate-50 text-xs uppercase text-slate-500">
                  <tr>
                    <th className="px-3 py-2">Bin & Item</th>
                    <th className="px-3 py-2 text-right">Qty Sistem</th>
                    <th className="px-3 py-2 text-right">Qty Fisik</th>
                    <th className="px-3 py-2 text-right">Selisih</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {(activeSt.items ?? []).map((it) => {
                    const sys = Number(it.systemQty);
                    const phys = counts[it.id] ?? sys;
                    const diff = activeSt.status === 'APPROVED' ? Number(it.varianceQty ?? 0) : phys - sys;
                    return (
                      <tr
                        key={it.id}
                        className={lastScannedItemId === it.id ? 'bg-emerald-50/70 transition-colors' : 'transition-colors'}
                      >
                        <td className="px-3 py-2">
                          <p className="font-medium text-slate-900">
                            {it.bin.code} — {it.item.name}
                          </p>
                          <p className="font-mono text-xs text-slate-500">
                            {it.item.sku}
                            {it.batchNo ? ` • Batch: ${it.batchNo}` : ''}
                            {it.vinNo ? ` • VIN: ${it.vinNo}` : ''}
                          </p>
                        </td>
                        <td className="px-3 py-2 text-right">{formatNumberID(sys)}</td>
                        <td className="px-3 py-2 text-right">
                          {activeSt.status === 'APPROVED' ? (
                            formatNumberID(it.physicalQty ?? sys)
                          ) : (
                            <Input
                              type="number"
                              min="0"
                              step="any"
                              className="ml-auto w-24 text-right"
                              value={phys}
                              onChange={(e) =>
                                setCounts((prev) => ({ ...prev, [it.id]: Number(e.target.value) }))
                              }
                            />
                          )}
                        </td>
                        <td
                          className={`px-3 py-2 text-right font-semibold ${
                            diff < 0 ? 'text-red-600' : diff > 0 ? 'text-emerald-600' : 'text-slate-500'
                          }`}
                        >
                          {diff > 0 ? `+${formatNumberID(diff)}` : formatNumberID(diff)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            <div className="flex flex-wrap justify-end gap-2">
              {canUpdate && activeSt.status !== 'APPROVED' ? (
                <>
                  <Button
                    variant="outline"
                    onClick={() => saveCountsMutation.mutate(true)}
                    disabled={saveCountsMutation.isPending}
                  >
                    Simpan Hitungan
                  </Button>
                  <Button
                    onClick={() => approveMutation.mutate(activeSt.id)}
                    disabled={approveMutation.isPending}
                  >
                    {approveMutation.isPending ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <CheckCircle2 className="h-4 w-4" />
                    )}
                    Approve & Sesuaikan Stok
                  </Button>
                </>
              ) : null}
              <Button variant="outline" onClick={() => setActiveId(null)}>
                Tutup
              </Button>
            </div>
          </div>
        )}
      </Dialog>
    </div>
  );
}
