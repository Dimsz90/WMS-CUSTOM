'use client';

import * as React from 'react';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import {
  AlertTriangle,
  ArrowLeftRight,
  Building2,
  ClipboardCheck,
  FileSpreadsheet,
  FileWarning,
  Printer,
  ReceiptText,
  Search,
  TrendingUp,
  Wallet,
  X,
  type LucideIcon,
} from 'lucide-react';
import { PageHeader } from '@/components/shared/page-header';
import { ReferenceLink } from '@/components/shared/reference-link';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select } from '@/components/ui/select';
import { useAuth } from '@/hooks/use-auth';
import { apiClient } from '@/lib/api-client';
import { printFormalTableReport } from '@/lib/print-document';
import { cn, formatCurrencyIDR, formatDateTimeID, formatNumberID } from '@/lib/utils';

type ReportKey =
  | 'movement'
  | 'valuation'
  | 'wo_location'
  | 'low_stock'
  | 'fsn'
  | 'grn_reject'
  | 'stocktake'
  | 'invoice';

type VelocityClass = 'FAST_MOVING' | 'SLOW_MOVING' | 'NON_MOVING' | 'NO_STOCK';

interface ReportCenterResponse {
  filters: {
    startDate: string;
    endDate: string;
    warehouseId: string | null;
    customerId: string | null;
    warehouses: Array<{ id: string; code: string; name: string }>;
    customers: Array<{ id: string; code: string; name: string }>;
  };
  stockMovementSummary: Array<{
    itemId: string;
    sku: string;
    name: string;
    categoryName: string;
    uomCode: string;
    openingQty: number;
    inQty: number;
    outQty: number;
    adjQty: number;
    closingQty: number;
  }>;
  stockValuationRows: Array<{
    itemId: string;
    sku: string;
    name: string;
    categoryName: string;
    uomCode: string;
    binsSummary: string;
    qtyOnHand: number;
    qtyReserved: number;
    qtyAvailable: number;
    unitPriceIdr: number;
    totalValueIdr: number;
  }>;
  woLocationReport: Array<{
    woId: string;
    woNumber: string;
    createdAt: string;
    status: string;
    customerCode: string;
    customerName: string;
    plateNumber: string | null;
    vinNo: string | null;
    mechanicName: string;
    itemCount: number;
    totalQty: number;
    partsSummary: string;
    totalCostIdr: number;
  }>;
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
  stockVelocity?: Array<{
    id: string;
    sku: string;
    name: string;
    categoryName: string;
    uomCode: string;
    totalOnHand: number;
    totalOutQty: number;
    outTxCount: number;
    estimatedWeeksLeft?: number | null;
    lastOutDate: string | null;
    classification: VelocityClass;
    recommendation: string;
  }>;
}

interface CatalogGroup {
  group: string;
  items: Array<{
    key: ReportKey;
    title: string;
    code: string;
    icon: LucideIcon;
  }>;
}

const REPORT_CATALOG: CatalogGroup[] = [
  {
    group: 'Inventori & Stok',
    items: [
      {
        key: 'movement',
        title: 'Rekap Mutasi Stok',
        code: 'RPT-MUTASI',
        icon: ArrowLeftRight,
      },
      {
        key: 'valuation',
        title: 'Posisi & Valuasi Stok',
        code: 'RPT-VALUASI',
        icon: Wallet,
      },
      {
        key: 'low_stock',
        title: 'Stok Kritis & Reorder',
        code: 'RPT-KRITIS',
        icon: AlertTriangle,
      },
      {
        key: 'fsn',
        title: 'Perputaran Stok (FSN)',
        code: 'RPT-FSN',
        icon: TrendingUp,
      },
    ],
  },
  {
    group: 'Workshop & Lokasi',
    items: [
      {
        key: 'wo_location',
        title: 'Pemakaian & Biaya WO',
        code: 'RPT-WOLOK',
        icon: Building2,
      },
    ],
  },
  {
    group: 'Audit & Selisih',
    items: [
      {
        key: 'grn_reject',
        title: 'GRN Ditolak',
        code: 'RPT-GRNREJ',
        icon: FileWarning,
      },
      {
        key: 'stocktake',
        title: 'Selisih Stocktake',
        code: 'RPT-STVAR',
        icon: ClipboardCheck,
      },
      {
        key: 'invoice',
        title: 'Selisih Invoice (3-Way)',
        code: 'RPT-INVDISC',
        icon: ReceiptText,
      },
    ],
  },
];

const ALL_CATALOG_ITEMS = REPORT_CATALOG.flatMap((g) => g.items);

const VELOCITY_LABEL: Record<VelocityClass, { label: string; variant: 'success' | 'warning' | 'destructive' | 'secondary' }> = {
  FAST_MOVING: { label: 'Fast Moving', variant: 'success' },
  SLOW_MOVING: { label: 'Slow Moving', variant: 'warning' },
  NON_MOVING: { label: 'Non-Moving', variant: 'destructive' },
  NO_STOCK: { label: 'No Stock', variant: 'secondary' },
};

const WO_STATUS_LABEL: Record<string, { label: string; variant: 'default' | 'secondary' | 'warning' | 'success' }> = {
  OPEN: { label: 'Dibuka', variant: 'default' },
  WAITING_PARTS: { label: 'Menunggu Part', variant: 'warning' },
  IN_PROGRESS: { label: 'Dikerjakan', variant: 'secondary' },
  COMPLETED: { label: 'Selesai', variant: 'success' },
};

function toIsoDate(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function formatDateID(iso: string): string {
  if (!iso) return '-';
  const parts = iso.slice(0, 10).split('-').map(Number);
  if (parts.length !== 3) return iso;
  const d = new Date(parts[0], parts[1] - 1, parts[2]);
  if (Number.isNaN(d.getTime())) return iso;
  return new Intl.DateTimeFormat('id-ID', { day: '2-digit', month: 'short', year: 'numeric' }).format(d);
}

function csvCell(val: string | number | null | undefined): string {
  return `"${String(val ?? '').replace(/"/g, '""')}"`;
}

function downloadCsv(filename: string, headers: string[], rows: Array<Array<string | number>>) {
  const csv = [headers.map(csvCell).join(','), ...rows.map((r) => r.map(csvCell).join(','))].join('\n');
  const blob = new Blob([`\uFEFF${csv}`], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export default function ReportCenterPage() {
  const { user } = useAuth();
  const [selectedReport, setSelectedReport] = React.useState<ReportKey>('movement');

  // Formal report parameters
  const [startDate, setStartDate] = React.useState<string>(() => {
    const now = new Date();
    return toIsoDate(new Date(now.getFullYear(), now.getMonth(), 1));
  });
  const [endDate, setEndDate] = React.useState<string>(() => toIsoDate(new Date()));
  const [warehouseId, setWarehouseId] = React.useState<string>('');
  const [customerId, setCustomerId] = React.useState<string>('');
  const [fsnDays, setFsnDays] = React.useState<30 | 60 | 90 | 180>(90);
  const [fsnFilter, setFsnFilter] = React.useState<'ALL' | VelocityClass>('ALL');
  const [auditMode, setAuditMode] = React.useState<'open' | 'all'>('open');
  const [searchText, setSearchText] = React.useState<string>('');

  const activeMeta = ALL_CATALOG_ITEMS.find((i) => i.key === selectedReport) ?? ALL_CATALOG_ITEMS[0];

  const centerQuery = useQuery({
    queryKey: ['report-center', startDate, endDate, warehouseId, customerId],
    queryFn: () =>
      apiClient.get<ReportCenterResponse>('/reports/center', {
        startDate,
        endDate,
        ...(warehouseId ? { warehouseId } : {}),
        ...(customerId ? { customerId } : {}),
      }),
  });

  const operationalQuery = useQuery({
    queryKey: ['operational-reports', fsnDays],
    queryFn: () => apiClient.get<OperationalReportsData>('/reports/operational', { days: fsnDays }),
    enabled: ['low_stock', 'fsn', 'grn_reject', 'stocktake', 'invoice'].includes(selectedReport),
  });

  const q = searchText.trim().toLowerCase();

  // Filtered datasets
  const movementRows = React.useMemo(
    () =>
      (centerQuery.data?.stockMovementSummary ?? []).filter(
        (r) => !q || r.sku.toLowerCase().includes(q) || r.name.toLowerCase().includes(q) || r.categoryName.toLowerCase().includes(q),
      ),
    [centerQuery.data, q],
  );

  const valuationRows = React.useMemo(
    () =>
      (centerQuery.data?.stockValuationRows ?? []).filter(
        (r) =>
          !q ||
          r.sku.toLowerCase().includes(q) ||
          r.name.toLowerCase().includes(q) ||
          r.categoryName.toLowerCase().includes(q) ||
          r.binsSummary.toLowerCase().includes(q),
      ),
    [centerQuery.data, q],
  );

  const woRows = React.useMemo(
    () =>
      (centerQuery.data?.woLocationReport ?? []).filter(
        (r) =>
          !q ||
          r.woNumber.toLowerCase().includes(q) ||
          r.customerName.toLowerCase().includes(q) ||
          (r.plateNumber ?? '').toLowerCase().includes(q) ||
          (r.vinNo ?? '').toLowerCase().includes(q) ||
          r.partsSummary.toLowerCase().includes(q),
      ),
    [centerQuery.data, q],
  );

  const lowStockRows = React.useMemo(
    () =>
      (operationalQuery.data?.lowStockItems ?? []).filter(
        (r) => !q || r.sku.toLowerCase().includes(q) || r.name.toLowerCase().includes(q),
      ),
    [operationalQuery.data, q],
  );

  const fsnRows = React.useMemo(
    () =>
      (operationalQuery.data?.stockVelocity ?? []).filter((r) => {
        if (fsnFilter !== 'ALL' && r.classification !== fsnFilter) return false;
        if (!q) return true;
        return r.sku.toLowerCase().includes(q) || r.name.toLowerCase().includes(q) || r.categoryName.toLowerCase().includes(q);
      }),
    [operationalQuery.data, fsnFilter, q],
  );

  const grnRows = React.useMemo(
    () =>
      (operationalQuery.data?.rejectedGrns ?? []).filter((g) => {
        if (auditMode === 'open' && g.purchase.status === 'COMPLETED') return false;
        if (!q) return true;
        return (
          g.grnNumber.toLowerCase().includes(q) ||
          g.purchase.poNumber.toLowerCase().includes(q) ||
          g.purchase.supplier.name.toLowerCase().includes(q)
        );
      }),
    [operationalQuery.data, auditMode, q],
  );

  const stocktakeRows = React.useMemo(
    () =>
      (operationalQuery.data?.stocktakeVariances ?? []).filter((v) => {
        if (auditMode === 'open' && v.stocktake.status === 'APPROVED') return false;
        if (!q) return true;
        return (
          v.stocktake.stNumber.toLowerCase().includes(q) ||
          v.item.sku.toLowerCase().includes(q) ||
          v.item.name.toLowerCase().includes(q)
        );
      }),
    [operationalQuery.data, auditMode, q],
  );

  const invoiceRows = React.useMemo(
    () =>
      (operationalQuery.data?.discrepancyInvoices ?? []).filter((inv) => {
        const solved = inv.matchStatus === 'APPROVED_OVERRIDE' || inv.paymentStatus === 'PAID';
        if (auditMode === 'open' && solved) return false;
        if (!q) return true;
        return (
          inv.invoiceNumber.toLowerCase().includes(q) ||
          inv.purchase.poNumber.toLowerCase().includes(q) ||
          inv.purchase.supplier.name.toLowerCase().includes(q)
        );
      }),
    [operationalQuery.data, auditMode, q],
  );

  // Totals for formal footer rows
  const movementTotals = React.useMemo(
    () =>
      movementRows.reduce(
        (acc, r) => ({
          opening: acc.opening + r.openingQty,
          inQty: acc.inQty + r.inQty,
          outQty: acc.outQty + r.outQty,
          adjQty: acc.adjQty + r.adjQty,
          closing: acc.closing + r.closingQty,
        }),
        { opening: 0, inQty: 0, outQty: 0, adjQty: 0, closing: 0 },
      ),
    [movementRows],
  );

  const valuationTotals = React.useMemo(
    () =>
      valuationRows.reduce(
        (acc, r) => ({
          onHand: acc.onHand + r.qtyOnHand,
          reserved: acc.reserved + r.qtyReserved,
          available: acc.available + r.qtyAvailable,
          value: acc.value + r.totalValueIdr,
        }),
        { onHand: 0, reserved: 0, available: 0, value: 0 },
      ),
    [valuationRows],
  );

  const woTotals = React.useMemo(
    () =>
      woRows.reduce(
        (acc, r) => ({
          qty: acc.qty + r.totalQty,
          cost: acc.cost + r.totalCostIdr,
        }),
        { qty: 0, cost: 0 },
      ),
    [woRows],
  );

  const applyQuickRange = (preset: 'this_month' | 'last_month' | '30d' | '90d') => {
    const now = new Date();
    if (preset === 'this_month') {
      setStartDate(toIsoDate(new Date(now.getFullYear(), now.getMonth(), 1)));
      setEndDate(toIsoDate(now));
    } else if (preset === 'last_month') {
      setStartDate(toIsoDate(new Date(now.getFullYear(), now.getMonth() - 1, 1)));
      setEndDate(toIsoDate(new Date(now.getFullYear(), now.getMonth(), 0)));
    } else if (preset === '30d') {
      setStartDate(toIsoDate(new Date(now.getTime() - 29 * 86400000)));
      setEndDate(toIsoDate(now));
    } else {
      setStartDate(toIsoDate(new Date(now.getTime() - 89 * 86400000)));
      setEndDate(toIsoDate(now));
    }
  };

  const selectedWarehouseName =
    centerQuery.data?.filters.warehouses.find((w) => w.id === warehouseId)?.name ?? 'Semua Gudang';
  const selectedCustomerName =
    centerQuery.data?.filters.customers.find((c) => c.id === customerId)?.name ?? 'Semua Lokasi / Site';

  const activePeriodLabel =
    selectedReport === 'fsn'
      ? `${fsnDays} Hari Terakhir`
      : selectedReport === 'movement' || selectedReport === 'wo_location'
        ? `${formatDateID(startDate)} s/d ${formatDateID(endDate)}`
        : `Snapshot per ${formatDateID(toIsoDate(new Date()))}`;

  const activeFilterSummary =
    selectedReport === 'movement' || selectedReport === 'valuation'
      ? `Gudang: ${selectedWarehouseName}`
      : selectedReport === 'wo_location'
        ? `Lokasi: ${selectedCustomerName}`
        : selectedReport === 'fsn'
          ? `Klasifikasi: ${fsnFilter === 'ALL' ? 'Semua' : VELOCITY_LABEL[fsnFilter].label}`
          : `Status: ${auditMode === 'open' ? 'Belum Selesai (Open)' : 'Semua Riwayat'}`;

  const handleExportCsv = () => {
    const stamp = toIsoDate(new Date());
    if (selectedReport === 'movement') {
      downloadCsv(
        `rekap-mutasi-stok-${startDate}-sd-${endDate}.csv`,
        ['No', 'SKU', 'Nama Item', 'Kategori', 'Satuan', 'Saldo Awal', 'Masuk (IN)', 'Keluar (OUT)', 'Penyesuaian', 'Saldo Akhir'],
        movementRows.map((r, i) => [
          i + 1,
          r.sku,
          r.name,
          r.categoryName,
          r.uomCode,
          r.openingQty,
          r.inQty,
          r.outQty,
          r.adjQty,
          r.closingQty,
        ]),
      );
      return;
    }
    if (selectedReport === 'valuation') {
      downloadCsv(
        `valuasi-stok-${stamp}.csv`,
        ['No', 'SKU', 'Nama Item', 'Kategori', 'Lokasi Bin', 'Satuan', 'On Hand', 'Reserved', 'Tersedia', 'Harga Satuan (IDR)', 'Total Nilai (IDR)'],
        valuationRows.map((r, i) => [
          i + 1,
          r.sku,
          r.name,
          r.categoryName,
          r.binsSummary,
          r.uomCode,
          r.qtyOnHand,
          r.qtyReserved,
          r.qtyAvailable,
          r.unitPriceIdr,
          r.totalValueIdr,
        ]),
      );
      return;
    }
    if (selectedReport === 'wo_location') {
      downloadCsv(
        `pemakaian-wo-lokasi-${startDate}-sd-${endDate}.csv`,
        ['No', 'No. WO', 'Tanggal', 'Status', 'Lokasi / Site', 'Nomor Plat', 'VIN', 'Mekanik', 'Rincian Part', 'Total Qty', 'Total Biaya (IDR)'],
        woRows.map((r, i) => [
          i + 1,
          r.woNumber,
          formatDateID(r.createdAt),
          WO_STATUS_LABEL[r.status]?.label ?? r.status,
          r.customerName,
          r.plateNumber || '-',
          r.vinNo || '-',
          r.mechanicName,
          r.partsSummary,
          r.totalQty,
          r.totalCostIdr,
        ]),
      );
      return;
    }
    if (selectedReport === 'low_stock') {
      downloadCsv(
        `stok-kritis-${stamp}.csv`,
        ['No', 'SKU', 'Nama Item', 'Satuan', 'Min. Stok', 'On Hand', 'Tersedia', 'Defisit'],
        lowStockRows.map((r, i) => [i + 1, r.sku, r.name, r.uomCode, r.minStock, r.totalOnHand, r.available, r.deficit]),
      );
      return;
    }
    if (selectedReport === 'fsn') {
      downloadCsv(
        `analitik-fsn-${fsnDays}hr-${stamp}.csv`,
        ['No', 'SKU', 'Nama Item', 'Kategori', 'Klasifikasi', 'On Hand', `Keluar (${fsnDays} Hr)`, 'Frekuensi', 'Rekomendasi'],
        fsnRows.map((r, i) => [
          i + 1,
          r.sku,
          r.name,
          r.categoryName,
          VELOCITY_LABEL[r.classification].label,
          r.totalOnHand,
          r.totalOutQty,
          r.outTxCount,
          r.recommendation,
        ]),
      );
      return;
    }
    if (selectedReport === 'grn_reject') {
      downloadCsv(
        `discrepancy-grn-${stamp}.csv`,
        ['No', 'No. GRN', 'No. PO', 'Supplier', 'Status', 'Item Ditolak', 'Catatan'],
        grnRows.map((g, i) => [
          i + 1,
          g.grnNumber,
          g.purchase.poNumber,
          g.purchase.supplier.name,
          g.inspectionStatus,
          g.items.map((it) => `${it.item.sku} (${it.qtyRejected}/${it.qtyTally})`).join('; '),
          g.notes || '-',
        ]),
      );
      return;
    }
    if (selectedReport === 'stocktake') {
      downloadCsv(
        `selisih-stocktake-${stamp}.csv`,
        ['No', 'No. Stocktake', 'Status', 'SKU', 'Nama Item', 'Bin', 'Sistem', 'Fisik', 'Selisih'],
        stocktakeRows.map((v, i) => [
          i + 1,
          v.stocktake.stNumber,
          v.stocktake.status,
          v.item.sku,
          v.item.name,
          v.bin.code,
          Number(v.systemQty),
          Number(v.physicalQty ?? 0),
          Number(v.varianceQty ?? 0),
        ]),
      );
      return;
    }
    downloadCsv(
      `selisih-invoice-${stamp}.csv`,
      ['No', 'No. Invoice', 'No. PO', 'No. GRN', 'Supplier', 'Nominal (IDR)', 'Match Status', 'Payment Status'],
      invoiceRows.map((inv, i) => [
        i + 1,
        inv.invoiceNumber,
        inv.purchase.poNumber,
        inv.goodsReceipt.grnNumber,
        inv.purchase.supplier.name,
        Number(inv.invoiceAmount),
        inv.matchStatus,
        inv.paymentStatus,
      ]),
    );
  };

  const handlePrintPdf = () => {
    const base = {
      title: activeMeta.title,
      reportCode: activeMeta.code,
      periodLabel: activePeriodLabel,
      filterSummary: activeFilterSummary,
      preparedBy: user?.fullName,
    };

    if (selectedReport === 'movement') {
      printFormalTableReport({
        ...base,
        columns: [
          { label: 'No', align: 'center' },
          { label: 'SKU' },
          { label: 'Nama Item' },
          { label: 'Satuan', align: 'center' },
          { label: 'Saldo Awal', align: 'right' },
          { label: 'Masuk', align: 'right' },
          { label: 'Keluar', align: 'right' },
          { label: 'Penyesuaian', align: 'right' },
          { label: 'Saldo Akhir', align: 'right' },
        ],
        rows: movementRows.map((r, i) => [
          String(i + 1),
          r.sku,
          r.name,
          r.uomCode,
          formatNumberID(r.openingQty),
          formatNumberID(r.inQty),
          formatNumberID(r.outQty),
          formatNumberID(r.adjQty),
          formatNumberID(r.closingQty),
        ]),
        footerRow: [
          '',
          '',
          'GRAND TOTAL',
          '',
          formatNumberID(movementTotals.opening),
          formatNumberID(movementTotals.inQty),
          formatNumberID(movementTotals.outQty),
          formatNumberID(movementTotals.adjQty),
          formatNumberID(movementTotals.closing),
        ],
      });
      return;
    }

    if (selectedReport === 'valuation') {
      printFormalTableReport({
        ...base,
        columns: [
          { label: 'No', align: 'center' },
          { label: 'SKU' },
          { label: 'Nama Item' },
          { label: 'Gudang / Bin' },
          { label: 'On Hand', align: 'right' },
          { label: 'Harga Satuan', align: 'right' },
          { label: 'Total Nilai (IDR)', align: 'right' },
        ],
        rows: valuationRows.map((r, i) => [
          String(i + 1),
          r.sku,
          r.name,
          r.binsSummary,
          `${formatNumberID(r.qtyOnHand)} ${r.uomCode}`,
          formatCurrencyIDR(r.unitPriceIdr),
          formatCurrencyIDR(r.totalValueIdr),
        ]),
        footerRow: [
          '',
          '',
          'GRAND TOTAL VALUASI STOK',
          '',
          formatNumberID(valuationTotals.onHand),
          '',
          formatCurrencyIDR(valuationTotals.value),
        ],
      });
      return;
    }

    if (selectedReport === 'wo_location') {
      printFormalTableReport({
        ...base,
        columns: [
          { label: 'No', align: 'center' },
          { label: 'No. WO' },
          { label: 'Tanggal' },
          { label: 'Lokasi / Site' },
          { label: 'Plat / VIN' },
          { label: 'Sparepart Terpakai' },
          { label: 'Qty', align: 'right' },
          { label: 'Biaya (IDR)', align: 'right' },
        ],
        rows: woRows.map((r, i) => [
          String(i + 1),
          r.woNumber,
          formatDateID(r.createdAt),
          r.customerName,
          r.plateNumber || r.vinNo || '-',
          r.partsSummary,
          formatNumberID(r.totalQty),
          formatCurrencyIDR(r.totalCostIdr),
        ]),
        footerRow: [
          '',
          '',
          '',
          'GRAND TOTAL',
          '',
          `${woRows.length} Work Order`,
          formatNumberID(woTotals.qty),
          formatCurrencyIDR(woTotals.cost),
        ],
      });
      return;
    }

    if (selectedReport === 'low_stock') {
      printFormalTableReport({
        ...base,
        columns: [
          { label: 'No', align: 'center' },
          { label: 'SKU' },
          { label: 'Nama Item' },
          { label: 'Min. Stok', align: 'right' },
          { label: 'On Hand', align: 'right' },
          { label: 'Defisit', align: 'right' },
        ],
        rows: lowStockRows.map((r, i) => [
          String(i + 1),
          r.sku,
          r.name,
          `${formatNumberID(r.minStock)} ${r.uomCode}`,
          `${formatNumberID(r.totalOnHand)} ${r.uomCode}`,
          `-${formatNumberID(r.deficit)} ${r.uomCode}`,
        ]),
      });
      return;
    }

    if (selectedReport === 'fsn') {
      printFormalTableReport({
        ...base,
        columns: [
          { label: 'No', align: 'center' },
          { label: 'SKU' },
          { label: 'Nama Item' },
          { label: 'Klasifikasi' },
          { label: 'On Hand', align: 'right' },
          { label: `Keluar (${fsnDays} Hr)`, align: 'right' },
          { label: 'Rekomendasi' },
        ],
        rows: fsnRows.map((r, i) => [
          String(i + 1),
          r.sku,
          r.name,
          VELOCITY_LABEL[r.classification].label,
          `${formatNumberID(r.totalOnHand)} ${r.uomCode}`,
          `${formatNumberID(r.totalOutQty)} ${r.uomCode}`,
          r.recommendation,
        ]),
      });
      return;
    }

    if (selectedReport === 'grn_reject') {
      printFormalTableReport({
        ...base,
        columns: [
          { label: 'No', align: 'center' },
          { label: 'No. GRN' },
          { label: 'No. PO' },
          { label: 'Supplier' },
          { label: 'Item Ditolak' },
          { label: 'Catatan' },
        ],
        rows: grnRows.map((g, i) => [
          String(i + 1),
          g.grnNumber,
          g.purchase.poNumber,
          g.purchase.supplier.name,
          g.items.map((it) => `${it.item.sku} (${it.qtyRejected}/${it.qtyTally})`).join(', '),
          g.notes || '-',
        ]),
      });
      return;
    }

    if (selectedReport === 'stocktake') {
      printFormalTableReport({
        ...base,
        columns: [
          { label: 'No', align: 'center' },
          { label: 'No. Stocktake' },
          { label: 'SKU & Nama Item' },
          { label: 'Bin' },
          { label: 'Sistem', align: 'right' },
          { label: 'Fisik', align: 'right' },
          { label: 'Selisih', align: 'right' },
        ],
        rows: stocktakeRows.map((v, i) => [
          String(i + 1),
          v.stocktake.stNumber,
          `${v.item.sku} — ${v.item.name}`,
          v.bin.code,
          formatNumberID(v.systemQty),
          formatNumberID(v.physicalQty ?? 0),
          formatNumberID(v.varianceQty ?? 0),
        ]),
      });
      return;
    }

    printFormalTableReport({
      ...base,
      columns: [
        { label: 'No', align: 'center' },
        { label: 'No. Invoice' },
        { label: 'PO / GRN' },
        { label: 'Supplier' },
        { label: 'Nominal (IDR)', align: 'right' },
        { label: 'Status' },
      ],
      rows: invoiceRows.map((inv, i) => [
        String(i + 1),
        inv.invoiceNumber,
        `${inv.purchase.poNumber} / ${inv.goodsReceipt.grnNumber}`,
        inv.purchase.supplier.name,
        formatCurrencyIDR(inv.invoiceAmount),
        `${inv.matchStatus} · ${inv.paymentStatus}`,
      ]),
    });
  };

  const isLoadingActive = ['movement', 'valuation', 'wo_location'].includes(selectedReport)
    ? centerQuery.isLoading
    : operationalQuery.isLoading;

  const activeRowCount =
    selectedReport === 'movement'
      ? movementRows.length
      : selectedReport === 'valuation'
        ? valuationRows.length
        : selectedReport === 'wo_location'
          ? woRows.length
          : selectedReport === 'low_stock'
            ? lowStockRows.length
            : selectedReport === 'fsn'
              ? fsnRows.length
              : selectedReport === 'grn_reject'
                ? grnRows.length
                : selectedReport === 'stocktake'
                  ? stocktakeRows.length
                  : invoiceRows.length;

  return (
    <div className="space-y-4 pb-6">
      <PageHeader
        title="Laporan"
        actions={
          <>
            <Button variant="outline" size="sm" onClick={handleExportCsv} disabled={isLoadingActive}>
              <FileSpreadsheet className="h-3.5 w-3.5" />
              Export CSV
            </Button>
            <Button size="sm" onClick={handlePrintPdf} disabled={isLoadingActive}>
              <Printer className="h-3.5 w-3.5" />
              Cetak PDF
            </Button>
          </>
        }
      />

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <aside className="lg:col-span-3">
          <div className="rounded-lg border border-slate-200 bg-white p-3 lg:sticky lg:top-20">
            <div className="space-y-4">
              {REPORT_CATALOG.map((group) => (
                <div key={group.group}>
                  <p className="px-2.5 text-xs font-medium text-slate-500">
                    {group.group}
                  </p>
                  <div className="mt-1 space-y-0.5">
                    {group.items.map((item) => {
                      const Icon = item.icon;
                      const active = selectedReport === item.key;
                      return (
                        <button
                          key={item.key}
                          type="button"
                          onClick={() => {
                            setSelectedReport(item.key);
                            setSearchText('');
                          }}
                          className={cn(
                            'flex w-full items-center gap-2.5 rounded-md px-2.5 py-2 text-left text-xs transition-colors cursor-pointer',
                            active
                              ? 'bg-slate-100 font-semibold text-slate-900'
                              : 'font-medium text-slate-600 hover:bg-slate-50 hover:text-slate-900',
                          )}
                        >
                          <Icon
                            className={cn(
                              'h-4 w-4 shrink-0',
                              active ? 'text-slate-700' : 'text-slate-400',
                            )}
                          />
                          <span className="truncate">{item.title}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </aside>

        <section className="space-y-4 lg:col-span-9">
          <div className="rounded-lg border border-slate-200 bg-white p-4">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-3">
              <div className="flex items-center gap-2">
                <span className="rounded-md border border-slate-200 bg-slate-50 px-1.5 py-0.5 font-mono text-xs text-slate-600">
                  {activeMeta.code}
                </span>
                <h2 className="text-sm font-semibold text-slate-900">{activeMeta.title}</h2>
              </div>

              {(selectedReport === 'movement' || selectedReport === 'wo_location') ? (
                <div className="flex flex-wrap items-center gap-1">
                  {[
                    { id: 'this_month' as const, label: 'Bulan Ini' },
                    { id: 'last_month' as const, label: 'Bulan Lalu' },
                    { id: '30d' as const, label: '30 Hr' },
                    { id: '90d' as const, label: '90 Hr' },
                  ].map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => applyQuickRange(p.id)}
                      className="rounded-md border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
                    >
                      {p.label}
                    </button>
                  ))}
                </div>
              ) : null}
            </div>

            <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
              {(selectedReport === 'movement' || selectedReport === 'wo_location') ? (
                <>
                  <div>
                    <Label className="text-xs text-slate-600">Dari Tanggal</Label>
                    <Input
                      type="date"
                      value={startDate}
                      onChange={(e) => setStartDate(e.target.value)}
                      className="h-8 text-xs"
                    />
                  </div>
                  <div>
                    <Label className="text-xs text-slate-600">Sampai Tanggal</Label>
                    <Input
                      type="date"
                      value={endDate}
                      onChange={(e) => setEndDate(e.target.value)}
                      className="h-8 text-xs"
                    />
                  </div>
                </>
              ) : null}

              {(selectedReport === 'movement' || selectedReport === 'valuation') ? (
                <div>
                  <Label className="text-xs text-slate-600">Gudang</Label>
                  <Select
                    value={warehouseId}
                    onChange={(e) => setWarehouseId(e.target.value)}
                    className="h-8 text-xs"
                  >
                    <option value="">Semua Gudang</option>
                    {(centerQuery.data?.filters.warehouses ?? []).map((w) => (
                      <option key={w.id} value={w.id}>
                        {w.code} — {w.name}
                      </option>
                    ))}
                  </Select>
                </div>
              ) : null}

              {selectedReport === 'wo_location' ? (
                <div>
                  <Label className="text-xs text-slate-600">Lokasi / Site</Label>
                  <Select
                    value={customerId}
                    onChange={(e) => setCustomerId(e.target.value)}
                    className="h-8 text-xs"
                  >
                    <option value="">Semua Lokasi / Site</option>
                    {(centerQuery.data?.filters.customers ?? []).map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.code} — {c.name}
                      </option>
                    ))}
                  </Select>
                </div>
              ) : null}

              {selectedReport === 'fsn' ? (
                <>
                  <div>
                    <Label className="text-xs text-slate-600">Periode</Label>
                    <Select
                      value={String(fsnDays)}
                      onChange={(e) => setFsnDays(Number(e.target.value) as 30 | 60 | 90 | 180)}
                      className="h-8 text-xs"
                    >
                      <option value="30">30 Hari Terakhir</option>
                      <option value="60">60 Hari Terakhir</option>
                      <option value="90">90 Hari Terakhir</option>
                      <option value="180">180 Hari Terakhir</option>
                    </Select>
                  </div>
                  <div>
                    <Label className="text-xs text-slate-600">Klasifikasi</Label>
                    <Select
                      value={fsnFilter}
                      onChange={(e) => setFsnFilter(e.target.value as 'ALL' | VelocityClass)}
                      className="h-8 text-xs"
                    >
                      <option value="ALL">Semua</option>
                      <option value="FAST_MOVING">Fast Moving</option>
                      <option value="SLOW_MOVING">Slow Moving</option>
                      <option value="NON_MOVING">Non-Moving</option>
                      <option value="NO_STOCK">Belum Ada Stok</option>
                    </Select>
                  </div>
                </>
              ) : null}

              {['grn_reject', 'stocktake', 'invoice'].includes(selectedReport) ? (
                <div>
                  <Label className="text-xs text-slate-600">Status</Label>
                  <Select
                    value={auditMode}
                    onChange={(e) => setAuditMode(e.target.value as 'open' | 'all')}
                    className="h-8 text-xs"
                  >
                    <option value="open">Belum Selesai</option>
                    <option value="all">Semua Riwayat</option>
                  </Select>
                </div>
              ) : null}

              <div className={selectedReport === 'low_stock' ? 'sm:col-span-2 lg:col-span-4' : ''}>
                <Label className="text-xs text-slate-600">Cari</Label>
                <div className="relative">
                  <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                  <Input
                    value={searchText}
                    onChange={(e) => setSearchText(e.target.value)}
                    placeholder="SKU, item, lokasi, nomor…"
                    className="h-8 pl-8 pr-7 text-xs"
                  />
                  {searchText ? (
                    <button
                      type="button"
                      onClick={() => setSearchText('')}
                      className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  ) : null}
                </div>
              </div>
            </div>
          </div>

          <div className="overflow-hidden rounded-lg border border-slate-200 bg-white">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 px-4 py-2.5 text-xs">
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                <span className="font-medium text-slate-900">{activePeriodLabel}</span>
                <span className="text-slate-300">|</span>
                <span className="text-slate-500">{activeFilterSummary}</span>
              </div>
              <span className="font-mono text-xs tabular-nums text-slate-500">
                {isLoadingActive ? 'Memuat…' : `${formatNumberID(activeRowCount)} baris`}
              </span>
            </div>

            <div className="overflow-x-auto">
              {selectedReport === 'movement' ? (
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-slate-200 bg-slate-50 font-medium text-slate-500">
                    <tr>
                      <th className="w-10 px-3 py-2.5 text-center">No</th>
                      <th className="px-3 py-2.5">SKU / Item</th>
                      <th className="px-3 py-2.5 text-center">Satuan</th>
                      <th className="px-3 py-2.5 text-right">Saldo Awal</th>
                      <th className="px-3 py-2.5 text-right text-emerald-700">Masuk</th>
                      <th className="px-3 py-2.5 text-right text-rose-700">Keluar</th>
                      <th className="px-3 py-2.5 text-right">Penyesuaian</th>
                      <th className="px-3 py-2.5 text-right">Saldo Akhir</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {movementRows.length === 0 ? (
                      <tr>
                        <td colSpan={8} className="px-4 py-10 text-center text-slate-400">
                          Tidak ada data mutasi.
                        </td>
                      </tr>
                    ) : (
                      movementRows.map((r, idx) => (
                        <tr key={r.itemId} className="hover:bg-slate-50">
                          <td className="px-3 py-2.5 text-center font-mono tabular-nums text-slate-400">{idx + 1}</td>
                          <td className="px-3 py-2.5">
                            <Link
                              href={`/master/items/detail?id=${r.itemId}`}
                              className="font-mono font-semibold text-blue-600 hover:underline"
                            >
                              {r.sku}
                            </Link>
                            <p className="text-[11px] text-slate-700">{r.name}</p>
                          </td>
                          <td className="px-3 py-2.5 text-center font-mono text-slate-500">{r.uomCode}</td>
                          <td className="px-3 py-2.5 text-right font-mono tabular-nums text-slate-700">
                            {formatNumberID(r.openingQty)}
                          </td>
                          <td className="px-3 py-2.5 text-right font-mono font-semibold tabular-nums text-emerald-700">
                            {r.inQty > 0 ? `+${formatNumberID(r.inQty)}` : '0'}
                          </td>
                          <td className="px-3 py-2.5 text-right font-mono font-semibold tabular-nums text-rose-600">
                            {r.outQty > 0 ? `-${formatNumberID(r.outQty)}` : '0'}
                          </td>
                          <td className="px-3 py-2.5 text-right font-mono tabular-nums text-slate-600">
                            {r.adjQty > 0 ? `+${formatNumberID(r.adjQty)}` : formatNumberID(r.adjQty)}
                          </td>
                          <td className="px-3 py-2.5 text-right font-mono font-semibold tabular-nums text-slate-900">
                            {formatNumberID(r.closingQty)}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                  {movementRows.length > 0 ? (
                    <tfoot className="border-t-2 border-slate-200 bg-slate-50 font-semibold text-slate-900">
                      <tr>
                        <td colSpan={3} className="px-3 py-2.5 text-right text-xs">
                          Total ({movementRows.length} SKU)
                        </td>
                        <td className="px-3 py-2.5 text-right font-mono tabular-nums">{formatNumberID(movementTotals.opening)}</td>
                        <td className="px-3 py-2.5 text-right font-mono tabular-nums text-emerald-700">
                          +{formatNumberID(movementTotals.inQty)}
                        </td>
                        <td className="px-3 py-2.5 text-right font-mono tabular-nums text-rose-600">
                          -{formatNumberID(movementTotals.outQty)}
                        </td>
                        <td className="px-3 py-2.5 text-right font-mono tabular-nums">{formatNumberID(movementTotals.adjQty)}</td>
                        <td className="px-3 py-2.5 text-right font-mono tabular-nums text-slate-900">
                          {formatNumberID(movementTotals.closing)}
                        </td>
                      </tr>
                    </tfoot>
                  ) : null}
                </table>
              ) : selectedReport === 'valuation' ? (
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-slate-200 bg-slate-50 font-medium text-slate-500">
                    <tr>
                      <th className="w-10 px-3 py-2.5 text-center">No</th>
                      <th className="px-3 py-2.5">SKU / Item</th>
                      <th className="px-3 py-2.5">Gudang / Bin</th>
                      <th className="px-3 py-2.5 text-right">On Hand</th>
                      <th className="px-3 py-2.5 text-right">Reserved</th>
                      <th className="px-3 py-2.5 text-right">Harga Satuan</th>
                      <th className="px-3 py-2.5 text-right">Total Nilai</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {valuationRows.length === 0 ? (
                      <tr>
                        <td colSpan={7} className="px-4 py-10 text-center text-slate-400">
                          Tidak ada stok.
                        </td>
                      </tr>
                    ) : (
                      valuationRows.map((r, idx) => (
                        <tr key={r.itemId} className="hover:bg-slate-50">
                          <td className="px-3 py-2.5 text-center font-mono tabular-nums text-slate-400">{idx + 1}</td>
                          <td className="px-3 py-2.5">
                            <Link
                              href={`/master/items/detail?id=${r.itemId}`}
                              className="font-mono font-semibold text-blue-600 hover:underline"
                            >
                              {r.sku}
                            </Link>
                            <p className="text-[11px] text-slate-700">{r.name}</p>
                            <p className="text-[11px] text-slate-400">{r.categoryName}</p>
                          </td>
                          <td className="max-w-[210px] px-3 py-2.5 font-mono text-[11px] text-slate-600">
                            {r.binsSummary}
                          </td>
                          <td className="whitespace-nowrap px-3 py-2.5 text-right font-mono font-semibold tabular-nums text-slate-900">
                            {formatNumberID(r.qtyOnHand)} {r.uomCode}
                          </td>
                          <td className="px-3 py-2.5 text-right font-mono tabular-nums text-slate-500">
                            {formatNumberID(r.qtyReserved)}
                          </td>
                          <td className="whitespace-nowrap px-3 py-2.5 text-right font-mono tabular-nums text-slate-700">
                            {formatCurrencyIDR(r.unitPriceIdr)}
                          </td>
                          <td className="whitespace-nowrap px-3 py-2.5 text-right font-mono font-semibold tabular-nums text-slate-900">
                            {formatCurrencyIDR(r.totalValueIdr)}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                  {valuationRows.length > 0 ? (
                    <tfoot className="border-t-2 border-slate-200 bg-slate-50 font-semibold text-slate-900">
                      <tr>
                        <td colSpan={3} className="px-3 py-2.5 text-right text-xs">
                          Total Valuasi ({valuationRows.length} SKU)
                        </td>
                        <td className="px-3 py-2.5 text-right font-mono tabular-nums">{formatNumberID(valuationTotals.onHand)}</td>
                        <td className="px-3 py-2.5 text-right font-mono tabular-nums">{formatNumberID(valuationTotals.reserved)}</td>
                        <td className="px-3 py-2.5" />
                        <td className="whitespace-nowrap px-3 py-2.5 text-right font-mono tabular-nums text-slate-900">
                          {formatCurrencyIDR(valuationTotals.value)}
                        </td>
                      </tr>
                    </tfoot>
                  ) : null}
                </table>
              ) : selectedReport === 'wo_location' ? (
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-slate-200 bg-slate-50 font-medium text-slate-500">
                    <tr>
                      <th className="w-10 px-3 py-2.5 text-center">No</th>
                      <th className="px-3 py-2.5">No. WO</th>
                      <th className="px-3 py-2.5">Lokasi / Unit</th>
                      <th className="px-3 py-2.5">Sparepart</th>
                      <th className="px-3 py-2.5 text-center">Status</th>
                      <th className="px-3 py-2.5 text-right">Qty</th>
                      <th className="px-3 py-2.5 text-right">Biaya</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {woRows.length === 0 ? (
                      <tr>
                        <td colSpan={7} className="px-4 py-10 text-center text-slate-400">
                          Tidak ada work order.
                        </td>
                      </tr>
                    ) : (
                      woRows.map((r, idx) => {
                        const st = WO_STATUS_LABEL[r.status] ?? { label: r.status, variant: 'secondary' as const };
                        return (
                          <tr key={r.woId} className="hover:bg-slate-50">
                            <td className="px-3 py-2.5 text-center font-mono tabular-nums text-slate-400">{idx + 1}</td>
                            <td className="whitespace-nowrap px-3 py-2.5">
                              <ReferenceLink
                                referenceId={r.woNumber}
                                referenceType="WORK_ORDER"
                                targetId={r.woId}
                                className="text-xs font-semibold"
                              />
                              <p className="text-[11px] text-slate-500">{formatDateID(r.createdAt)}</p>
                            </td>
                            <td className="px-3 py-2.5">
                              <p className="font-medium text-slate-900">{r.customerName}</p>
                              <p className="font-mono text-[11px] text-slate-500">
                                {r.plateNumber ? `${r.plateNumber} · ` : ''}
                                {r.vinNo || 'Servis Umum'}
                              </p>
                            </td>
                            <td className="max-w-[220px] px-3 py-2.5 text-[11px] text-slate-700">
                              {r.partsSummary}
                            </td>
                            <td className="px-3 py-2.5 text-center">
                              <Badge variant={st.variant}>{st.label}</Badge>
                            </td>
                            <td className="px-3 py-2.5 text-right font-mono font-semibold tabular-nums text-slate-900">
                              {formatNumberID(r.totalQty)}
                            </td>
                            <td className="whitespace-nowrap px-3 py-2.5 text-right font-mono font-semibold tabular-nums text-slate-900">
                              {formatCurrencyIDR(r.totalCostIdr)}
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                  {woRows.length > 0 ? (
                    <tfoot className="border-t-2 border-slate-200 bg-slate-50 font-semibold text-slate-900">
                      <tr>
                        <td colSpan={5} className="px-3 py-2.5 text-right text-xs">
                          Total ({woRows.length} WO)
                        </td>
                        <td className="px-3 py-2.5 text-right font-mono tabular-nums">{formatNumberID(woTotals.qty)}</td>
                        <td className="whitespace-nowrap px-3 py-2.5 text-right font-mono tabular-nums text-slate-900">
                          {formatCurrencyIDR(woTotals.cost)}
                        </td>
                      </tr>
                    </tfoot>
                  ) : null}
                </table>
              ) : selectedReport === 'low_stock' ? (
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-slate-200 bg-slate-50 font-medium text-slate-500">
                    <tr>
                      <th className="w-10 px-3 py-2.5 text-center">No</th>
                      <th className="px-3 py-2.5">SKU / Item</th>
                      <th className="px-3 py-2.5 text-right">Min. Stok</th>
                      <th className="px-3 py-2.5 text-right">On Hand</th>
                      <th className="px-3 py-2.5 text-right">Tersedia</th>
                      <th className="px-3 py-2.5 text-right">Defisit</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {lowStockRows.length === 0 ? (
                      <tr>
                        <td colSpan={6} className="px-4 py-10 text-center text-slate-400">
                          Semua stok di atas batas minimum.
                        </td>
                      </tr>
                    ) : (
                      lowStockRows.map((r, idx) => (
                        <tr key={r.id} className="hover:bg-slate-50">
                          <td className="px-3 py-2.5 text-center font-mono tabular-nums text-slate-400">{idx + 1}</td>
                          <td className="px-3 py-2.5">
                            <Link
                              href={`/master/items/detail?id=${r.id}`}
                              className="font-mono font-semibold text-blue-600 hover:underline"
                            >
                              {r.sku}
                            </Link>
                            <p className="text-[11px] text-slate-700">{r.name}</p>
                          </td>
                          <td className="px-3 py-2.5 text-right font-mono tabular-nums">
                            {formatNumberID(r.minStock)} {r.uomCode}
                          </td>
                          <td className="px-3 py-2.5 text-right font-mono font-semibold tabular-nums text-amber-700">
                            {formatNumberID(r.totalOnHand)}
                          </td>
                          <td className="px-3 py-2.5 text-right font-mono tabular-nums">{formatNumberID(r.available)}</td>
                          <td className="px-3 py-2.5 text-right">
                            <Badge variant="destructive" className="tabular-nums">
                              -{formatNumberID(r.deficit)} {r.uomCode}
                            </Badge>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              ) : selectedReport === 'fsn' ? (
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-slate-200 bg-slate-50 font-medium text-slate-500">
                    <tr>
                      <th className="w-10 px-3 py-2.5 text-center">No</th>
                      <th className="px-3 py-2.5">SKU / Item</th>
                      <th className="px-3 py-2.5">Klasifikasi</th>
                      <th className="px-3 py-2.5 text-right">On Hand</th>
                      <th className="px-3 py-2.5 text-right">Keluar ({fsnDays} Hr)</th>
                      <th className="px-3 py-2.5 text-right">Frekuensi</th>
                      <th className="px-3 py-2.5">Rekomendasi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {fsnRows.length === 0 ? (
                      <tr>
                        <td colSpan={7} className="px-4 py-10 text-center text-slate-400">
                          Tidak ada data.
                        </td>
                      </tr>
                    ) : (
                      fsnRows.map((r, idx) => {
                        const meta = VELOCITY_LABEL[r.classification];
                        return (
                          <tr key={r.id} className="hover:bg-slate-50">
                            <td className="px-3 py-2.5 text-center font-mono tabular-nums text-slate-400">{idx + 1}</td>
                            <td className="px-3 py-2.5">
                              <Link
                                href={`/master/items/detail?id=${r.id}`}
                                className="font-mono font-semibold text-blue-600 hover:underline"
                              >
                                {r.sku}
                              </Link>
                              <p className="text-[11px] text-slate-700">{r.name}</p>
                            </td>
                            <td className="px-3 py-2.5">
                              <Badge variant={meta.variant}>{meta.label}</Badge>
                            </td>
                            <td className="whitespace-nowrap px-3 py-2.5 text-right font-mono tabular-nums">
                              {formatNumberID(r.totalOnHand)} {r.uomCode}
                            </td>
                            <td className="whitespace-nowrap px-3 py-2.5 text-right font-mono font-semibold tabular-nums">
                              {formatNumberID(r.totalOutQty)} {r.uomCode}
                            </td>
                            <td className="px-3 py-2.5 text-right font-mono tabular-nums">{r.outTxCount}x</td>
                            <td className="px-3 py-2.5 text-[11px] text-slate-600">{r.recommendation}</td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              ) : selectedReport === 'grn_reject' ? (
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-slate-200 bg-slate-50 font-medium text-slate-500">
                    <tr>
                      <th className="w-10 px-3 py-2.5 text-center">No</th>
                      <th className="px-3 py-2.5">GRN / PO</th>
                      <th className="px-3 py-2.5">Supplier</th>
                      <th className="px-3 py-2.5">Item Ditolak</th>
                      <th className="px-3 py-2.5">Catatan</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {grnRows.length === 0 ? (
                      <tr>
                        <td colSpan={5} className="px-4 py-10 text-center text-slate-400">
                          Tidak ada GRN ditolak.
                        </td>
                      </tr>
                    ) : (
                      grnRows.map((g, idx) => (
                        <tr key={g.id} className="hover:bg-slate-50">
                          <td className="px-3 py-2.5 text-center font-mono tabular-nums text-slate-400">{idx + 1}</td>
                          <td className="px-3 py-2.5">
                            <ReferenceLink referenceId={g.grnNumber} referenceType="GOODS_RECEIPT" targetId={g.id} className="text-xs font-semibold" />
                            <div className="mt-0.5 text-[11px] text-slate-500">
                              <ReferenceLink referenceId={g.purchase.poNumber} referenceType="PURCHASE" className="text-[11px]" /> · {formatDateTimeID(g.createdAt)}
                            </div>
                          </td>
                          <td className="px-3 py-2.5 font-medium text-slate-800">{g.purchase.supplier.name}</td>
                          <td className="px-3 py-2.5 font-mono font-semibold text-rose-600">
                            {g.items.map((it) => `${it.item.sku} (${formatNumberID(it.qtyRejected)}/${formatNumberID(it.qtyTally)})`).join(', ')}
                          </td>
                          <td className="px-3 py-2.5 text-slate-600">{g.notes || '—'}</td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              ) : selectedReport === 'stocktake' ? (
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-slate-200 bg-slate-50 font-medium text-slate-500">
                    <tr>
                      <th className="w-10 px-3 py-2.5 text-center">No</th>
                      <th className="px-3 py-2.5">No. Stocktake</th>
                      <th className="px-3 py-2.5">SKU / Item</th>
                      <th className="px-3 py-2.5">Bin</th>
                      <th className="px-3 py-2.5 text-right">Sistem</th>
                      <th className="px-3 py-2.5 text-right">Fisik</th>
                      <th className="px-3 py-2.5 text-right">Selisih</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {stocktakeRows.length === 0 ? (
                      <tr>
                        <td colSpan={7} className="px-4 py-10 text-center text-slate-400">
                          Tidak ada selisih stocktake.
                        </td>
                      </tr>
                    ) : (
                      stocktakeRows.map((v, idx) => {
                        const variance = Number(v.varianceQty ?? 0);
                        return (
                          <tr key={v.id} className="hover:bg-slate-50">
                            <td className="px-3 py-2.5 text-center font-mono tabular-nums text-slate-400">{idx + 1}</td>
                            <td className="px-3 py-2.5">
                              <ReferenceLink referenceId={v.stocktake.stNumber} referenceType="STOCKTAKE" className="text-xs font-semibold" />
                              <p className="text-[11px] text-slate-500">{v.stocktake.status}</p>
                            </td>
                            <td className="px-3 py-2.5">
                              <p className="font-mono font-semibold text-slate-900">{v.item.sku}</p>
                              <p className="text-[11px] text-slate-500">{v.item.name}</p>
                            </td>
                            <td className="px-3 py-2.5 font-mono">{v.bin.code}</td>
                            <td className="px-3 py-2.5 text-right font-mono tabular-nums">{formatNumberID(v.systemQty)}</td>
                            <td className="px-3 py-2.5 text-right font-mono tabular-nums">{formatNumberID(v.physicalQty ?? 0)}</td>
                            <td className="px-3 py-2.5 text-right">
                              <Badge variant={variance < 0 ? 'destructive' : 'warning'} className="tabular-nums">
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
                  <thead className="border-b border-slate-200 bg-slate-50 font-medium text-slate-500">
                    <tr>
                      <th className="w-10 px-3 py-2.5 text-center">No</th>
                      <th className="px-3 py-2.5">Invoice / PO / GRN</th>
                      <th className="px-3 py-2.5">Supplier</th>
                      <th className="px-3 py-2.5 text-right">Nominal</th>
                      <th className="px-3 py-2.5">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {invoiceRows.length === 0 ? (
                      <tr>
                        <td colSpan={5} className="px-4 py-10 text-center text-slate-400">
                          Tidak ada selisih invoice.
                        </td>
                      </tr>
                    ) : (
                      invoiceRows.map((inv, idx) => (
                        <tr key={inv.id} className="hover:bg-slate-50">
                          <td className="px-3 py-2.5 text-center font-mono tabular-nums text-slate-400">{idx + 1}</td>
                          <td className="px-3 py-2.5">
                            <ReferenceLink referenceId={inv.invoiceNumber} referenceType="INVOICE" className="text-xs font-semibold" />
                            <div className="mt-0.5 flex items-center gap-1 text-[11px] text-slate-500">
                              <ReferenceLink referenceId={inv.purchase.poNumber} referenceType="PURCHASE" className="text-[11px]" />
                              <span>·</span>
                              <ReferenceLink referenceId={inv.goodsReceipt.grnNumber} referenceType="GOODS_RECEIPT" className="text-[11px]" />
                            </div>
                          </td>
                          <td className="px-3 py-2.5 font-medium text-slate-800">{inv.purchase.supplier.name}</td>
                          <td className="px-3 py-2.5 text-right font-mono font-semibold tabular-nums text-slate-900">
                            {formatCurrencyIDR(inv.invoiceAmount)}
                          </td>
                          <td className="px-3 py-2.5">
                            <div className="flex flex-wrap gap-1">
                              <Badge variant={inv.matchStatus === 'DISCREPANCY' ? 'destructive' : 'warning'}>
                                {inv.matchStatus}
                              </Badge>
                              <Badge variant={inv.paymentStatus === 'PAID' ? 'success' : 'secondary'}>
                                {inv.paymentStatus}
                              </Badge>
                            </div>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              )}
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}
