'use client';

import * as React from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { ColumnDef } from '@tanstack/react-table';
import { History, Loader2, Plus, QrCode } from 'lucide-react';
import { toast } from 'sonner';
import { ItemUnitStatusEnum, type ItemUnitStatusValue } from '@wms/shared';
import { BarcodeLabelDialog } from '@/components/shared/barcode-label-dialog';
import { DataTable } from '@/components/shared/data-table';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { SearchableSelect } from '@/components/ui/searchable-select';
import { Select } from '@/components/ui/select';
import { useAuth } from '@/hooks/use-auth';
import { apiClient, ApiError } from '@/lib/api-client';
import { formatCurrencyIDR, formatDateTimeID, formatNumberID } from '@/lib/utils';

interface ItemUnitRecord {
  id: string;
  vinNo: string;
  engineNo: string | null;
  color: string | null;
  productionYear: number | null;
  currentStatus: ItemUnitStatusValue;
  item: { id: string; sku: string; name: string };
  currentBin: { id: string; code: string; warehouse: { code: string; name: string } } | null;
  customer: { id: string; code: string; name: string } | null;
  _count: { workOrders: number };
}

interface ItemUnitDetail extends ItemUnitRecord {
  workOrders: Array<{
    id: string;
    woNumber: string;
    status: string;
    complaintNotes: string | null;
    createdAt: string;
    customer: { name: string };
    mechanic: { fullName: string } | null;
    items: Array<{
      id: string;
      qtyUsed: string | number;
      unitPrice: string | number;
      item: { sku: string; name: string; itemType: string };
    }>;
  }>;
}

const UNIT_BADGE: Record<ItemUnitStatusValue, 'default' | 'success' | 'warning' | 'secondary' | 'destructive'> = {
  IN_TRANSIT: 'secondary',
  IN_STOCK: 'success',
  RESERVED: 'warning',
  SOLD: 'default',
  IN_SERVICE: 'destructive',
};

export default function UnitCbuRegistryPage() {
  const queryClient = useQueryClient();
  const { hasPermission } = useAuth();
  const canCreate = hasPermission('master.item:create');

  const [page, setPage] = React.useState(1);
  const [search, setSearch] = React.useState('');
  const [statusFilter, setStatusFilter] = React.useState('');

  const [createOpen, setCreateOpen] = React.useState(false);
  const [itemId, setItemId] = React.useState('');
  const [vinNo, setVinNo] = React.useState('');
  const [engineNo, setEngineNo] = React.useState('');
  const [color, setColor] = React.useState('');
  const [productionYear, setProductionYear] = React.useState(new Date().getFullYear());

  const [historyUnitId, setHistoryUnitId] = React.useState<string | null>(null);
  const [qrUnit, setQrUnit] = React.useState<ItemUnitRecord | null>(null);

  const unitsQuery = useQuery({
    queryKey: ['item-units', { page, search, statusFilter }],
    queryFn: () =>
      apiClient.getPaginated<ItemUnitRecord>('/item-units', {
        page,
        limit: 20,
        search: search || undefined,
        currentStatus: statusFilter || undefined,
      }),
  });

  const cbuItemsQuery = useQuery({
    queryKey: ['items', 'serial-vin-only'],
    queryFn: () =>
      apiClient.getPaginated<{ id: string; sku: string; name: string }>('/items', {
        page: 1,
        limit: 100,
        trackingMode: 'SERIAL_VIN',
      }),
    enabled: createOpen,
  });

  const detailQuery = useQuery({
    queryKey: ['item-units', 'detail', historyUnitId],
    queryFn: () => apiClient.get<ItemUnitDetail>(`/item-units/${historyUnitId}`),
    enabled: Boolean(historyUnitId),
  });

  const createMutation = useMutation({
    mutationFn: () =>
      apiClient.post('/item-units', {
        itemId,
        vinNo,
        engineNo: engineNo || null,
        color: color || null,
        productionYear: productionYear || null,
      }),
    onSuccess: () => {
      toast.success('Unit CBU (VIN) berhasil didaftarkan.');
      queryClient.invalidateQueries({ queryKey: ['item-units'] });
      setCreateOpen(false);
      setVinNo('');
      setEngineNo('');
      setColor('');
    },
    onError: (err) => toast.error(err instanceof ApiError ? err.message : 'Gagal mendaftarkan unit VIN.'),
  });

  const columns: ColumnDef<ItemUnitRecord>[] = [
    {
      accessorKey: 'vinNo',
      header: 'Nomor Rangka (VIN) & Mesin',
      cell: ({ row }) => (
        <div>
          <p className="font-mono font-bold text-zinc-950">{row.original.vinNo}</p>
          <p className="font-mono text-[11px] text-zinc-600">
            Engine: {row.original.engineNo || '-'} · {row.original.color || '-'} ({row.original.productionYear || '-'})
          </p>
        </div>
      ),
    },
    {
      id: 'model',
      header: 'Model / SKU',
      cell: ({ row }) => (
        <div>
          <p className="font-medium text-zinc-950">{row.original.item.name}</p>
          <p className="font-mono text-[11px] text-zinc-600">{row.original.item.sku}</p>
        </div>
      ),
    },
    {
      id: 'location',
      header: 'Lokasi Bin',
      cell: ({ row }) =>
        row.original.currentBin ? (
          <span className="font-mono text-xs font-semibold text-zinc-900">
            {row.original.currentBin.warehouse.code}/{row.original.currentBin.code}
          </span>
        ) : (
          <span className="text-xs text-zinc-500">-</span>
        ),
    },
    {
      accessorKey: 'currentStatus',
      header: 'Status Unit',
      cell: ({ row }) => (
        <Badge variant={UNIT_BADGE[row.original.currentStatus]}>{row.original.currentStatus}</Badge>
      ),
    },
    {
      id: 'serviceCount',
      header: 'Riwayat Servis',
      cell: ({ row }) => (
        <Badge variant="secondary">{row.original._count.workOrders} Work Order</Badge>
      ),
    },
    {
      id: 'actions',
      header: 'Aksi',
      cell: ({ row }) => (
        <div className="flex items-center gap-1.5">
          <Button variant="outline" size="sm" onClick={() => setQrUnit(row.original)}>
            <QrCode className="h-3.5 w-3.5" />
            QR
          </Button>
          <Button variant="outline" size="sm" onClick={() => setHistoryUnitId(row.original.id)}>
            <History className="h-3.5 w-3.5" />
            History Servis
          </Button>
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl font-bold text-zinc-950">Registry Unit CBU (VIN) &amp; History Service</h1>
          <p className="text-xs text-zinc-600">
            Kelola unit kendaraan berbasis Nomor Rangka (VIN), lokasi yard/bin, cetak QR VIN, dan riwayat servis bengkel.
          </p>
        </div>
        {canCreate ? (
          <Button onClick={() => setCreateOpen(true)}>
            <Plus className="h-4 w-4" />
            Daftarkan Unit VIN
          </Button>
        ) : null}
      </div>

      <DataTable
        columns={columns}
        data={unitsQuery.data?.data ?? []}
        meta={unitsQuery.data?.meta}
        isLoading={unitsQuery.isLoading}
        isError={unitsQuery.isError}
        onRetry={() => unitsQuery.refetch()}
        search={search}
        onSearchChange={(v) => {
          setSearch(v);
          setPage(1);
        }}
        searchPlaceholder="Cari VIN, nomor mesin, warna, atau SKU..."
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
            {ItemUnitStatusEnum.options.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </Select>
        }
      />

      {/* Modal Daftar Unit VIN */}
      <Dialog open={createOpen} onOpenChange={setCreateOpen} title="Daftarkan Unit CBU (VIN) Baru">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            createMutation.mutate();
          }}
          className="space-y-3"
        >
          <div>
            <Label>Model Item (SERIAL_VIN)</Label>
            <SearchableSelect
              value={itemId}
              onChange={setItemId}
              placeholder="Pilih Model Unit..."
              searchPlaceholder="Cari SKU atau nama model..."
              required
              options={(cbuItemsQuery.data?.data ?? []).map((it) => ({
                value: it.id,
                label: `${it.sku} — ${it.name}`,
              }))}
            />
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <Label>Nomor Rangka (VIN)</Label>
              <Input
                value={vinNo}
                onChange={(e) => setVinNo(e.target.value)}
                placeholder="MHRMTI..."
                className="font-mono"
                required
              />
            </div>
            <div>
              <Label>Nomor Mesin (Engine No)</Label>
              <Input
                value={engineNo}
                onChange={(e) => setEngineNo(e.target.value)}
                placeholder="EV1MTR..."
                className="font-mono"
              />
            </div>
            <div>
              <Label>Warna</Label>
              <Input value={color} onChange={(e) => setColor(e.target.value)} placeholder="Pearl White" />
            </div>
            <div>
              <Label>Tahun Produksi</Label>
              <Input
                type="number"
                noFormat
                value={productionYear}
                onChange={(e) => setProductionYear(Number(e.target.value))}
              />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setCreateOpen(false)}>
              Batal
            </Button>
            <Button type="submit" disabled={createMutation.isPending}>
              {createMutation.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
              Simpan Unit
            </Button>
          </div>
        </form>
      </Dialog>

      {/* Modal History Service per VIN */}
      <Dialog
        open={Boolean(historyUnitId)}
        onOpenChange={(open) => {
          if (!open) setHistoryUnitId(null);
        }}
        title={`History Service VIN ${detailQuery.data?.vinNo ?? ''}`}
        maxWidthClassName="max-w-2xl"
      >
        {detailQuery.isLoading || !detailQuery.data ? (
          <div className="flex items-center justify-center py-8">
            <Loader2 className="h-5 w-5 animate-spin text-zinc-500" />
          </div>
        ) : (
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-3 rounded-md border border-zinc-200 bg-zinc-50 p-3 text-xs">
              <div>
                <p className="text-zinc-500">Model</p>
                <p className="font-bold text-zinc-950">{detailQuery.data.item.name}</p>
              </div>
              <div>
                <p className="text-zinc-500">Status Saat Ini</p>
                <Badge variant={UNIT_BADGE[detailQuery.data.currentStatus]}>
                  {detailQuery.data.currentStatus}
                </Badge>
              </div>
            </div>

            {detailQuery.data.workOrders.length === 0 ? (
              <p className="rounded border border-zinc-200 p-6 text-center text-xs text-zinc-600">
                Belum ada riwayat servis bengkel (Work Order) untuk VIN ini.
              </p>
            ) : (
              <div className="space-y-2.5">
                {detailQuery.data.workOrders.map((wo) => (
                  <div key={wo.id} className="rounded-md border border-zinc-200 bg-white p-3 text-xs">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <span className="font-mono font-bold text-zinc-950">{wo.woNumber}</span>
                        <span className="ml-2 text-zinc-500">{formatDateTimeID(wo.createdAt)}</span>
                      </div>
                      <Badge variant="secondary">{wo.status}</Badge>
                    </div>
                    <p className="mt-1 text-zinc-700">
                      Mekanik: <span className="font-semibold">{wo.mechanic?.fullName ?? '-'}</span> · Pelanggan:{' '}
                      <span className="font-semibold">{wo.customer.name}</span>
                    </p>
                    {wo.complaintNotes ? (
                      <p className="mt-1 text-zinc-600">Keluhan: {wo.complaintNotes}</p>
                    ) : null}
                    {wo.items.length > 0 ? (
                      <div className="mt-2 space-y-0.5 border-t border-zinc-100 pt-1.5">
                        {wo.items.map((wi) => (
                          <p key={wi.id} className="font-mono text-[11px] text-zinc-800">
                            • {wi.item.sku} ({wi.item.name}) — {formatNumberID(wi.qtyUsed)} ×{' '}
                            {formatCurrencyIDR(wi.unitPrice)}
                          </p>
                        ))}
                      </div>
                    ) : null}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </Dialog>

      <BarcodeLabelDialog
        open={Boolean(qrUnit)}
        onOpenChange={(open) => {
          if (!open) setQrUnit(null);
        }}
        code={qrUnit?.vinNo ?? ''}
        title={qrUnit ? `${qrUnit.item.name}` : ''}
        subtitle={qrUnit ? `VIN: ${qrUnit.vinNo} • Engine: ${qrUnit.engineNo || '-'}` : undefined}
        defaultFormat="qr"
      />
    </div>
  );
}
