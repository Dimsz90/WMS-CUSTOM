'use client';

import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import {
  ArrowUpRight,
  Boxes,
  ClipboardList,
  Package,
  PackageCheck,
  ReceiptText,
  ShoppingCart,
  Truck,
  Warehouse,
  Wrench,
} from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { useAuth } from '@/hooks/use-auth';
import { apiClient } from '@/lib/api-client';
import { formatDateTimeID, formatNumberID } from '@/lib/utils';

interface LedgerRow {
  id: string;
  movementType: string;
  qtyDelta: string | number;
  referenceType: string;
  referenceId: string;
  batchNo: string;
  vinNo: string;
  createdAt: string;
  item: { sku: string; name: string };
  bin: { code: string; warehouse: { code: string } };
}

export default function DashboardHomePage() {
  const { user, hasPermission } = useAuth();

  const canItems = hasPermission('master.item:read');
  const canWarehouses = hasPermission('master.warehouse:read');
  const canInventory = hasPermission('inventory:read');
  const canPurchasing = hasPermission('purchasing:read');
  const canReceiving = hasPermission('receiving:read');
  const canStocktake = hasPermission('stocktake:read');
  const canOutbound = hasPermission('outbound:read');
  const canWorkshop = hasPermission('workshop:read');
  const canFinance = hasPermission('finance.invoice:read');

  const itemsQuery = useQuery({
    queryKey: ['dashboard-kpi', 'items'],
    queryFn: () => apiClient.getPaginated<unknown>('/items', { page: 1, limit: 1 }),
    enabled: canItems,
  });

  const warehousesQuery = useQuery({
    queryKey: ['dashboard-kpi', 'warehouses'],
    queryFn: () => apiClient.getPaginated<unknown>('/warehouses', { page: 1, limit: 1 }),
    enabled: canWarehouses,
  });

  const balancesQuery = useQuery({
    queryKey: ['dashboard-kpi', 'balances'],
    queryFn: () => apiClient.getPaginated<unknown>('/inventory/balances', { page: 1, limit: 1 }),
    enabled: canInventory,
  });

  const ledgerQuery = useQuery({
    queryKey: ['dashboard-recent-ledger'],
    queryFn: () => apiClient.getPaginated<LedgerRow>('/inventory/ledger', { page: 1, limit: 8 }),
    enabled: canInventory,
  });

  const purchasesQuery = useQuery({
    queryKey: ['dashboard-kpi', 'purchases'],
    queryFn: () => apiClient.getPaginated<unknown>('/purchases', { page: 1, limit: 1 }),
    enabled: canPurchasing,
  });

  const grnPendingQuery = useQuery({
    queryKey: ['dashboard-kpi', 'grn-pending'],
    queryFn: () =>
      apiClient.getPaginated<unknown>('/goods-receipts', {
        page: 1,
        limit: 1,
        inspectionStatus: 'PENDING',
      }),
    enabled: canReceiving,
  });

  const stocktakeQuery = useQuery({
    queryKey: ['dashboard-kpi', 'stocktakes'],
    queryFn: () => apiClient.getPaginated<unknown>('/stocktakes', { page: 1, limit: 1 }),
    enabled: canStocktake,
  });

  const soQuery = useQuery({
    queryKey: ['dashboard-kpi', 'sales-orders'],
    queryFn: () => apiClient.getPaginated<unknown>('/sales-orders', { page: 1, limit: 1 }),
    enabled: canOutbound,
  });

  const woQuery = useQuery({
    queryKey: ['dashboard-kpi', 'work-orders'],
    queryFn: () => apiClient.getPaginated<unknown>('/work-orders', { page: 1, limit: 1 }),
    enabled: canWorkshop,
  });

  const invDiscrepancyQuery = useQuery({
    queryKey: ['dashboard-kpi', 'invoices-discrepancy'],
    queryFn: () =>
      apiClient.getPaginated<unknown>('/supplier-invoices', {
        page: 1,
        limit: 1,
        matchStatus: 'DISCREPANCY',
      }),
    enabled: canFinance,
  });

  const queues = [
    {
      label: 'Purchase Orders (PO)',
      href: '/purchasing',
      icon: ShoppingCart,
      count: purchasesQuery.data?.meta.total,
      loading: purchasesQuery.isLoading,
      note: 'Total dokumen PO',
      visible: canPurchasing,
    },
    {
      label: 'GRN Menunggu Inspeksi',
      href: '/receiving',
      icon: PackageCheck,
      count: grnPendingQuery.data?.meta.total,
      loading: grnPendingQuery.isLoading,
      note: 'Status PENDING QC',
      visible: canReceiving,
    },
    {
      label: 'Sesi Stocktake',
      href: '/stocktake',
      icon: ClipboardList,
      count: stocktakeQuery.data?.meta.total,
      loading: stocktakeQuery.isLoading,
      note: 'Audit fisik & cycle count',
      visible: canStocktake,
    },
    {
      label: 'Sales Orders (Outbound)',
      href: '/outbound',
      icon: Truck,
      count: soQuery.data?.meta.total,
      loading: soQuery.isLoading,
      note: 'Order dealer & fleet',
      visible: canOutbound,
    },
    {
      label: 'Work Orders Bengkel',
      href: '/workshop',
      icon: Wrench,
      count: woQuery.data?.meta.total,
      loading: woQuery.isLoading,
      note: 'Servis & pemakaian part',
      visible: canWorkshop,
    },
    {
      label: 'Invoice Discrepancy',
      href: '/finance/invoices',
      icon: ReceiptText,
      count: invDiscrepancyQuery.data?.meta.total,
      loading: invDiscrepancyQuery.isLoading,
      note: 'Menunggu review / override',
      visible: canFinance,
    },
  ].filter((q) => q.visible);

  return (
    <div className="space-y-6">
      {/* Modern SaaS Header Bar */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-blue-600">
            Control Tower
          </p>
          <h1 className="mt-0.5 text-2xl font-bold tracking-tight text-slate-900">
            Ringkasan Operasional Gudang
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Selamat datang, <span className="font-semibold text-slate-800">{user?.fullName}</span> ·{' '}
            <span className="inline-flex items-center rounded-full bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-700">
              {user?.role?.name}
            </span>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {canInventory ? (
            <Link href="/inventory">
              <Button variant="outline" size="sm">
                <Boxes className="h-4 w-4 text-slate-600" />
                Saldo &amp; Kartu Stok
              </Button>
            </Link>
          ) : null}
          {canReceiving && hasPermission('receiving:create') ? (
            <Link href="/receiving">
              <Button size="sm">
                <PackageCheck className="h-4 w-4" />
                Terima Barang (GRN)
              </Button>
            </Link>
          ) : null}
          {canPurchasing && hasPermission('purchasing:create') ? (
            <Link href="/purchasing">
              <Button size="sm">
                <ShoppingCart className="h-4 w-4" />
                Buat PO
              </Button>
            </Link>
          ) : null}
          {canWorkshop && hasPermission('workshop:create') ? (
            <Link href="/workshop">
              <Button size="sm">
                <Wrench className="h-4 w-4" />
                Buat Work Order
              </Button>
            </Link>
          ) : null}
        </div>
      </div>

      {/* Dribbble-style KPI Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        {canItems ? (
          <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-[0_1px_3px_rgba(15,23,42,0.04)] transition-shadow hover:shadow-md">
            <div className="flex items-start justify-between">
              <div>
                <p className="text-xs font-semibold text-slate-500">SKU Terdaftar</p>
                <p className="mt-2 font-mono text-3xl font-bold tracking-tight text-slate-900">
                  {itemsQuery.isLoading ? '...' : formatNumberID(itemsQuery.data?.meta.total ?? 0)}
                </p>
                <p className="mt-1 text-xs text-slate-500">Master Sparepart, CBU, CKD &amp; Jasa</p>
              </div>
              <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-blue-50 text-blue-600">
                <Package className="h-5 w-5" />
              </div>
            </div>
          </div>
        ) : (
          <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-[0_1px_3px_rgba(15,23,42,0.04)]">
            <div className="flex items-start justify-between">
              <div>
                <p className="text-xs font-semibold text-slate-500">Role Aktif</p>
                <p className="mt-2 text-xl font-bold tracking-tight text-slate-900">
                  {user?.role?.name}
                </p>
                <p className="mt-1 text-xs text-slate-500">Akses berbasis RBAC</p>
              </div>
              <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-blue-50 text-blue-600">
                <Package className="h-5 w-5" />
              </div>
            </div>
          </div>
        )}

        {canWarehouses ? (
          <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-[0_1px_3px_rgba(15,23,42,0.04)] transition-shadow hover:shadow-md">
            <div className="flex items-start justify-between">
              <div>
                <p className="text-xs font-semibold text-slate-500">Lokasi Gudang</p>
                <p className="mt-2 font-mono text-3xl font-bold tracking-tight text-slate-900">
                  {warehousesQuery.isLoading
                    ? '...'
                    : formatNumberID(warehousesQuery.data?.meta.total ?? 0)}
                </p>
                <p className="mt-1 text-xs text-slate-500">Main, CKD, Workshop &amp; Quarantine</p>
              </div>
              <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600">
                <Warehouse className="h-5 w-5" />
              </div>
            </div>
          </div>
        ) : (
          <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-[0_1px_3px_rgba(15,23,42,0.04)]">
            <div className="flex items-start justify-between">
              <div>
                <p className="text-xs font-semibold text-slate-500">Modul Tersedia</p>
                <p className="mt-2 font-mono text-3xl font-bold tracking-tight text-slate-900">
                  {queues.length}
                </p>
                <p className="mt-1 text-xs text-slate-500">Modul aktif untuk role Anda</p>
              </div>
              <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600">
                <Warehouse className="h-5 w-5" />
              </div>
            </div>
          </div>
        )}

        {canInventory ? (
          <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-[0_1px_3px_rgba(15,23,42,0.04)] transition-shadow hover:shadow-md">
            <div className="flex items-start justify-between">
              <div>
                <p className="text-xs font-semibold text-slate-500">Baris Saldo Bin</p>
                <p className="mt-2 font-mono text-3xl font-bold tracking-tight text-slate-900">
                  {balancesQuery.isLoading
                    ? '...'
                    : formatNumberID(balancesQuery.data?.meta.total ?? 0)}
                </p>
                <p className="mt-1 text-xs text-slate-500">Posisi stok aktif per bin &amp; batch</p>
              </div>
              <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600">
                <Boxes className="h-5 w-5" />
              </div>
            </div>
          </div>
        ) : (
          <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-[0_1px_3px_rgba(15,23,42,0.04)]">
            <div className="flex items-start justify-between">
              <div>
                <p className="text-xs font-semibold text-slate-500">Status Sesi</p>
                <p className="mt-2 text-xl font-bold tracking-tight text-emerald-600">Aktif</p>
                <p className="mt-1 text-xs text-slate-500">Koneksi sistem real-time</p>
              </div>
              <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600">
                <Boxes className="h-5 w-5" />
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Main Operational Split Workspace */}
      <div className="grid gap-5 lg:grid-cols-12">
        {/* Left: Recent Stock Ledger */}
        {canInventory ? (
          <div className="overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-[0_1px_3px_rgba(15,23,42,0.04)] lg:col-span-7">
            <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
              <div>
                <h2 className="text-sm font-bold text-slate-900">Mutasi Stok Terakhir</h2>
                <p className="mt-0.5 text-xs text-slate-500">8 transaksi terbaru dari Stock Ledger</p>
              </div>
              <Link
                href="/inventory"
                className="inline-flex items-center gap-1 rounded-lg bg-blue-50 px-3 py-1.5 text-xs font-semibold text-blue-700 transition-colors hover:bg-blue-100"
              >
                Lihat Semua
                <ArrowUpRight className="h-3.5 w-3.5" />
              </Link>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-200/80 bg-slate-50/70 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                  <tr>
                    <th className="px-4 py-3">SKU / Item</th>
                    <th className="px-4 py-3">Lokasi Bin</th>
                    <th className="px-4 py-3">Tipe</th>
                    <th className="px-4 py-3 text-right">Qty</th>
                    <th className="px-4 py-3">Referensi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {ledgerQuery.isLoading ? (
                    <tr>
                      <td colSpan={5} className="px-4 py-8 text-center text-slate-500">
                        Memuat mutasi stok...
                      </td>
                    </tr>
                  ) : (ledgerQuery.data?.data ?? []).length === 0 ? (
                    <tr>
                      <td colSpan={5} className="px-4 py-8 text-center text-slate-500">
                        Belum ada mutasi stok.
                      </td>
                    </tr>
                  ) : (
                    (ledgerQuery.data?.data ?? []).map((row) => {
                      const delta = Number(row.qtyDelta);
                      return (
                        <tr key={row.id} className="transition-colors hover:bg-slate-50/80">
                          <td className="px-4 py-3">
                            <p className="font-mono font-semibold text-slate-900">{row.item.sku}</p>
                            <p className="max-w-[180px] truncate text-[11px] text-slate-500">
                              {row.item.name}
                            </p>
                          </td>
                          <td className="px-4 py-3 font-mono text-slate-700">
                            {row.bin.warehouse.code}/{row.bin.code}
                          </td>
                          <td className="px-4 py-3">
                            <Badge variant="secondary">{row.movementType}</Badge>
                          </td>
                          <td
                            className={`px-4 py-3 text-right font-mono font-bold ${
                              delta > 0
                                ? 'text-emerald-600'
                                : delta < 0
                                  ? 'text-rose-600'
                                  : 'text-slate-700'
                            }`}
                          >
                            {delta > 0 ? `+${formatNumberID(delta)}` : formatNumberID(delta)}
                          </td>
                          <td className="px-4 py-3">
                            <p className="font-mono text-[11px] font-semibold text-slate-800">
                              {row.referenceId}
                            </p>
                            <p className="text-[10px] text-slate-400">
                              {formatDateTimeID(row.createdAt)}
                            </p>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        ) : null}

        {/* Right: Role-Scoped Operational Queues */}
        <div
          className={`overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-[0_1px_3px_rgba(15,23,42,0.04)] ${
            canInventory ? 'lg:col-span-5' : 'lg:col-span-12'
          }`}
        >
          <div className="border-b border-slate-100 px-5 py-4">
            <h2 className="text-sm font-bold text-slate-900">Antrian &amp; Modul Operasional</h2>
            <p className="mt-0.5 text-xs text-slate-500">
              Daftar modul aktif sesuai hak akses role Anda
            </p>
          </div>

          <div className="divide-y divide-slate-100 p-2">
            {queues.length === 0 ? (
              <p className="px-4 py-8 text-center text-xs text-slate-500">
                Gunakan menu di sebelah kiri untuk membuka modul yang tersedia.
              </p>
            ) : (
              queues.map((q) => {
                const Icon = q.icon;
                return (
                  <Link
                    key={q.href}
                    href={q.href}
                    className="group flex items-center justify-between rounded-xl px-3.5 py-3 transition-all hover:bg-slate-50"
                  >
                    <div className="flex items-center gap-3.5">
                      <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-slate-100 text-slate-600 transition-colors group-hover:bg-blue-50 group-hover:text-blue-600">
                        <Icon className="h-4 w-4" />
                      </div>
                      <div>
                        <p className="text-xs font-bold text-slate-900 group-hover:text-blue-700">
                          {q.label}
                        </p>
                        <p className="mt-0.5 text-[11px] text-slate-500">{q.note}</p>
                      </div>
                    </div>
                    <div className="flex items-center gap-2.5">
                      <span className="rounded-full bg-slate-100 px-2.5 py-1 font-mono text-xs font-bold text-slate-800 group-hover:bg-blue-50 group-hover:text-blue-700">
                        {q.loading ? '...' : (q.count ?? 0)}
                      </span>
                      <ArrowUpRight className="h-4 w-4 text-slate-400 transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-blue-600" />
                    </div>
                  </Link>
                );
              })
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
