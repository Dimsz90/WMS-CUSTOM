'use client';

import * as React from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { ColumnDef } from '@tanstack/react-table';
import { Edit2, History, Loader2, Plus, QrCode } from 'lucide-react';
import { toast } from 'sonner';
import {
  UnitConditionEnum,
  type ItemUnitStatusValue,
  type UnitConditionValue,
} from '@wms/shared';
import { BarcodeLabelDialog } from '@/components/shared/barcode-label-dialog';
import { DataTable } from '@/components/shared/data-table';
import { PageHeader } from '@/components/shared/page-header';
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
    return { label: 'Servis', variant: 'destructive' };
  }
  return { label: 'Normal', variant: 'success' };
}

const CONDITION_META: Record<
  UnitConditionValue,
  { label: string; variant: 'success' | 'secondary' | 'warning' | 'destructive' }
> = {
  GOOD: { label: 'Baik', variant: 'success' },
  FAIR: { label: 'Layak', variant: 'secondary' },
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
      toast.success(editingUnit ? 'Unit diperbarui.' : 'Unit ditambahkan.');
      queryClient.invalidateQueries({ queryKey: ['item-units'] });
      setFormOpen(false);
      setEditingUnit(null);
    },
    onError: (err) => toast.error(err instanceof ApiError ? err.message : 'Gagal menyimpan unit.'),
  });

  const columns: ColumnDef<ItemUnitRecord>[] = [
    {
      accessorKey: 'vinNo',
      header: 'Unit / VIN',
      cell: ({ row }) => (
        <div>
          <div className="flex flex-wrap items-center gap-1.5">
            {row.original.plateNumber ? (
              <span className="rounded bg-slate-900 px-1.5 py-0.5 font-mono text-xs font-medium text-white">
                {row.original.plateNumber}
              </span>
            ) : null}
            <span className="text-sm font-medium text-slate-900">{row.original.item.name}</span>
          </div>
          <p className="mt-0.5 font-mono text-xs text-slate-500">
            {row.original.vinNo}
            {row.original.engineNo ? ` · ${row.original.engineNo}` : ''}
            {row.original.productionYear ? ` (${row.original.productionYear})` : ''}
          </p>
        </div>
      ),
    },
    {
      id: 'binLocation',
      header: 'Lokasi',
      cell: ({ row }) => (
        <div className="text-xs">
          <p className="font-medium text-slate-800">
            {row.original.customer ? row.original.customer.name : 'Gudang Pusat'}
          </p>
          <p className="font-mono text-slate-500">
            {row.original.currentBin
              ? `${row.original.currentBin.warehouse.code} / ${row.original.currentBin.code}`
              : 'Di luar gudang'}
          </p>
        </div>
      ),
    },
    {
      id: 'meter',
      header: 'KM / HM',
      cell: ({ row }) => (
        <div className="font-mono text-xs">
          <p className="text-slate-900">
            {row.original.odometerKm !== null ? `${formatNumberID(row.original.odometerKm)} km` : '—'}
          </p>
          <p className="text-slate-500">
            {row.original.hourMeter !== null ? `${formatNumberID(row.original.hourMeter)} jam` : '—'}
          </p>
        </div>
      ),
    },
    {
      id: 'condition',
      header: 'Kondisi',
      cell: ({ row }) => {
        const cond = row.original.initialCondition;
        if (!cond) return <span className="text-xs text-slate-400">—</span>;
        const meta = getConditionMeta(cond);
        return (
          <div>
            <Badge variant={meta.variant}>{meta.label}</Badge>
            {row.original.conditionNotes ? (
              <p className="mt-0.5 max-w-[170px] truncate text-xs text-slate-500" title={row.original.conditionNotes}>
                {row.original.conditionNotes}
              </p>
            ) : null}
          </div>
        );
      },
    },
    {
      accessorKey: 'currentStatus',
      header: 'Status',
      cell: ({ row }) => {
        const st = getUnitStatusMeta(row.original.currentStatus);
        return (
          <div className="flex items-center gap-2">
            <Badge variant={st.variant}>{st.label}</Badge>
            {row.original._count.workOrders > 0 ? (
              <span className="text-xs text-slate-500">{row.original._count.workOrders} WO</span>
            ) : null}
          </div>
        );
      },
    },
    {
      id: 'actions',
      header: 'Aksi',
      cell: ({ row }) => (
        <div className="flex items-center gap-1">
          {canUpdate ? (
            <Button
              variant="ghost"
              size="icon"
              onClick={() => openEditModal(row.original)}
              title="Ubah unit"
              aria-label="Ubah unit"
            >
              <Edit2 className="h-3.5 w-3.5" />
            </Button>
          ) : null}
          <Button
            variant="ghost"
            size="icon"
            onClick={() => setQrUnit(row.original)}
            title="Label QR"
            aria-label="Label QR"
          >
            <QrCode className="h-3.5 w-3.5" />
          </Button>
          <Button
            variant="ghost"
            size="icon"
            onClick={() => setHistoryUnitId(row.original.id)}
            title="Riwayat servis"
            aria-label="Riwayat servis"
          >
            <History className="h-3.5 w-3.5" />
          </Button>
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-4">
      <PageHeader
        title="Unit CBU (VIN)"
        actions={
          canCreate ? (
            <Button size="sm" onClick={openCreateModal}>
              <Plus className="h-4 w-4" />
              Tambah Unit
            </Button>
          ) : null
        }
      />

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
        searchPlaceholder="Cari plat, VIN, mesin, model..."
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
            <option value="IN_STOCK">Normal</option>
            <option value="IN_SERVICE">Servis</option>
          </Select>
        }
      />

      <Dialog
        open={formOpen}
        onOpenChange={(open) => {
          setFormOpen(open);
          if (!open) setEditingUnit(null);
        }}
        title={editingUnit ? `Ubah Unit · ${editingUnit.vinNo}` : 'Tambah Unit CBU'}
        maxWidthClassName="max-w-2xl"
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            saveMutation.mutate();
          }}
          className="space-y-4"
        >
          {!editingUnit ? (
            <div>
              <Label>Model Unit *</Label>
              <AsyncSearchableSelect<{ id: string; sku: string; name: string }>
                value={itemId}
                onChange={(val) => setItemId(val)}
                endpoint="/items"
                extraParams={{ trackingMode: 'SERIAL_VIN' }}
                placeholder="Pilih model..."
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
              <Label>No. Plat / Reg</Label>
              <Input
                value={plateNumber}
                onChange={(e) => setPlateNumber(e.target.value.toUpperCase())}
                placeholder="B 1234 TNI"
                className="font-mono uppercase"
              />
            </div>
            <div>
              <Label>Lokasi / Site</Label>
              <AsyncSearchableSelect<{ id: string; code: string; name: string }>
                value={customerId}
                initialLabel={editingUnit?.customer ? `${editingUnit.customer.code} — ${editingUnit.customer.name}` : undefined}
                onChange={(val) => setCustomerId(val)}
                endpoint="/customers"
                placeholder="Gudang Pusat"
                mapOption={(c) => ({
                  value: c.id,
                  label: `${c.code} — ${c.name}`,
                })}
              />
            </div>
            <div>
              <Label>No. Rangka (VIN) *</Label>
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
              <Label>No. Mesin</Label>
              <Input
                value={engineNo}
                onChange={(e) => setEngineNo(e.target.value)}
                placeholder="4HG1-T-..."
                className="font-mono"
              />
            </div>
            <div>
              <Label>Warna</Label>
              <Input value={color} onChange={(e) => setColor(e.target.value)} />
            </div>
            <div>
              <Label>Tahun</Label>
              <Input
                type="number"
                noFormat
                value={productionYear}
                onChange={(e) => setProductionYear(Number(e.target.value))}
              />
            </div>
          </div>

          <div className="space-y-3 border-t border-slate-200 pt-4">
            <div className="grid gap-3 sm:grid-cols-3">
              <div>
                <Label>Odometer (km)</Label>
                <Input
                  type="number"
                  min={0}
                  step="0.1"
                  value={odometerKm}
                  onChange={(e) => setOdometerKm(e.target.value)}
                />
              </div>
              <div>
                <Label>Hour Meter (jam)</Label>
                <Input
                  type="number"
                  min={0}
                  step="0.1"
                  value={hourMeter}
                  onChange={(e) => setHourMeter(e.target.value)}
                />
              </div>
              <div>
                <Label>Kondisi</Label>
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
            </div>

            <div>
              <Label>Catatan Kondisi</Label>
              <Textarea
                rows={2}
                value={conditionNotes}
                onChange={(e) => setConditionNotes(e.target.value)}
              />
            </div>
          </div>

          <div className="flex justify-end gap-2 border-t border-slate-200 pt-3">
            <Button type="button" variant="outline" onClick={() => setFormOpen(false)}>
              Batal
            </Button>
            <Button type="submit" disabled={saveMutation.isPending}>
              {saveMutation.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
              Simpan
            </Button>
          </div>
        </form>
      </Dialog>

      <Dialog
        open={Boolean(historyUnitId)}
        onOpenChange={(open) => {
          if (!open) setHistoryUnitId(null);
        }}
        title={`Riwayat Servis · ${detailQuery.data?.vinNo ?? ''}`}
        maxWidthClassName="max-w-2xl"
      >
        {detailQuery.isLoading || !detailQuery.data ? (
          <div className="flex items-center justify-center py-8">
            <Loader2 className="h-5 w-5 animate-spin text-slate-400" />
          </div>
        ) : (
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-3 rounded-lg border border-slate-200 bg-slate-50 p-3.5 text-xs sm:grid-cols-4">
              <div>
                <p className="text-slate-500">Plat / Model</p>
                <p className="mt-0.5 font-mono font-medium text-slate-900">{detailQuery.data.plateNumber || '—'}</p>
                <p className="text-slate-600">{detailQuery.data.item.name}</p>
              </div>
              <div>
                <p className="text-slate-500">Lokasi</p>
                <p className="mt-0.5 font-medium text-slate-900">{detailQuery.data.customer?.name ?? 'Gudang Pusat'}</p>
              </div>
              <div>
                <p className="text-slate-500">KM / HM</p>
                <p className="mt-0.5 font-mono font-medium text-slate-900">
                  {detailQuery.data.odometerKm !== null ? `${formatNumberID(detailQuery.data.odometerKm)} km` : '—'} /{' '}
                  {detailQuery.data.hourMeter !== null ? `${formatNumberID(detailQuery.data.hourMeter)} jam` : '—'}
                </p>
              </div>
              <div>
                <p className="text-slate-500">Status</p>
                <div className="mt-1 flex flex-wrap gap-1">
                  <Badge variant={getUnitStatusMeta(detailQuery.data.currentStatus).variant}>
                    {getUnitStatusMeta(detailQuery.data.currentStatus).label}
                  </Badge>
                  {detailQuery.data.initialCondition ? (
                    <Badge variant={getConditionMeta(detailQuery.data.initialCondition).variant}>
                      {getConditionMeta(detailQuery.data.initialCondition).label}
                    </Badge>
                  ) : null}
                </div>
              </div>
              {detailQuery.data.conditionNotes ? (
                <div className="col-span-2 border-t border-slate-200 pt-2 sm:col-span-4">
                  <p className="text-slate-600">{detailQuery.data.conditionNotes}</p>
                </div>
              ) : null}
            </div>

            {detailQuery.data.workOrders.length === 0 ? (
              <p className="py-6 text-center text-xs text-slate-500">Belum ada riwayat work order.</p>
            ) : (
              <div className="divide-y divide-slate-200 rounded-lg border border-slate-200 bg-white">
                {detailQuery.data.workOrders.map((wo) => (
                  <div key={wo.id} className="p-3.5 text-xs">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <ReferenceLink
                          referenceId={wo.woNumber}
                          referenceType="WORK_ORDER"
                          targetId={wo.id}
                          className="text-xs font-medium"
                        />
                        <span className="text-slate-500">{formatDateTimeID(wo.createdAt)}</span>
                      </div>
                      <Badge variant="secondary">{wo.status}</Badge>
                    </div>
                    <p className="mt-1 text-slate-600">
                      Mekanik: <span className="font-medium text-slate-800">{wo.mechanic?.fullName ?? '—'}</span> ·{' '}
                      <span className="font-medium text-slate-800">{wo.customer.name}</span>
                    </p>
                    {wo.complaintNotes ? (
                      <p className="mt-1 text-slate-600">{wo.complaintNotes}</p>
                    ) : null}
                    {wo.items.length > 0 ? (
                      <div className="mt-2 space-y-0.5 border-t border-slate-100 pt-1.5 font-mono text-slate-700">
                        {wo.items.map((wi) => (
                          <p key={wi.id}>
                            {wi.item.sku} ({wi.item.name}) — {formatNumberID(wi.qtyUsed)} ×{' '}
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
        subtitle={qrUnit ? `${qrUnit.plateNumber ? `${qrUnit.plateNumber} · ` : ''}${qrUnit.vinNo}` : undefined}
        defaultFormat="qr"
      />
    </div>
  );
}
