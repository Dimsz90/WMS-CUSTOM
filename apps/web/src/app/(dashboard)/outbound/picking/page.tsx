'use client';

import * as React from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { ColumnDef } from '@tanstack/react-table';
import { CheckCircle2, Layers, Loader2, Package, Plus, ScanBarcode } from 'lucide-react';
import { toast } from 'sonner';
import { PickListStatusEnum, type PickListStatusValue } from '@wms/shared';
import { BarcodeScanInput, triggerScanHaptic } from '@/components/shared/barcode-scanner';
import { DataTable } from '@/components/shared/data-table';
import { PageHeader } from '@/components/shared/page-header';
import { AsyncSearchableSelect } from '@/components/ui/async-searchable-select';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select } from '@/components/ui/select';
import { useAuth } from '@/hooks/use-auth';
import { apiClient, ApiError } from '@/lib/api-client';
import { formatDateTimeID, formatNumberID } from '@/lib/utils';

interface PickListLine {
  id: string;
  batchNo: string;
  vinNo: string;
  qtyTarget: string | number;
  qtyPicked: string | number;
  verifiedScan: boolean;
  item: { id: string; sku: string; barcode?: string | null; name: string };
  bin: { code: string; zone: string | null; pickSequence: number; warehouse: { code: string } };
}

interface PickListRecord {
  id: string;
  pickNumber: string;
  status: PickListStatusValue;
  packageCount: number | null;
  totalWeightKg: string | number | null;
  createdAt: string;
  wave: { id: string; waveNumber: string } | null;
  salesOrder: { id: string; soNumber: string; customer: { name: string } } | null;
  workOrder: {
    id: string;
    woNumber: string;
    customer: { name: string };
    itemUnit?: { vinNo: string } | null;
    mechanic?: { fullName: string } | null;
  } | null;
  items: PickListLine[];
}

const PL_BADGE: Record<PickListStatusValue, 'secondary' | 'warning' | 'default' | 'success' | 'destructive'> = {
  OPEN: 'secondary',
  PICKING: 'warning',
  PICKED: 'default',
  PACKED: 'success',
  CANCELLED: 'destructive',
};

export default function OutboundPickingPage() {
  const queryClient = useQueryClient();
  const { hasAnyPermission } = useAuth();
  const canUpdate = hasAnyPermission(['workshop:update', 'outbound:update', 'inventory:update']);

  const [page, setPage] = React.useState(1);
  const [search, setSearch] = React.useState('');
  const [statusFilter, setStatusFilter] = React.useState('');
  const [sourceFilter, setSourceFilter] = React.useState<'' | 'WO' | 'SO'>('WO');

  const [createOpen, setCreateOpen] = React.useState(false);
  const [createSource, setCreateSource] = React.useState<'WO' | 'SO'>('WO');
  const [woId, setWoId] = React.useState('');
  const [soId, setSoId] = React.useState('');

  const [waveOpen, setWaveOpen] = React.useState(false);
  const [waveSource, setWaveSource] = React.useState<'WO' | 'SO'>('WO');
  const [waveIds, setWaveIds] = React.useState<Array<{ id: string; label: string }>>([]);
  const [wavePickVal, setWavePickVal] = React.useState('');

  const [activeId, setActiveId] = React.useState<string | null>(null);
  const [packageCount, setPackageCount] = React.useState('1');
  const [totalWeightKg, setTotalWeightKg] = React.useState('');

  const listQuery = useQuery({
    queryKey: ['pick-lists', { page, search, statusFilter, sourceFilter }],
    queryFn: () =>
      apiClient.getPaginated<PickListRecord>('/picking/pick-lists', {
        page,
        limit: 20,
        search: search || undefined,
        status: statusFilter || undefined,
        source: sourceFilter || undefined,
      }),
  });

  const detailQuery = useQuery({
    queryKey: ['pick-lists', 'detail', activeId],
    queryFn: () => apiClient.get<PickListRecord>(`/picking/pick-lists/${activeId}`),
    enabled: Boolean(activeId),
  });

  const createMutation = useMutation({
    mutationFn: () =>
      apiClient.post(
        '/picking/pick-lists',
        createSource === 'WO' ? { woId } : { soId },
      ),
    onSuccess: () => {
      toast.success('Pick List dibuat (urutan FEFO & rute bin).');
      queryClient.invalidateQueries({ queryKey: ['pick-lists'] });
      setCreateOpen(false);
      setWoId('');
      setSoId('');
    },
    onError: (err) => toast.error(err instanceof ApiError ? err.message : 'Gagal membuat Pick List.'),
  });

  const waveMutation = useMutation({
    mutationFn: () =>
      apiClient.post(
        '/picking/waves',
        waveSource === 'WO'
          ? { woIds: waveIds.map((x) => x.id) }
          : { soIds: waveIds.map((x) => x.id) },
      ),
    onSuccess: () => {
      toast.success('Wave picking dibuat.');
      queryClient.invalidateQueries({ queryKey: ['pick-lists'] });
      setWaveOpen(false);
      setWaveIds([]);
    },
    onError: (err) => toast.error(err instanceof ApiError ? err.message : 'Gagal membuat wave.'),
  });

  const scanMutation = useMutation({
    mutationFn: (code: string) =>
      apiClient.post<PickListRecord>(`/picking/pick-lists/${activeId}/scan`, { code, qty: 1 }),
    onSuccess: () => {
      triggerScanHaptic('success');
      toast.success('Item terverifikasi.');
      queryClient.invalidateQueries({ queryKey: ['pick-lists'] });
    },
    onError: (err) => {
      triggerScanHaptic('error');
      toast.error(err instanceof ApiError ? err.message : 'Kode tidak cocok.');
    },
  });

  const packMutation = useMutation({
    mutationFn: () =>
      apiClient.post(`/picking/pick-lists/${activeId}/pack`, {
        packageCount: Number(packageCount) || 1,
        totalWeightKg: totalWeightKg.trim() !== '' ? Number(totalWeightKg) : null,
      }),
    onSuccess: () => {
      toast.success('Packing selesai & part diserahkan.');
      queryClient.invalidateQueries({ queryKey: ['pick-lists'] });
      queryClient.invalidateQueries({ queryKey: ['work-orders'] });
      queryClient.invalidateQueries({ queryKey: ['stock-balances'] });
      setActiveId(null);
    },
    onError: (err) => toast.error(err instanceof ApiError ? err.message : 'Gagal menyelesaikan packing.'),
  });

  const columns: ColumnDef<PickListRecord>[] = [
    {
      accessorKey: 'pickNumber',
      header: 'Pick List / Referensi',
      cell: ({ row }) => {
        const wo = row.original.workOrder;
        const so = row.original.salesOrder;
        return (
          <div>
            <div className="flex items-center gap-1.5">
              <span className="font-mono font-semibold text-slate-900">{row.original.pickNumber}</span>
              <Badge variant={wo ? 'default' : 'secondary'}>{wo ? 'WO' : 'SO'}</Badge>
            </div>
            <p className="font-mono text-xs text-slate-500">
              {wo
                ? `${wo.woNumber} · ${wo.customer.name}`
                : so
                  ? `${so.soNumber} · ${so.customer.name}`
                  : '—'}
            </p>
          </div>
        );
      },
    },
    {
      id: 'wave',
      header: 'Wave',
      cell: ({ row }) => (
        <span className="font-mono text-xs text-slate-600">{row.original.wave?.waveNumber ?? '—'}</span>
      ),
    },
    {
      id: 'progress',
      header: 'Progres',
      cell: ({ row }) => {
        const target = row.original.items.reduce((s, i) => s + Number(i.qtyTarget), 0);
        const picked = row.original.items.reduce((s, i) => s + Number(i.qtyPicked), 0);
        return (
          <span className="font-mono text-xs tabular-nums">
            {formatNumberID(picked)} / {formatNumberID(target)}
          </span>
        );
      },
    },
    {
      id: 'pack',
      header: 'Packing',
      cell: ({ row }) =>
        row.original.packageCount ? (
          <span className="text-xs text-slate-700">
            {row.original.packageCount} koli
            {row.original.totalWeightKg ? ` · ${row.original.totalWeightKg} kg` : ''}
          </span>
        ) : (
          <span className="text-xs text-slate-400">—</span>
        ),
    },
    {
      accessorKey: 'status',
      header: 'Status',
      cell: ({ row }) => <Badge variant={PL_BADGE[row.original.status]}>{row.original.status}</Badge>,
    },
    {
      id: 'actions',
      header: 'Aksi',
      cell: ({ row }) => (
        <Button size="sm" variant="outline" onClick={() => setActiveId(row.original.id)}>
          <ScanBarcode className="h-3.5 w-3.5" />
          {row.original.status === 'PACKED' ? 'Lihat' : 'Pick / Pack'}
        </Button>
      ),
    },
  ];

  const activePl = detailQuery.data;
  const activeRefLabel = activePl?.workOrder
    ? `${activePl.workOrder.woNumber} · ${activePl.workOrder.customer.name}`
    : activePl?.salesOrder
      ? `${activePl.salesOrder.soNumber} · ${activePl.salesOrder.customer.name}`
      : '';

  return (
    <div className="space-y-4">
      <PageHeader
        title="Pick & Pack"
        actions={
          canUpdate ? (
            <>
              <Button variant="outline" size="sm" onClick={() => setWaveOpen(true)}>
                <Layers className="h-4 w-4" />
                Buat Wave
              </Button>
              <Button size="sm" onClick={() => setCreateOpen(true)}>
                <Plus className="h-4 w-4" />
                Buat Pick List
              </Button>
            </>
          ) : null
        }
      />

      <div className="flex items-center gap-1 border-b border-slate-200">
        {(
          [
            { key: 'WO', label: 'Work Order' },
            { key: 'SO', label: 'Sales Order' },
            { key: '', label: 'Semua' },
          ] as const
        ).map((t) => (
          <button
            key={t.key}
            type="button"
            onClick={() => {
              setSourceFilter(t.key);
              setPage(1);
            }}
            className={`border-b-2 px-3 py-2 text-sm font-medium cursor-pointer ${
              sourceFilter === t.key
                ? 'border-slate-900 text-slate-900'
                : 'border-transparent text-slate-500 hover:text-slate-800'
            }`}
          >
            {t.label}
          </button>
        ))}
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
        searchPlaceholder="Cari No. Pick List, WO, SO, lokasi..."
        page={page}
        onPageChange={setPage}
        filters={
          <Select
            value={statusFilter}
            onChange={(e) => {
              setStatusFilter(e.target.value);
              setPage(1);
            }}
            className="w-36"
          >
            <option value="">Semua Status</option>
            {PickListStatusEnum.options.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </Select>
        }
      />

      <Dialog open={createOpen} onOpenChange={setCreateOpen} title="Buat Pick List">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            createMutation.mutate();
          }}
          className="space-y-4"
        >
          <div className="inline-flex rounded-md border border-slate-200 bg-slate-50 p-0.5 text-xs">
            <button
              type="button"
              onClick={() => setCreateSource('WO')}
              className={`rounded px-3 py-1 font-medium cursor-pointer ${
                createSource === 'WO' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
              }`}
            >
              Work Order (WO)
            </button>
            <button
              type="button"
              onClick={() => setCreateSource('SO')}
              className={`rounded px-3 py-1 font-medium cursor-pointer ${
                createSource === 'SO' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
              }`}
            >
              Sales Order (SO)
            </button>
          </div>

          {createSource === 'WO' ? (
            <div>
              <Label>Work Order (Menunggu Part) *</Label>
              <AsyncSearchableSelect<{ id: string; woNumber: string; customer: { name: string } }>
                value={woId}
                onChange={(v) => setWoId(v)}
                endpoint="/work-orders"
                extraParams={{ status: 'WAITING_PARTS' }}
                placeholder="Pilih WO..."
                required
                mapOption={(w) => ({ value: w.id, label: w.woNumber, sublabel: w.customer.name })}
              />
            </div>
          ) : (
            <div>
              <Label>Sales Order *</Label>
              <AsyncSearchableSelect<{ id: string; soNumber: string; customer: { name: string } }>
                value={soId}
                onChange={(v) => setSoId(v)}
                endpoint="/sales-orders"
                placeholder="Pilih SO..."
                required
                mapOption={(s) => ({ value: s.id, label: s.soNumber, sublabel: s.customer.name })}
              />
            </div>
          )}

          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setCreateOpen(false)}>
              Batal
            </Button>
            <Button type="submit" disabled={createMutation.isPending}>
              {createMutation.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
              Buat
            </Button>
          </div>
        </form>
      </Dialog>

      <Dialog open={waveOpen} onOpenChange={setWaveOpen} title="Buat Wave Picking">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            waveMutation.mutate();
          }}
          className="space-y-4"
        >
          <div className="inline-flex rounded-md border border-slate-200 bg-slate-50 p-0.5 text-xs">
            <button
              type="button"
              onClick={() => {
                setWaveSource('WO');
                setWaveIds([]);
              }}
              className={`rounded px-3 py-1 font-medium cursor-pointer ${
                waveSource === 'WO' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
              }`}
            >
              Work Order (WO)
            </button>
            <button
              type="button"
              onClick={() => {
                setWaveSource('SO');
                setWaveIds([]);
              }}
              className={`rounded px-3 py-1 font-medium cursor-pointer ${
                waveSource === 'SO' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
              }`}
            >
              Sales Order (SO)
            </button>
          </div>

          <div>
            <Label>{waveSource === 'WO' ? 'Tambah Work Order' : 'Tambah Sales Order'}</Label>
            {waveSource === 'WO' ? (
              <AsyncSearchableSelect<{ id: string; woNumber: string; customer: { name: string } }>
                value={wavePickVal}
                onChange={(v, item) => {
                  setWavePickVal('');
                  if (v && item && !waveIds.some((x) => x.id === v)) {
                    setWaveIds((prev) => [...prev, { id: v, label: `${item.woNumber} (${item.customer.name})` }]);
                  }
                }}
                endpoint="/work-orders"
                extraParams={{ status: 'WAITING_PARTS' }}
                placeholder="Pilih WO..."
                mapOption={(w) => ({ value: w.id, label: w.woNumber, sublabel: w.customer.name })}
              />
            ) : (
              <AsyncSearchableSelect<{ id: string; soNumber: string; customer: { name: string } }>
                value={wavePickVal}
                onChange={(v, item) => {
                  setWavePickVal('');
                  if (v && item && !waveIds.some((x) => x.id === v)) {
                    setWaveIds((prev) => [...prev, { id: v, label: `${item.soNumber} (${item.customer.name})` }]);
                  }
                }}
                endpoint="/sales-orders"
                placeholder="Pilih SO..."
                mapOption={(s) => ({ value: s.id, label: s.soNumber, sublabel: s.customer.name })}
              />
            )}

            {waveIds.length > 0 ? (
              <div className="mt-2 flex flex-wrap gap-1.5">
                {waveIds.map((w) => (
                  <Badge key={w.id} variant="secondary">
                    {w.label}
                  </Badge>
                ))}
              </div>
            ) : null}
          </div>

          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setWaveOpen(false)}>
              Batal
            </Button>
            <Button type="submit" disabled={waveMutation.isPending || waveIds.length === 0}>
              {waveMutation.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
              Buat Wave ({waveIds.length})
            </Button>
          </div>
        </form>
      </Dialog>

      <Dialog
        open={Boolean(activeId)}
        onOpenChange={(open) => {
          if (!open) setActiveId(null);
        }}
        title={activePl ? `${activePl.pickNumber} · ${activePl.workOrder?.woNumber ?? activePl.salesOrder?.soNumber ?? ''}` : 'Pick List'}
        maxWidthClassName="max-w-3xl"
      >
        {detailQuery.isLoading || !activePl ? (
          <div className="flex justify-center py-8">
            <Loader2 className="h-5 w-5 animate-spin text-slate-400" />
          </div>
        ) : (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
              <span>
                {activeRefLabel} · {formatDateTimeID(activePl.createdAt)}
              </span>
              <Badge variant={PL_BADGE[activePl.status]}>{activePl.status}</Badge>
            </div>

            {canUpdate && activePl.status !== 'PACKED' && activePl.status !== 'CANCELLED' ? (
              <BarcodeScanInput
                label="Verifikasi Scan Item"
                autoFocus
                compact
                continuous
                allowSoftKeyboardToggle
                placeholder="Scan SKU, barcode, batch, atau VIN..."
                onScan={(code) => scanMutation.mutate(code)}
              />
            ) : null}

            <div className="overflow-x-auto rounded-lg border border-slate-200">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-200 bg-slate-50 font-medium text-slate-500">
                  <tr>
                    <th className="px-3 py-2">Rute / Bin</th>
                    <th className="px-3 py-2">Item</th>
                    <th className="px-3 py-2">Batch / VIN</th>
                    <th className="px-3 py-2 text-right">Target</th>
                    <th className="px-3 py-2 text-right">Picked</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {activePl.items.map((line) => {
                    const done = Number(line.qtyPicked) >= Number(line.qtyTarget);
                    return (
                      <tr key={line.id} className={done ? 'bg-emerald-50/50' : ''}>
                        <td className="px-3 py-2 font-mono font-medium text-slate-900">
                          {line.bin.warehouse.code}/{line.bin.code}
                          {line.bin.zone ? <span className="ml-1 text-slate-500">({line.bin.zone})</span> : null}
                        </td>
                        <td className="px-3 py-2">
                          <p className="font-mono font-semibold text-slate-900">{line.item.sku}</p>
                          <p className="text-slate-600">{line.item.name}</p>
                        </td>
                        <td className="px-3 py-2 font-mono text-slate-600">
                          {line.vinNo || line.batchNo || '—'}
                        </td>
                        <td className="px-3 py-2 text-right font-mono tabular-nums">
                          {formatNumberID(line.qtyTarget)}
                        </td>
                        <td className="px-3 py-2 text-right font-mono font-semibold tabular-nums">
                          <span className={done ? 'text-emerald-700' : 'text-slate-900'}>
                            {formatNumberID(line.qtyPicked)}
                          </span>
                          {line.verifiedScan ? (
                            <CheckCircle2 className="ml-1 inline h-3.5 w-3.5 text-emerald-600" />
                          ) : null}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {canUpdate && activePl.status === 'PICKED' ? (
              <div className="flex flex-wrap items-end justify-between gap-3 border-t border-slate-200 pt-3">
                <div className="flex items-end gap-2">
                  <div className="w-28">
                    <Label>Jumlah Koli</Label>
                    <Input
                      type="number"
                      min="1"
                      value={packageCount}
                      onChange={(e) => setPackageCount(e.target.value)}
                    />
                  </div>
                  <div className="w-32">
                    <Label>Berat Total (kg)</Label>
                    <Input
                      type="number"
                      min="0"
                      step="0.01"
                      value={totalWeightKg}
                      onChange={(e) => setTotalWeightKg(e.target.value)}
                      placeholder="Otomatis"
                    />
                  </div>
                </div>
                <Button onClick={() => packMutation.mutate()} disabled={packMutation.isPending}>
                  {packMutation.isPending ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Package className="h-4 w-4" />
                  )}
                  {activePl.workOrder ? 'Selesai Packing & Serahkan ke WO' : 'Selesai Packing'}
                </Button>
              </div>
            ) : null}
          </div>
        )}
      </Dialog>
    </div>
  );
}
