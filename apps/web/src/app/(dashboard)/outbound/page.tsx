'use client';

import * as React from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { ColumnDef } from '@tanstack/react-table';
import { AlertTriangle, CheckCircle2, Lock, Plus, Printer, Send, Snowflake, Trash2, XCircle } from 'lucide-react';
import { toast } from 'sonner';
import {
  DeliveryOrderStatusEnum,
  SalesOrderStatusEnum,
  type DeliveryOrderStatusValue,
  type SalesOrderStatusValue,
} from '@wms/shared';
import { BarcodeScanInput } from '@/components/shared/barcode-scanner';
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
import { printDeliveryOrderDocument } from '@/lib/print-document';
import { cn, formatDateTimeID, formatNumberID } from '@/lib/utils';

interface CustomerOption {
  id: string;
  code: string;
  name: string;
}

interface ItemOption {
  id: string;
  sku: string;
  name: string;
}

interface BinOption {
  id: string;
  code: string;
  warehouse: { code: string };
}

interface StockBalanceOption {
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

interface SoItemRecord {
  id: string;
  itemId: string;
  qtyOrdered: string | number;
  qtyReserved: string | number;
  qtyPicked: string | number;
  item: { id: string; sku: string; name: string; trackingMode: string };
}

interface SalesOrderRecord {
  id: string;
  soNumber: string;
  customerId: string;
  status: SalesOrderStatusValue;
  notes: string | null;
  createdAt: string;
  customer: CustomerOption;
  items: SoItemRecord[];
}

interface DeliveryOrderRecord {
  id: string;
  doNumber: string;
  soId: string;
  shippingDate: string;
  driverInfo: string | null;
  status: DeliveryOrderStatusValue;
  createdAt: string;
  salesOrder: {
    id: string;
    soNumber: string;
    status: SalesOrderStatusValue;
    customer: CustomerOption;
  };
}

const SO_BADGE: Record<SalesOrderStatusValue, 'default' | 'secondary' | 'warning' | 'success' | 'destructive'> = {
  OPEN: 'default',
  RESERVED: 'secondary',
  PICKING: 'warning',
  PACKED: 'warning',
  SHIPPED: 'success',
  CANCELLED: 'destructive',
};

const DO_BADGE: Record<DeliveryOrderStatusValue, 'default' | 'secondary' | 'success'> = {
  DRAFT: 'default',
  DISPATCHED: 'secondary',
  DELIVERED: 'success',
};

export default function OutboundPage() {
  const queryClient = useQueryClient();
  const { hasPermission } = useAuth();
  const canCreate = hasPermission('outbound:create');
  const canUpdate = hasPermission('outbound:update');

  const [tab, setTab] = React.useState<'so' | 'do'>('so');
  const [page, setPage] = React.useState(1);
  const limit = 20;
  const [search, setSearch] = React.useState('');
  const [soStatusFilter, setSoStatusFilter] = React.useState('');
  const [doStatusFilter, setDoStatusFilter] = React.useState('');

  const [createSoOpen, setCreateSoOpen] = React.useState(false);
  const [customerId, setCustomerId] = React.useState('');
  const [soLines, setSoLines] = React.useState<Array<{ itemId: string; qtyOrdered: number }>>([
    { itemId: '', qtyOrdered: 1 },
  ]);

  const [reserveSo, setReserveSo] = React.useState<SalesOrderRecord | null>(null);
  const [cancelSo, setCancelSo] = React.useState<SalesOrderRecord | null>(null);
  const [allocBalanceId, setAllocBalanceId] = React.useState('');
  const [allocBinId, setAllocBinId] = React.useState('');
  const [allocQty, setAllocQty] = React.useState(1);
  const [allocSoItemId, setAllocSoItemId] = React.useState('');
  const [allocBatch, setAllocBatch] = React.useState('');
  const [allocVin, setAllocVin] = React.useState('');
  const [reserveErrorMsg, setReserveErrorMsg] = React.useState<string | null>(null);

  const [createDoOpen, setCreateDoOpen] = React.useState(false);
  const [doSoId, setDoSoId] = React.useState('');
  const [shippingDate, setShippingDate] = React.useState(() => new Date().toISOString().slice(0, 10));
  const [driverInfo, setDriverInfo] = React.useState('');
  const [dispatchDo, setDispatchDo] = React.useState<DeliveryOrderRecord | null>(null);
  const [dispatchSoItemId, setDispatchSoItemId] = React.useState('');
  const [dispatchBalanceId, setDispatchBalanceId] = React.useState('');
  const [dispatchBinId, setDispatchBinId] = React.useState('');
  const [dispatchQty, setDispatchQty] = React.useState(1);
  const [dispatchBatch, setDispatchBatch] = React.useState('');
  const [dispatchVin, setDispatchVin] = React.useState('');

  const soQuery = useQuery({
    queryKey: ['sales-orders', { page, limit, search, soStatusFilter }],
    queryFn: () =>
      apiClient.getPaginated<SalesOrderRecord>('/sales-orders', {
        page,
        limit,
        search: search || undefined,
        status: soStatusFilter || undefined,
      }),
    enabled: tab === 'so',
  });

  const doQuery = useQuery({
    queryKey: ['delivery-orders', { page, limit, search, doStatusFilter }],
    queryFn: () =>
      apiClient.getPaginated<DeliveryOrderRecord>('/delivery-orders', {
        page,
        limit,
        search: search || undefined,
        status: doStatusFilter || undefined,
      }),
    enabled: tab === 'do',
  });

  const customersQuery = useQuery({
    queryKey: ['customers', 'all'],
    queryFn: () => apiClient.getPaginated<CustomerOption>('/customers', { page: 1, limit: 100 }),
    enabled: createSoOpen,
  });

  const itemsQuery = useQuery({
    queryKey: ['items', 'all'],
    queryFn: () => apiClient.getPaginated<ItemOption>('/items', { page: 1, limit: 100 }),
    enabled: createSoOpen,
  });

  const binsQuery = useQuery({
    queryKey: ['warehouse-bins', 'all'],
    queryFn: () => apiClient.getPaginated<BinOption>('/warehouse-bins', { page: 1, limit: 100 }),
    enabled: Boolean(reserveSo) || Boolean(dispatchDo),
  });

  const selectedReserveSoItem = React.useMemo(
    () => (reserveSo?.items ?? []).find((it) => it.id === allocSoItemId) ?? null,
    [reserveSo, allocSoItemId],
  );

  const itemBalancesQuery = useQuery({
    queryKey: ['inventory-balances', 'for-reserve', selectedReserveSoItem?.itemId],
    queryFn: () =>
      apiClient.getPaginated<StockBalanceOption>('/inventory/balances', {
        page: 1,
        limit: 50,
        itemId: selectedReserveSoItem?.itemId,
      }),
    enabled: Boolean(reserveSo) && Boolean(selectedReserveSoItem?.itemId),
  });

  const availableReserveBalances = React.useMemo(
    () =>
      (itemBalancesQuery.data?.data ?? []).filter(
        (r) =>
          !r.bin.isFrozen &&
          r.bin.warehouse.warehouseType !== 'QUARANTINE' &&
          Number(r.qtyOnHand) - Number(r.qtyReserved) > 0,
      ),
    [itemBalancesQuery.data],
  );

  // Auto-select first available bin + batch/VIN when item changes in Reserve modal
  React.useEffect(() => {
    if (!reserveSo || !selectedReserveSoItem) return;
    if (itemBalancesQuery.isLoading) return;
    const first = availableReserveBalances[0];
    if (first) {
      const avail = Math.max(0, Number(first.qtyOnHand) - Number(first.qtyReserved));
      const needed = Math.max(
        0,
        Number(selectedReserveSoItem.qtyOrdered) -
          Number(selectedReserveSoItem.qtyReserved) -
          Number(selectedReserveSoItem.qtyPicked),
      );
      setAllocBalanceId(first.id);
      setAllocBinId(first.binId);
      setAllocBatch(first.batchNo);
      setAllocVin(first.vinNo);
      setAllocQty(needed > 0 ? Math.min(needed, avail) : Math.min(1, avail));
    } else {
      setAllocBalanceId('');
      setAllocBinId('');
      setAllocBatch('');
      setAllocVin('');
    }
  }, [reserveSo, selectedReserveSoItem, availableReserveBalances, itemBalancesQuery.isLoading]);

  const reservedSosQuery = useQuery({
    queryKey: ['sales-orders', 'reserved-for-do'],
    queryFn: () =>
      apiClient.getPaginated<SalesOrderRecord>('/sales-orders', {
        page: 1,
        limit: 100,
        status: 'RESERVED',
      }),
    enabled: createDoOpen || Boolean(dispatchDo),
  });

  const dispatchSoDetail = React.useMemo(
    () => (reservedSosQuery.data?.data ?? []).find((s) => s.id === dispatchDo?.soId) ?? null,
    [reservedSosQuery.data, dispatchDo],
  );

  // Auto-select first SO item with reserved qty when Picking & Dispatch modal opens
  React.useEffect(() => {
    if (!dispatchDo || !dispatchSoDetail) return;
    if (dispatchSoItemId) return;
    const firstReservedItem =
      dispatchSoDetail.items.find((it) => Number(it.qtyReserved) > 0) ?? dispatchSoDetail.items[0];
    if (firstReservedItem) {
      setDispatchSoItemId(firstReservedItem.id);
    }
  }, [dispatchDo, dispatchSoDetail, dispatchSoItemId]);

  const selectedDispatchSoItem = React.useMemo(
    () => (dispatchSoDetail?.items ?? []).find((it) => it.id === dispatchSoItemId) ?? null,
    [dispatchSoDetail, dispatchSoItemId],
  );

  const dispatchBalancesQuery = useQuery({
    queryKey: ['inventory-balances', 'for-dispatch', selectedDispatchSoItem?.itemId],
    queryFn: () =>
      apiClient.getPaginated<StockBalanceOption>('/inventory/balances', {
        page: 1,
        limit: 50,
        itemId: selectedDispatchSoItem?.itemId,
      }),
    enabled: Boolean(dispatchDo) && Boolean(selectedDispatchSoItem?.itemId),
  });

  const reservedDispatchBalances = React.useMemo(
    () =>
      (dispatchBalancesQuery.data?.data ?? []).filter(
        (r) => !r.bin.isFrozen && Number(r.qtyReserved) > 0,
      ),
    [dispatchBalancesQuery.data],
  );

  // Auto-select first reserved bin + batch/VIN when item changes in Picking & Dispatch modal
  React.useEffect(() => {
    if (!dispatchDo || !selectedDispatchSoItem) return;
    if (dispatchBalancesQuery.isLoading) return;
    const first = reservedDispatchBalances[0];
    if (first) {
      const rsvInBin = Number(first.qtyReserved);
      const rsvInSo = Number(selectedDispatchSoItem.qtyReserved);
      setDispatchBalanceId(first.id);
      setDispatchBinId(first.binId);
      setDispatchBatch(first.batchNo);
      setDispatchVin(first.vinNo);
      setDispatchQty(rsvInSo > 0 ? Math.min(rsvInSo, rsvInBin) : rsvInBin);
    } else {
      setDispatchBalanceId('');
      setDispatchBinId('');
      setDispatchBatch('');
      setDispatchVin('');
    }
  }, [dispatchDo, selectedDispatchSoItem, reservedDispatchBalances, dispatchBalancesQuery.isLoading]);

  const createSoMutation = useMutation({
    mutationFn: () =>
      apiClient.post('/sales-orders', {
        customerId,
        items: soLines,
      }),
    onSuccess: () => {
      toast.success('Sales Order berhasil dibuat.');
      queryClient.invalidateQueries({ queryKey: ['sales-orders'] });
      setCreateSoOpen(false);
    },
    onError: (err) => toast.error(err instanceof ApiError ? err.message : 'Gagal membuat SO.'),
  });

  const reserveMutation = useMutation({
    mutationFn: () =>
      apiClient.post(`/sales-orders/${reserveSo!.id}/reserve`, {
        allocations: [
          {
            soItemId: allocSoItemId,
            binId: allocBinId,
            qty: allocQty,
            batchNo: allocBatch || null,
            vinNo: allocVin || null,
          },
        ],
      }),
    onSuccess: () => {
      toast.success('Stok Sales Order berhasil direservasi.');
      queryClient.invalidateQueries({ queryKey: ['sales-orders'] });
      queryClient.invalidateQueries({ queryKey: ['stock-balances'] });
      queryClient.invalidateQueries({ queryKey: ['inventory-balances'] });
      setReserveErrorMsg(null);
      setReserveSo(null);
    },
    onError: (err) => {
      const msg = err instanceof ApiError ? err.message : 'Gagal mereservasi stok.';
      setReserveErrorMsg(msg);
      toast.error(msg);
    },
  });

  const cancelSoMutation = useMutation({
    mutationFn: (id: string) =>
      apiClient.post(`/sales-orders/${id}/cancel`, {
        allocationsToRelease: [],
      }),
    onSuccess: () => {
      toast.success('Sales Order dibatalkan & seluruh reservasi stok dilepas kembali.');
      queryClient.invalidateQueries({ queryKey: ['sales-orders'] });
      queryClient.invalidateQueries({ queryKey: ['stock-balances'] });
      queryClient.invalidateQueries({ queryKey: ['inventory-balances'] });
      setCancelSo(null);
    },
    onError: (err) => toast.error(err instanceof ApiError ? err.message : 'Gagal membatalkan Sales Order.'),
  });

  const createDoMutation = useMutation({
    mutationFn: () =>
      apiClient.post('/delivery-orders', {
        soId: doSoId,
        shippingDate,
        driverInfo: driverInfo || null,
      }),
    onSuccess: () => {
      toast.success('Draft Delivery Order berhasil dibuat.');
      queryClient.invalidateQueries({ queryKey: ['delivery-orders'] });
      setCreateDoOpen(false);
    },
    onError: (err) => toast.error(err instanceof ApiError ? err.message : 'Gagal membuat DO.'),
  });

  const deliverMutation = useMutation({
    mutationFn: (id: string) => apiClient.post(`/delivery-orders/${id}/deliver`),
    onSuccess: () => {
      toast.success('Delivery Order ditandai DELIVERED.');
      queryClient.invalidateQueries({ queryKey: ['delivery-orders'] });
    },
    onError: (err) => toast.error(err instanceof ApiError ? err.message : 'Gagal memperbarui DO.'),
  });

  const dispatchMutation = useMutation({
    mutationFn: () =>
      apiClient.post(`/delivery-orders/${dispatchDo!.id}/dispatch`, {
        allocations: [
          {
            soItemId: dispatchSoItemId,
            binId: dispatchBinId,
            qty: dispatchQty,
            batchNo: dispatchBatch || null,
            vinNo: dispatchVin || null,
          },
        ],
      }),
    onSuccess: () => {
      toast.success('Delivery Order diberangkatkan (DISPATCHED) & stok reserved dipotong.');
      queryClient.invalidateQueries({ queryKey: ['delivery-orders'] });
      queryClient.invalidateQueries({ queryKey: ['sales-orders'] });
      queryClient.invalidateQueries({ queryKey: ['stock-balances'] });
      queryClient.invalidateQueries({ queryKey: ['inventory-balances'] });
      setDispatchDo(null);
    },
    onError: (err) => toast.error(err instanceof ApiError ? err.message : 'Gagal dispatch DO.'),
  });

  const soColumns: ColumnDef<SalesOrderRecord>[] = [
    {
      accessorKey: 'soNumber',
      header: 'No. Sales Order',
      cell: ({ row }) => (
        <div>
          <p className="font-mono font-semibold text-slate-900">{row.original.soNumber}</p>
          <p className="text-xs text-slate-500">{formatDateTimeID(row.original.createdAt)}</p>
        </div>
      ),
    },
    {
      id: 'customer',
      header: 'Customer / Dealer',
      cell: ({ row }) => <span className="font-medium text-slate-800">{row.original.customer.name}</span>,
    },
    {
      id: 'summary',
      header: 'Ringkasan Item & Status Alokasi',
      cell: ({ row }) => (
        <div className="space-y-1 text-xs">
          {row.original.items.map((it) => {
            const ord = Number(it.qtyOrdered);
            const rsv = Number(it.qtyReserved);
            const picked = Number(it.qtyPicked);
            const fulfilled = rsv + picked;
            const remaining = Math.max(0, ord - fulfilled);
            return (
              <div key={it.id} className="flex flex-wrap items-center gap-1.5 font-mono text-[11px]">
                <span className="font-bold text-zinc-950">{it.item.sku}</span>
                <span className="text-zinc-700">
                  {formatNumberID(fulfilled)}/{formatNumberID(ord)}
                </span>
                {picked >= ord ? (
                  <Badge variant="success">Terkirim</Badge>
                ) : remaining === 0 ? (
                  <Badge variant="secondary">Full Reserved</Badge>
                ) : (
                  <Badge variant="warning">Belum Reserved: {formatNumberID(remaining)}</Badge>
                )}
              </div>
            );
          })}
        </div>
      ),
    },
    {
      accessorKey: 'status',
      header: 'Status',
      cell: ({ row }) => <Badge variant={SO_BADGE[row.original.status]}>{row.original.status}</Badge>,
    },
    {
      id: 'actions',
      header: 'Aksi',
      cell: ({ row }) =>
        canUpdate && (row.original.status === 'OPEN' || row.original.status === 'RESERVED') ? (
          <div className="flex items-center gap-1.5">
            <Button
              size="sm"
              variant="outline"
              onClick={() => {
                setReserveSo(row.original);
                setAllocSoItemId(row.original.items[0]?.id ?? '');
                setAllocQty(1);
              }}
            >
              <Lock className="h-3.5 w-3.5" />
              Reservasi Stok
            </Button>
            <Button
              size="sm"
              variant="outline"
              className="text-rose-600 hover:bg-rose-50 hover:text-rose-700"
              onClick={() => setCancelSo(row.original)}
              title="Batalkan SO & lepas reservasi stok"
            >
              <XCircle className="h-3.5 w-3.5" />
              Batalkan
            </Button>
          </div>
        ) : null,
    },
  ];

  const doColumns: ColumnDef<DeliveryOrderRecord>[] = [
    {
      accessorKey: 'doNumber',
      header: 'No. Delivery Order',
      cell: ({ row }) => (
        <div>
          <p className="font-mono font-semibold text-slate-900">{row.original.doNumber}</p>
          <p className="text-xs text-slate-500">Kirim: {formatDateTimeID(row.original.shippingDate)}</p>
        </div>
      ),
    },
    {
      id: 'so',
      header: 'Referensi SO & Customer',
      cell: ({ row }) => (
        <div>
          <p className="font-mono text-sm font-medium text-slate-900">{row.original.salesOrder.soNumber}</p>
          <p className="text-xs text-slate-500">{row.original.salesOrder.customer.name}</p>
        </div>
      ),
    },
    {
      accessorKey: 'driverInfo',
      header: 'Armada / Pengemudi',
      cell: ({ row }) => <span className="text-sm text-slate-700">{row.original.driverInfo || '-'}</span>,
    },
    {
      accessorKey: 'status',
      header: 'Status',
      cell: ({ row }) => <Badge variant={DO_BADGE[row.original.status]}>{row.original.status}</Badge>,
    },
    {
      id: 'actions',
      header: 'Aksi',
      cell: ({ row }) => (
        <div className="flex items-center gap-1.5">
          {canUpdate && row.original.status === 'DRAFT' ? (
            <Button
              size="sm"
              onClick={() => {
                setDispatchDo(row.original);
                setDispatchSoItemId('');
                setDispatchBalanceId('');
                setDispatchBinId('');
                setDispatchBatch('');
                setDispatchVin('');
                setDispatchQty(1);
              }}
            >
              <Send className="h-3.5 w-3.5" />
              Picking &amp; Dispatch
            </Button>
          ) : null}
          {canUpdate && row.original.status === 'DISPATCHED' ? (
            <Button size="sm" onClick={() => deliverMutation.mutate(row.original.id)}>
              <CheckCircle2 className="h-3.5 w-3.5" />
              Tandai Delivered
            </Button>
          ) : null}
          <Button
            variant="outline"
            size="sm"
            onClick={async () => {
              try {
                const soDetail = await apiClient.get<SalesOrderRecord>(`/sales-orders/${row.original.soId}`);
                printDeliveryOrderDocument({
                  doNumber: row.original.doNumber,
                  shippingDate: row.original.shippingDate,
                  driverInfo: row.original.driverInfo,
                  status: row.original.status,
                  soNumber: row.original.salesOrder.soNumber,
                  customerCode: row.original.salesOrder.customer.code,
                  customerName: row.original.salesOrder.customer.name,
                  notes: soDetail.notes,
                  items: (soDetail.items ?? []).map((it) => ({
                    sku: it.item.sku,
                    name: it.item.name,
                    qtyOrdered: it.qtyOrdered,
                    qtyReserved: it.qtyReserved,
                    qtyPicked: it.qtyPicked,
                  })),
                });
              } catch {
                toast.error('Gagal memuat rincian item untuk mencetak Surat Jalan.');
              }
            }}
            title="Cetak Surat Jalan"
          >
            <Printer className="h-3.5 w-3.5" />
          </Button>
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Outbound (Sales Order & Delivery Order)</h1>
          <p className="text-sm text-slate-500">
            Kelola pesanan dealer/fleet, reservasi stok, dan pengiriman unit serta sparepart.
          </p>
        </div>
        {canCreate ? (
          <div className="flex gap-2">
            <Button variant="outline" onClick={() => setCreateDoOpen(true)}>
              <Send className="h-4 w-4" />
              Buat DO
            </Button>
            <Button onClick={() => setCreateSoOpen(true)}>
              <Plus className="h-4 w-4" />
              Buat SO Baru
            </Button>
          </div>
        ) : null}
      </div>

      <div className="inline-flex rounded-lg border border-slate-200 bg-white p-1">
        <button
          type="button"
          onClick={() => {
            setTab('so');
            setPage(1);
          }}
          className={cn(
            'rounded-md px-4 py-2 text-sm font-medium transition-colors cursor-pointer',
            tab === 'so' ? 'bg-slate-900 text-white' : 'text-slate-600 hover:text-slate-900',
          )}
        >
          Sales Orders (SO)
        </button>
        <button
          type="button"
          onClick={() => {
            setTab('do');
            setPage(1);
          }}
          className={cn(
            'rounded-md px-4 py-2 text-sm font-medium transition-colors cursor-pointer',
            tab === 'do' ? 'bg-slate-900 text-white' : 'text-slate-600 hover:text-slate-900',
          )}
        >
          Delivery Orders (DO)
        </button>
      </div>

      {tab === 'so' ? (
        <DataTable
          columns={soColumns}
          data={soQuery.data?.data ?? []}
          meta={soQuery.data?.meta}
          isLoading={soQuery.isLoading}
          isError={soQuery.isError}
          onRetry={() => soQuery.refetch()}
          search={search}
          onSearchChange={(v) => {
            setSearch(v);
            setPage(1);
          }}
          searchPlaceholder="Cari No. SO atau customer..."
          page={page}
          onPageChange={setPage}
          filters={
            <Select
              value={soStatusFilter}
              onChange={(e) => {
                setSoStatusFilter(e.target.value);
                setPage(1);
              }}
              className="w-40"
            >
              <option value="">Semua Status</option>
              {SalesOrderStatusEnum.options.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </Select>
          }
        />
      ) : (
        <DataTable
          columns={doColumns}
          data={doQuery.data?.data ?? []}
          meta={doQuery.data?.meta}
          isLoading={doQuery.isLoading}
          isError={doQuery.isError}
          onRetry={() => doQuery.refetch()}
          search={search}
          onSearchChange={(v) => {
            setSearch(v);
            setPage(1);
          }}
          searchPlaceholder="Cari No. DO atau No. SO..."
          page={page}
          onPageChange={setPage}
          filters={
            <Select
              value={doStatusFilter}
              onChange={(e) => {
                setDoStatusFilter(e.target.value);
                setPage(1);
              }}
              className="w-40"
            >
              <option value="">Semua Status</option>
              {DeliveryOrderStatusEnum.options.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </Select>
          }
        />
      )}

      {/* Modal Buat SO */}
      <Dialog open={createSoOpen} onOpenChange={setCreateSoOpen} title="Buat Sales Order Baru">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            createSoMutation.mutate();
          }}
          className="space-y-4"
        >
          <div>
            <Label>Customer / Dealer</Label>
            <SearchableSelect
              value={customerId}
              onChange={setCustomerId}
              placeholder="Pilih Customer..."
              searchPlaceholder="Cari kode atau nama customer..."
              required
              options={(customersQuery.data?.data ?? []).map((c) => ({
                value: c.id,
                label: `${c.code} — ${c.name}`,
              }))}
            />
          </div>
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <Label>Item Order</Label>
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => setSoLines((p) => [...p, { itemId: '', qtyOrdered: 1 }])}
              >
                <Plus className="h-3.5 w-3.5" />
                Tambah
              </Button>
            </div>
            {soLines.map((line, idx) => (
              <div key={idx} className="flex items-center gap-2">
                <SearchableSelect
                  value={line.itemId}
                  onChange={(val) => {
                    const next = [...soLines];
                    next[idx].itemId = val;
                    setSoLines(next);
                  }}
                  placeholder="Pilih Item..."
                  searchPlaceholder="Cari SKU atau nama item..."
                  required
                  options={(itemsQuery.data?.data ?? []).map((it) => ({
                    value: it.id,
                    label: `${it.sku} — ${it.name}`,
                  }))}
                />
                <Input
                  type="number"
                  min="0.001"
                  step="any"
                  className="w-24"
                  value={line.qtyOrdered}
                  onChange={(e) => {
                    const next = [...soLines];
                    next[idx].qtyOrdered = Number(e.target.value);
                    setSoLines(next);
                  }}
                  required
                />
                {soLines.length > 1 ? (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => setSoLines((p) => p.filter((_, i) => i !== idx))}
                  >
                    <Trash2 className="h-4 w-4 text-red-500" />
                  </Button>
                ) : null}
              </div>
            ))}
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setCreateSoOpen(false)}>
              Batal
            </Button>
            <Button type="submit" disabled={createSoMutation.isPending}>
              Simpan SO
            </Button>
          </div>
        </form>
      </Dialog>

      {/* Modal Reservasi SO */}
      <Dialog
        open={Boolean(reserveSo)}
        onOpenChange={(open) => {
          if (!open) {
            setReserveSo(null);
            setReserveErrorMsg(null);
          }
        }}
        title={`Reservasi Stok — ${reserveSo?.soNumber ?? ''}`}
        description="Periksa ketersediaan stok real-time per bin sebelum melakukan reservasi."
        maxWidthClassName="max-w-2xl"
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            setReserveErrorMsg(null);
            reserveMutation.mutate();
          }}
          className="space-y-4"
        >
          {reserveErrorMsg ? (
            <div className="flex items-start gap-2 rounded-md border border-red-300 bg-red-50 p-3 text-xs text-red-900">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" />
              <div>
                <p className="font-bold">Reservasi Ditolak</p>
                <p className="mt-0.5">{reserveErrorMsg}</p>
              </div>
            </div>
          ) : null}

          <BarcodeScanInput
            label="Scan Barcode Item / Bin / VIN untuk Picking"
            autoFocus
            compact
            placeholder="Scan SKU, kode Bin, atau VIN lalu Enter..."
            onScan={(code) => {
              const normalized = code.trim().toLowerCase();
              const matchedItem = (reserveSo?.items ?? []).find(
                (it) => it.item.sku.toLowerCase() === normalized,
              );
              if (matchedItem) {
                setAllocSoItemId(matchedItem.id);
                toast.success(`Item SO dipilih: ${matchedItem.item.sku}`);
                return;
              }
              const matchedBin = (binsQuery.data?.data ?? []).find(
                (b) => b.code.toLowerCase() === normalized,
              );
              if (matchedBin) {
                setAllocBinId(matchedBin.id);
                toast.success(`Bin sumber dipilih: ${matchedBin.code}`);
                return;
              }
              setAllocVin(code.trim());
              toast.success(`VIN/Kode diisi: ${code.trim()}`);
            }}
          />
          <div>
            <Label>Item Order</Label>
            <Select
              value={allocSoItemId}
              onChange={(e) => {
                setAllocSoItemId(e.target.value);
                setReserveErrorMsg(null);
              }}
              required
            >
              {(reserveSo?.items ?? []).map((it) => {
                const sisa = Math.max(0, Number(it.qtyOrdered) - Number(it.qtyReserved) - Number(it.qtyPicked));
                return (
                  <option key={it.id} value={it.id}>
                    {it.item.sku} — {it.item.name} (Sisa butuh reservasi: {formatNumberID(sisa)})
                  </option>
                );
              })}
            </Select>
          </div>

          {/* Live Stock Availability Panel */}
          {selectedReserveSoItem ? (
            (() => {
              const rows = itemBalancesQuery.data?.data ?? [];
              const totalAvail = rows.reduce(
                (sum, r) =>
                  r.bin.isFrozen || r.bin.warehouse.warehouseType === 'QUARANTINE'
                    ? sum
                    : sum + Math.max(0, Number(r.qtyOnHand) - Number(r.qtyReserved)),
                0,
              );
              const needed = Math.max(
                0,
                Number(selectedReserveSoItem.qtyOrdered) -
                  Number(selectedReserveSoItem.qtyReserved) -
                  Number(selectedReserveSoItem.qtyPicked),
              );
              return (
                <div className="space-y-2 rounded-md border border-zinc-200 bg-zinc-50 p-3 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-bold text-zinc-900">
                      Ketersediaan Stok Real-Time ({selectedReserveSoItem.item.sku})
                    </span>
                    {itemBalancesQuery.isLoading ? (
                      <span className="text-zinc-500">Mengecek saldo...</span>
                    ) : totalAvail === 0 ? (
                      <Badge variant="destructive">Stok Tersedia Kosong (0)</Badge>
                    ) : totalAvail < needed ? (
                      <Badge variant="warning">
                        Stok Kurang: Tersedia {formatNumberID(totalAvail)} / Butuh {formatNumberID(needed)}
                      </Badge>
                    ) : (
                      <Badge variant="success">Stok Cukup (Tersedia {formatNumberID(totalAvail)})</Badge>
                    )}
                  </div>

                  {!itemBalancesQuery.isLoading && totalAvail === 0 ? (
                    <p className="rounded border border-red-200 bg-red-50 px-2.5 py-2 text-[11px] font-medium text-red-800">
                      Seluruh stok item ini sedang habis atau sudah direservasi pesanan lain. Tunggu penerimaan
                      barang baru (GRN) sebelum mereservasi.
                    </p>
                  ) : null}

                  {rows.length > 0 ? (
                    <div className="divide-y divide-zinc-200 rounded border border-zinc-200 bg-white">
                      {rows.map((r) => {
                        const avail = Math.max(0, Number(r.qtyOnHand) - Number(r.qtyReserved));
                        const isQuarantine = r.bin.warehouse.warehouseType === 'QUARANTINE';
                        const isDisabled = avail <= 0 || r.bin.isFrozen || isQuarantine;
                        return (
                          <div
                            key={r.id}
                            className="flex flex-wrap items-center justify-between gap-2 px-2.5 py-1.5 text-[11px]"
                          >
                            <div className="font-mono">
                              <span className="font-bold text-zinc-950">
                                {r.bin.warehouse.code}/{r.bin.code}
                              </span>
                              {r.batchNo ? <span className="ml-1.5 text-zinc-600">Batch: {r.batchNo}</span> : null}
                              {r.vinNo ? <span className="ml-1.5 text-zinc-600">VIN: {r.vinNo}</span> : null}
                              {r.bin.isFrozen ? (
                                <Badge variant="warning" className="ml-1.5">
                                  <Snowflake className="mr-0.5 h-3 w-3" />
                                  Frozen
                                </Badge>
                              ) : null}
                              {isQuarantine ? (
                                <Badge variant="destructive" className="ml-1.5">
                                  Karantina
                                </Badge>
                              ) : null}
                            </div>
                            <div className="flex items-center gap-2">
                              <span className="font-mono text-zinc-600">
                                OnHand: {formatNumberID(r.qtyOnHand)} · Rsv: {formatNumberID(r.qtyReserved)} ·{' '}
                                <strong className={avail > 0 ? 'text-emerald-700' : 'text-red-700'}>
                                  Tersedia: {formatNumberID(avail)}
                                </strong>
                              </span>
                              <Button
                                type="button"
                                size="sm"
                                variant={allocBalanceId === r.id ? 'default' : 'outline'}
                                disabled={isDisabled}
                                onClick={() => {
                                  setAllocBalanceId(r.id);
                                  setAllocBinId(r.binId);
                                  setAllocBatch(r.batchNo);
                                  setAllocVin(r.vinNo);
                                  setAllocQty(Math.min(needed || 1, avail));
                                  setReserveErrorMsg(null);
                                }}
                              >
                                {allocBalanceId === r.id ? 'Terpilih' : 'Pilih'}
                              </Button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  ) : null}
                </div>
              );
            })()
          ) : null}
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <Label>Bin Sumber (Hanya Bin dengan Stok Tersedia)</Label>
              <SearchableSelect
                value={allocBalanceId}
                onChange={(balId) => {
                  const chosen = availableReserveBalances.find((r) => r.id === balId);
                  setAllocBalanceId(balId);
                  if (chosen) {
                    const avail = Math.max(0, Number(chosen.qtyOnHand) - Number(chosen.qtyReserved));
                    setAllocBinId(chosen.binId);
                    setAllocBatch(chosen.batchNo);
                    setAllocVin(chosen.vinNo);
                    if (allocQty > avail) setAllocQty(avail);
                  } else {
                    setAllocBinId('');
                    setAllocBatch('');
                    setAllocVin('');
                  }
                }}
                placeholder={
                  itemBalancesQuery.isLoading
                    ? 'Memuat bin...'
                    : availableReserveBalances.length === 0
                      ? 'Tidak ada bin dengan stok tersedia'
                      : 'Pilih Bin...'
                }
                searchPlaceholder="Cari gudang, kode bin, batch, atau VIN..."
                required
                options={availableReserveBalances.map((r) => {
                  const avail = Math.max(0, Number(r.qtyOnHand) - Number(r.qtyReserved));
                  const track = [r.batchNo ? `Batch: ${r.batchNo}` : '', r.vinNo ? `VIN: ${r.vinNo}` : '']
                    .filter(Boolean)
                    .join(' · ');
                  return {
                    value: r.id,
                    label: `${r.bin.warehouse.code} / ${r.bin.code}${track ? ` (${track})` : ''}`,
                    sublabel: `Tersedia: ${formatNumberID(avail)}`,
                  };
                })}
              />
            </div>
            <div>
              <Label>Qty Reservasi</Label>
              <Input
                type="number"
                min="0.001"
                step="any"
                value={allocQty}
                onChange={(e) => setAllocQty(Number(e.target.value))}
                required
              />
            </div>
            <div>
              <Label>Batch No (Jika BATCH)</Label>
              <Input value={allocBatch} onChange={(e) => setAllocBatch(e.target.value)} />
            </div>
            <div>
              <Label>VIN No (Jika SERIAL_VIN)</Label>
              <Input value={allocVin} onChange={(e) => setAllocVin(e.target.value)} />
            </div>
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setReserveSo(null)}>
              Batal
            </Button>
            <Button type="submit" disabled={reserveMutation.isPending}>
              Reservasi Stok
            </Button>
          </div>
        </form>
      </Dialog>

      {/* Modal Buat DO */}
      <Dialog open={createDoOpen} onOpenChange={setCreateDoOpen} title="Buat Delivery Order (DO)">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            createDoMutation.mutate();
          }}
          className="space-y-4"
        >
          <div>
            <Label>Sales Order (Status RESERVED)</Label>
            <SearchableSelect
              value={doSoId}
              onChange={setDoSoId}
              placeholder="Pilih Sales Order..."
              searchPlaceholder="Cari No. SO atau customer..."
              required
              options={(reservedSosQuery.data?.data ?? []).map((so) => ({
                value: so.id,
                label: `${so.soNumber} — ${so.customer.name}`,
              }))}
            />
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <Label>Tanggal Pengiriman</Label>
              <Input type="date" value={shippingDate} onChange={(e) => setShippingDate(e.target.value)} required />
            </div>
            <div>
              <Label>Info Armada / Driver</Label>
              <Input value={driverInfo} onChange={(e) => setDriverInfo(e.target.value)} placeholder="Contoh: B 9912 MTI" />
            </div>
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setCreateDoOpen(false)}>
              Batal
            </Button>
            <Button type="submit" disabled={createDoMutation.isPending}>
              Buat Draft DO
            </Button>
          </div>
        </form>
      </Dialog>

      {/* Modal Picking & Dispatch DO */}
      <Dialog
        open={Boolean(dispatchDo)}
        onOpenChange={(open) => {
          if (!open) setDispatchDo(null);
        }}
        title={`Picking & Dispatch — ${dispatchDo?.doNumber ?? ''}`}
        description="Konsumsi stok RESERVED secara atomik untuk pengiriman Delivery Order."
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            dispatchMutation.mutate();
          }}
          className="space-y-4"
        >
          <div>
            <Label>Item Sales Order</Label>
            <Select
              value={dispatchSoItemId}
              onChange={(e) => {
                setDispatchSoItemId(e.target.value);
                setDispatchBalanceId('');
                setDispatchBinId('');
                setDispatchBatch('');
                setDispatchVin('');
              }}
              required
            >
              <option value="">Pilih Item...</option>
              {(dispatchSoDetail?.items ?? []).map((it) => (
                <option key={it.id} value={it.id}>
                  {it.item.sku} — {it.item.name} (Reserved: {formatNumberID(it.qtyReserved)})
                </option>
              ))}
            </Select>
          </div>
          {selectedDispatchSoItem && !dispatchBalancesQuery.isLoading && reservedDispatchBalances.length === 0 ? (
            <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
              Tidak ditemukan bin dengan stok <strong>RESERVED</strong> untuk item{' '}
              <span className="font-mono font-semibold">{selectedDispatchSoItem.item.sku}</span>.
            </div>
          ) : null}
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <Label>Bin Sumber (Stok Reserved)</Label>
              <SearchableSelect
                value={dispatchBalanceId}
                onChange={(balId) => {
                  const chosen = reservedDispatchBalances.find((r) => r.id === balId);
                  setDispatchBalanceId(balId);
                  if (chosen) {
                    const rsvInBin = Number(chosen.qtyReserved);
                    const rsvInSo = Number(selectedDispatchSoItem?.qtyReserved ?? rsvInBin);
                    setDispatchBinId(chosen.binId);
                    setDispatchBatch(chosen.batchNo);
                    setDispatchVin(chosen.vinNo);
                    setDispatchQty(rsvInSo > 0 ? Math.min(rsvInSo, rsvInBin) : rsvInBin);
                  } else {
                    setDispatchBinId('');
                    setDispatchBatch('');
                    setDispatchVin('');
                  }
                }}
                placeholder={
                  !selectedDispatchSoItem
                    ? 'Pilih item terlebih dahulu...'
                    : dispatchBalancesQuery.isLoading
                      ? 'Memuat bin...'
                      : reservedDispatchBalances.length === 0
                        ? 'Tidak ada stok reserved'
                        : 'Pilih Bin...'
                }
                searchPlaceholder="Cari gudang, kode bin, batch, atau VIN..."
                required
                options={reservedDispatchBalances.map((r) => {
                  const track = [r.batchNo ? `Batch: ${r.batchNo}` : '', r.vinNo ? `VIN: ${r.vinNo}` : '']
                    .filter(Boolean)
                    .join(' · ');
                  return {
                    value: r.id,
                    label: `${r.bin.warehouse.code} / ${r.bin.code}${track ? ` (${track})` : ''}`,
                    sublabel: `Reserved: ${formatNumberID(r.qtyReserved)}`,
                  };
                })}
              />
            </div>
            <div>
              <Label>Qty Picking</Label>
              <Input
                type="number"
                min="0.001"
                step="any"
                value={dispatchQty}
                onChange={(e) => setDispatchQty(Number(e.target.value))}
                required
              />
            </div>
            <div>
              <Label>Batch No (Jika BATCH)</Label>
              <Input value={dispatchBatch} onChange={(e) => setDispatchBatch(e.target.value)} />
            </div>
            <div>
              <Label>VIN No (Jika SERIAL_VIN)</Label>
              <Input value={dispatchVin} onChange={(e) => setDispatchVin(e.target.value)} />
            </div>
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setDispatchDo(null)}>
              Batal
            </Button>
            <Button type="submit" disabled={dispatchMutation.isPending}>
              Dispatch Sekarang
            </Button>
          </div>
        </form>
      </Dialog>
      {/* Modal Konfirmasi Batalkan SO */}
      <Dialog
        open={Boolean(cancelSo)}
        onOpenChange={(open) => {
          if (!open) setCancelSo(null);
        }}
        title={`Batalkan Sales Order ${cancelSo?.soNumber ?? ''}`}
        description="Pembatalan sebelum pengiriman akan otomatis melepas seluruh stok yang sudah direservasi kembali ke stok tersedia."
      >
        {cancelSo ? (
          <div className="space-y-4">
            <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
              <p className="font-semibold">Konfirmasi Pembatalan</p>
              <p className="mt-1">
                Sales Order <span className="font-mono font-bold">{cancelSo.soNumber}</span> untuk{' '}
                <span className="font-semibold">{cancelSo.customer.name}</span> akan diubah ke status{' '}
                <span className="font-mono font-bold">CANCELLED</span> dan seluruh reservasi stok aktif akan
                dikembalikan ke saldo tersedia.
              </p>
            </div>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => setCancelSo(null)}>
                Kembali
              </Button>
              <Button
                type="button"
                variant="destructive"
                disabled={cancelSoMutation.isPending}
                onClick={() => cancelSoMutation.mutate(cancelSo.id)}
              >
                {cancelSoMutation.isPending ? 'Membatalkan...' : 'Ya, Batalkan SO'}
              </Button>
            </div>
          </div>
        ) : null}
      </Dialog>
    </div>
  );
}
