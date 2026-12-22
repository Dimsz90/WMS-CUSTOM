'use client';

import * as React from 'react';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import {
  AlertTriangle,
  BarChart3,
  Building2,
  ClipboardCheck,
  Download,
  Layers,
  Package,
  Printer,
  Search,
  ShoppingCart,
  TrendingUp,
  Wallet,
  X,
} from 'lucide-react';
import { ReferenceLink } from '@/components/shared/reference-link';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { apiClient } from '@/lib/api-client';
import { printOperationalReportDocument } from '@/lib/print-document';
import { cn, formatCurrencyIDR, formatDateTimeID, formatNumberID } from '@/lib/utils';

type VelocityClass = 'FAST_MOVING' | 'SLOW_MOVING' | 'NON_MOVING' | 'NO_STOCK';
type ReportTab = 'low_stock' | 'velocity' | 'location' | 'grn_reject' | 'stocktake' | 'invoice';

interface StockVelocityItem {
  id: string;
  sku: string;
  name: string;
  categoryName: string;
  itemType: string;
  uomCode: string;
  movementClass?: 'AUTO' | 'FAST_MOVING' | 'SLOW_MOVING' | 'NON_MOVING';
  classificationSource?: 'AUTO' | 'MANUAL';
  actualClassification?: VelocityClass;
  isMismatch?: boolean;
  minStock?: number;
  available?: number;
  avgWeeklyOut?: number;
  estimatedWeeksLeft?: number | null;
  isLowStock?: boolean;
  isDepletingSoon?: boolean;
  stockAlertMessage?: string | null;
  totalOnHand: number;
  totalOutQty: number;
  outTxCount: number;
  turnoverRatio: number;
  lastOutDate: string | null;
  classification: VelocityClass;
  recommendation: string;
}

interface VelocitySummary {
  periodDays: number;
  fastMoving: number;
  fastMovingQty?: number;
  slowMoving: number;
  slowMovingQty?: number;
  nonMoving: number;
  nonMovingQty?: number;
  noStock: number;
}

interface InventoryValuation {
  totalValueIdr: number;
  totalUnitsOnHand: number;
  totalSkus: number;
  byCategory: Array<{
    categoryName: string;
    skuCount: number;
    qtyOnHand: number;
    valueIdr: number;
  }>;
}

interface LocationConsumptionRow {
  customerId: string;
  customerCode: string;
  customerName: string;
  woCount: number;
  woCompletedCount: number;
  soCount: number;
  totalQtyUsed: number;
  totalEstimatedCostIdr: number;
  topItems: Array<{ sku: string; name: string; qty: number }>;
}

interface OperationalReportsData {
  lowStockItems: Array<{
    id: string;
    sku: string;
    name: string;
    itemType: string;
    uomCode: string;
    minStock: number;
    totalOnHand: number;
    totalReserved: number;
    available: number;
    deficit: number;
  }>;
  rejectedGrns: Array<{
    id: string;
    grnNumber: string;
    inspectionStatus: string;
    notes: string | null;
    createdAt: string;
    purchase: { poNumber: string; status?: string; supplier: { name: string } };
    items: Array<{
      id: string;
      qtyTally: string | number;
      qtyRejected: string | number;
      item: { sku: string; name: string };
    }>;
  }>;
  stocktakeVariances: Array<{
    id: string;
    batchNo: string;
    vinNo: string;
    systemQty: string | number;
    physicalQty: string | number | null;
    varianceQty: string | number | null;
    stocktake: { stNumber: string; status: string; createdAt: string };
    bin: { code: string };
    item: { sku: string; name: string };
  }>;
  discrepancyInvoices: Array<{
    id: string;
    invoiceNumber: string;
    invoiceAmount: string | number;
    matchStatus: string;
    paymentStatus: string;
    notes: string | null;
    purchase: { poNumber: string; status?: string; supplier: { name: string } };
    goodsReceipt: { grnNumber: string };
  }>;
  stockVelocity?: StockVelocityItem[];
  velocitySummary?: VelocitySummary;
  inventoryValuation?: InventoryValuation;
  locationConsumption?: LocationConsumptionRow[];
}

const VELOCITY_META: Record<
  VelocityClass,
  {
    label: string;
    shortLabel: string;
    badgeVariant: 'success' | 'warning' | 'destructive' | 'secondary';
    barClass: string;
    desc: string;
  }
> = {
  FAST_MOVING: {
    label: 'Fast Moving',
    shortLabel: 'Fast Moving',
    badgeVariant: 'success',
    barClass: 'bg-emerald-500',
    desc: 'Sering keluar / perputaran cepat',
  },
  SLOW_MOVING: {
    label: 'Slow Moving',
    shortLabel: 'Slow Moving',
    badgeVariant: 'warning',
    barClass: 'bg-amber-400',
    desc: 'Pergerakan rendah pada periode ini',
  },
  NON_MOVING: {
    label: 'Non-Moving (Dead Stock)',
    shortLabel: 'Non-Moving',
    badgeVariant: 'destructive',
    barClass: 'bg-rose-500',
    desc: 'Ada stok, 0 keluar pada periode ini',
  },
  NO_STOCK: {
    label: 'Belum Ada Stok',
    shortLabel: 'No Stock',
    badgeVariant: 'secondary',
    barClass: 'bg-slate-300',
    desc: 'Stok 0 & tidak ada transaksi keluar',
  },
};

function downloadCsvFile(filename: string, header: string, lines: string[]) {
  const blob = new Blob([[header, ...lines].join('\n')], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

function csvCell(val: string | number | null | undefined): string {
  const str = String(val ?? '');
  return `"${str.replace(/"/g, '""')}"`;
}

export default function ReportsPage() {
  const [tab, setTab] = React.useState<ReportTab>('low_stock');
  const [statusMode, setStatusMode] = React.useState<'open' | 'all'>('open');
  const [periodDays, setPeriodDays] = React.useState<30 | 60 | 90 | 180>(90);
  const [velocityFilter, setVelocityFilter] = React.useState<'ALL' | VelocityClass>('ALL');
  const [searchText, setSearchText] = React.useState('');

  const reportQuery = useQuery({
    queryKey: ['operational-reports', periodDays],
    queryFn: () => apiClient.get<OperationalReportsData>('/reports/operational', { days: periodDays }),
  });

  const data = reportQuery.data;
  const loading = reportQuery.isLoading;
  const q = searchText.trim().toLowerCase();

  const isGrnSolved = (g: OperationalReportsData['rejectedGrns'][number]) =>
    g.purchase.status === 'COMPLETED';
  const isStocktakeSolved = (sv: OperationalReportsData['stocktakeVariances'][number]) =>
    sv.stocktake.status === 'APPROVED';
  const isInvoiceSolved = (inv: OperationalReportsData['discrepancyInvoices'][number]) =>
    inv.matchStatus === 'APPROVED_OVERRIDE' || inv.paymentStatus === 'PAID';

  const allLowStock = data?.lowStockItems ?? [];
  const allVelocity = data?.stockVelocity ?? [];
  const allLocations = data?.locationConsumption ?? [];
  const valuation = data?.inventoryValuation;
  const velocitySummary = data?.velocitySummary ?? {
    periodDays,
    fastMoving: 0,
    slowMoving: 0,
    nonMoving: 0,
    noStock: 0,
  };

  const openGrnsCount = (data?.rejectedGrns ?? []).filter((g) => !isGrnSolved(g)).length;
  const openStocktakesCount = (data?.stocktakeVariances ?? []).filter((sv) => !isStocktakeSolved(sv)).length;
  const openInvoicesCount = (data?.discrepancyInvoices ?? []).filter((inv) => !isInvoiceSolved(inv)).length;
  const totalOpenFindings = openGrnsCount + openStocktakesCount + openInvoicesCount;

  const filteredLowStock = React.useMemo(
    () =>
      allLowStock.filter(
        (r) => !q || r.sku.toLowerCase().includes(q) || r.name.toLowerCase().includes(q),
      ),
    [allLowStock, q],
  );

  const filteredVelocity = React.useMemo(
    () =>
      allVelocity.filter((v) => {
        if (velocityFilter !== 'ALL' && v.classification !== velocityFilter) return false;
        if (!q) return true;
        return (
          v.sku.toLowerCase().includes(q) ||
          v.name.toLowerCase().includes(q) ||
          v.categoryName.toLowerCase().includes(q)
        );
      }),
    [allVelocity, velocityFilter, q],
  );

  const filteredLocations = React.useMemo(
    () =>
      allLocations.filter(
        (loc) =>
          !q ||
          loc.customerName.toLowerCase().includes(q) ||
          loc.customerCode.toLowerCase().includes(q) ||
          loc.topItems.some((it) => it.sku.toLowerCase().includes(q) || it.name.toLowerCase().includes(q)),
      ),
    [allLocations, q],
  );

  const filteredGrns = React.useMemo(
    () =>
      (data?.rejectedGrns ?? []).filter((g) => {
        if (statusMode === 'open' && isGrnSolved(g)) return false;
        if (!q) return true;
        return (
          g.grnNumber.toLowerCase().includes(q) ||
          g.purchase.poNumber.toLowerCase().includes(q) ||
          g.purchase.supplier.name.toLowerCase().includes(q) ||
          g.items.some((it) => it.item.sku.toLowerCase().includes(q))
        );
      }),
    [data, statusMode, q],
  );

  const filteredStocktakes = React.useMemo(
    () =>
      (data?.stocktakeVariances ?? []).filter((sv) => {
        if (statusMode === 'open' && isStocktakeSolved(sv)) return false;
        if (!q) return true;
        return (
          sv.stocktake.stNumber.toLowerCase().includes(q) ||
          sv.item.sku.toLowerCase().includes(q) ||
          sv.item.name.toLowerCase().includes(q) ||
          sv.bin.code.toLowerCase().includes(q)
        );
      }),
    [data, statusMode, q],
  );

  const filteredInvoices = React.useMemo(
    () =>
      (data?.discrepancyInvoices ?? []).filter((inv) => {
        if (statusMode === 'open' && isInvoiceSolved(inv)) return false;
        if (!q) return true;
        return (
          inv.invoiceNumber.toLowerCase().includes(q) ||
          inv.purchase.poNumber.toLowerCase().includes(q) ||
          inv.goodsReceipt.grnNumber.toLowerCase().includes(q) ||
          inv.purchase.supplier.name.toLowerCase().includes(q)
        );
      }),
    [data, statusMode, q],
  );

  const totalFsnSkus =
    velocitySummary.fastMoving +
    velocitySummary.slowMoving +
    velocitySummary.nonMoving +
    velocitySummary.noStock;
  const fastPercent = totalFsnSkus > 0 ? Math.round((velocitySummary.fastMoving / totalFsnSkus) * 100) : 0;

  const maxCategoryValue = React.useMemo(() => {
    const list = valuation?.byCategory ?? [];
    return list.reduce((m, c) => (c.valueIdr > m ? c.valueIdr : m), 0) || list.reduce((m, c) => (c.qtyOnHand > m ? c.qtyOnHand : m), 1);
  }, [valuation]);

  const maxLocCost = React.useMemo(
    () =>
      allLocations.reduce((m, l) => (l.totalEstimatedCostIdr > m ? l.totalEstimatedCostIdr : m), 0) ||
      allLocations.reduce((m, l) => (l.totalQtyUsed > m ? l.totalQtyUsed : m), 1),
    [allLocations],
  );

  const exportCsv = () => {
    const dateStamp = new Date().toISOString().slice(0, 10);
    if (tab === 'velocity') {
      const header = `SKU,Nama Item,Kategori,Klasifikasi,Stok On Hand,Keluar (${periodDays} Hari),Frekuensi,Turnover Ratio,Terakhir Keluar,UOM,Rekomendasi`;
      const lines = filteredVelocity.map((r) =>
        [
          r.sku,
          csvCell(r.name),
          csvCell(r.categoryName),
          csvCell(VELOCITY_META[r.classification].label),
          r.totalOnHand,
          r.totalOutQty,
          r.outTxCount,
          r.turnoverRatio,
          csvCell(r.lastOutDate ? formatDateTimeID(r.lastOutDate) : 'Belum pernah'),
          r.uomCode,
          csvCell(r.recommendation),
        ].join(','),
      );
      downloadCsvFile(`laporan-fsn-${periodDays}hari-${dateStamp}.csv`, header, lines);
      return;
    }

    if (tab === 'location') {
      const header = `Kode Lokasi,Nama Lokasi / Site,Total WO,WO Selesai,Total SO,Total Qty Part (${periodDays} Hr),Estimasi Biaya (IDR),Top Sparepart`;
      const lines = filteredLocations.map((l) =>
        [
          l.customerCode,
          csvCell(l.customerName),
          l.woCount,
          l.woCompletedCount,
          l.soCount,
          l.totalQtyUsed,
          l.totalEstimatedCostIdr,
          csvCell(l.topItems.map((t) => `${t.sku} (${t.qty})`).join('; ')),
        ].join(','),
      );
      downloadCsvFile(`laporan-konsumsi-lokasi-${periodDays}hari-${dateStamp}.csv`, header, lines);
      return;
    }

    if (tab === 'grn_reject') {
      const header = 'No GRN,No PO,Supplier,Status Inspeksi,Tindak Lanjut,Item Ditolak,Catatan';
      const lines = filteredGrns.map((g) =>
        [
          g.grnNumber,
          g.purchase.poNumber,
          csvCell(g.purchase.supplier.name),
          g.inspectionStatus,
          isGrnSolved(g) ? 'SELESAI' : 'OPEN',
          csvCell(g.items.map((it) => `${it.item.sku} (${it.qtyRejected}/${it.qtyTally})`).join('; ')),
          csvCell(g.notes || '-'),
        ].join(','),
      );
      downloadCsvFile(`laporan-discrepancy-grn-${dateStamp}.csv`, header, lines);
      return;
    }

    if (tab === 'stocktake') {
      const header = 'No Stocktake,Status,SKU,Nama Item,Bin,Qty Sistem,Qty Fisik,Selisih';
      const lines = filteredStocktakes.map((v) =>
        [
          v.stocktake.stNumber,
          v.stocktake.status,
          v.item.sku,
          csvCell(v.item.name),
          v.bin.code,
          v.systemQty,
          v.physicalQty ?? 0,
          v.varianceQty ?? 0,
        ].join(','),
      );
      downloadCsvFile(`laporan-selisih-stocktake-${dateStamp}.csv`, header, lines);
      return;
    }

    if (tab === 'invoice') {
      const header = 'No Invoice,No PO,No GRN,Supplier,Nominal (IDR),Match Status,Payment Status,Catatan';
      const lines = filteredInvoices.map((inv) =>
        [
          inv.invoiceNumber,
          inv.purchase.poNumber,
          inv.goodsReceipt.grnNumber,
          csvCell(inv.purchase.supplier.name),
          inv.invoiceAmount,
          inv.matchStatus,
          inv.paymentStatus,
          csvCell(inv.notes || '-'),
        ].join(','),
      );
      downloadCsvFile(`laporan-selisih-invoice-${dateStamp}.csv`, header, lines);
      return;
    }

    const header = 'SKU,Nama Item,Tipe,MinStock,OnHand,Reserved,Tersedia,Defisit,UOM';
    const lines = filteredLowStock.map((r) =>
      [
        r.sku,
        csvCell(r.name),
        r.itemType,
        r.minStock,
        r.totalOnHand,
        r.totalReserved,
        r.available,
        r.deficit,
        r.uomCode,
      ].join(','),
    );
    downloadCsvFile(`laporan-stok-kritis-${dateStamp}.csv`, header, lines);
  };

  return (
    <div className="space-y-5 pb-6">
      {/* 1. Page Header + Period Control + Export/Print */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight text-slate-900">
            Laporan &amp; Analitik Operasional
          </h1>
          <p className="text-xs text-slate-500">
            Ringkasan valuasi stok, kesehatan perputaran FSN, pemakaian sparepart per Lokasi/Site, serta audit temuan gudang.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex items-center rounded-full border border-slate-200 bg-white p-0.5 text-xs shadow-2xs">
            <span className="px-2.5 text-[11px] font-medium text-slate-500">Periode:</span>
            {([30, 60, 90, 180] as const).map((days) => (
              <button
                key={days}
                type="button"
                onClick={() => setPeriodDays(days)}
                className={cn(
                  'rounded-full px-2.5 py-1 text-xs font-semibold transition-colors cursor-pointer',
                  periodDays === days
                    ? 'bg-blue-600 text-white shadow-2xs'
                    : 'text-slate-600 hover:bg-slate-100',
                )}
              >
                {days} Hr
              </button>
            ))}
          </div>

          <Button variant="outline" size="sm" onClick={exportCsv}>
            <Download className="h-3.5 w-3.5" />
            Export CSV
          </Button>
          <Button
            size="sm"
            disabled={!data}
            onClick={() => {
              if (!data) return;
              printOperationalReportDocument({
                lowStockItems: filteredLowStock,
                rejectedGrns: filteredGrns.map((g) => ({
                  grnNumber: g.grnNumber,
                  inspectionStatus: isGrnSolved(g)
                    ? `${g.inspectionStatus} (SELESAI)`
                    : `${g.inspectionStatus} (OPEN)`,
                  notes: g.notes,
                  poNumber: g.purchase.poNumber,
                  supplierName: g.purchase.supplier.name,
                  rejectedSummary: g.items
                    .filter((it) => Number(it.qtyRejected) > 0)
                    .map(
                      (it) =>
                        `${it.item.sku} (${formatNumberID(it.qtyRejected)}/${formatNumberID(it.qtyTally)})`,
                    )
                    .join(', '),
                })),
                stocktakeVariances: filteredStocktakes.map((v) => ({
                  stNumber: `${v.stocktake.stNumber} (${isStocktakeSolved(v) ? 'SELESAI' : 'OPEN'})`,
                  sku: v.item.sku,
                  name: v.item.name,
                  binCode: v.bin.code,
                  systemQty: v.systemQty,
                  physicalQty: v.physicalQty,
                  varianceQty: v.varianceQty,
                })),
                discrepancyInvoices: filteredInvoices.map((inv) => ({
                  invoiceNumber: inv.invoiceNumber,
                  poNumber: inv.purchase.poNumber,
                  grnNumber: inv.goodsReceipt.grnNumber,
                  supplierName: inv.purchase.supplier.name,
                  invoiceAmount: inv.invoiceAmount,
                  paymentStatus: isInvoiceSolved(inv) ? 'SELESAI' : 'OPEN',
                  notes: inv.notes || `${inv.matchStatus} / ${inv.paymentStatus}`,
                })),
              });
            }}
          >
            <Printer className="h-3.5 w-3.5" />
            Cetak PDF
          </Button>
        </div>
      </div>

      {/* 2. Top 4 Executive KPI Cards */}
      <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 xl:grid-cols-4">
        <div className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-[0_1px_6px_rgba(15,23,42,0.03)]">
          <div className="flex items-start justify-between gap-2">
            <div>
              <p className="text-xs font-semibold text-slate-500">Estimasi Valuasi Stok</p>
              <p className="mt-1.5 font-mono text-xl font-extrabold text-slate-900">
                {loading ? '...' : formatCurrencyIDR(valuation?.totalValueIdr ?? 0)}
              </p>
              <p className="mt-1 text-xs text-slate-500">
                {formatNumberID(valuation?.totalUnitsOnHand ?? 0)} unit · {formatNumberID(valuation?.totalSkus ?? 0)} SKU aktif
              </p>
            </div>
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-blue-50 text-blue-600">
              <Wallet className="h-5 w-5" />
            </span>
          </div>
        </div>

        <button
          type="button"
          onClick={() => setTab('low_stock')}
          className="rounded-2xl border border-slate-200/80 bg-white p-4 text-left shadow-[0_1px_6px_rgba(15,23,42,0.03)] transition-colors hover:border-rose-300 cursor-pointer"
        >
          <div className="flex items-start justify-between gap-2">
            <div>
              <p className="text-xs font-semibold text-slate-500">Stok Kritis (&le; Min. Stok)</p>
              <p
                className={cn(
                  'mt-1.5 font-mono text-2xl font-extrabold',
                  allLowStock.length > 0 ? 'text-rose-600' : 'text-emerald-600',
                )}
              >
                {loading ? '...' : formatNumberID(allLowStock.length)}
                <span className="ml-1 font-sans text-xs font-medium text-slate-500">SKU</span>
              </p>
              <p className="mt-1 text-xs text-slate-500">
                {allLowStock.length > 0 ? 'Perlu pengadaan (PO) segera' : 'Seluruh stok di level aman'}
              </p>
            </div>
            <span
              className={cn(
                'flex h-10 w-10 shrink-0 items-center justify-center rounded-xl',
                allLowStock.length > 0 ? 'bg-rose-50 text-rose-600' : 'bg-emerald-50 text-emerald-600',
              )}
            >
              <AlertTriangle className="h-5 w-5" />
            </span>
          </div>
        </button>

        <button
          type="button"
          onClick={() => setTab('velocity')}
          className="rounded-2xl border border-slate-200/80 bg-white p-4 text-left shadow-[0_1px_6px_rgba(15,23,42,0.03)] transition-colors hover:border-blue-300 cursor-pointer"
        >
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0 flex-1">
              <p className="text-xs font-semibold text-slate-500">Perputaran FSN ({periodDays} Hr)</p>
              <p className="mt-1.5 font-mono text-2xl font-extrabold text-slate-900">
                {loading ? '...' : `${fastPercent}%`}
                <span className="ml-1 font-sans text-xs font-medium text-emerald-700">Fast Moving</span>
              </p>
              <div className="mt-2 flex h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
                {totalFsnSkus > 0 ? (
                  <>
                    <div
                      className="bg-emerald-500"
                      style={{ width: `${(velocitySummary.fastMoving / totalFsnSkus) * 100}%` }}
                    />
                    <div
                      className="bg-amber-400"
                      style={{ width: `${(velocitySummary.slowMoving / totalFsnSkus) * 100}%` }}
                    />
                    <div
                      className="bg-rose-500"
                      style={{ width: `${(velocitySummary.nonMoving / totalFsnSkus) * 100}%` }}
                    />
                  </>
                ) : null}
              </div>
            </div>
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600">
              <TrendingUp className="h-5 w-5" />
            </span>
          </div>
        </button>

        <button
          type="button"
          onClick={() => setTab(openGrnsCount > 0 ? 'grn_reject' : openStocktakesCount > 0 ? 'stocktake' : 'invoice')}
          className="rounded-2xl border border-slate-200/80 bg-white p-4 text-left shadow-[0_1px_6px_rgba(15,23,42,0.03)] transition-colors hover:border-amber-300 cursor-pointer"
        >
          <div className="flex items-start justify-between gap-2">
            <div>
              <p className="text-xs font-semibold text-slate-500">Temuan Terbuka (QC / Audit)</p>
              <p
                className={cn(
                  'mt-1.5 font-mono text-2xl font-extrabold',
                  totalOpenFindings > 0 ? 'text-amber-700' : 'text-emerald-600',
                )}
              >
                {loading ? '...' : formatNumberID(totalOpenFindings)}
                <span className="ml-1 font-sans text-xs font-medium text-slate-500">kasus</span>
              </p>
              <p className="mt-1 text-xs text-slate-500">
                GRN: {openGrnsCount} · Stocktake: {openStocktakesCount} · Inv: {openInvoicesCount}
              </p>
            </div>
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-amber-50 text-amber-600">
              <ClipboardCheck className="h-5 w-5" />
            </span>
          </div>
        </button>
      </div>

      {/* 3. Visual Analytics Row (Category Valuation + Top Location Consumption) */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        {/* Category Stock Valuation Bars */}
        <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-[0_1px_6px_rgba(15,23,42,0.03)] lg:col-span-6">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="flex items-center gap-1.5 text-sm font-bold text-slate-900">
                <Layers className="h-4 w-4 text-blue-600" />
                Valuasi &amp; Sebaran Stok per Kategori
              </h2>
              <p className="mt-0.5 text-xs text-slate-500">
                Komposisi nilai aset dan jumlah unit on-hand di gudang berdasarkan kategori item
              </p>
            </div>
          </div>

          <div className="mt-4 space-y-3">
            {loading ? (
              <p className="py-6 text-center text-xs text-slate-400">Memuat sebaran kategori...</p>
            ) : (valuation?.byCategory ?? []).length === 0 ? (
              <p className="py-6 text-center text-xs text-slate-400">Belum ada data kategori berstok.</p>
            ) : (
              (valuation?.byCategory ?? []).map((cat) => {
                const basis = cat.valueIdr > 0 ? cat.valueIdr : cat.qtyOnHand;
                const pct = Math.max(6, Math.round((basis / maxCategoryValue) * 100));
                return (
                  <div key={cat.categoryName} className="space-y-1">
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="truncate font-semibold text-slate-800">
                        {cat.categoryName}
                        <span className="ml-1.5 font-normal text-slate-400">
                          ({cat.skuCount} SKU · {formatNumberID(cat.qtyOnHand)} unit)
                        </span>
                      </span>
                      <span className="shrink-0 font-mono font-bold text-slate-900">
                        {cat.valueIdr > 0 ? formatCurrencyIDR(cat.valueIdr) : `${formatNumberID(cat.qtyOnHand)} unit`}
                      </span>
                    </div>
                    <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100">
                      <div
                        className="h-full rounded-full bg-gradient-to-r from-blue-600 to-sky-500 transition-all"
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>

        {/* Top Location Consumption Bars */}
        <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-[0_1px_6px_rgba(15,23,42,0.03)] lg:col-span-6">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="flex items-center gap-1.5 text-sm font-bold text-slate-900">
                <Building2 className="h-4 w-4 text-blue-600" />
                Top Pemakaian Sparepart per Lokasi / Site ({periodDays} Hr)
              </h2>
              <p className="mt-0.5 text-xs text-slate-500">
                Akumulasi pemakaian dari Work Order &amp; Pengiriman (SO) beserta estimasi biaya
              </p>
            </div>
            <button
              type="button"
              onClick={() => setTab('location')}
              className="rounded-full bg-blue-50 px-2.5 py-1 text-[11px] font-semibold text-blue-700 hover:bg-blue-100 cursor-pointer"
            >
              Lihat Tabel
            </button>
          </div>

          <div className="mt-4 space-y-3">
            {loading ? (
              <p className="py-6 text-center text-xs text-slate-400">Memuat konsumsi lokasi...</p>
            ) : allLocations.length === 0 ? (
              <p className="py-6 text-center text-xs text-slate-400">
                Belum ada pemakaian sparepart / WO pada periode {periodDays} hari terakhir.
              </p>
            ) : (
              allLocations.slice(0, 5).map((loc) => {
                const basis = loc.totalEstimatedCostIdr > 0 ? loc.totalEstimatedCostIdr : loc.totalQtyUsed;
                const pct = Math.max(8, Math.round((basis / maxLocCost) * 100));
                return (
                  <div key={loc.customerId} className="space-y-1">
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="truncate font-semibold text-slate-800">
                        {loc.customerName}
                        <span className="ml-1.5 font-normal text-slate-400">
                          ({loc.woCount} WO · {formatNumberID(loc.totalQtyUsed)} unit)
                        </span>
                      </span>
                      <span className="shrink-0 font-mono font-bold text-slate-900">
                        {loc.totalEstimatedCostIdr > 0
                          ? formatCurrencyIDR(loc.totalEstimatedCostIdr)
                          : `${formatNumberID(loc.totalQtyUsed)} unit`}
                      </span>
                    </div>
                    <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100">
                      <div
                        className="h-full rounded-full bg-gradient-to-r from-indigo-600 to-blue-500 transition-all"
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      </div>

      {/* 4. Report Tabs + Universal Search + Status Mode Toolbar */}
      <div className="space-y-4 rounded-2xl border border-slate-200/80 bg-white p-4 shadow-[0_1px_6px_rgba(15,23,42,0.03)]">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex flex-wrap gap-1.5">
            {(
              [
                { key: 'low_stock', label: `Stok Kritis (${allLowStock.length})` },
                { key: 'velocity', label: `Analitik FSN (${allVelocity.length})` },
                { key: 'location', label: `Pemakaian Lokasi (${allLocations.length})` },
                { key: 'grn_reject', label: `Discrepancy GRN (${filteredGrns.length})` },
                { key: 'stocktake', label: `Selisih Stocktake (${filteredStocktakes.length})` },
                { key: 'invoice', label: `Selisih Invoice (${filteredInvoices.length})` },
              ] as Array<{ key: ReportTab; label: string }>
            ).map((t) => (
              <button
                key={t.key}
                type="button"
                onClick={() => setTab(t.key)}
                className={cn(
                  'rounded-full px-3.5 py-1.5 text-xs font-semibold transition-all cursor-pointer',
                  tab === t.key
                    ? 'bg-blue-600 text-white shadow-xs shadow-blue-600/20'
                    : 'bg-slate-100/80 text-slate-600 hover:bg-blue-50 hover:text-blue-700',
                )}
              >
                {t.label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative w-full sm:w-64">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
              <Input
                value={searchText}
                onChange={(e) => setSearchText(e.target.value)}
                placeholder="Cari SKU, item, lokasi, atau nomor..."
                className="h-8 pl-8 pr-7 text-xs"
              />
              {searchText ? (
                <button
                  type="button"
                  onClick={() => setSearchText('')}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              ) : null}
            </div>

            {tab === 'grn_reject' || tab === 'stocktake' || tab === 'invoice' ? (
              <div className="inline-flex rounded-full border border-slate-200 bg-slate-50 p-0.5 text-xs">
                <button
                  type="button"
                  onClick={() => setStatusMode('open')}
                  className={cn(
                    'rounded-full px-3 py-1 font-semibold transition-colors cursor-pointer',
                    statusMode === 'open'
                      ? 'bg-white text-slate-900 shadow-2xs'
                      : 'text-slate-500 hover:text-slate-800',
                  )}
                >
                  Open
                </button>
                <button
                  type="button"
                  onClick={() => setStatusMode('all')}
                  className={cn(
                    'rounded-full px-3 py-1 font-semibold transition-colors cursor-pointer',
                    statusMode === 'all'
                      ? 'bg-white text-slate-900 shadow-2xs'
                      : 'text-slate-500 hover:text-slate-800',
                  )}
                >
                  Semua
                </button>
              </div>
            ) : null}
          </div>
        </div>

        {/* Interactive FSN Filter Cards inside Velocity Tab */}
        {tab === 'velocity' && (
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            {(
              [
                {
                  key: 'FAST_MOVING' as const,
                  count: velocitySummary.fastMoving,
                  accent: 'text-emerald-700',
                  activeBorder: 'border-emerald-500 ring-2 ring-emerald-500/15 bg-emerald-50/40',
                },
                {
                  key: 'SLOW_MOVING' as const,
                  count: velocitySummary.slowMoving,
                  accent: 'text-amber-700',
                  activeBorder: 'border-amber-500 ring-2 ring-amber-500/15 bg-amber-50/40',
                },
                {
                  key: 'NON_MOVING' as const,
                  count: velocitySummary.nonMoving,
                  accent: 'text-rose-700',
                  activeBorder: 'border-rose-500 ring-2 ring-rose-500/15 bg-rose-50/40',
                },
                {
                  key: 'NO_STOCK' as const,
                  count: velocitySummary.noStock,
                  accent: 'text-slate-700',
                  activeBorder: 'border-slate-500 ring-2 ring-slate-500/15 bg-slate-50',
                },
              ] as const
            ).map((card) => {
              const isSelected = velocityFilter === card.key;
              const meta = VELOCITY_META[card.key];
              return (
                <button
                  key={card.key}
                  type="button"
                  onClick={() => setVelocityFilter(isSelected ? 'ALL' : card.key)}
                  className={cn(
                    'rounded-xl border border-slate-200 bg-white p-3.5 text-left transition-all hover:border-blue-300 cursor-pointer',
                    isSelected && card.activeBorder,
                  )}
                >
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-bold uppercase tracking-wide text-slate-500">
                      {meta.shortLabel}
                    </span>
                    {isSelected ? (
                      <span className="text-[10px] font-semibold text-blue-600">Filter Aktif</span>
                    ) : null}
                  </div>
                  <p className={cn('mt-1 font-mono text-2xl font-extrabold', card.accent)}>
                    {formatNumberID(card.count)}
                    <span className="ml-1 font-sans text-xs font-normal text-slate-500">SKU</span>
                  </p>
                  <p className="mt-1 text-[11px] text-slate-500">{meta.desc}</p>
                </button>
              );
            })}
          </div>
        )}

        {/* Data Table Container */}
        <div className="overflow-x-auto rounded-xl border border-slate-200/80">
          {tab === 'low_stock' ? (
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 bg-slate-50/90 text-[11px] font-bold uppercase text-slate-600">
                <tr>
                  <th className="px-4 py-3">SKU &amp; Nama Item</th>
                  <th className="px-4 py-3">Level Stok vs Minimum</th>
                  <th className="px-4 py-3 text-right">Min. Stok</th>
                  <th className="px-4 py-3 text-right">On Hand</th>
                  <th className="px-4 py-3 text-right">Defisit</th>
                  <th className="px-4 py-3 text-right">Tindakan</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredLowStock.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-4 py-10 text-center text-slate-400">
                      Seluruh item berada di atas batas stok minimum.
                    </td>
                  </tr>
                ) : (
                  filteredLowStock.map((r) => {
                    const ratio = r.minStock > 0 ? Math.min(100, Math.round((r.totalOnHand / r.minStock) * 100)) : 0;
                    return (
                      <tr key={r.id} className="transition-colors hover:bg-blue-50/35">
                        <td className="px-4 py-3">
                          <Link
                            href={`/master/items/detail?id=${r.id}`}
                            className="font-mono font-bold text-blue-600 hover:underline"
                          >
                            {r.sku}
                          </Link>
                          <p className="text-[11px] text-slate-600">{r.name}</p>
                        </td>
                        <td className="px-4 py-3 w-48">
                          <div className="flex items-center justify-between text-[10px] font-semibold text-slate-500">
                            <span>{ratio}% dari minimum</span>
                            <span>{formatNumberID(r.available)} siap</span>
                          </div>
                          <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
                            <div
                              className={cn(
                                'h-full rounded-full',
                                ratio <= 30 ? 'bg-rose-500' : 'bg-amber-500',
                              )}
                              style={{ width: `${Math.max(4, ratio)}%` }}
                            />
                          </div>
                        </td>
                        <td className="px-4 py-3 text-right font-mono text-slate-700">
                          {formatNumberID(r.minStock)} {r.uomCode}
                        </td>
                        <td className="px-4 py-3 text-right font-mono font-bold text-amber-700">
                          {formatNumberID(r.totalOnHand)} {r.uomCode}
                        </td>
                        <td className="px-4 py-3 text-right">
                          <Badge variant="destructive">
                            <AlertTriangle className="mr-1 h-3 w-3" />-{formatNumberID(r.deficit)} {r.uomCode}
                          </Badge>
                        </td>
                        <td className="px-4 py-3 text-right">
                          <Link href="/purchasing">
                            <Button variant="outline" size="sm" className="h-7 px-2.5 text-[11px]">
                              <ShoppingCart className="h-3 w-3" />
                              Buat PO
                            </Button>
                          </Link>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          ) : tab === 'velocity' ? (
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 bg-slate-50/90 text-[11px] font-bold uppercase text-slate-600">
                <tr>
                  <th className="px-4 py-3">SKU &amp; Nama Item</th>
                  <th className="px-4 py-3">Klasifikasi</th>
                  <th className="px-4 py-3 text-right">On Hand</th>
                  <th className="px-4 py-3 text-right">Keluar ({periodDays} Hr)</th>
                  <th className="px-4 py-3 text-right">Est. Habis</th>
                  <th className="px-4 py-3 text-right">Frekuensi</th>
                  <th className="px-4 py-3">Terakhir Keluar</th>
                  <th className="px-4 py-3">Rekomendasi Operasional</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredVelocity.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="px-4 py-10 text-center text-slate-400">
                      Tidak ada item pada kategori atau kata kunci pencarian ini.
                    </td>
                  </tr>
                ) : (
                  filteredVelocity.map((row) => {
                    const meta = VELOCITY_META[row.classification];
                    return (
                      <tr key={row.id} className="transition-colors hover:bg-blue-50/35">
                        <td className="px-4 py-3">
                          <Link
                            href={`/master/items/detail?id=${row.id}`}
                            className="font-mono font-bold text-blue-600 hover:underline"
                          >
                            {row.sku}
                          </Link>
                          <p className="text-[11px] text-slate-700">{row.name}</p>
                          <p className="text-[10px] text-slate-400">{row.categoryName}</p>
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap">
                          <div className="flex flex-col items-start gap-1">
                            <Badge variant={meta.badgeVariant}>{meta.label}</Badge>
                            <span className="text-[10px] text-slate-500">
                              {row.classificationSource === 'MANUAL' ? 'Manual (Master Item)' : 'Otomatis (Transaksi)'}
                            </span>
                            {row.isMismatch && row.actualClassification ? (
                              <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-semibold text-amber-800">
                                Aktual: {VELOCITY_META[row.actualClassification].shortLabel}
                              </span>
                            ) : null}
                          </div>
                        </td>
                        <td className="px-4 py-3 text-right font-mono font-semibold text-slate-900 whitespace-nowrap">
                          {formatNumberID(row.totalOnHand)} {row.uomCode}
                        </td>
                        <td className="px-4 py-3 text-right font-mono font-bold text-slate-950 whitespace-nowrap">
                          {formatNumberID(row.totalOutQty)} {row.uomCode}
                        </td>
                        <td className="px-4 py-3 text-right font-mono whitespace-nowrap">
                          {row.estimatedWeeksLeft !== null && row.estimatedWeeksLeft !== undefined ? (
                            <span
                              className={cn(
                                'font-semibold',
                                row.estimatedWeeksLeft <= 2
                                  ? 'text-rose-600'
                                  : row.estimatedWeeksLeft <= 4
                                    ? 'text-amber-700'
                                    : 'text-slate-700',
                              )}
                            >
                              {row.estimatedWeeksLeft < 1 ? '< 1 mgg' : `±${row.estimatedWeeksLeft} mgg`}
                            </span>
                          ) : (
                            <span className="text-slate-400">-</span>
                          )}
                        </td>
                        <td className="px-4 py-3 text-right font-mono text-slate-700 whitespace-nowrap">
                          {formatNumberID(row.outTxCount)}x
                        </td>
                        <td className="px-4 py-3 font-mono text-[11px] text-slate-600 whitespace-nowrap">
                          {row.lastOutDate ? formatDateTimeID(row.lastOutDate) : 'Belum pernah'}
                        </td>
                        <td className="px-4 py-3 text-[11px] text-slate-700">
                          {row.stockAlertMessage ? (
                            <p className="font-semibold text-amber-800">{row.stockAlertMessage}</p>
                          ) : (
                            row.recommendation
                          )}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          ) : tab === 'location' ? (
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 bg-slate-50/90 text-[11px] font-bold uppercase text-slate-600">
                <tr>
                  <th className="px-4 py-3">Lokasi / Site</th>
                  <th className="px-4 py-3 text-right">Work Order</th>
                  <th className="px-4 py-3 text-right">Sales Order</th>
                  <th className="px-4 py-3 text-right">Total Qty Part</th>
                  <th className="px-4 py-3 text-right">Estimasi Biaya ({periodDays} Hr)</th>
                  <th className="px-4 py-3">Top Sparepart Dipakai</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredLocations.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-4 py-10 text-center text-slate-400">
                      Belum ada pemakaian sparepart / Work Order untuk lokasi pada periode {periodDays} hari ini.
                    </td>
                  </tr>
                ) : (
                  filteredLocations.map((loc) => (
                    <tr key={loc.customerId} className="transition-colors hover:bg-blue-50/35">
                      <td className="px-4 py-3">
                        <p className="font-semibold text-slate-900">{loc.customerName}</p>
                        <p className="font-mono text-[11px] text-slate-500">{loc.customerCode}</p>
                      </td>
                      <td className="px-4 py-3 text-right font-mono">
                        <span className="font-bold text-slate-900">{loc.woCount}</span>
                        <span className="ml-1 text-[10px] text-emerald-700">
                          ({loc.woCompletedCount} selesai)
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right font-mono text-slate-700">{loc.soCount}</td>
                      <td className="px-4 py-3 text-right font-mono font-bold text-slate-900">
                        {formatNumberID(loc.totalQtyUsed)} unit
                      </td>
                      <td className="px-4 py-3 text-right font-mono font-bold text-blue-700">
                        {formatCurrencyIDR(loc.totalEstimatedCostIdr)}
                      </td>
                      <td className="px-4 py-3">
                        {loc.topItems.length === 0 ? (
                          <span className="text-slate-400">-</span>
                        ) : (
                          <div className="flex flex-wrap gap-1.5">
                            {loc.topItems.map((it) => (
                              <span
                                key={it.sku}
                                className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 font-mono text-[11px] text-slate-700"
                                title={it.name}
                              >
                                <Package className="h-3 w-3 text-blue-500" />
                                {it.sku} ({formatNumberID(it.qty)})
                              </span>
                            ))}
                          </div>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          ) : tab === 'grn_reject' ? (
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 bg-slate-50/90 text-[11px] font-bold uppercase text-slate-600">
                <tr>
                  <th className="px-4 py-3">GRN &amp; PO</th>
                  <th className="px-4 py-3">Item Ditolak</th>
                  <th className="px-4 py-3">Status Tindak Lanjut</th>
                  <th className="px-4 py-3">Alasan / Catatan</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredGrns.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="px-4 py-10 text-center text-slate-400">
                      {statusMode === 'open'
                        ? 'Semua temuan reject GRN sudah terselesaikan.'
                        : 'Tidak ada catatan reject GRN.'}
                    </td>
                  </tr>
                ) : (
                  filteredGrns.map((g) => {
                    const solved = isGrnSolved(g);
                    return (
                      <tr key={g.id} className="transition-colors hover:bg-blue-50/35">
                        <td className="px-4 py-3">
                          <ReferenceLink
                            referenceId={g.grnNumber}
                            referenceType="GOODS_RECEIPT"
                            targetId={g.id}
                            className="text-xs font-bold"
                          />
                          <div className="mt-0.5 flex flex-wrap items-center gap-1 text-[11px] text-slate-500">
                            <ReferenceLink
                              referenceId={g.purchase.poNumber}
                              referenceType="PURCHASE"
                              className="text-[11px]"
                            />
                            <span>· {g.purchase.supplier.name}</span>
                            <span>· {formatDateTimeID(g.createdAt)}</span>
                          </div>
                        </td>
                        <td className="px-4 py-3">
                          {g.items.map((it) => (
                            <p key={it.id} className="font-mono font-semibold text-rose-600">
                              {it.item.sku}: {formatNumberID(it.qtyRejected)} / {formatNumberID(it.qtyTally)} ditolak
                            </p>
                          ))}
                        </td>
                        <td className="px-4 py-3">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <Badge variant={g.inspectionStatus === 'REJECTED' ? 'destructive' : 'warning'}>
                              {g.inspectionStatus}
                            </Badge>
                            <Badge variant={solved ? 'success' : 'secondary'}>
                              {solved ? 'Selesai (PO Complete)' : 'Perlu Tindak Lanjut'}
                            </Badge>
                          </div>
                        </td>
                        <td className="px-4 py-3 text-slate-600">{g.notes || '-'}</td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          ) : tab === 'stocktake' ? (
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 bg-slate-50/90 text-[11px] font-bold uppercase text-slate-600">
                <tr>
                  <th className="px-4 py-3">No. Stocktake &amp; Status</th>
                  <th className="px-4 py-3">SKU &amp; Nama Item</th>
                  <th className="px-4 py-3">Bin</th>
                  <th className="px-4 py-3 text-right">Qty Sistem</th>
                  <th className="px-4 py-3 text-right">Qty Fisik</th>
                  <th className="px-4 py-3 text-right">Selisih</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredStocktakes.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-4 py-10 text-center text-slate-400">
                      {statusMode === 'open'
                        ? 'Tidak ada selisih stocktake yang masih menunggu persetujuan.'
                        : 'Tidak ada catatan selisih stocktake.'}
                    </td>
                  </tr>
                ) : (
                  filteredStocktakes.map((v) => {
                    const variance = Number(v.varianceQty ?? 0);
                    const solved = isStocktakeSolved(v);
                    return (
                      <tr key={v.id} className="transition-colors hover:bg-blue-50/35">
                        <td className="px-4 py-3">
                          <ReferenceLink
                            referenceId={v.stocktake.stNumber}
                            referenceType="STOCKTAKE"
                            className="text-xs font-bold"
                          />
                          <div className="mt-1">
                            <Badge variant={solved ? 'success' : 'warning'}>{v.stocktake.status}</Badge>
                          </div>
                        </td>
                        <td className="px-4 py-3">
                          <p className="font-mono font-semibold text-slate-900">{v.item.sku}</p>
                          <p className="text-[11px] text-slate-500">{v.item.name}</p>
                        </td>
                        <td className="px-4 py-3 font-mono text-slate-700">{v.bin.code}</td>
                        <td className="px-4 py-3 text-right font-mono">{formatNumberID(v.systemQty)}</td>
                        <td className="px-4 py-3 text-right font-mono">
                          {v.physicalQty !== null ? formatNumberID(v.physicalQty) : '-'}
                        </td>
                        <td className="px-4 py-3 text-right">
                          <Badge variant={variance < 0 ? 'destructive' : 'warning'}>
                            {variance > 0 ? `+${formatNumberID(variance)}` : formatNumberID(variance)}
                          </Badge>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          ) : (
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 bg-slate-50/90 text-[11px] font-bold uppercase text-slate-600">
                <tr>
                  <th className="px-4 py-3">Invoice / PO / GRN</th>
                  <th className="px-4 py-3">Supplier</th>
                  <th className="px-4 py-3 text-right">Nominal Tagihan</th>
                  <th className="px-4 py-3">Status Match &amp; Bayar</th>
                  <th className="px-4 py-3">Catatan</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredInvoices.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="px-4 py-10 text-center text-slate-400">
                      {statusMode === 'open'
                        ? 'Tidak ada selisih invoice yang belum diselesaikan.'
                        : 'Tidak ada catatan selisih invoice.'}
                    </td>
                  </tr>
                ) : (
                  filteredInvoices.map((inv) => {
                    const solved = isInvoiceSolved(inv);
                    return (
                      <tr key={inv.id} className="transition-colors hover:bg-blue-50/35">
                        <td className="px-4 py-3">
                          <ReferenceLink
                            referenceId={inv.invoiceNumber}
                            referenceType="INVOICE"
                            className="text-xs font-bold"
                          />
                          <div className="mt-0.5 flex flex-wrap items-center gap-1 text-[11px] text-slate-500">
                            <ReferenceLink
                              referenceId={inv.purchase.poNumber}
                              referenceType="PURCHASE"
                              className="text-[11px]"
                            />
                            <span>·</span>
                            <ReferenceLink
                              referenceId={inv.goodsReceipt.grnNumber}
                              referenceType="GOODS_RECEIPT"
                              className="text-[11px]"
                            />
                          </div>
                        </td>
                        <td className="px-4 py-3 font-medium text-slate-800">{inv.purchase.supplier.name}</td>
                        <td className="px-4 py-3 text-right font-mono font-bold text-slate-900">
                          {formatCurrencyIDR(inv.invoiceAmount)}
                        </td>
                        <td className="px-4 py-3">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <Badge variant={inv.matchStatus === 'DISCREPANCY' ? 'destructive' : 'warning'}>
                              {inv.matchStatus}
                            </Badge>
                            <Badge variant={solved ? 'success' : 'secondary'}>{inv.paymentStatus}</Badge>
                          </div>
                        </td>
                        <td className="px-4 py-3 text-slate-600">{inv.notes || '-'}</td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          )}
        </div>
      </div>

      {/* Footer note */}
      <p className="flex items-center gap-1.5 text-[11px] text-slate-400">
        <BarChart3 className="h-3.5 w-3.5" />
        Valuasi stok dihitung dari saldo fisik on-hand dikalikan harga satuan default di Master Item. Konsumsi Lokasi mencakup seluruh Work Order &amp; Sales Order dalam periode terpilih.
      </p>
    </div>
  );
}
