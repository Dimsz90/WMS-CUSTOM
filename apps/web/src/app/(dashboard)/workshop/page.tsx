'use client';

import * as React from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { ColumnDef } from '@tanstack/react-table';
import { Eye, Loader2, Plus, Printer, Trash2, Wrench } from 'lucide-react';
import { toast } from 'sonner';
import { WorkOrderStatusEnum, type ItemTypeValue, type WorkOrderStatusValue } from '@wms/shared';
import { BarcodeScanInput } from '@/components/shared/barcode-scanner';
import { DataTable } from '@/components/shared/data-table';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { AsyncSearchableSelect } from '@/components/ui/async-searchable-select';
import { SearchableSelect } from '@/components/ui/searchable-select';
import { Select } from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { useAuth } from '@/hooks/use-auth';
import { apiClient, ApiError } from '@/lib/api-client';
import { printWorkOrderDocument } from '@/lib/print-document';
import { formatCurrencyIDR, formatDateTimeID, formatNumberID } from '@/lib/utils';

interface WoItemRecord {
  id: string;
  itemId: string;
  batchNo: string;
  qtyUsed: string | number;
  unitPrice: string | number;
  item: { id: string; sku: string; name: string; itemType: ItemTypeValue };
  bin: { id: string; code: string } | null;
}

interface WorkOrderRecord {
  id: string;
  woNumber: string;
  status: WorkOrderStatusValue;
  complaintNotes: string | null;
  createdAt: string;
  customer: { id: string; code: string; name: string };
  itemUnit: {
    id: string;
    vinNo: string;
    color: string | null;
    item?: { id: string; sku: string; name: string } | null;
  } | null;
  mechanic: { id: string; fullName: string } | null;
  items: WoItemRecord[];
}

interface CustomerOption {
  id: string;
  code: string;
  name: string;
}

interface AssigneeOption {
  id: string;
  username: string;
  fullName: string;
  role: { code: string; name: string };
}

interface ItemOption {
  id: string;
  sku: string;
  name: string;
  itemType: ItemTypeValue;
  parentUnits?: Array<{ parentItemId: string; positionNotes: string | null }>;
}

interface PartBalanceOption {
  id: string;
  binId: string;
  batchNo: string;
  vinNo: string;
  qtyOnHand: string | number;
  qtyReserved: string | number;
  bin: {
    id: string;
    code: string;
    isFrozen: boolean;
    warehouse: { code: string; name: string; warehouseType?: string };
  };
}

interface PartDraftRow {
  rowKey: string;
  itemId: string;
  itemLabel: string;
  itemType: ItemTypeValue | null;
  balanceId: string;
  binId: string;
  batchNo: string;
  qtyUsed: number;
  unitPrice: number;
}

function createEmptyPartRow(): PartDraftRow {
  return {
    rowKey: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    itemId: '',
    itemLabel: '',
    itemType: null,
    balanceId: '',
    binId: '',
    batchNo: '',
    qtyUsed: 1,
    unitPrice: 0,
  };
}

function WoPartRowEditor({
  row,
  index,
  canRemove,
  unitItemId,
  onUpdate,
  onRemove,
}: {
  row: PartDraftRow;
  index: number;
  canRemove: boolean;
  unitItemId?: string;
  onUpdate: (patch: Partial<PartDraftRow>) => void;
  onRemove: () => void;
}) {
  const isService = row.itemType === 'SERVICE_LTS';

  const balancesQuery = useQuery({
    queryKey: ['inventory-balances', 'for-workshop-row', row.itemId],
    queryFn: () =>
      apiClient.getPaginated<PartBalanceOption>('/inventory/balances', {
        page: 1,
        limit: 50,
        itemId: row.itemId,
      }),
    enabled: Boolean(row.itemId) && !isService,
  });

  const availableBalances = React.useMemo(
    () =>
      (balancesQuery.data?.data ?? []).filter(
        (r) =>
          !r.bin.isFrozen &&
          r.bin.warehouse.warehouseType !== 'QUARANTINE' &&
          Number(r.qtyOnHand) - Number(r.qtyReserved) > 0,
      ),
    [balancesQuery.data],
  );

  // Auto-select first available bin when item is chosen and bin is still empty
  React.useEffect(() => {
    if (!row.itemId || isService) {
      if (row.binId || row.balanceId) {
        onUpdate({ balanceId: '', binId: '', batchNo: '' });
      }
      return;
    }
    if (balancesQuery.isLoading) return;
    if (row.balanceId && availableBalances.some((b) => b.id === row.balanceId)) return;
    const first = availableBalances[0];
    if (first) {
      onUpdate({ balanceId: first.id, binId: first.binId, batchNo: first.batchNo });
    } else if (row.binId || row.balanceId) {
      onUpdate({ balanceId: '', binId: '', batchNo: '' });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [row.itemId, isService, availableBalances, balancesQuery.isLoading]);

  return (
    <div className="space-y-2.5 rounded-2xl border border-orange-100 bg-white p-3.5 shadow-[0_1px_4px_rgba(15,23,42,0.03)]">
      <div className="flex items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 text-[11px] font-bold text-orange-600">
          Baris #{index + 1}
          {isService ? <Badge variant="secondary">Jasa / Non-Stok</Badge> : null}
        </span>
        {canRemove ? (
          <button
            type="button"
            onClick={onRemove}
            className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold text-rose-600 transition-colors hover:bg-rose-50 cursor-pointer"
          >
            <Trash2 className="h-3 w-3" />
            Hapus
          </button>
        ) : null}
      </div>

      <div className="grid gap-2.5 sm:grid-cols-12">
        <div className={isService ? 'sm:col-span-6' : 'sm:col-span-6'}>
          <Label className="text-[11px]">Item / Jasa *</Label>
          <AsyncSearchableSelect<ItemOption>
            value={row.itemId}
            initialLabel={row.itemLabel || undefined}
            onChange={(val, chosen) => {
              onUpdate({
                itemId: val,
                itemLabel: chosen ? `${chosen.sku} — ${chosen.name}` : '',
                itemType: chosen?.itemType ?? null,
                balanceId: '',
                binId: '',
                batchNo: '',
              });
            }}
            endpoint="/items"
            placeholder="Cari & Pilih Item / Jasa..."
            searchPlaceholder="Ketik SKU, barcode, atau nama part/jasa..."
            required
            sortItems={(list) => {
              if (!unitItemId) return list;
              return list.sort((a, b) => {
                const aMatch = (a.parentUnits ?? []).some((p) => p.parentItemId === unitItemId) ? 1 : 0;
                const bMatch = (b.parentUnits ?? []).some((p) => p.parentItemId === unitItemId) ? 1 : 0;
                return bMatch - aMatch;
              });
            }}
            mapOption={(it) => {
              const match = unitItemId
                ? (it.parentUnits ?? []).find((p) => p.parentItemId === unitItemId)
                : undefined;
              return {
                value: it.id,
                label: `${match ? '★ ' : ''}${it.sku} — ${it.name}`,
                sublabel: match
                  ? `Cocok untuk Unit Ini${match.positionNotes ? ` (${match.positionNotes})` : ''} • ${it.itemType}`
                  : it.itemType,
              };
            }}
          />
        </div>

        {!isService ? (
          <div className="sm:col-span-6">
            <Label className="text-[11px]">Bin Sumber (Stok Tersedia) *</Label>
            <SearchableSelect
              value={row.balanceId}
              onChange={(balId) => {
                const chosen = availableBalances.find((r) => r.id === balId);
                if (chosen) {
                  onUpdate({ balanceId: balId, binId: chosen.binId, batchNo: chosen.batchNo });
                } else {
                  onUpdate({ balanceId: '', binId: '', batchNo: '' });
                }
              }}
              placeholder={
                !row.itemId
                  ? 'Pilih item dulu...'
                  : balancesQuery.isLoading
                    ? 'Memuat bin...'
                    : availableBalances.length === 0
                      ? 'Stok tersedia kosong'
                      : 'Pilih Bin...'
              }
              searchPlaceholder="Cari gudang, kode bin, atau batch..."
              required
              options={availableBalances.map((r) => {
                const avail = Math.max(0, Number(r.qtyOnHand) - Number(r.qtyReserved));
                return {
                  value: r.id,
                  label: `${r.bin.warehouse.code} / ${r.bin.code}${r.batchNo ? ` (Batch: ${r.batchNo})` : ''}`,
                  sublabel: `Tersedia: ${formatNumberID(avail)}`,
                };
              })}
            />
          </div>
        ) : null}

        <div className="sm:col-span-3">
          <Label className="text-[11px]">Qty *</Label>
          <Input
            type="number"
            min="0.001"
            step="any"
            value={row.qtyUsed}
            onChange={(e) => onUpdate({ qtyUsed: Number(e.target.value) })}
            required
          />
        </div>
        <div className="sm:col-span-5">
          <Label className="text-[11px]">Harga Satuan (IDR) *</Label>
          <Input
            type="number"
            min="0"
            step="any"
            value={row.unitPrice}
            onChange={(e) => onUpdate({ unitPrice: Number(e.target.value) })}
            required
          />
        </div>
        {!isService ? (
          <div className="sm:col-span-4">
            <Label className="text-[11px]">Batch No (Jika BATCH)</Label>
            <Input
              value={row.batchNo}
              onChange={(e) => onUpdate({ batchNo: e.target.value })}
              placeholder="Otomatis dari bin"
            />
          </div>
        ) : (
          <div className="flex items-end sm:col-span-4">
            <p className="w-full rounded-xl bg-slate-50 px-3 py-2 text-right font-mono text-xs font-bold text-slate-700">
              Subtotal: {formatCurrencyIDR((Number(row.qtyUsed) || 0) * (Number(row.unitPrice) || 0))}
            </p>
          </div>
        )}
      </div>
    </div>
  );
}

const WO_BADGE: Record<WorkOrderStatusValue, 'default' | 'secondary' | 'warning' | 'success'> = {
  OPEN: 'default',
  IN_PROGRESS: 'secondary',
  WAITING_PARTS: 'warning',
  COMPLETED: 'success',
};

export default function WorkshopPage() {
  const queryClient = useQueryClient();
  const { hasPermission } = useAuth();
  const canCreate = hasPermission('workshop:create');
  const canUpdate = hasPermission('workshop:update');

  const [page, setPage] = React.useState(1);
  const limit = 20;
  const [search, setSearch] = React.useState('');
  const [statusFilter, setStatusFilter] = React.useState('');
  const [mechanicFilter, setMechanicFilter] = React.useState('');

  const [createOpen, setCreateOpen] = React.useState(false);
  const [customerId, setCustomerId] = React.useState('');
  const [itemUnitId, setItemUnitId] = React.useState('');
  const [mechanicId, setMechanicId] = React.useState('');
  const [complaintNotes, setComplaintNotes] = React.useState('');

  const [detailWo, setDetailWo] = React.useState<WorkOrderRecord | null>(null);
  const [draftRows, setDraftRows] = React.useState<PartDraftRow[]>([createEmptyPartRow()]);

  const woQuery = useQuery({
    queryKey: ['work-orders', { page, limit, search, statusFilter, mechanicFilter }],
    queryFn: () =>
      apiClient.getPaginated<WorkOrderRecord>('/work-orders', {
        page,
        limit,
        search: search || undefined,
        status: statusFilter || undefined,
        mechanicId: mechanicFilter || undefined,
      }),
  });

  // Reset draft rows whenever opening a different WO
  React.useEffect(() => {
    if (detailWo) {
      setDraftRows([createEmptyPartRow()]);
    }
  }, [detailWo?.id]);

  const draftTotalEstimate = React.useMemo(
    () => draftRows.reduce((sum, r) => sum + (Number(r.qtyUsed) || 0) * (Number(r.unitPrice) || 0), 0),
    [draftRows],
  );

  const createMutation = useMutation({
    mutationFn: () =>
      apiClient.post<WorkOrderRecord>('/work-orders', {
        customerId,
        itemUnitId: itemUnitId || null,
        mechanicId: mechanicId || null,
        complaintNotes: complaintNotes || null,
      }),
    onSuccess: () => {
      toast.success('Work Order berhasil dibuat.');
      queryClient.invalidateQueries({ queryKey: ['work-orders'] });
      setCreateOpen(false);
      setItemUnitId('');
      setMechanicId('');
      setComplaintNotes('');
    },
    onError: (err) => toast.error(err instanceof ApiError ? err.message : 'Gagal membuat Work Order.'),
  });

  const statusMutation = useMutation({
    mutationFn: ({
      id,
      status,
      mechanicId: nextMechanicId,
    }: {
      id: string;
      status: WorkOrderStatusValue;
      mechanicId?: string | null;
    }) =>
      apiClient.patch<WorkOrderRecord>(`/work-orders/${id}/status`, {
        status,
        ...(nextMechanicId !== undefined ? { mechanicId: nextMechanicId } : {}),
      }),
    onSuccess: (updated) => {
      toast.success('Work Order berhasil diperbarui.');
      queryClient.invalidateQueries({ queryKey: ['work-orders'] });
      setDetailWo(updated);
    },
    onError: (err) => toast.error(err instanceof ApiError ? err.message : 'Gagal memperbarui WO.'),
  });

  const addItemMutation = useMutation({
    mutationFn: () => {
      const validRows = draftRows.filter((r) => r.itemId.trim().length > 0);
      if (validRows.length === 0) {
        throw new Error('Pilih minimal 1 sparepart atau jasa terlebih dahulu.');
      }
      return apiClient.post(`/work-orders/${detailWo!.id}/items`, {
        items: validRows.map((r) => ({
          itemId: r.itemId,
          binId: r.itemType === 'SERVICE_LTS' ? null : r.binId,
          batchNo: r.itemType === 'SERVICE_LTS' ? '' : r.batchNo,
          qtyUsed: r.qtyUsed,
          unitPrice: r.unitPrice,
        })),
      });
    },
    onSuccess: async () => {
      const count = draftRows.filter((r) => r.itemId).length;
      toast.success(`${count} sparepart/jasa berhasil ditambahkan ke Work Order.`);
      queryClient.invalidateQueries({ queryKey: ['work-orders'] });
      queryClient.invalidateQueries({ queryKey: ['stock-balances'] });
      queryClient.invalidateQueries({ queryKey: ['inventory-balances'] });
      if (detailWo) {
        const refreshed = await apiClient.get<WorkOrderRecord>(`/work-orders/${detailWo.id}`);
        setDetailWo(refreshed);
      }
      setDraftRows([createEmptyPartRow()]);
    },
    onError: (err) =>
      toast.error(
        err instanceof ApiError
          ? err.message
          : err instanceof Error
            ? err.message
            : 'Gagal menambah item Work Order.',
      ),
  });

  const handleScanSkuForDraft = async (code: string) => {
    const cleaned = code.trim();
    if (!cleaned) return;
    try {
      const res = await apiClient.getPaginated<ItemOption>('/items', {
        page: 1,
        limit: 10,
        search: cleaned,
      });
      const exact =
        res.data.find((it) => it.sku.toLowerCase() === cleaned.toLowerCase()) ?? res.data[0];
      if (!exact) {
        toast.error(`SKU / barcode "${cleaned}" tidak ditemukan.`);
        return;
      }

      setDraftRows((prev) => {
        const emptyIdx = prev.findIndex((r) => !r.itemId);
        const filled: PartDraftRow = {
          ...createEmptyPartRow(),
          itemId: exact.id,
          itemLabel: `${exact.sku} — ${exact.name}`,
          itemType: exact.itemType,
        };
        if (emptyIdx !== -1) {
          const next = [...prev];
          next[emptyIdx] = { ...next[emptyIdx], ...filled, rowKey: next[emptyIdx].rowKey };
          return next;
        }
        return [...prev, filled];
      });
      toast.success(`Ditambahkan ke daftar: ${exact.sku} — ${exact.name}`);
    } catch {
      toast.error('Gagal mencari item dari hasil scan.');
    }
  };

  const columns: ColumnDef<WorkOrderRecord>[] = [
    {
      accessorKey: 'woNumber',
      header: 'No. Work Order',
      cell: ({ row }) => (
        <div>
          <p className="font-mono font-semibold text-slate-900">{row.original.woNumber}</p>
          <p className="text-xs text-slate-500">{formatDateTimeID(row.original.createdAt)}</p>
        </div>
      ),
    },
    {
      id: 'customer',
      header: 'Pelanggan & Unit VIN',
      cell: ({ row }) => (
        <div>
          <p className="font-medium text-slate-900">{row.original.customer.name}</p>
          <p className="font-mono text-xs text-slate-500">
            {row.original.itemUnit ? `VIN: ${row.original.itemUnit.vinNo}` : 'Tanpa VIN'}
          </p>
        </div>
      ),
    },
    {
      id: 'mechanic',
      header: 'Mekanik',
      cell: ({ row }) => <span className="text-sm text-slate-700">{row.original.mechanic?.fullName ?? '-'}</span>,
    },
    {
      accessorKey: 'status',
      header: 'Status',
      cell: ({ row }) => <Badge variant={WO_BADGE[row.original.status]}>{row.original.status}</Badge>,
    },
    {
      id: 'actions',
      header: 'Aksi',
      cell: ({ row }) => (
        <Button variant="outline" size="sm" onClick={() => setDetailWo(row.original)}>
          <Eye className="h-3.5 w-3.5" />
          Detail & Part/Jasa
        </Button>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Workshop & Work Order Bengkel</h1>
          <p className="text-sm text-slate-500">
            Catat servis unit, pemakaian sparepart (potong stok gudang), dan jasa mekanik (SERVICE_LTS).
          </p>
        </div>
        {canCreate ? (
          <Button onClick={() => setCreateOpen(true)}>
            <Plus className="h-4 w-4" />
            Buat Work Order
          </Button>
        ) : null}
      </div>

      <DataTable
        columns={columns}
        data={woQuery.data?.data ?? []}
        meta={woQuery.data?.meta}
        isLoading={woQuery.isLoading}
        isError={woQuery.isError}
        onRetry={() => woQuery.refetch()}
        search={search}
        onSearchChange={(v) => {
          setSearch(v);
          setPage(1);
        }}
        searchPlaceholder="Cari No. WO, customer, atau VIN..."
        page={page}
        onPageChange={setPage}
        filters={
          <>
            <Select
              value={statusFilter}
              onChange={(e) => {
                setStatusFilter(e.target.value);
                setPage(1);
              }}
              className="w-44"
            >
              <option value="">Semua Status</option>
              {WorkOrderStatusEnum.options.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </Select>
            <div className="w-56">
              <AsyncSearchableSelect<AssigneeOption>
                value={mechanicFilter}
                onChange={(val) => {
                  setMechanicFilter(val);
                  setPage(1);
                }}
                endpoint="/work-orders/assignees"
                placeholder="Semua Mekanik / PIC"
                searchPlaceholder="Cari nama mekanik / PIC..."
                mapOption={(u) => ({
                  value: u.id,
                  label: u.fullName,
                  sublabel: `${u.role.name} (@${u.username})`,
                })}
              />
            </div>
          </>
        }
      />

      {/* Modal Buat WO */}
      <Dialog open={createOpen} onOpenChange={setCreateOpen} title="Buat Work Order Baru">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            createMutation.mutate();
          }}
          className="space-y-4"
        >
          <div>
            <Label>Pelanggan</Label>
            <AsyncSearchableSelect<CustomerOption>
              value={customerId}
              onChange={(val) => setCustomerId(val)}
              endpoint="/customers"
              placeholder="Cari & Pilih Pelanggan..."
              searchPlaceholder="Ketik kode atau nama pelanggan..."
              required
              mapOption={(c) => ({
                value: c.id,
                label: `${c.code} — ${c.name}`,
              })}
            />
          </div>
          <div>
            <Label>Unit Kendaraan / VIN (Opsional)</Label>
            <AsyncSearchableSelect<{ id: string; vinNo: string; color: string | null; item: { name: string } }>
              value={itemUnitId}
              onChange={(val) => setItemUnitId(val)}
              endpoint="/item-units"
              placeholder="Tanpa VIN / Servis Umum"
              searchPlaceholder="Ketik nomor VIN atau model..."
              mapOption={(u) => ({
                value: u.id,
                label: `${u.vinNo} — ${u.item.name}`,
                sublabel: u.color ?? undefined,
              })}
            />
          </div>
          <div>
            <Label>Penugasan Mekanik / PIC</Label>
            <AsyncSearchableSelect<AssigneeOption>
              value={mechanicId}
              onChange={(val) => setMechanicId(val)}
              endpoint="/work-orders/assignees"
              placeholder="Pilih Mekanik / PIC yang ditugaskan..."
              searchPlaceholder="Ketik nama mekanik atau teknisi..."
              mapOption={(u) => ({
                value: u.id,
                label: u.fullName,
                sublabel: `${u.role.name} (@${u.username})`,
              })}
            />
          </div>
          <div>
            <Label>Keluhan / Instruksi Servis</Label>
            <Textarea
              value={complaintNotes}
              onChange={(e) => setComplaintNotes(e.target.value)}
              placeholder="Contoh: Servis berkala 10.000 KM..."
            />
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setCreateOpen(false)}>
              Batal
            </Button>
            <Button type="submit" disabled={createMutation.isPending}>
              {createMutation.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
              Simpan WO
            </Button>
          </div>
        </form>
      </Dialog>

      {/* Modal Detail & Tambah Banyak Part / Jasa Sekaligus */}
      <Dialog
        open={Boolean(detailWo)}
        onOpenChange={(open) => {
          if (!open) setDetailWo(null);
        }}
        title={`Work Order · ${detailWo?.woNumber ?? ''}`}
        description={
          detailWo?.itemUnit
            ? `Unit: ${detailWo.itemUnit.vinNo}${detailWo.itemUnit.item ? ` (${detailWo.itemUnit.item.name})` : ''}`
            : detailWo?.customer.name
        }
        maxWidthClassName="max-w-4xl"
      >
        {detailWo ? (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-orange-100 bg-[#FFF7ED]/60 px-4 py-3">
              <div className="flex flex-wrap items-center gap-3 text-xs">
                <div className="flex items-center gap-1.5">
                  <span className="font-semibold text-slate-600">Status WO:</span>
                  <Badge variant={WO_BADGE[detailWo.status]}>{detailWo.status}</Badge>
                </div>
                <div className="flex items-center gap-1.5">
                  <span className="font-semibold text-slate-600">Ditugaskan ke:</span>
                  {canUpdate ? (
                    <div className="w-52">
                      <AsyncSearchableSelect<AssigneeOption>
                        value={detailWo.mechanic?.id ?? ''}
                        initialLabel={detailWo.mechanic?.fullName}
                        onChange={(val) =>
                          statusMutation.mutate({
                            id: detailWo.id,
                            status: detailWo.status,
                            mechanicId: val || null,
                          })
                        }
                        endpoint="/work-orders/assignees"
                        placeholder="Belum ditugaskan..."
                        searchPlaceholder="Cari mekanik / PIC..."
                        mapOption={(u) => ({
                          value: u.id,
                          label: u.fullName,
                          sublabel: `${u.role.name} (@${u.username})`,
                        })}
                      />
                    </div>
                  ) : (
                    <span className="font-bold text-slate-900">
                      {detailWo.mechanic?.fullName ?? 'Belum ditugaskan'}
                    </span>
                  )}
                </div>
              </div>
              <div className="flex items-center gap-2">
                {canUpdate ? (
                  <Select
                    value={detailWo.status}
                    onChange={(e) =>
                      statusMutation.mutate({
                        id: detailWo.id,
                        status: e.target.value as WorkOrderStatusValue,
                      })
                    }
                    className="h-8 w-40 text-xs"
                  >
                    {WorkOrderStatusEnum.options.map((s) => (
                      <option key={s} value={s}>
                        {s}
                      </option>
                    ))}
                  </Select>
                ) : null}
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() =>
                    printWorkOrderDocument({
                      woNumber: detailWo.woNumber,
                      createdAt: detailWo.createdAt,
                      status: detailWo.status,
                      customerCode: detailWo.customer.code,
                      customerName: detailWo.customer.name,
                      vinNo: detailWo.itemUnit?.vinNo ?? null,
                      unitColor: detailWo.itemUnit?.color ?? null,
                      mechanicName: detailWo.mechanic?.fullName ?? null,
                      complaintNotes: detailWo.complaintNotes,
                      items: detailWo.items.map((it) => ({
                        sku: it.item.sku,
                        name: it.item.name,
                        itemType: it.item.itemType,
                        binCode: it.bin?.code ?? null,
                        batchNo: it.batchNo,
                        qtyUsed: it.qtyUsed,
                        unitPrice: it.unitPrice,
                      })),
                    })
                  }
                >
                  <Printer className="h-3.5 w-3.5" />
                  Cetak WO
                </Button>
              </div>
            </div>

            <div className="overflow-x-auto rounded-lg border border-slate-200">
              <table className="w-full text-left text-sm">
                <thead className="bg-slate-50 text-xs uppercase text-slate-500">
                  <tr>
                    <th className="px-3 py-2">Part / Jasa</th>
                    <th className="px-3 py-2">Bin</th>
                    <th className="px-3 py-2 text-right">Qty</th>
                    <th className="px-3 py-2 text-right">Harga</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {detailWo.items.length === 0 ? (
                    <tr>
                      <td colSpan={4} className="px-3 py-4 text-center text-slate-400">
                        Belum ada pemakaian part atau jasa.
                      </td>
                    </tr>
                  ) : (
                    detailWo.items.map((it) => (
                      <tr key={it.id}>
                        <td className="px-3 py-2">
                          <p className="font-medium text-slate-900">{it.item.name}</p>
                          <p className="font-mono text-xs text-slate-500">
                            {it.item.sku} • {it.item.itemType}
                          </p>
                        </td>
                        <td className="px-3 py-2 font-mono text-xs">{it.bin?.code ?? 'Non-Stok'}</td>
                        <td className="px-3 py-2 text-right">{formatNumberID(it.qtyUsed)}</td>
                        <td className="px-3 py-2 text-right">{formatCurrencyIDR(it.unitPrice)}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>

            {canCreate && detailWo.status !== 'COMPLETED' ? (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  addItemMutation.mutate();
                }}
                className="space-y-3.5 rounded-2xl border border-orange-200/80 bg-[#FFF7ED]/55 p-4"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="flex items-center gap-1.5 text-sm font-bold text-slate-900">
                      <Wrench className="h-4 w-4 text-orange-600" />
                      Tambah Pemakaian Sparepart / Jasa LTS ({draftRows.length} baris)
                    </p>
                    <p className="text-[11px] text-slate-500">
                      Bisa tambah beberapa sparepart &amp; jasa sekaligus, lalu simpan dalam 1 klik.
                    </p>
                  </div>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => setDraftRows((prev) => [...prev, createEmptyPartRow()])}
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Tambah Baris
                  </Button>
                </div>

                <BarcodeScanInput
                  compact
                  placeholder="Scan barcode SKU sparepart untuk langsung masuk ke baris..."
                  onScan={(code) => void handleScanSkuForDraft(code)}
                />

                <div className="space-y-2.5">
                  {draftRows.map((row, idx) => (
                    <WoPartRowEditor
                      key={row.rowKey}
                      row={row}
                      index={idx}
                      canRemove={draftRows.length > 1}
                      unitItemId={detailWo.itemUnit?.item?.id}
                      onUpdate={(patch) =>
                        setDraftRows((prev) =>
                          prev.map((r) => (r.rowKey === row.rowKey ? { ...r, ...patch } : r)),
                        )
                      }
                      onRemove={() =>
                        setDraftRows((prev) => prev.filter((r) => r.rowKey !== row.rowKey))
                      }
                    />
                  ))}
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3 border-t border-orange-200/60 pt-3">
                  <div className="text-xs text-slate-600">
                    Estimasi Tambahan ({draftRows.filter((r) => r.itemId).length} item):{' '}
                    <span className="font-mono font-bold text-slate-900">
                      {formatCurrencyIDR(draftTotalEstimate)}
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => setDraftRows((prev) => [...prev, createEmptyPartRow()])}
                    >
                      <Plus className="h-3.5 w-3.5" />
                      Tambah Baris
                    </Button>
                    <Button type="submit" size="sm" disabled={addItemMutation.isPending}>
                      {addItemMutation.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
                      Simpan Semua ({draftRows.filter((r) => r.itemId).length || draftRows.length})
                    </Button>
                  </div>
                </div>
              </form>
            ) : null}
          </div>
        ) : null}
      </Dialog>
    </div>
  );
}
