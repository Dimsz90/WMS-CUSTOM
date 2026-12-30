'use client';

import * as React from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { ColumnDef } from '@tanstack/react-table';
import { CheckCircle2, ClipboardEdit, Loader2, Plus, Snowflake } from 'lucide-react';
import { toast } from 'sonner';
import { StocktakeStatusEnum, type StocktakeStatusValue } from '@wms/shared';
import { BarcodeScanInput, triggerScanHaptic } from '@/components/shared/barcode-scanner';
import { DataTable } from '@/components/shared/data-table';
import { PageHeader } from '@/components/shared/page-header';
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

  const [activeTab, setActiveTab] = React.useState<'list' | 'cycle'>('list');
  const [cycleWarehouseId, setCycleWarehouseId] = React.useState('');
  const [policyDraft, setPolicyDraft] = React.useState({ A: 30, B: 90, C: 180 });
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
    enabled: createOpen || activeTab === 'cycle',
  });

  const cycleDueQuery = useQuery({
    queryKey: ['stocktakes-cycle-due', cycleWarehouseId],
    queryFn: () =>
      apiClient.get<{
        policy: { A: number; B: number; C: number };
        dueItems: Array<{
          itemId: string;
          sku: string;
          name: string;
          uomCode: string;
          abcClass: 'A' | 'B' | 'C';
          totalQty: number;
          binCount: number;
          daysSinceLastCount: number | null;
          intervalDays: number;
        }>;
      }>('/stocktakes/cycle-due', { warehouseId: cycleWarehouseId || undefined }),
    enabled: activeTab === 'cycle',
  });

  React.useEffect(() => {
    if (cycleDueQuery.data?.policy) {
      setPolicyDraft(cycleDueQuery.data.policy);
    }
  }, [cycleDueQuery.data?.policy]);

  const recalcAbcMutation = useMutation({
    mutationFn: () => apiClient.post('/stocktakes/recalculate-abc'),
    onSuccess: () => {
      toast.success('Klasifikasi ABC diperbarui.');
      queryClient.invalidateQueries({ queryKey: ['stocktakes-cycle-due'] });
    },
    onError: (err) => toast.error(err instanceof ApiError ? err.message : 'Gagal hitung ABC.'),
  });

  const savePolicyMutation = useMutation({
    mutationFn: () => apiClient.put('/stocktakes/cycle-policy', policyDraft),
    onSuccess: () => {
      toast.success('Interval cycle count disimpan.');
      queryClient.invalidateQueries({ queryKey: ['stocktakes-cycle-due'] });
    },
    onError: (err) => toast.error(err instanceof ApiError ? err.message : 'Gagal simpan interval.'),
  });

  const generateCycleMutation = useMutation({
    mutationFn: () =>
      apiClient.post('/stocktakes/generate-cycle', {
        warehouseId: cycleWarehouseId,
        maxItems: 50,
        freezeBins: false,
      }),
    onSuccess: () => {
      toast.success('Cycle Count dibuat.');
      queryClient.invalidateQueries({ queryKey: ['stocktakes'] });
      queryClient.invalidateQueries({ queryKey: ['stocktakes-cycle-due'] });
      setActiveTab('list');
    },
    onError: (err) => toast.error(err instanceof ApiError ? err.message : 'Gagal membuat Cycle Count.'),
  });

  const createMutation = useMutation({
    mutationFn: () =>
      apiClient.post<StocktakeRecord>('/stocktakes', {
        warehouseId,
        freezeBins,
        notes: notes || null,
      }),
    onSuccess: () => {
      toast.success('Stocktake dibuat.');
      queryClient.invalidateQueries({ queryKey: ['stocktakes'] });
      setCreateOpen(false);
      setNotes('');
    },
    onError: (err) => toast.error(err instanceof ApiError ? err.message : 'Gagal membuat stocktake.'),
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
      toast.success('Hitungan disimpan.');
      queryClient.invalidateQueries({ queryKey: ['stocktakes'] });
    },
    onError: (err) => toast.error(err instanceof ApiError ? err.message : 'Gagal menyimpan hitungan.'),
  });

  const approveMutation = useMutation({
    mutationFn: (id: string) => apiClient.post(`/stocktakes/${id}/approve`),
    onSuccess: () => {
      toast.success('Stocktake disetujui.');
      queryClient.invalidateQueries({ queryKey: ['stocktakes'] });
      queryClient.invalidateQueries({ queryKey: ['stock-balances'] });
      setActiveId(null);
    },
    onError: (err) => toast.error(err instanceof ApiError ? err.message : 'Gagal menyetujui stocktake.'),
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
          return <span className="text-xs text-slate-500">Tanpa Freeze</span>;
        }
        if (row.original.status === 'APPROVED') {
          return <Badge variant="success">Dibuka</Badge>;
        }
        return (
          <Badge variant="warning">
            <Snowflake className="mr-1 h-3 w-3" />
            Dibekukan
          </Badge>
        );
      },
    },
    {
      id: 'itemsCount',
      header: 'Baris',
      cell: ({ row }) => (
        <span className="text-sm tabular-nums text-slate-700">{row.original._count?.items ?? 0}</span>
      ),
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
          {row.original.status === 'APPROVED' ? 'Lihat' : 'Hitung'}
        </Button>
      ),
    },
  ];

  const activeSt = detailQuery.data;

  return (
    <div className="space-y-4">
      <PageHeader
        title="Stocktake"
        actions={
          canCreate ? (
            <Button size="sm" onClick={() => setCreateOpen(true)}>
              <Plus className="h-4 w-4" />
              Mulai Stocktake
            </Button>
          ) : null
        }
      />

      <div className="flex items-center gap-1 border-b border-slate-200">
        <button
          type="button"
          onClick={() => setActiveTab('list')}
          className={`border-b-2 px-3 py-2 text-sm font-medium cursor-pointer ${
            activeTab === 'list' ? 'border-slate-900 text-slate-900' : 'border-transparent text-slate-500 hover:text-slate-800'
          }`}
        >
          Daftar Stocktake
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('cycle')}
          className={`border-b-2 px-3 py-2 text-sm font-medium cursor-pointer ${
            activeTab === 'cycle' ? 'border-slate-900 text-slate-900' : 'border-transparent text-slate-500 hover:text-slate-800'
          }`}
        >
          Cycle Count (ABC)
        </button>
      </div>

      {activeTab === 'cycle' ? (
        <div className="space-y-4">
          <div className="flex flex-wrap items-end justify-between gap-3 rounded-lg border border-slate-200 bg-white p-4">
            <div className="flex flex-wrap items-end gap-2.5">
              <div>
                <Label>Gudang</Label>
                <Select
                  value={cycleWarehouseId}
                  onChange={(e) => setCycleWarehouseId(e.target.value)}
                  className="w-48"
                >
                  <option value="">Semua gudang</option>
                  {(warehousesQuery.data?.data ?? []).map((w) => (
                    <option key={w.id} value={w.id}>
                      {w.code} — {w.name}
                    </option>
                  ))}
                </Select>
              </div>
              <div className="w-20">
                <Label>A (hari)</Label>
                <Input
                  type="number"
                  min="1"
                  value={policyDraft.A}
                  onChange={(e) => setPolicyDraft((p) => ({ ...p, A: Number(e.target.value) }))}
                />
              </div>
              <div className="w-20">
                <Label>B (hari)</Label>
                <Input
                  type="number"
                  min="1"
                  value={policyDraft.B}
                  onChange={(e) => setPolicyDraft((p) => ({ ...p, B: Number(e.target.value) }))}
                />
              </div>
              <div className="w-20">
                <Label>C (hari)</Label>
                <Input
                  type="number"
                  min="1"
                  value={policyDraft.C}
                  onChange={(e) => setPolicyDraft((p) => ({ ...p, C: Number(e.target.value) }))}
                />
              </div>
              {canUpdate ? (
                <Button variant="outline" size="sm" onClick={() => savePolicyMutation.mutate()}>
                  Simpan Interval
                </Button>
              ) : null}
            </div>

            <div className="flex items-center gap-2">
              {canUpdate ? (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => recalcAbcMutation.mutate()}
                  disabled={recalcAbcMutation.isPending}
                >
                  Hitung Ulang ABC
                </Button>
              ) : null}
              {canCreate ? (
                <Button
                  size="sm"
                  onClick={() => generateCycleMutation.mutate()}
                  disabled={!cycleWarehouseId || generateCycleMutation.isPending}
                >
                  Buat Cycle Count
                </Button>
              ) : null}
            </div>
          </div>

          <div className="overflow-hidden rounded-lg border border-slate-200 bg-white">
            {(cycleDueQuery.data?.dueItems ?? []).length === 0 ? (
              <p className="py-8 text-center text-xs text-slate-500">
                Tidak ada item jatuh tempo cycle count.
              </p>
            ) : (
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-200 bg-slate-50 font-medium text-slate-600">
                  <tr>
                    <th className="px-3.5 py-2.5">Item</th>
                    <th className="px-3.5 py-2.5">Kelas ABC</th>
                    <th className="px-3.5 py-2.5 text-right">Qty</th>
                    <th className="px-3.5 py-2.5 text-right">Interval</th>
                    <th className="px-3.5 py-2.5 text-right">Terakhir Dihitung</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {(cycleDueQuery.data?.dueItems ?? []).map((it) => (
                    <tr key={it.itemId}>
                      <td className="px-3.5 py-2.5">
                        <p className="font-mono font-semibold text-slate-900">{it.sku}</p>
                        <p className="text-slate-600">{it.name}</p>
                      </td>
                      <td className="px-3.5 py-2.5">
                        <Badge variant={it.abcClass === 'A' ? 'destructive' : it.abcClass === 'B' ? 'warning' : 'secondary'}>
                          Kelas {it.abcClass}
                        </Badge>
                      </td>
                      <td className="px-3.5 py-2.5 text-right font-mono tabular-nums">
                        {formatNumberID(it.totalQty)} {it.uomCode}
                      </td>
                      <td className="px-3.5 py-2.5 text-right font-mono text-slate-600">
                        {it.intervalDays} hari
                      </td>
                      <td className="px-3.5 py-2.5 text-right text-slate-600">
                        {it.daysSinceLastCount === null ? 'Belum pernah' : `${it.daysSinceLastCount} hari lalu`}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </div>
      ) : (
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
        searchPlaceholder="Cari nomor stocktake…"
        page={page}
        onPageChange={setPage}
        emptyTitle="Belum ada stocktake."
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
      )}

      <Dialog open={createOpen} onOpenChange={setCreateOpen} title="Buat Stocktake">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            createMutation.mutate();
          }}
          className="space-y-4"
        >
          <div>
            <Label>Gudang *</Label>
            <Select value={warehouseId} onChange={(e) => setWarehouseId(e.target.value)} required>
              <option value="">Pilih gudang…</option>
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
            Bekukan bin selama penghitungan
          </label>
          <div>
            <Label>Catatan</Label>
            <Input value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Contoh: Cycle count bulanan" />
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setCreateOpen(false)}>
              Batal
            </Button>
            <Button type="submit" disabled={createMutation.isPending}>
              {createMutation.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
              Mulai
            </Button>
          </div>
        </form>
      </Dialog>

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
                label="Scan Barcode"
                autoFocus
                compact
                continuous
                allowSoftKeyboardToggle
                scanStatusText={`Scan: ${sessionScanCount}`}
                placeholder="SKU, VIN, atau batch…"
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
                    toast.error(`Kode "${code}" tidak ditemukan.`);
                    return;
                  }
                  triggerScanHaptic('success');
                  setSessionScanCount((c) => c + 1);
                  setLastScannedItemId(matched.id);
                  setCounts((prev) => {
                    const current = prev[matched.id] ?? Number(matched.systemQty);
                    return { ...prev, [matched.id]: current + 1 };
                  });
                  toast.success(`${matched.item.sku} (${matched.bin.code}) +1`);
                  window.setTimeout(() => {
                    setLastScannedItemId((curr) => (curr === matched.id ? null : curr));
                  }, 1800);
                }}
              />
            ) : null}
            <div className="overflow-x-auto rounded-lg border border-slate-200">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
                  <tr>
                    <th className="px-3 py-2">Bin / Item</th>
                    <th className="px-3 py-2 text-right">Sistem</th>
                    <th className="px-3 py-2 text-right">Fisik</th>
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
                            {[it.item.sku, it.batchNo, it.vinNo].filter(Boolean).join(' · ')}
                          </p>
                        </td>
                        <td className="px-3 py-2 text-right tabular-nums">{formatNumberID(sys)}</td>
                        <td className="px-3 py-2 text-right tabular-nums">
                          {activeSt.status === 'APPROVED' ? (
                            formatNumberID(it.physicalQty ?? sys)
                          ) : (
                            <Input
                              type="number"
                              min="0"
                              step="any"
                              className="ml-auto w-24 text-right tabular-nums"
                              value={phys}
                              onChange={(e) =>
                                setCounts((prev) => ({ ...prev, [it.id]: Number(e.target.value) }))
                              }
                            />
                          )}
                        </td>
                        <td
                          className={`px-3 py-2 text-right font-semibold tabular-nums ${
                            diff < 0 ? 'text-rose-600' : diff > 0 ? 'text-emerald-600' : 'text-slate-500'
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
                    Setujui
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
