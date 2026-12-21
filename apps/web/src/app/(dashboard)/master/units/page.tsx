'use client';

import * as React from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { ColumnDef } from '@tanstack/react-table';
import { Edit2, Gauge, History, Loader2, Plus, QrCode } from 'lucide-react';
import { toast } from 'sonner';
import {
  UnitConditionEnum,
  type ItemUnitStatusValue,
  type UnitConditionValue,
} from '@wms/shared';
import { BarcodeLabelDialog } from '@/components/shared/barcode-label-dialog';
import { DataTable } from '@/components/shared/data-table';
import { ReferenceLink } from '@/components/shared/reference-link';
import { AsyncSearchableSelect } from '@/components/ui/async-searchable-select';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select } from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { useAuth } from '@/hooks/use-auth';
import { apiClient, ApiError } from '@/lib/api-client';
import { formatCurrencyIDR, formatDateTimeID, formatNumberID } from '@/lib/utils';

interface ItemUnitRecord {
  id: string;
  vinNo: string;
  plateNumber: string | null;
  engineNo: string | null;
  color: string | null;
  productionYear: number | null;
  currentStatus: ItemUnitStatusValue;
  odometerKm: number | null;
  hourMeter: number | null;
  initialCondition: UnitConditionValue | null;
  conditionNotes: string | null;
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

function getUnitStatusMeta(status: ItemUnitStatusValue): {
  label: string;
  variant: 'success' | 'destructive';
} {
  if (status === 'IN_SERVICE') {
    return { label: 'In Service', variant: 'destructive' };
  }
  return { label: 'Normal', variant: 'success' };
}

const CONDITION_META: Record<
  UnitConditionValue,
  { label: string; variant: 'success' | 'secondary' | 'warning' | 'destructive' }
> = {
  GOOD: { label: 'Baik / Siap Operasi', variant: 'success' },
  FAIR: { label: 'Cukup / Layak', variant: 'secondary' },
  NEEDS_REPAIR: { label: 'Perlu Perbaikan', variant: 'warning' },
  DAMAGED: { label: 'Rusak', variant: 'destructive' },
};

function getConditionMeta(cond: string | null | undefined): {
  label: string;
  variant: 'success' | 'secondary' | 'warning' | 'destructive';
} {
  if (!cond) return CONDITION_META.GOOD;
  if (cond in CONDITION_META) {
    return CONDITION_META[cond as UnitConditionValue];
  }
  const upper = cond.toUpperCase();
  if (upper.includes('BAIK')) return CONDITION_META.GOOD;
  if (upper.includes('PERBAIKAN') || upper.includes('REPAIR')) return CONDITION_META.NEEDS_REPAIR;
  if (upper.includes('RUSAK') || upper.includes('DAMAGE')) return CONDITION_META.DAMAGED;
  return { label: cond, variant: 'secondary' };
}

export default function UnitCbuRegistryPage() {
  const queryClient = useQueryClient();
  const { hasPermission } = useAuth();
  const canCreate = hasPermission('master.item:create');
  const canUpdate = hasPermission('master.item:update');

  const [page, setPage] = React.useState(1);
  const [search, setSearch] = React.useState('');
  const [statusFilter, setStatusFilter] = React.useState('');

  const [formOpen, setFormOpen] = React.useState(false);
  const [editingUnit, setEditingUnit] = React.useState<ItemUnitRecord | null>(null);
  const [itemId, setItemId] = React.useState('');
  const [vinNo, setVinNo] = React.useState('');
  const [plateNumber, setPlateNumber] = React.useState('');
  const [customerId, setCustomerId] = React.useState('');
  const [engineNo, setEngineNo] = React.useState('');
  const [color, setColor] = React.useState('');
  const [productionYear, setProductionYear] = React.useState<number>(new Date().getFullYear());
  const [odometerKm, setOdometerKm] = React.useState('');
  const [hourMeter, setHourMeter] = React.useState('');
  const [initialCondition, setInitialCondition] = React.useState<UnitConditionValue>('GOOD');
  const [conditionNotes, setConditionNotes] = React.useState('');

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

  const detailQuery = useQuery({
    queryKey: ['item-units', 'detail', historyUnitId],
    queryFn: () => apiClient.get<ItemUnitDetail>(`/item-units/${historyUnitId}`),
    enabled: Boolean(historyUnitId),
  });

  const openCreateModal = () => {
    setEditingUnit(null);
    setItemId('');
    setVinNo('');
    setPlateNumber('');
    setCustomerId('');
    setEngineNo('');
    setColor('');
    setProductionYear(new Date().getFullYear());
    setOdometerKm('');
    setHourMeter('');
    setInitialCondition('GOOD');
    setConditionNotes('');
    setFormOpen(true);
  };

  const openEditModal = (u: ItemUnitRecord) => {
    setEditingUnit(u);
    setItemId(u.item.id);
    setVinNo(u.vinNo);
    setPlateNumber(u.plateNumber ?? '');
    setCustomerId(u.customer?.id ?? '');
    setEngineNo(u.engineNo ?? '');
    setColor(u.color ?? '');
    setProductionYear(u.productionYear ?? new Date().getFullYear());
    setOdometerKm(u.odometerKm !== null ? String(u.odometerKm) : '');
    setHourMeter(u.hourMeter !== null ? String(u.hourMeter) : '');
    setInitialCondition(u.initialCondition ?? 'GOOD');
    setConditionNotes(u.conditionNotes ?? '');
    setFormOpen(true);
  };

  const saveMutation = useMutation({
    mutationFn: () => {
      const profilePayload = {
        plateNumber: plateNumber.trim().toUpperCase() || null,
        customerId: customerId || null,
        engineNo: engineNo || null,
        color: color || null,
        productionYear: productionYear || null,
        odometerKm: odometerKm.trim() !== '' ? Number(odometerKm) : null,
        hourMeter: hourMeter.trim() !== '' ? Number(hourMeter) : null,
        initialCondition: initialCondition || null,
        conditionNotes: conditionNotes.trim() || null,
      };
      if (editingUnit) {
        return apiClient.put(`/item-units/${editingUnit.id}`, profilePayload);
      }
      return apiClient.post('/item-units', {
        itemId,
        vinNo,
        ...profilePayload,
      });
    },
    onSuccess: () => {
      toast.success(
        editingUnit ? 'Data unit CBU berhasil diperbarui.' : 'Unit CBU (VIN) berhasil didaftarkan.',
      );
      queryClient.invalidateQueries({ queryKey: ['item-units'] });
      setFormOpen(false);
      setEditingUnit(null);
    },
    onError: (err) => toast.error(err instanceof ApiError ? err.message : 'Gagal menyimpan data unit VIN.'),
  });

  const columns: ColumnDef<ItemUnitRecord>[] = [
    {
      accessorKey: 'vinNo',
      header: 'No. Plat / VIN & Mesin',
      cell: ({ row }) => (
        <div>
          {row.original.plateNumber ? (
            <p className="inline-flex items-center rounded-md bg-slate-900 px-2 py-0.5 font-mono text-xs font-bold tracking-wider text-white">
              {row.original.plateNumber}
            </p>
          ) : null}
          <p className="mt-0.5 text-xs font-semibold text-slate-900">{row.original.item.name}</p>
          <p className="font-mono text-[11px] text-slate-500">
            VIN: {row.original.vinNo} · Mesin: {row.original.engineNo || '-'} ({row.original.productionYear || '-'})
          </p>
        </div>
      ),
    },
    {
      id: 'binLocation',
      header: 'Lokasi / Site & Bin',
      cell: ({ row }) => (
        <div className="space-y-0.5 text-xs">
          <p className="font-semibold text-slate-800">
            {row.original.customer ? row.original.customer.name : 'Gudang Pusat'}
          </p>
          <p className="font-mono text-[11px] text-slate-500">
            {row.original.currentBin
              ? `Bin: ${row.original.currentBin.warehouse.code} / ${row.original.currentBin.code}`
              : 'Di luar gudang'}
          </p>
        </div>
      ),
    },
    {
      id: 'meter',
      header: 'KM / Jam (HM)',
      cell: ({ row }) => (
        <div className="font-mono text-xs">
          <p className="font-semibold text-slate-900">
            {row.original.odometerKm !== null ? `${formatNumberID(row.original.odometerKm)} km` : '-'}
          </p>
          <p className="text-[11px] text-slate-500">
            {row.original.hourMeter !== null ? `${formatNumberID(row.original.hourMeter)} jam (HM)` : '-'}
          </p>
        </div>
      ),
    },
    {
      id: 'condition',
      header: 'Kondisi Awal',
      cell: ({ row }) => {
        const cond = row.original.initialCondition;
        if (!cond) return <span className="text-xs text-slate-400">-</span>;
        const meta = getConditionMeta(cond);
        return (
          <div>
            <Badge variant={meta.variant}>{meta.label}</Badge>
            {row.original.conditionNotes ? (
              <p className="mt-0.5 max-w-[170px] truncate text-[10px] text-slate-500" title={row.original.conditionNotes}>
                {row.original.conditionNotes}
              </p>
            ) : null}
          </div>
        );
      },
    },
    {
      accessorKey: 'currentStatus',
      header: 'Status Unit',
      cell: ({ row }) => {
        const st = getUnitStatusMeta(row.original.currentStatus);
        return (
          <div className="space-y-1">
            <Badge variant={st.variant}>{st.label}</Badge>
            <p className="text-[10px] text-slate-500">{row.original._count.workOrders} Work Order</p>
          </div>
        );
      },
    },
    {
      id: 'actions',
      header: 'Aksi',
      cell: ({ row }) => (
        <div className="flex items-center gap-1.5">
          {canUpdate ? (
            <Button variant="outline" size="sm" onClick={() => openEditModal(row.original)} title="Ubah data unit, KM/HM & kondisi">
              <Edit2 className="h-3.5 w-3.5" />
              Ubah
            </Button>
          ) : null}
          <Button variant="outline" size="sm" onClick={() => setQrUnit(row.original)}>
            <QrCode className="h-3.5 w-3.5" />
            QR
          </Button>
          <Button variant="outline" size="sm" onClick={() => setHistoryUnitId(row.original.id)}>
            <History className="h-3.5 w-3.5" />
            History
          </Button>
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl font-bold text-slate-950">Registry Unit CBU (VIN)</h1>
          <p className="text-xs text-slate-600">
            Kelola daftar unit berbasis VIN, nomor mesin, odometer KM / hour meter, kondisi awal, dan riwayat servis bengkel.
          </p>
        </div>
        {canCreate ? (
          <Button onClick={openCreateModal}>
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
        searchPlaceholder="Cari Nomor Plat, VIN, nomor mesin, lokasi/site, atau model..."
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
            <option value="IN_STOCK">Normal</option>
            <option value="IN_SERVICE">In Service</option>
          </Select>
        }
      />

      {/* Modal Daftar / Ubah Unit VIN */}
      <Dialog
        open={formOpen}
        onOpenChange={(open) => {
          setFormOpen(open);
          if (!open) setEditingUnit(null);
        }}
        title={editingUnit ? `Ubah Unit CBU · ${editingUnit.vinNo}` : 'Daftarkan Unit CBU (VIN) Baru'}
        description="Catat identitas unit, pembacaan odometer KM / hour meter, serta kondisi awal unit."
        maxWidthClassName="max-w-2xl"
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            saveMutation.mutate();
          }}
          className="space-y-4"
        >
          {/* Identitas Unit */}
          <div className="space-y-3 rounded-2xl border border-slate-100 bg-slate-50/50 p-4">
            <p className="text-[11px] font-bold uppercase tracking-wider text-blue-600">
              Identitas Unit Kendaraan
            </p>
            {!editingUnit ? (
              <div>
                <Label>Model Item (SERIAL_VIN) *</Label>
                <AsyncSearchableSelect<{ id: string; sku: string; name: string }>
                  value={itemId}
                  onChange={(val) => setItemId(val)}
                  endpoint="/items"
                  extraParams={{ trackingMode: 'SERIAL_VIN' }}
                  placeholder="Cari & Pilih Model Unit..."
                  searchPlaceholder="Ketik SKU atau nama model unit..."
                  required
                  mapOption={(it) => ({
                    value: it.id,
                    label: `${it.sku} — ${it.name}`,
                  })}
                />
              </div>
            ) : null}

            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <Label>Nomor Plat / No. Reg Dinas</Label>
                <Input
                  value={plateNumber}
                  onChange={(e) => setPlateNumber(e.target.value.toUpperCase())}
                  placeholder="Contoh: B 1234 TNI / 1234-00"
                  className="font-mono uppercase"
                />
              </div>
              <div>
                <Label>Lokasi / Site Penempatan</Label>
                <AsyncSearchableSelect<{ id: string; code: string; name: string }>
                  value={customerId}
                  initialLabel={editingUnit?.customer ? `${editingUnit.customer.code} — ${editingUnit.customer.name}` : undefined}
                  onChange={(val) => setCustomerId(val)}
                  endpoint="/customers"
                  placeholder="Pilih Lokasi / Site (Opsional)..."
                  searchPlaceholder="Cari kode atau nama lokasi/customer..."
                  mapOption={(c) => ({
                    value: c.id,
                    label: `${c.code} — ${c.name}`,
                  })}
                />
              </div>
              <div>
                <Label>Nomor Rangka (VIN) *</Label>
                <Input
                  value={vinNo}
                  onChange={(e) => setVinNo(e.target.value)}
                  placeholder="MHCNMR710TK..."
                  className="font-mono"
                  disabled={Boolean(editingUnit)}
                  required
                />
              </div>
              <div>
                <Label>Nomor Mesin (Engine No)</Label>
                <Input
                  value={engineNo}
                  onChange={(e) => setEngineNo(e.target.value)}
                  placeholder="4HG1-T-..."
                  className="font-mono"
                />
              </div>
              <div>
                <Label>Warna</Label>
                <Input value={color} onChange={(e) => setColor(e.target.value)} placeholder="Putih / Silver" />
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
          </div>

          {/* KM/HM & Kondisi Awal */}
          <div className="space-y-3 rounded-2xl border border-blue-100 bg-[#EFF6FF]/50 p-4">
            <p className="text-[11px] font-bold uppercase tracking-wider text-blue-600">
              Kilometer / Jam Operasi &amp; Kondisi Awal
            </p>
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <Label>Kilometer (Odometer KM)</Label>
                <Input
                  type="number"
                  min={0}
                  step="0.1"
                  value={odometerKm}
                  onChange={(e) => setOdometerKm(e.target.value)}
                  placeholder="Contoh: 12500"
                />
              </div>
              <div>
                <Label>Jam Operasi (Hour Meter / HM)</Label>
                <Input
                  type="number"
                  min={0}
                  step="0.1"
                  value={hourMeter}
                  onChange={(e) => setHourMeter(e.target.value)}
                  placeholder="Contoh: 450"
                />
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <Label>Kondisi Awal Unit</Label>
                <Select
                  value={initialCondition}
                  onChange={(e) => setInitialCondition(e.target.value as UnitConditionValue)}
                >
                  {UnitConditionEnum.options.map((c) => (
                    <option key={c} value={c}>
                      {CONDITION_META[c].label}
                    </option>
                  ))}
                </Select>
              </div>
              <div>
                <Label>Catatan Kondisi Awal</Label>
                <Textarea
                  rows={2}
                  value={conditionNotes}
                  onChange={(e) => setConditionNotes(e.target.value)}
                  placeholder="Contoh: Ban depan 90%, lampu & rem normal, body mulus..."
                />
              </div>
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-1">
            <Button type="button" variant="outline" onClick={() => setFormOpen(false)}>
              Batal
            </Button>
            <Button type="submit" disabled={saveMutation.isPending}>
              {saveMutation.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
              {editingUnit ? 'Simpan Perubahan' : 'Simpan Unit'}
            </Button>
          </div>
        </form>
      </Dialog>

      {/* Modal History Service & Info Site per VIN */}
      <Dialog
        open={Boolean(historyUnitId)}
        onOpenChange={(open) => {
          if (!open) setHistoryUnitId(null);
        }}
        title={`Detail & History Service · ${detailQuery.data?.vinNo ?? ''}`}
        maxWidthClassName="max-w-2xl"
      >
        {detailQuery.isLoading || !detailQuery.data ? (
          <div className="flex items-center justify-center py-8">
            <Loader2 className="h-5 w-5 animate-spin text-slate-500" />
          </div>
        ) : (
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-3 rounded-2xl border border-blue-100 bg-[#EFF6FF]/60 p-4 text-xs sm:grid-cols-4">
              <div>
                <p className="text-[11px] text-slate-500">Nomor Plat &amp; Model</p>
                <p className="font-mono font-bold text-slate-900">{detailQuery.data.plateNumber || '-'}</p>
                <p className="text-[11px] text-slate-600">{detailQuery.data.item.name}</p>
              </div>
              <div>
                <p className="text-[11px] text-slate-500">Lokasi / Site</p>
                <p className="font-semibold text-slate-900">{detailQuery.data.customer?.name ?? 'Gudang Pusat'}</p>
              </div>
              <div>
                <p className="text-[11px] text-slate-500">Kilometer / Jam (HM)</p>
                <p className="flex items-center gap-1 font-mono font-bold text-slate-900">
                  <Gauge className="h-3.5 w-3.5 text-blue-600" />
                  {detailQuery.data.odometerKm !== null ? `${formatNumberID(detailQuery.data.odometerKm)} km` : '-'} /{' '}
                  {detailQuery.data.hourMeter !== null ? `${formatNumberID(detailQuery.data.hourMeter)} jam` : '-'}
                </p>
              </div>
              <div>
                <p className="text-[11px] text-slate-500">Kondisi Awal</p>
                {detailQuery.data.initialCondition ? (
                  <Badge variant={getConditionMeta(detailQuery.data.initialCondition).variant}>
                    {getConditionMeta(detailQuery.data.initialCondition).label}
                  </Badge>
                ) : (
                  <span>-</span>
                )}
              </div>
              <div>
                <p className="text-[11px] text-slate-500">Status Unit</p>
                <Badge variant={getUnitStatusMeta(detailQuery.data.currentStatus).variant}>
                  {getUnitStatusMeta(detailQuery.data.currentStatus).label}
                </Badge>
              </div>
              {detailQuery.data.conditionNotes ? (
                <div className="col-span-2 border-t border-blue-200/60 pt-2 sm:col-span-4">
                  <p className="text-[11px] text-slate-500">Catatan Kondisi Awal:</p>
                  <p className="mt-0.5 text-slate-700">{detailQuery.data.conditionNotes}</p>
                </div>
              ) : null}
            </div>

            {detailQuery.data.workOrders.length === 0 ? (
              <p className="rounded-xl border border-slate-200 p-6 text-center text-xs text-slate-500">
                Belum ada riwayat servis bengkel (Work Order) untuk VIN ini.
              </p>
            ) : (
              <div className="space-y-2.5">
                {detailQuery.data.workOrders.map((wo) => (
                  <div key={wo.id} className="rounded-xl border border-slate-200 bg-white p-3.5 text-xs">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <ReferenceLink
                          referenceId={wo.woNumber}
                          referenceType="WORK_ORDER"
                          targetId={wo.id}
                          className="text-xs font-bold"
                        />
                        <span className="text-slate-500">{formatDateTimeID(wo.createdAt)}</span>
                      </div>
                      <Badge variant="secondary">{wo.status}</Badge>
                    </div>
                    <p className="mt-1 text-slate-700">
                      Mekanik: <span className="font-semibold">{wo.mechanic?.fullName ?? '-'}</span> · Pelanggan:{' '}
                      <span className="font-semibold">{wo.customer.name}</span>
                    </p>
                    {wo.complaintNotes ? (
                      <p className="mt-1 text-slate-600">Keluhan: {wo.complaintNotes}</p>
                    ) : null}
                    {wo.items.length > 0 ? (
                      <div className="mt-2 space-y-0.5 border-t border-slate-100 pt-1.5">
                        {wo.items.map((wi) => (
                          <p key={wi.id} className="font-mono text-[11px] text-slate-800">
                            &bull; {wi.item.sku} ({wi.item.name}) — {formatNumberID(wi.qtyUsed)} &times;{' '}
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
        subtitle={qrUnit ? `${qrUnit.plateNumber ? `Plat: ${qrUnit.plateNumber} • ` : ''}VIN: ${qrUnit.vinNo}` : undefined}
        defaultFormat="qr"
      />
    </div>
  );
}
