'use client';

import * as React from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { ColumnDef } from '@tanstack/react-table';
import { ArrowLeftRight, Download, SlidersHorizontal, Snowflake } from 'lucide-react';
import { toast } from 'sonner';
import {
  StockMovementTypeEnum,
  type StockMovementTypeValue,
  type TrackingModeValue,
} from '@wms/shared';
import { DataTable } from '@/components/shared/data-table';
import { PageHeader } from '@/components/shared/page-header';
import { ReferenceLink } from '@/components/shared/reference-link';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { AsyncSearchableSelect } from '@/components/ui/async-searchable-select';
import { SearchableSelect } from '@/components/ui/searchable-select';
import { Select } from '@/components/ui/select';
import { useAuth } from '@/hooks/use-auth';
import { apiClient, ApiError } from '@/lib/api-client';
import { cn, formatDateTimeID, formatNumberID } from '@/lib/utils';

interface WarehouseOption {
  id: string;
  code: string;
  name: string;
}

interface StockBalanceRecord {
  id: string;
  itemId: string;
  binId: string;
  batchNo: string;
  vinNo: string;
  qtyOnHand: string | number;
  qtyReserved: string | number;
  updatedAt: string;
  item: {
    id: string;
    sku: string;
    name: string;
    itemType: string;
    trackingMode: TrackingModeValue;
    uom: { id: string; code: string; name: string };
  };
  bin: {
    id: string;
    code: string;
    name: string | null;
    zone: string | null;
    isFrozen: boolean;
    warehouse: { id: string; code: string; name: string; warehouseType: string };
  };
}

interface StockLedgerRecord {
  id: string;
  itemId: string;
  binId: string;
  batchNo: string;
  vinNo: string;
  movementType: StockMovementTypeValue;
  qtyDelta: string | number;
  balanceAfter: string | number;
  referenceType: string;
  referenceId: string;
  notes: string | null;
  createdAt: string;
  item: {
    id: string;
    sku: string;
    name: string;
    trackingMode: TrackingModeValue;
    uom: { id: string; code: string; name: string };
  };
  bin: {
    id: string;
    code: string;
    name: string | null;
    warehouse: { id: string; code: string; name: string };
  };
}

export default function InventoryMonitoringPage() {
  const queryClient = useQueryClient();
  const { hasPermission } = useAuth();
  const canUpdate = hasPermission('inventory:update');
  const [activeTab, setActiveTab] = React.useState<'balances' | 'ledger' | 'expiring'>('balances');
  const [expiringDays, setExpiringDays] = React.useState(30);

  const [transferOpen, setTransferOpen] = React.useState(false);
  const [trfItemId, setTrfItemId] = React.useState('');
  const [trfBalanceId, setTrfBalanceId] = React.useState('');
  const [trfFromBinId, setTrfFromBinId] = React.useState('');
  const [trfToBinId, setTrfToBinId] = React.useState('');
  const [trfQty, setTrfQty] = React.useState(1);
  const [trfBatch, setTrfBatch] = React.useState('');
  const [trfVin, setTrfVin] = React.useState('');
  const [trfNotes, setTrfNotes] = React.useState('');

  const [adjustOpen, setAdjustOpen] = React.useState(false);
  const [adjItemId, setAdjItemId] = React.useState('');
  const [adjSelectedKey, setAdjSelectedKey] = React.useState('');
  const [adjBinId, setAdjBinId] = React.useState('');
  const [adjDelta, setAdjDelta] = React.useState(1);
  const [adjBatch, setAdjBatch] = React.useState('');
  const [adjVin, setAdjVin] = React.useState('');
  const [adjNotes, setAdjNotes] = React.useState('');

  const binsOptQuery = useQuery({
    queryKey: ['bins', 'inv-ops'],
    queryFn: () =>
      apiClient.getPaginated<{ id: string; code: string; isFrozen?: boolean; warehouse: { code: string } }>(
        '/warehouse-bins',
        {
          page: 1,
          limit: 100,
        },
      ),
    enabled: transferOpen || adjustOpen,
  });

  const trfBalancesQuery = useQuery({
    queryKey: ['inventory-balances', 'for-transfer', trfItemId],
    queryFn: () =>
      apiClient.getPaginated<StockBalanceRecord>('/inventory/balances', {
        page: 1,
        limit: 50,
        itemId: trfItemId,
      }),
    enabled: transferOpen && Boolean(trfItemId),
  });

  const availableTrfBalances = React.useMemo(
    () =>
      (trfBalancesQuery.data?.data ?? []).filter(
        (r) => !r.bin.isFrozen && Number(r.qtyOnHand) - Number(r.qtyReserved) > 0,
      ),
    [trfBalancesQuery.data],
  );

  // Auto-select first available bin + batch/VIN when Transfer item changes
  React.useEffect(() => {
    if (!transferOpen || !trfItemId) {
      setTrfBalanceId('');
      setTrfFromBinId('');
      setTrfBatch('');
      setTrfVin('');
      return;
    }
    if (trfBalancesQuery.isLoading) return;
    const first = availableTrfBalances[0];
    if (first) {
      const avail = Math.max(0, Number(first.qtyOnHand) - Number(first.qtyReserved));
      setTrfBalanceId(first.id);
      setTrfFromBinId(first.binId);
      setTrfBatch(first.batchNo);
      setTrfVin(first.vinNo);
      setTrfQty(avail >= 1 ? 1 : avail);
    } else {
      setTrfBalanceId('');
      setTrfFromBinId('');
      setTrfBatch('');
      setTrfVin('');
    }
  }, [transferOpen, trfItemId, availableTrfBalances, trfBalancesQuery.isLoading]);

  const adjBalancesQuery = useQuery({
    queryKey: ['inventory-balances', 'for-adjust', adjItemId],
    queryFn: () =>
      apiClient.getPaginated<StockBalanceRecord>('/inventory/balances', {
        page: 1,
        limit: 50,
        itemId: adjItemId,
      }),
    enabled: adjustOpen && Boolean(adjItemId),
  });

  const activeAdjBalances = React.useMemo(
    () => (adjBalancesQuery.data?.data ?? []).filter((r) => !r.bin.isFrozen),
    [adjBalancesQuery.data],
  );

  // Auto-select first existing bin + batch/VIN when Adjustment item changes
  React.useEffect(() => {
    if (!adjustOpen || !adjItemId) {
      setAdjSelectedKey('');
      setAdjBinId('');
      setAdjBatch('');
      setAdjVin('');
      return;
    }
    if (adjBalancesQuery.isLoading) return;
    const first = activeAdjBalances[0];
    if (first) {
      setAdjSelectedKey(`bal:${first.id}`);
      setAdjBinId(first.binId);
      setAdjBatch(first.batchNo);
      setAdjVin(first.vinNo);
    } else {
      setAdjSelectedKey('');
      setAdjBinId('');
      setAdjBatch('');
      setAdjVin('');
    }
  }, [adjustOpen, adjItemId, activeAdjBalances, adjBalancesQuery.isLoading]);

  const transferMutation = useMutation({
    mutationFn: () =>
      apiClient.post('/inventory/transfer', {
        itemId: trfItemId,
        fromBinId: trfFromBinId,
        toBinId: trfToBinId,
        qty: trfQty,
        batchNo: trfBatch || null,
        vinNo: trfVin || null,
        referenceType: 'TRANSFER',
        referenceId: `TRF-${Date.now()}`,
        notes: trfNotes || undefined,
      }),
    onSuccess: () => {
      toast.success('Transfer stok disimpan.');
      queryClient.invalidateQueries({ queryKey: ['stock-balances'] });
      queryClient.invalidateQueries({ queryKey: ['stock-ledger'] });
      queryClient.invalidateQueries({ queryKey: ['inventory-balances'] });
      queryClient.invalidateQueries({ queryKey: ['inventory-ledger'] });
      setTransferOpen(false);
    },
    onError: (err) => toast.error(err instanceof ApiError ? err.message : 'Gagal transfer stok.'),
  });

  const adjustMutation = useMutation({
    mutationFn: () =>
      apiClient.post('/inventory/adjust', {
        itemId: adjItemId,
        binId: adjBinId,
        qtyDelta: adjDelta,
        batchNo: adjBatch || null,
        vinNo: adjVin || null,
        referenceType: 'STOCK_ADJUSTMENT',
        referenceId: `ADJ-${Date.now()}`,
        notes: adjNotes || undefined,
      }),
    onSuccess: () => {
      toast.success('Penyesuaian stok disimpan.');
      queryClient.invalidateQueries({ queryKey: ['stock-balances'] });
      queryClient.invalidateQueries({ queryKey: ['stock-ledger'] });
      queryClient.invalidateQueries({ queryKey: ['inventory-balances'] });
      queryClient.invalidateQueries({ queryKey: ['inventory-ledger'] });
      setAdjustOpen(false);
    },
    onError: (err) => toast.error(err instanceof ApiError ? err.message : 'Gagal menyesuaikan stok.'),
  });

  // Balances state
  const [bPage, setBPage] = React.useState(1);
  const [bSearch, setBSearch] = React.useState('');
  const [bSortBy, setBSortBy] = React.useState('updatedAt');
  const [bSortOrder, setBSortOrder] = React.useState<'asc' | 'desc'>('desc');
  const [bWarehouseId, setBWarehouseId] = React.useState('');

  // Ledger state
  const [lPage, setLPage] = React.useState(1);
  const [lSearch, setLSearch] = React.useState('');
  const [lSortBy, setLSortBy] = React.useState('createdAt');
  const [lSortOrder, setLSortOrder] = React.useState<'asc' | 'desc'>('desc');
  const [lWarehouseId, setLWarehouseId] = React.useState('');
  const [lMovementType, setLMovementType] = React.useState('');

  const canReadInventory = hasPermission('inventory:read');

  const warehousesQuery = useQuery({
    queryKey: ['warehouses', 'options'],
    queryFn: () => apiClient.getPaginated<WarehouseOption>('/warehouses', { page: 1, limit: 100 }),
    enabled: canReadInventory,
  });

  const balancesQuery = useQuery({
    queryKey: ['inventory-balances', { bPage, bSearch, bSortBy, bSortOrder, bWarehouseId }],
    queryFn: () =>
      apiClient.getPaginated<StockBalanceRecord>('/inventory/balances', {
        page: bPage,
        limit: 20,
        search: bSearch,
        sortBy: bSortBy,
        sortOrder: bSortOrder,
        warehouseId: bWarehouseId || undefined,
      }),
    enabled: canReadInventory && activeTab === 'balances',
  });

  const ledgerQuery = useQuery({
    queryKey: ['inventory-ledger', { lPage, lSearch, lSortBy, lSortOrder, lWarehouseId, lMovementType }],
    queryFn: () =>
      apiClient.getPaginated<StockLedgerRecord>('/inventory/ledger', {
        page: lPage,
        limit: 20,
        search: lSearch,
        sortBy: lSortBy,
        sortOrder: lSortOrder,
        warehouseId: lWarehouseId || undefined,
        movementType: lMovementType || undefined,
      }),
    enabled: canReadInventory && activeTab === 'ledger',
  });

  const balanceColumns: ColumnDef<StockBalanceRecord, unknown>[] = [
    {
      id: 'item',
      header: 'Item / SKU',
      enableSorting: false,
      cell: ({ row }) => (
        <div>
          <p className="font-mono text-xs font-semibold text-slate-900">{row.original.item.sku}</p>
          <p className="text-sm text-slate-700">{row.original.item.name}</p>
        </div>
      ),
    },
    {
      id: 'location',
      header: 'Gudang / Bin',
      enableSorting: false,
      cell: ({ row }) => (
        <div className="space-y-1">
          <p className="text-xs font-medium text-slate-700">{row.original.bin.warehouse.name}</p>
          <div className="flex items-center gap-1.5">
            <Badge variant="outline" className="font-mono text-xs">
              {row.original.bin.code}
            </Badge>
            {row.original.bin.isFrozen ? (
              <Badge variant="warning" className="gap-1">
                <Snowflake className="h-3 w-3" /> Frozen
              </Badge>
            ) : null}
          </div>
        </div>
      ),
    },
    {
      id: 'tracking',
      header: 'Batch / VIN',
      enableSorting: false,
      cell: ({ row }) => (
        <div className="space-y-0.5 text-xs">
          {row.original.batchNo ? (
            <p className="font-mono text-slate-800">{row.original.batchNo}</p>
          ) : null}
          {row.original.vinNo ? (
            <p className="font-mono text-slate-800">{row.original.vinNo}</p>
          ) : null}
          {!row.original.batchNo && !row.original.vinNo ? (
            <span className="text-slate-400">—</span>
          ) : null}
        </div>
      ),
    },
    {
      accessorKey: 'qtyOnHand',
      header: 'On Hand',
      cell: ({ row }) => (
        <span className="font-semibold tabular-nums text-slate-900">
          {formatNumberID(row.original.qtyOnHand)} {row.original.item.uom.code}
        </span>
      ),
    },
    {
      accessorKey: 'qtyReserved',
      header: 'Reserved',
      cell: ({ row }) => (
        <span className="font-medium tabular-nums text-amber-700">
          {formatNumberID(row.original.qtyReserved)} {row.original.item.uom.code}
        </span>
      ),
    },
    {
      id: 'qtyAvailable',
      header: 'Tersedia',
      enableSorting: false,
      cell: ({ row }) => {
        const available = Number(row.original.qtyOnHand) - Number(row.original.qtyReserved);
        return (
          <Badge variant={available > 0 ? 'success' : 'secondary'} className="tabular-nums">
            {formatNumberID(available)} {row.original.item.uom.code}
          </Badge>
        );
      },
    },
  ];

  const ledgerColumns: ColumnDef<StockLedgerRecord, unknown>[] = [
    {
      accessorKey: 'createdAt',
      header: 'Waktu',
      cell: ({ row }) => <span className="text-xs text-slate-600">{formatDateTimeID(row.original.createdAt)}</span>,
    },
    {
      accessorKey: 'movementType',
      header: 'Mutasi',
      cell: ({ row }) => {
        const t = row.original.movementType;
        const isPositive = t === 'IN' || t === 'TRANSFER_IN' || t === 'ADJUST_IN' || t === 'RELEASE';
        return <Badge variant={isPositive ? 'success' : 'warning'}>{t}</Badge>;
      },
    },
    {
      id: 'item',
      header: 'Item / SKU',
      enableSorting: false,
      cell: ({ row }) => (
        <div>
          <p className="font-mono text-xs font-semibold text-slate-900">{row.original.item.sku}</p>
          <p className="text-xs text-slate-600">{row.original.item.name}</p>
        </div>
      ),
    },
    {
      id: 'bin',
      header: 'Lokasi',
      enableSorting: false,
      cell: ({ row }) => (
        <div className="text-xs">
          <p className="font-medium text-slate-800">{row.original.bin.warehouse.code}</p>
          <p className="font-mono text-slate-500">{row.original.bin.code}</p>
        </div>
      ),
    },
    {
      accessorKey: 'qtyDelta',
      header: 'Perubahan',
      cell: ({ row }) => {
        const delta = Number(row.original.qtyDelta);
        return (
          <span className={cn('font-mono text-sm font-semibold tabular-nums', delta >= 0 ? 'text-emerald-700' : 'text-rose-600')}>
            {delta > 0 ? `+${formatNumberID(delta)}` : formatNumberID(delta)} {row.original.item.uom.code}
          </span>
        );
      },
    },
    {
      accessorKey: 'balanceAfter',
      header: 'Saldo Akhir',
      cell: ({ row }) => (
        <span className="font-mono text-sm font-medium tabular-nums text-slate-900">
          {formatNumberID(row.original.balanceAfter)}
        </span>
      ),
    },
    {
      id: 'reference',
      header: 'Referensi',
      enableSorting: false,
      cell: ({ row }) => (
        <div className="text-xs">
          <ReferenceLink
            referenceId={row.original.referenceId}
            referenceType={row.original.referenceType}
            className="text-xs"
          />
          <p className="text-[11px] text-slate-400">{row.original.referenceType}</p>
        </div>
      ),
    },
  ];

  const expiringQuery = useQuery({
    queryKey: ['inventory-expiring', expiringDays, bWarehouseId],
    queryFn: () =>
      apiClient.get<
        Array<{
          id: string;
          batchNo: string;
          expiryDate: string;
          qtyOnHand: number;
          qtyReserved: number;
          daysRemaining: number;
          isExpired: boolean;
          item: { sku: string; name: string; uom: { code: string } };
          bin: { code: string; warehouse: { code: string } };
        }>
      >('/inventory/expiring', {
        days: expiringDays,
        warehouseId: bWarehouseId || undefined,
      }),
    enabled: activeTab === 'expiring',
  });

  if (!canReadInventory) {
    return (
      <div className="rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800">
        Anda tidak memiliki akses ke halaman ini.
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <PageHeader
        title="Saldo & Kartu Stok"
        actions={
          <>
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                const rows = balancesQuery.data?.data ?? [];
                const header = 'SKU,Item,Gudang,Bin,Batch,VIN,OnHand,Reserved,Tersedia';
                const lines = rows.map((r) =>
                  [
                    r.item.sku,
                    `"${r.item.name.replace(/"/g, '""')}"`,
                    r.bin.warehouse.code,
                    r.bin.code,
                    r.batchNo,
                    r.vinNo,
                    r.qtyOnHand,
                    r.qtyReserved,
                    Number(r.qtyOnHand) - Number(r.qtyReserved),
                  ].join(','),
                );
                const blob = new Blob([[header, ...lines].join('\n')], { type: 'text/csv;charset=utf-8;' });
                const url = URL.createObjectURL(blob);
                const a = document.createElement('a');
                a.href = url;
                a.download = `saldo-stok-${new Date().toISOString().slice(0, 10)}.csv`;
                a.click();
                URL.revokeObjectURL(url);
              }}
            >
              <Download className="h-3.5 w-3.5" />
              Export CSV
            </Button>
            {canUpdate ? (
              <>
                <Button variant="outline" size="sm" onClick={() => setTransferOpen(true)}>
                  <ArrowLeftRight className="h-3.5 w-3.5" />
                  Transfer Bin
                </Button>
                <Button size="sm" onClick={() => setAdjustOpen(true)}>
                  <SlidersHorizontal className="h-3.5 w-3.5" />
                  Penyesuaian
                </Button>
              </>
            ) : null}
          </>
        }
      />

      <div className="flex gap-2 border-b border-slate-200">
        <button
          type="button"
          onClick={() => setActiveTab('balances')}
          className={cn(
            'border-b-2 px-4 py-2 text-sm font-medium transition-colors cursor-pointer',
            activeTab === 'balances'
              ? 'border-slate-900 text-slate-900'
              : 'border-transparent text-slate-500 hover:text-slate-800',
          )}
        >
          Saldo Stok
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('ledger')}
          className={cn(
            'border-b-2 px-4 py-2 text-sm font-medium transition-colors cursor-pointer',
            activeTab === 'ledger'
              ? 'border-slate-900 text-slate-900'
              : 'border-transparent text-slate-500 hover:text-slate-800',
          )}
        >
          Kartu Stok
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('expiring')}
          className={cn(
            'border-b-2 px-4 py-2 text-sm font-medium transition-colors cursor-pointer',
            activeTab === 'expiring'
              ? 'border-slate-900 text-slate-900'
              : 'border-transparent text-slate-500 hover:text-slate-800',
          )}
        >
          Kedaluwarsa (FEFO)
        </button>
      </div>

      {activeTab === 'expiring' ? (
        <div className="space-y-3">
          <div className="flex items-center gap-2">
            <Select
              value={String(expiringDays)}
              onChange={(e) => setExpiringDays(Number(e.target.value))}
              className="w-44"
            >
              <option value="30">≤ 30 hari</option>
              <option value="60">≤ 60 hari</option>
              <option value="90">≤ 90 hari</option>
              <option value="180">≤ 180 hari</option>
            </Select>
          </div>
          <div className="overflow-hidden rounded-lg border border-slate-200 bg-white">
            {(expiringQuery.data ?? []).length === 0 ? (
              <p className="py-8 text-center text-xs text-slate-500">
                Tidak ada batch mendekati kedaluwarsa.
              </p>
            ) : (
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-200 bg-slate-50 font-medium text-slate-600">
                  <tr>
                    <th className="px-3.5 py-2.5">Item</th>
                    <th className="px-3.5 py-2.5">Batch</th>
                    <th className="px-3.5 py-2.5">Bin</th>
                    <th className="px-3.5 py-2.5">Expiry</th>
                    <th className="px-3.5 py-2.5 text-right">Qty</th>
                    <th className="px-3.5 py-2.5">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {(expiringQuery.data ?? []).map((r) => (
                    <tr key={r.id}>
                      <td className="px-3.5 py-2.5">
                        <p className="font-mono font-semibold text-slate-900">{r.item.sku}</p>
                        <p className="text-slate-600">{r.item.name}</p>
                      </td>
                      <td className="px-3.5 py-2.5 font-mono text-slate-700">{r.batchNo || '—'}</td>
                      <td className="px-3.5 py-2.5 font-mono text-slate-700">
                        {r.bin.warehouse.code}/{r.bin.code}
                      </td>
                      <td className="px-3.5 py-2.5 font-mono text-slate-700">
                        {new Date(r.expiryDate).toLocaleDateString('id-ID')}
                      </td>
                      <td className="px-3.5 py-2.5 text-right font-mono tabular-nums">
                        {formatNumberID(r.qtyOnHand)} {r.item.uom.code}
                      </td>
                      <td className="px-3.5 py-2.5">
                        <Badge variant={r.isExpired ? 'destructive' : r.daysRemaining <= 14 ? 'warning' : 'secondary'}>
                          {r.isExpired ? `Expired (${Math.abs(r.daysRemaining)} hr)` : `${r.daysRemaining} hr lagi`}
                        </Badge>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </div>
      ) : activeTab === 'balances' ? (
        <DataTable
          columns={balanceColumns}
          data={balancesQuery.data?.data ?? []}
          meta={balancesQuery.data?.meta}
          isLoading={balancesQuery.isLoading}
          isFetching={balancesQuery.isFetching}
          isError={balancesQuery.isError}
          errorMessage={balancesQuery.error instanceof ApiError ? balancesQuery.error.message : undefined}
          onRetry={() => balancesQuery.refetch()}
          search={bSearch}
          onSearchChange={(val) => {
            setBSearch(val);
            setBPage(1);
          }}
          searchPlaceholder="Cari SKU, item, bin, batch, VIN…"
          page={bPage}
          onPageChange={setBPage}
          sortBy={bSortBy}
          sortOrder={bSortOrder}
          onSortChange={(col, order) => {
            setBSortBy(col);
            setBSortOrder(order);
            setBPage(1);
          }}
          filters={
            <Select
              value={bWarehouseId}
              onChange={(e) => {
                setBWarehouseId(e.target.value);
                setBPage(1);
              }}
              className="w-52"
              aria-label="Filter gudang"
            >
              <option value="">Semua Gudang</option>
              {(warehousesQuery.data?.data ?? []).map((wh) => (
                <option key={wh.id} value={wh.id}>
                  {wh.name} ({wh.code})
                </option>
              ))}
            </Select>
          }
          emptyTitle="Belum ada saldo stok."
        />
      ) : (
        <DataTable
          columns={ledgerColumns}
          data={ledgerQuery.data?.data ?? []}
          meta={ledgerQuery.data?.meta}
          isLoading={ledgerQuery.isLoading}
          isFetching={ledgerQuery.isFetching}
          isError={ledgerQuery.isError}
          errorMessage={ledgerQuery.error instanceof ApiError ? ledgerQuery.error.message : undefined}
          onRetry={() => ledgerQuery.refetch()}
          search={lSearch}
          onSearchChange={(val) => {
            setLSearch(val);
            setLPage(1);
          }}
          searchPlaceholder="Cari SKU, referensi, batch, VIN…"
          page={lPage}
          onPageChange={setLPage}
          sortBy={lSortBy}
          sortOrder={lSortOrder}
          onSortChange={(col, order) => {
            setLSortBy(col);
            setLSortOrder(order);
            setLPage(1);
          }}
          filters={
            <>
              <Select
                value={lWarehouseId}
                onChange={(e) => {
                  setLWarehouseId(e.target.value);
                  setLPage(1);
                }}
                className="w-48"
                aria-label="Filter gudang"
              >
                <option value="">Semua Gudang</option>
                {(warehousesQuery.data?.data ?? []).map((wh) => (
                  <option key={wh.id} value={wh.id}>
                    {wh.name} ({wh.code})
                  </option>
                ))}
              </Select>
              <Select
                value={lMovementType}
                onChange={(e) => {
                  setLMovementType(e.target.value);
                  setLPage(1);
                }}
                className="w-44"
                aria-label="Filter tipe mutasi"
              >
                <option value="">Semua Mutasi</option>
                {StockMovementTypeEnum.options.map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </Select>
            </>
          }
          emptyTitle="Belum ada riwayat mutasi."
        />
      )}

      <Dialog
        open={transferOpen}
        onOpenChange={setTransferOpen}
        title="Transfer Antar Bin"
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            transferMutation.mutate();
          }}
          className="space-y-3"
        >
          <div>
            <Label>Item / SKU</Label>
            <AsyncSearchableSelect<{ id: string; sku: string; name: string }>
              value={trfItemId}
              onChange={(val) => setTrfItemId(val)}
              endpoint="/items"
              placeholder="Pilih item…"
              searchPlaceholder="Cari SKU atau nama…"
              required
              mapOption={(it) => ({
                value: it.id,
                label: `${it.sku} — ${it.name}`,
              })}
            />
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <Label>Bin Asal</Label>
              <SearchableSelect
                value={trfBalanceId}
                onChange={(balId) => {
                  const chosen = availableTrfBalances.find((r) => r.id === balId);
                  setTrfBalanceId(balId);
                  if (chosen) {
                    const avail = Math.max(0, Number(chosen.qtyOnHand) - Number(chosen.qtyReserved));
                    setTrfFromBinId(chosen.binId);
                    setTrfBatch(chosen.batchNo);
                    setTrfVin(chosen.vinNo);
                    if (trfQty > avail) setTrfQty(avail);
                    if (trfToBinId === chosen.binId) setTrfToBinId('');
                  } else {
                    setTrfFromBinId('');
                    setTrfBatch('');
                    setTrfVin('');
                  }
                }}
                placeholder={
                  !trfItemId
                    ? 'Pilih item dulu'
                    : trfBalancesQuery.isLoading
                      ? 'Memuat…'
                      : availableTrfBalances.length === 0
                        ? 'Stok kosong'
                        : 'Pilih bin asal…'
                }
                searchPlaceholder="Cari gudang, bin, batch, VIN…"
                required
                options={availableTrfBalances.map((r) => {
                  const avail = Math.max(0, Number(r.qtyOnHand) - Number(r.qtyReserved));
                  const track = [r.batchNo, r.vinNo].filter(Boolean).join(' · ');
                  return {
                    value: r.id,
                    label: `${r.bin.warehouse.code} / ${r.bin.code}${track ? ` (${track})` : ''}`,
                    sublabel: `Tersedia: ${formatNumberID(avail)}`,
                  };
                })}
              />
            </div>
            <div>
              <Label>Bin Tujuan</Label>
              <AsyncSearchableSelect<{ id: string; code: string; warehouse: { code: string } }>
                value={trfToBinId}
                onChange={(val) => setTrfToBinId(val)}
                endpoint="/warehouse-bins"
                placeholder="Pilih bin tujuan…"
                searchPlaceholder="Cari gudang atau bin…"
                required
                filterItems={(list) => list.filter((b) => b.id !== trfFromBinId)}
                mapOption={(b) => ({
                  value: b.id,
                  label: `${b.warehouse.code} / ${b.code}`,
                })}
              />
            </div>
            <div>
              <Label>Kuantitas</Label>
              <Input
                type="number"
                min="0.001"
                step="any"
                value={trfQty}
                onChange={(e) => setTrfQty(Number(e.target.value))}
                required
              />
            </div>
            <div>
              <Label>No. Batch</Label>
              <Input value={trfBatch} onChange={(e) => setTrfBatch(e.target.value)} />
            </div>
            <div>
              <Label>VIN</Label>
              <Input value={trfVin} onChange={(e) => setTrfVin(e.target.value)} />
            </div>
            <div>
              <Label>Catatan</Label>
              <Input value={trfNotes} onChange={(e) => setTrfNotes(e.target.value)} />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setTransferOpen(false)}>
              Batal
            </Button>
            <Button type="submit" disabled={transferMutation.isPending}>
              Transfer
            </Button>
          </div>
        </form>
      </Dialog>

      <Dialog
        open={adjustOpen}
        onOpenChange={setAdjustOpen}
        title="Penyesuaian Stok"
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            adjustMutation.mutate();
          }}
          className="space-y-3"
        >
          <div>
            <Label>Item / SKU</Label>
            <AsyncSearchableSelect<{ id: string; sku: string; name: string }>
              value={adjItemId}
              onChange={(val) => setAdjItemId(val)}
              endpoint="/items"
              placeholder="Pilih item…"
              searchPlaceholder="Cari SKU atau nama…"
              required
              mapOption={(it) => ({
                value: it.id,
                label: `${it.sku} — ${it.name}`,
              })}
            />
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <Label>Lokasi Bin</Label>
              <SearchableSelect
                value={adjSelectedKey}
                onChange={(key) => {
                  setAdjSelectedKey(key);
                  if (key.startsWith('bal:')) {
                    const balId = key.slice(4);
                    const chosen = activeAdjBalances.find((r) => r.id === balId);
                    if (chosen) {
                      setAdjBinId(chosen.binId);
                      setAdjBatch(chosen.batchNo);
                      setAdjVin(chosen.vinNo);
                      return;
                    }
                  }
                  if (key.startsWith('bin:')) {
                    setAdjBinId(key.slice(4));
                    setAdjBatch('');
                    setAdjVin('');
                    return;
                  }
                  setAdjBinId('');
                  setAdjBatch('');
                  setAdjVin('');
                }}
                placeholder={
                  !adjItemId
                    ? 'Pilih item dulu'
                    : adjBalancesQuery.isLoading
                      ? 'Memuat…'
                      : 'Pilih bin…'
                }
                searchPlaceholder="Cari bin, batch, VIN…"
                required
                options={[
                  ...activeAdjBalances.map((r) => {
                    const track = [r.batchNo, r.vinNo].filter(Boolean).join(' · ');
                    return {
                      value: `bal:${r.id}`,
                      label: `${r.bin.warehouse.code} / ${r.bin.code}${track ? ` (${track})` : ''}`,
                      sublabel: `On Hand: ${formatNumberID(r.qtyOnHand)}`,
                    };
                  }),
                  ...(binsOptQuery.data?.data ?? [])
                    .filter((b) => !activeAdjBalances.some((r) => r.binId === b.id))
                    .map((b) => ({
                      value: `bin:${b.id}`,
                      label: `${b.warehouse.code} / ${b.code}`,
                      sublabel: 'Belum ada stok',
                    })),
                ]}
              />
            </div>
            <div>
              <Label>Selisih Qty (+/-)</Label>
              <Input
                type="number"
                step="any"
                value={adjDelta}
                onChange={(e) => setAdjDelta(Number(e.target.value))}
                required
              />
            </div>
            <div>
              <Label>No. Batch</Label>
              <Input value={adjBatch} onChange={(e) => setAdjBatch(e.target.value)} />
            </div>
            <div>
              <Label>VIN</Label>
              <Input value={adjVin} onChange={(e) => setAdjVin(e.target.value)} />
            </div>
          </div>
          <div>
            <Label>Alasan *</Label>
            <Input
              value={adjNotes}
              onChange={(e) => setAdjNotes(e.target.value)}
              placeholder="Contoh: Selisih hitung fisik"
              required
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setAdjustOpen(false)}>
              Batal
            </Button>
            <Button type="submit" disabled={adjustMutation.isPending}>
              Simpan
            </Button>
          </div>
        </form>
      </Dialog>
    </div>
  );
}
