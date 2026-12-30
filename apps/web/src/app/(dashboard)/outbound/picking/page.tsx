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
  salesOrder: { id: string; soNumber: string; customer: { name: string } };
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
  const { hasPermission } = useAuth();
  const canUpdate = hasPermission('outbound:update');

  const [page, setPage] = React.useState(1);
  const [search, setSearch] = React.useState('');
  const [statusFilter, setStatusFilter] = React.useState('');

  const [createOpen, setCreateOpen] = React.useState(false);
  const [soId, setSoId] = React.useState('');
  const [waveOpen, setWaveOpen] = React.useState(false);
  const [waveSoIds, setWaveSoIds] = React.useState<string[]>([]);
  const [wavePickSo, setWavePickSo] = React.useState('');

  const [activeId, setActiveId] = React.useState<string | null>(null);
  const [packageCount, setPackageCount] = React.useState('1');
  const [totalWeightKg, setTotalWeightKg] = React.useState('');

  const listQuery = useQuery({
    queryKey: ['pick-lists', { page, search, statusFilter }],
    queryFn: () =>
      apiClient.getPaginated<PickListRecord>('/picking/pick-lists', {
        page,
        limit: 20,
        search: search || undefined,
        status: statusFilter || undefined,
      }),
  });

  const detailQuery = useQuery({
    queryKey: ['pick-lists', 'detail', activeId],
    queryFn: () => apiClient.get<PickListRecord>(`/picking/pick-lists/${activeId}`),
    enabled: Boolean(activeId),
  });

  const createMutation = useMutation({
    mutationFn: () => apiClient.post('/picking/pick-lists', { soId }),
    onSuccess: () => {
      toast.success('Pick List dibuat (urutan FEFO & rute bin).');
      queryClient.invalidateQueries({ queryKey: ['pick-lists'] });
      setCreateOpen(false);
      setSoId('');
    },
    onError: (err) => toast.error(err instanceof ApiError ? err.message : 'Gagal membuat Pick List.'),
  });

  const waveMutation = useMutation({
    mutationFn: () => apiClient.post('/picking/waves', { soIds: waveSoIds }),
    onSuccess: () => {
      toast.success('Wave picking dibuat.');
      queryClient.invalidateQueries({ queryKey: ['pick-lists'] });
      setWaveOpen(false);
      setWaveSoIds([]);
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
      toast.success('Packing selesai.');
      queryClient.invalidateQueries({ queryKey: ['pick-lists'] });
      setActiveId(null);
    },
    onError: (err) => toast.error(err instanceof ApiError ? err.message : 'Gagal menyelesaikan packing.'),
  });

  const columns: ColumnDef<PickListRecord>[] = [
    {
      accessorKey: 'pickNumber',
      header: 'Pick List / SO',
      cell: ({ row }) => (
        <div>
          <p className="font-mono font-semibold text-slate-900">{row.original.pickNumber}</p>
          <p className="font-mono text-xs text-slate-500">
            {row.original.salesOrder.soNumber} · {row.original.salesOrder.customer.name}
          </p>
        </div>
      ),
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
        searchPlaceholder="Cari No. Pick List, SO, pelanggan..."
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
          <div>
            <Label>Tambah Sales Order</Label>
            <div className="flex gap-2">
              <div className="flex-1">
                <AsyncSearchableSelect<{ id: string; soNumber: string; customer: { name: string } }>
                  value={wavePickSo}
                  onChange={(v) => {
                    setWavePickSo('');
                    if (v && !waveSoIds.includes(v)) {
                      setWaveSoIds((prev) => [...prev, v]);
                    }
                  }}
                  endpoint="/sales-orders"
                  placeholder="Pilih SO..."
                  mapOption={(s) => ({ value: s.id, label: s.soNumber, sublabel: s.customer.name })}
                />
              </div>
            </div>
            {waveSoIds.length > 0 ? (
              <p className="mt-2 text-xs text-slate-600">{waveSoIds.length} SO dipilih.</p>
            ) : null}
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setWaveOpen(false)}>
              Batal
            </Button>
            <Button type="submit" disabled={waveMutation.isPending || waveSoIds.length === 0}>
              {waveMutation.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
              Buat Wave
            </Button>
          </div>
        </form>
      </Dialog>

      <Dialog
        open={Boolean(activeId)}
        onOpenChange={(open) => {
          if (!open) setActiveId(null);
        }}
        title={activePl ? `${activePl.pickNumber} · ${activePl.salesOrder.soNumber}` : 'Pick List'}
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
                {activePl.salesOrder.customer.name} · {formatDateTimeID(activePl.createdAt)}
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
                  Selesai Packing
                </Button>
              </div>
            ) : null}
          </div>
        )}
      </Dialog>
    </div>
  );
}
