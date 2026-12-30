'use client';

import * as React from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { ColumnDef } from '@tanstack/react-table';
import { CheckCircle2, Loader2, PackageCheck, Plus } from 'lucide-react';
import { toast } from 'sonner';
import { AsnStatusEnum, type AsnStatusValue } from '@wms/shared';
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

interface AsnRecord {
  id: string;
  asnNumber: string;
  expectedArrival: string;
  dockDoor: string | null;
  carrierName: string | null;
  vehiclePlate: string | null;
  status: AsnStatusValue;
  arrivedAt: string | null;
  notes: string | null;
  purchase: { id: string; poNumber: string; supplier: { name: string } };
  warehouse: { id: string; code: string; name: string };
  items: Array<{
    id: string;
    qtyExpected: string | number;
    batchNo: string;
    expiryDate: string | null;
    item: { sku: string; name: string };
  }>;
}

interface PurchaseOption {
  id: string;
  poNumber: string;
  supplier: { name: string };
  items: Array<{
    id: string;
    qtyOrdered: string | number;
    qtyReceived: string | number;
    item: { id: string; sku: string; name: string };
  }>;
}

const ASN_BADGE: Record<AsnStatusValue, 'secondary' | 'default' | 'warning' | 'success' | 'destructive'> = {
  DRAFT: 'secondary',
  SCHEDULED: 'default',
  ARRIVED: 'warning',
  RECEIVING: 'warning',
  COMPLETED: 'success',
  CANCELLED: 'destructive',
};

export default function AsnDockPage() {
  const queryClient = useQueryClient();
  const { hasPermission } = useAuth();
  const canCreate = hasPermission('receiving:create');
  const canUpdate = hasPermission('receiving:update');

  const [page, setPage] = React.useState(1);
  const [search, setSearch] = React.useState('');
  const [statusFilter, setStatusFilter] = React.useState('');
  const [createOpen, setCreateOpen] = React.useState(false);

  const [purchaseId, setPurchaseId] = React.useState('');
  const [selectedPo, setSelectedPo] = React.useState<PurchaseOption | null>(null);
  const [warehouseId, setWarehouseId] = React.useState('');
  const [expectedArrival, setExpectedArrival] = React.useState(() => new Date().toISOString().slice(0, 16));
  const [dockDoor, setDockDoor] = React.useState('');
  const [carrierName, setCarrierName] = React.useState('');
  const [vehiclePlate, setVehiclePlate] = React.useState('');
  const [lineQtys, setLineQtys] = React.useState<Record<string, { qty: string; batchNo: string; expiryDate: string }>>({});

  const listQuery = useQuery({
    queryKey: ['asns', { page, search, statusFilter }],
    queryFn: () =>
      apiClient.getPaginated<AsnRecord>('/asns', {
        page,
        limit: 20,
        search: search || undefined,
        status: statusFilter || undefined,
      }),
  });

  const warehousesQuery = useQuery({
    queryKey: ['warehouses', 'asn'],
    queryFn: () => apiClient.getPaginated<{ id: string; code: string; name: string }>('/warehouses', { page: 1, limit: 100 }),
    enabled: createOpen,
  });

  const createMutation = useMutation({
    mutationFn: () => {
      const items = (selectedPo?.items ?? [])
        .map((pi) => {
          const entry = lineQtys[pi.id];
          const qty = Number(entry?.qty ?? 0);
          return {
            purchaseItemId: pi.id,
            qtyExpected: qty,
            batchNo: entry?.batchNo?.trim() || '',
            expiryDate: entry?.expiryDate ? new Date(entry.expiryDate).toISOString() : null,
          };
        })
        .filter((x) => x.qtyExpected > 0);
      if (items.length === 0) throw new Error('Isi minimal 1 item qty kedatangan.');
      return apiClient.post('/asns', {
        purchaseId,
        warehouseId,
        expectedArrival: new Date(expectedArrival).toISOString(),
        dockDoor: dockDoor || null,
        carrierName: carrierName || null,
        vehiclePlate: vehiclePlate || null,
        items,
      });
    },
    onSuccess: () => {
      toast.success('ASN dijadwalkan.');
      queryClient.invalidateQueries({ queryKey: ['asns'] });
      setCreateOpen(false);
      setPurchaseId('');
      setSelectedPo(null);
    },
    onError: (err) => toast.error(err instanceof ApiError ? err.message : err instanceof Error ? err.message : 'Gagal membuat ASN.'),
  });

  const arriveMutation = useMutation({
    mutationFn: (id: string) => apiClient.patch(`/asns/${id}/status`, { status: 'ARRIVED' }),
    onSuccess: () => {
      toast.success('Status ASN: Tiba di Dock.');
      queryClient.invalidateQueries({ queryKey: ['asns'] });
    },
    onError: (err) => toast.error(err instanceof ApiError ? err.message : 'Gagal ubah status.'),
  });

  const createGrnMutation = useMutation({
    mutationFn: (id: string) => apiClient.post<{ grnNumber: string }>(`/asns/${id}/create-grn`, {}),
    onSuccess: (res) => {
      toast.success(`Draft GRN ${res.grnNumber} dibuat.`);
      queryClient.invalidateQueries({ queryKey: ['asns'] });
      queryClient.invalidateQueries({ queryKey: ['goods-receipts'] });
    },
    onError: (err) => toast.error(err instanceof ApiError ? err.message : 'Gagal membuat GRN dari ASN.'),
  });

  const columns: ColumnDef<AsnRecord>[] = [
    {
      accessorKey: 'asnNumber',
      header: 'No. ASN / PO',
      cell: ({ row }) => (
        <div>
          <p className="font-mono font-semibold text-slate-900">{row.original.asnNumber}</p>
          <p className="font-mono text-xs text-slate-500">
            {row.original.purchase.poNumber} · {row.original.purchase.supplier.name}
          </p>
        </div>
      ),
    },
    {
      accessorKey: 'expectedArrival',
      header: 'Jadwal & Dock',
      cell: ({ row }) => (
        <div className="text-xs">
          <p className="font-medium text-slate-900">{formatDateTimeID(row.original.expectedArrival)}</p>
          <p className="text-slate-500">
            {row.original.warehouse.code}
            {row.original.dockDoor ? ` · Dock ${row.original.dockDoor}` : ''}
          </p>
        </div>
      ),
    },
    {
      id: 'carrier',
      header: 'Ekspedisi / Plat',
      cell: ({ row }) => (
        <div className="text-xs">
          <p className="text-slate-800">{row.original.carrierName || '—'}</p>
          <p className="font-mono text-slate-500">{row.original.vehiclePlate || '—'}</p>
        </div>
      ),
    },
    {
      id: 'items',
      header: 'Baris',
      cell: ({ row }) => (
        <span className="font-mono text-xs tabular-nums">
          {row.original.items.length} item (
          {formatNumberID(row.original.items.reduce((s, i) => s + Number(i.qtyExpected), 0))} qty)
        </span>
      ),
    },
    {
      accessorKey: 'status',
      header: 'Status',
      cell: ({ row }) => <Badge variant={ASN_BADGE[row.original.status]}>{row.original.status}</Badge>,
    },
    {
      id: 'actions',
      header: 'Aksi',
      cell: ({ row }) => (
        <div className="flex items-center gap-1.5">
          {canUpdate && row.original.status === 'SCHEDULED' ? (
            <Button
              size="sm"
              variant="outline"
              onClick={() => arriveMutation.mutate(row.original.id)}
              disabled={arriveMutation.isPending}
            >
              <CheckCircle2 className="h-3.5 w-3.5" />
              Tiba
            </Button>
          ) : null}
          {canCreate && (row.original.status === 'SCHEDULED' || row.original.status === 'ARRIVED') ? (
            <Button
              size="sm"
              onClick={() => createGrnMutation.mutate(row.original.id)}
              disabled={createGrnMutation.isPending}
            >
              <PackageCheck className="h-3.5 w-3.5" />
              Buat GRN
            </Button>
          ) : null}
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-4">
      <PageHeader
        title="ASN & Jadwal Dock"
        actions={
          canCreate ? (
            <Button size="sm" onClick={() => setCreateOpen(true)}>
              <Plus className="h-4 w-4" />
              Buat ASN
            </Button>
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
        searchPlaceholder="Cari No. ASN, PO, dock, plat..."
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
            {AsnStatusEnum.options.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </Select>
        }
      />

      <Dialog open={createOpen} onOpenChange={setCreateOpen} title="Jadwalkan ASN" maxWidthClassName="max-w-2xl">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            createMutation.mutate();
          }}
          className="space-y-4"
        >
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <Label>Purchase Order *</Label>
              <AsyncSearchableSelect<PurchaseOption>
                value={purchaseId}
                onChange={(v, po) => {
                  setPurchaseId(v);
                  setSelectedPo(po ?? null);
                  if (po) {
                    const next: Record<string, { qty: string; batchNo: string; expiryDate: string }> = {};
                    po.items.forEach((pi) => {
                      const rem = Math.max(0, Number(pi.qtyOrdered) - Number(pi.qtyReceived));
                      next[pi.id] = { qty: String(rem), batchNo: '', expiryDate: '' };
                    });
                    setLineQtys(next);
                  }
                }}
                endpoint="/purchases"
                placeholder="Pilih PO..."
                required
                mapOption={(p) => ({ value: p.id, label: p.poNumber, sublabel: p.supplier.name })}
              />
            </div>
            <div>
              <Label>Gudang Tujuan *</Label>
              <Select value={warehouseId} onChange={(e) => setWarehouseId(e.target.value)} required>
                <option value="">Pilih gudang...</option>
                {(warehousesQuery.data?.data ?? []).map((w) => (
                  <option key={w.id} value={w.id}>
                    {w.code} — {w.name}
                  </option>
                ))}
              </Select>
            </div>
            <div>
              <Label>Estimasi Tiba *</Label>
              <Input
                type="datetime-local"
                value={expectedArrival}
                onChange={(e) => setExpectedArrival(e.target.value)}
                required
              />
            </div>
            <div>
              <Label>Pintu Dock</Label>
              <Input value={dockDoor} onChange={(e) => setDockDoor(e.target.value)} placeholder="DOCK-01" />
            </div>
            <div>
              <Label>Ekspedisi</Label>
              <Input value={carrierName} onChange={(e) => setCarrierName(e.target.value)} />
            </div>
            <div>
              <Label>No. Polisi</Label>
              <Input value={vehiclePlate} onChange={(e) => setVehiclePlate(e.target.value.toUpperCase())} className="font-mono" />
            </div>
          </div>

          {selectedPo && selectedPo.items.length > 0 ? (
            <div className="space-y-2 border-t border-slate-200 pt-3">
              <p className="text-sm font-medium text-slate-900">Item Kedatangan</p>
              <div className="divide-y divide-slate-200 rounded-lg border border-slate-200">
                {selectedPo.items.map((pi) => {
                  const row = lineQtys[pi.id] ?? { qty: '0', batchNo: '', expiryDate: '' };
                  return (
                    <div key={pi.id} className="grid gap-2 p-3 sm:grid-cols-12 sm:items-end">
                      <div className="sm:col-span-5">
                        <p className="font-mono text-xs font-semibold text-slate-900">{pi.item.sku}</p>
                        <p className="text-xs text-slate-600">{pi.item.name}</p>
                      </div>
                      <div className="sm:col-span-2">
                        <Label>Qty</Label>
                        <Input
                          type="number"
                          min="0"
                          step="any"
                          value={row.qty}
                          onChange={(e) =>
                            setLineQtys((p) => ({ ...p, [pi.id]: { ...row, qty: e.target.value } }))
                          }
                        />
                      </div>
                      <div className="sm:col-span-2">
                        <Label>Batch</Label>
                        <Input
                          value={row.batchNo}
                          onChange={(e) =>
                            setLineQtys((p) => ({ ...p, [pi.id]: { ...row, batchNo: e.target.value } }))
                          }
                        />
                      </div>
                      <div className="sm:col-span-3">
                        <Label>Expiry</Label>
                        <Input
                          type="date"
                          value={row.expiryDate}
                          onChange={(e) =>
                            setLineQtys((p) => ({ ...p, [pi.id]: { ...row, expiryDate: e.target.value } }))
                          }
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          ) : null}

          <div className="flex justify-end gap-2 border-t border-slate-200 pt-3">
            <Button type="button" variant="outline" onClick={() => setCreateOpen(false)}>
              Batal
            </Button>
            <Button type="submit" disabled={createMutation.isPending}>
              {createMutation.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
              Simpan
            </Button>
          </div>
        </form>
      </Dialog>
    </div>
  );
}
