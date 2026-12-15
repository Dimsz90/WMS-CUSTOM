'use client';

import * as React from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { ColumnDef } from '@tanstack/react-table';
import { Eye, Loader2, Plus, Printer, Wrench } from 'lucide-react';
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

interface ItemOption {
  id: string;
  sku: string;
  name: string;
  itemType: ItemTypeValue;
  parentUnits?: Array<{ parentItemId: string; positionNotes: string | null }>;
}

interface BinOption {
  id: string;
  code: string;
  warehouse: { code: string };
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

  const [createOpen, setCreateOpen] = React.useState(false);
  const [customerId, setCustomerId] = React.useState('');
  const [itemUnitId, setItemUnitId] = React.useState('');
  const [complaintNotes, setComplaintNotes] = React.useState('');

  const [detailWo, setDetailWo] = React.useState<WorkOrderRecord | null>(null);
  const [partItemId, setPartItemId] = React.useState('');
  const [selectedPartItem, setSelectedPartItem] = React.useState<ItemOption | null>(null);
  const [partBalanceId, setPartBalanceId] = React.useState('');
  const [partBinId, setPartBinId] = React.useState('');
  const [partBatch, setPartBatch] = React.useState('');
  const [partQty, setPartQty] = React.useState(1);
  const [partPrice, setPartPrice] = React.useState(0);

  const woQuery = useQuery({
    queryKey: ['work-orders', { page, limit, search, statusFilter }],
    queryFn: () =>
      apiClient.getPaginated<WorkOrderRecord>('/work-orders', {
        page,
        limit,
        search: search || undefined,
        status: statusFilter || undefined,
      }),
  });

  const itemsQuery = useQuery({
    queryKey: ['items', 'all'],
    queryFn: () => apiClient.getPaginated<ItemOption>('/items', { page: 1, limit: 100 }),
    enabled: Boolean(detailWo),
  });

  const binsQuery = useQuery({
    queryKey: ['warehouse-bins', 'all'],
    queryFn: () => apiClient.getPaginated<BinOption>('/warehouse-bins', { page: 1, limit: 100 }),
    enabled: Boolean(detailWo),
  });

  const selectedItem = React.useMemo(
    () => selectedPartItem ?? (itemsQuery.data?.data ?? []).find((it) => it.id === partItemId) ?? null,
    [selectedPartItem, itemsQuery.data, partItemId],
  );
  const isServiceItem = selectedItem?.itemType === 'SERVICE_LTS';

  const partBalancesQuery = useQuery({
    queryKey: ['inventory-balances', 'for-workshop', partItemId],
    queryFn: () =>
      apiClient.getPaginated<PartBalanceOption>('/inventory/balances', {
        page: 1,
        limit: 50,
        itemId: partItemId,
      }),
    enabled: Boolean(detailWo) && Boolean(partItemId) && !isServiceItem,
  });

  const availablePartBalances = React.useMemo(
    () =>
      (partBalancesQuery.data?.data ?? []).filter(
        (r) =>
          !r.bin.isFrozen &&
          r.bin.warehouse.warehouseType !== 'QUARANTINE' &&
          Number(r.qtyOnHand) - Number(r.qtyReserved) > 0,
      ),
    [partBalancesQuery.data],
  );

  // Auto-select first available bin & batch when sparepart is selected
  React.useEffect(() => {
    if (!detailWo || !partItemId || isServiceItem) {
      setPartBalanceId('');
      setPartBinId('');
      setPartBatch('');
      return;
    }
    if (partBalancesQuery.isLoading) return;
    const first = availablePartBalances[0];
    if (first) {
      setPartBalanceId(first.id);
      setPartBinId(first.binId);
      setPartBatch(first.batchNo);
    } else {
      setPartBalanceId('');
      setPartBinId('');
      setPartBatch('');
    }
  }, [detailWo, partItemId, isServiceItem, availablePartBalances, partBalancesQuery.isLoading]);

  const createMutation = useMutation({
    mutationFn: () =>
      apiClient.post<WorkOrderRecord>('/work-orders', {
        customerId,
        itemUnitId: itemUnitId || null,
        complaintNotes: complaintNotes || null,
      }),
    onSuccess: () => {
      toast.success('Work Order berhasil dibuat.');
      queryClient.invalidateQueries({ queryKey: ['work-orders'] });
      setCreateOpen(false);
      setItemUnitId('');
      setComplaintNotes('');
    },
    onError: (err) => toast.error(err instanceof ApiError ? err.message : 'Gagal membuat Work Order.'),
  });

  const statusMutation = useMutation({
    mutationFn: ({ id, status }: { id: string; status: WorkOrderStatusValue }) =>
      apiClient.patch<WorkOrderRecord>(`/work-orders/${id}/status`, { status }),
    onSuccess: (updated) => {
      toast.success(`Status Work Order diperbarui menjadi ${updated.status}.`);
      queryClient.invalidateQueries({ queryKey: ['work-orders'] });
      setDetailWo(updated);
    },
    onError: (err) => toast.error(err instanceof ApiError ? err.message : 'Gagal mengubah status WO.'),
  });

  const addItemMutation = useMutation({
    mutationFn: () =>
      apiClient.post(`/work-orders/${detailWo!.id}/items`, {
        itemId: partItemId,
        binId: isServiceItem ? null : partBinId,
        batchNo: isServiceItem ? '' : partBatch,
        qtyUsed: partQty,
        unitPrice: partPrice,
      }),
    onSuccess: () => {
      toast.success(
        isServiceItem
          ? 'Jasa service (LTS) ditambahkan ke Work Order.'
          : 'Pemakaian sparepart dicatat & stok gudang dipotong.',
      );
      queryClient.invalidateQueries({ queryKey: ['work-orders'] });
      queryClient.invalidateQueries({ queryKey: ['stock-balances'] });
      queryClient.invalidateQueries({ queryKey: ['inventory-balances'] });
      setDetailWo(null);
    },
    onError: (err) => toast.error(err instanceof ApiError ? err.message : 'Gagal menambah item Work Order.'),
  });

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

      {/* Modal Detail & Tambah Part / Jasa */}
      <Dialog
        open={Boolean(detailWo)}
        onOpenChange={(open) => {
          if (!open) setDetailWo(null);
        }}
        title={`Work Order ${detailWo?.woNumber ?? ''}`}
        maxWidthClassName="max-w-2xl"
      >
        {detailWo ? (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-zinc-200 bg-zinc-50 px-3 py-2">
              <div className="flex items-center gap-2 text-xs">
                <span className="font-semibold text-zinc-700">Status WO:</span>
                <Badge variant={WO_BADGE[detailWo.status]}>{detailWo.status}</Badge>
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
                className="space-y-3 rounded-lg border border-slate-200 bg-slate-50 p-3"
              >
                <p className="flex items-center gap-1.5 text-sm font-semibold text-slate-800">
                  <Wrench className="h-4 w-4" />
                  Tambah Pemakaian Sparepart / Jasa LTS
                </p>
                <BarcodeScanInput
                  compact
                  placeholder="Scan barcode SKU sparepart atau kode Bin..."
                  onScan={(code) => {
                    const normalized = code.trim().toLowerCase();
                    const matchedItem = (itemsQuery.data?.data ?? []).find(
                      (it) => it.sku.toLowerCase() === normalized,
                    );
                    if (matchedItem) {
                      setPartItemId(matchedItem.id);
                      toast.success(`Item dipilih: ${matchedItem.sku}`);
                      return;
                    }
                    const matchedBal = availablePartBalances.find(
                      (r) => r.bin.code.toLowerCase() === normalized,
                    );
                    if (matchedBal) {
                      setPartBalanceId(matchedBal.id);
                      setPartBinId(matchedBal.binId);
                      setPartBatch(matchedBal.batchNo);
                      toast.success(`Bin dipilih: ${matchedBal.bin.code}`);
                      return;
                    }
                    const matchedBin = (binsQuery.data?.data ?? []).find(
                      (b) => b.code.toLowerCase() === normalized,
                    );
                    if (matchedBin) {
                      setPartBinId(matchedBin.id);
                      toast.success(`Bin dipilih: ${matchedBin.code}`);
                      return;
                    }
                    toast.error(`Kode "${code}" tidak ditemukan di daftar item atau bin.`);
                  }}
                />
                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <Label className="text-xs">Item / Jasa</Label>
                    <AsyncSearchableSelect<ItemOption>
                      value={partItemId}
                      onChange={(val, chosen) => {
                        setPartItemId(val);
                        setSelectedPartItem(chosen ?? null);
                      }}
                      endpoint="/items"
                      placeholder="Cari & Pilih Item / Jasa..."
                      searchPlaceholder="Ketik SKU, barcode, atau nama part/jasa..."
                      required
                      sortItems={(list) => {
                        const unitItemId = detailWo.itemUnit?.item?.id;
                        if (!unitItemId) return list;
                        return list.sort((a, b) => {
                          const aMatch = (a.parentUnits ?? []).some((p) => p.parentItemId === unitItemId) ? 1 : 0;
                          const bMatch = (b.parentUnits ?? []).some((p) => p.parentItemId === unitItemId) ? 1 : 0;
                          return bMatch - aMatch;
                        });
                      }}
                      mapOption={(it) => {
                        const unitItemId = detailWo.itemUnit?.item?.id;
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
                  {!isServiceItem ? (
                    <div>
                      <Label className="text-xs">Bin Sumber (Stok Tersedia)</Label>
                      <SearchableSelect
                        value={partBalanceId}
                        onChange={(balId) => {
                          const chosen = availablePartBalances.find((r) => r.id === balId);
                          setPartBalanceId(balId);
                          if (chosen) {
                            setPartBinId(chosen.binId);
                            setPartBatch(chosen.batchNo);
                          } else {
                            setPartBinId('');
                            setPartBatch('');
                          }
                        }}
                        placeholder={
                          !partItemId
                            ? 'Pilih item terlebih dahulu...'
                            : partBalancesQuery.isLoading
                              ? 'Memuat bin...'
                              : availablePartBalances.length === 0
                                ? 'Stok tersedia kosong'
                                : 'Pilih Bin...'
                        }
                        searchPlaceholder="Cari gudang, kode bin, atau batch..."
                        required
                        options={availablePartBalances.map((r) => {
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
                  <div>
                    <Label className="text-xs">Qty</Label>
                    <Input
                      type="number"
                      min="0.001"
                      step="any"
                      value={partQty}
                      onChange={(e) => setPartQty(Number(e.target.value))}
                      required
                    />
                  </div>
                  <div>
                    <Label className="text-xs">Harga Satuan (IDR)</Label>
                    <Input
                      type="number"
                      min="0"
                      step="any"
                      value={partPrice}
                      onChange={(e) => setPartPrice(Number(e.target.value))}
                      required
                    />
                  </div>
                  {!isServiceItem ? (
                    <div>
                      <Label className="text-xs">Batch No (Jika BATCH)</Label>
                      <Input value={partBatch} onChange={(e) => setPartBatch(e.target.value)} />
                    </div>
                  ) : null}
                </div>
                <div className="flex justify-end">
                  <Button type="submit" size="sm" disabled={addItemMutation.isPending}>
                    {addItemMutation.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
                    Tambahkan
                  </Button>
                </div>
              </form>
            ) : null}
          </div>
        ) : null}
      </Dialog>
    </div>
  );
}
