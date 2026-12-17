'use client';

import * as React from 'react';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { AlertTriangle, Download, Printer } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { ReferenceLink } from '@/components/shared/reference-link';
import { apiClient } from '@/lib/api-client';
import { printOperationalReportDocument } from '@/lib/print-document';
import { cn, formatCurrencyIDR, formatDateTimeID, formatNumberID } from '@/lib/utils';

type VelocityClass = 'FAST_MOVING' | 'SLOW_MOVING' | 'NON_MOVING' | 'NO_STOCK';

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
  slowMoving: number;
  nonMoving: number;
  noStock: number;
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
}

const VELOCITY_META: Record<
  VelocityClass,
  {
    label: string;
    shortLabel: string;
    badgeVariant: 'success' | 'warning' | 'destructive' | 'secondary';
    desc: string;
  }
> = {
  FAST_MOVING: {
    label: 'Fast Moving',
    shortLabel: 'Fast Moving',
    badgeVariant: 'success',
    desc: 'Sering keluar / perputaran cepat',
  },
  SLOW_MOVING: {
    label: 'Slow Moving',
    shortLabel: 'Slow Moving',
    badgeVariant: 'warning',
    desc: 'Pergerakan rendah pada periode ini',
  },
  NON_MOVING: {
    label: 'Non-Moving (Dead Stock)',
    shortLabel: 'Non-Moving',
    badgeVariant: 'destructive',
    desc: 'Ada stok, 0 keluar pada periode ini',
  },
  NO_STOCK: {
    label: 'Belum Ada Stok',
    shortLabel: 'No Stock',
    badgeVariant: 'secondary',
    desc: 'Stok 0 & tidak ada transaksi keluar',
  },
};

export default function ReportsPage() {
  const [tab, setTab] = React.useState<'low_stock' | 'velocity' | 'grn_reject' | 'stocktake' | 'invoice'>('low_stock');
  const [statusMode, setStatusMode] = React.useState<'open' | 'all'>('open');
  const [periodDays, setPeriodDays] = React.useState<30 | 60 | 90 | 180>(90);
  const [velocityFilter, setVelocityFilter] = React.useState<'ALL' | VelocityClass>('ALL');

  const reportQuery = useQuery({
    queryKey: ['operational-reports', periodDays],
    queryFn: () => apiClient.get<OperationalReportsData>('/reports/operational', { days: periodDays }),
  });

  const data = reportQuery.data;

  const isGrnSolved = (g: OperationalReportsData['rejectedGrns'][number]) =>
    g.purchase.status === 'COMPLETED';
  const isStocktakeSolved = (sv: OperationalReportsData['stocktakeVariances'][number]) =>
    sv.stocktake.status === 'APPROVED';
  const isInvoiceSolved = (inv: OperationalReportsData['discrepancyInvoices'][number]) =>
    inv.matchStatus === 'APPROVED_OVERRIDE' || inv.paymentStatus === 'PAID';

  const filteredLowStock = data?.lowStockItems ?? [];
  const allVelocity = data?.stockVelocity ?? [];
  const velocitySummary = data?.velocitySummary ?? {
    periodDays,
    fastMoving: 0,
    slowMoving: 0,
    nonMoving: 0,
    noStock: 0,
  };
  const filteredVelocity = React.useMemo(
    () => (velocityFilter === 'ALL' ? allVelocity : allVelocity.filter((v) => v.classification === velocityFilter)),
    [allVelocity, velocityFilter],
  );
  const filteredGrns = React.useMemo(
    () => (data?.rejectedGrns ?? []).filter((g) => (statusMode === 'open' ? !isGrnSolved(g) : true)),
    [data, statusMode],
  );
  const filteredStocktakes = React.useMemo(
    () =>
      (data?.stocktakeVariances ?? []).filter((sv) =>
        statusMode === 'open' ? !isStocktakeSolved(sv) : true,
      ),
    [data, statusMode],
  );
  const filteredInvoices = React.useMemo(
    () =>
      (data?.discrepancyInvoices ?? []).filter((inv) =>
        statusMode === 'open' ? !isInvoiceSolved(inv) : true,
      ),
    [data, statusMode],
  );

  const exportCsv = () => {
    if (tab === 'velocity') {
      const header = `SKU,Nama Item,Kategori,Klasifikasi,Stok On Hand,Keluar (${periodDays} Hari),Frekuensi,Turnover Ratio,Terakhir Keluar,UOM,Rekomendasi`;
      const lines = filteredVelocity.map((r) =>
        [
          r.sku,
          `"${r.name.replace(/"/g, '""')}"`,
          `"${r.categoryName.replace(/"/g, '""')}"`,
          VELOCITY_META[r.classification].label,
          r.totalOnHand,
          r.totalOutQty,
          r.outTxCount,
          r.turnoverRatio,
          r.lastOutDate ? `"${formatDateTimeID(r.lastOutDate)}"` : '"Belum pernah"',
          r.uomCode,
          `"${r.recommendation.replace(/"/g, '""')}"`,
        ].join(','),
      );
      const blob = new Blob([[header, ...lines].join('\n')], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `laporan-fsn-pergerakan-stok-${periodDays}hari-${new Date().toISOString().slice(0, 10)}.csv`;
      a.click();
      URL.revokeObjectURL(url);
      return;
    }

    const rows = data?.lowStockItems ?? [];
    const header = 'SKU,Nama Item,Tipe,MinStock,OnHand,Reserved,Tersedia,Defisit,UOM';
    const lines = rows.map((r) =>
      [r.sku, `"${r.name.replace(/"/g, '""')}"`, r.itemType, r.minStock, r.totalOnHand, r.totalReserved, r.available, r.deficit, r.uomCode].join(','),
    );
    const blob = new Blob([[header, ...lines].join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `laporan-stok-kritis-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl font-bold text-zinc-950">Laporan Operasional &amp; Analitik Stok</h1>
          <p className="text-xs text-zinc-600">
            Pantau stok kritis, klasifikasi pergerakan stok (Fast / Slow / Non-Moving), reject GRN, selisih stocktake, dan discrepancy invoice.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="outline" size="sm" onClick={exportCsv}>
            <Download className="h-3.5 w-3.5" />
            {tab === 'velocity' ? 'Export CSV FSN' : 'Export CSV'}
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
                  inspectionStatus: isGrnSolved(g) ? `${g.inspectionStatus} (SELESAI)` : `${g.inspectionStatus} (OPEN)`,
                  notes: g.notes,
                  poNumber: g.purchase.poNumber,
                  supplierName: g.purchase.supplier.name,
                  rejectedSummary: g.items
                    .filter((it) => Number(it.qtyRejected) > 0)
                    .map((it) => `${it.item.sku} (${formatNumberID(it.qtyRejected)}/${formatNumberID(it.qtyTally)})`)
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
            Cetak / Simpan PDF
          </Button>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white p-1.5">
        <div className="flex flex-wrap gap-1">
          {[
            { key: 'low_stock', label: `Stok Kritis (${filteredLowStock.length})` },
            { key: 'velocity', label: `Fast / Slow / Non-Moving (${allVelocity.length})` },
            { key: 'grn_reject', label: `Discrepancy GRN (${filteredGrns.length})` },
            { key: 'stocktake', label: `Selisih Stocktake (${filteredStocktakes.length})` },
            { key: 'invoice', label: `Selisih Invoice (${filteredInvoices.length})` },
          ].map((t) => (
            <button
              key={t.key}
              type="button"
              onClick={() => setTab(t.key as typeof tab)}
              className={cn(
                'rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer',
                tab === t.key ? 'bg-slate-900 text-white' : 'text-slate-600 hover:bg-slate-100',
              )}
            >
              {t.label}
            </button>
          ))}
        </div>

        {tab === 'velocity' ? (
          <div className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 p-0.5 text-xs">
            <span className="px-2 text-[11px] font-medium text-slate-500">Periode:</span>
            {([30, 60, 90, 180] as const).map((days) => (
              <button
                key={days}
                type="button"
                onClick={() => setPeriodDays(days)}
                className={cn(
                  'rounded-md px-2.5 py-1 font-semibold transition-colors cursor-pointer',
                  periodDays === days ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-500 hover:text-slate-800',
                )}
              >
                {days} Hr
              </button>
            ))}
          </div>
        ) : (
          <div className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-0.5 text-xs">
            <button
              type="button"
              onClick={() => setStatusMode('open')}
              className={cn(
                'rounded-md px-2.5 py-1 font-semibold transition-colors cursor-pointer',
                statusMode === 'open' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-500 hover:text-slate-800',
              )}
            >
              Belum Selesai (Open)
            </button>
            <button
              type="button"
              onClick={() => setStatusMode('all')}
              className={cn(
                'rounded-md px-2.5 py-1 font-semibold transition-colors cursor-pointer',
                statusMode === 'all' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-500 hover:text-slate-800',
              )}
            >
              Semua Riwayat
            </button>
          </div>
        )}
      </div>

      {tab === 'velocity' && (
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          {(
            [
              {
                key: 'FAST_MOVING' as const,
                count: velocitySummary.fastMoving,
                accent: 'text-emerald-700',
                activeBorder: 'border-emerald-600 ring-1 ring-emerald-600/20 bg-emerald-50/40',
              },
              {
                key: 'SLOW_MOVING' as const,
                count: velocitySummary.slowMoving,
                accent: 'text-amber-700',
                activeBorder: 'border-amber-600 ring-1 ring-amber-600/20 bg-amber-50/40',
              },
              {
                key: 'NON_MOVING' as const,
                count: velocitySummary.nonMoving,
                accent: 'text-red-700',
                activeBorder: 'border-red-600 ring-1 ring-red-600/20 bg-red-50/40',
              },
              {
                key: 'NO_STOCK' as const,
                count: velocitySummary.noStock,
                accent: 'text-zinc-700',
                activeBorder: 'border-zinc-700 ring-1 ring-zinc-700/20 bg-zinc-50',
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
                  'rounded-lg border border-zinc-200 bg-white p-3.5 text-left transition-all hover:border-zinc-400 cursor-pointer',
                  isSelected && card.activeBorder,
                )}
              >
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-bold uppercase tracking-wide text-zinc-500">
                    {meta.shortLabel}
                  </span>
                  {isSelected && (
                    <span className="text-[10px] font-semibold text-zinc-500">Aktif · Klik untuk semua</span>
                  )}
                </div>
                <p className={cn('mt-1 font-mono text-2xl font-bold', card.accent)}>
                  {formatNumberID(card.count)}
                  <span className="ml-1 text-xs font-sans font-normal text-zinc-500">SKU</span>
                </p>
                <p className="mt-1 text-[11px] text-zinc-500">{meta.desc}</p>
              </button>
            );
          })}
        </div>
      )}

      <div className="overflow-x-auto rounded-md border border-zinc-300 bg-white">
        {tab === 'low_stock' ? (
          <table className="w-full text-left text-xs">
            <thead className="border-b border-zinc-200 bg-zinc-50 text-[11px] font-bold uppercase text-zinc-700">
              <tr>
                <th className="px-3 py-2.5">SKU &amp; Nama Item</th>
                <th className="px-3 py-2.5 text-right">Min. Stok</th>
                <th className="px-3 py-2.5 text-right">On Hand</th>
                <th className="px-3 py-2.5 text-right">Defisit</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-200">
              {(data?.lowStockItems ?? []).length === 0 ? (
                <tr>
                  <td colSpan={4} className="px-3 py-8 text-center text-zinc-500">
                    Seluruh item berada di atas batas stok minimum.
                  </td>
                </tr>
              ) : (
                (data?.lowStockItems ?? []).map((r) => (
                  <tr key={r.id}>
                    <td className="px-3 py-2.5">
                      <Link
                        href={`/master/items/detail?id=${r.id}`}
                        className="font-mono font-bold text-zinc-950 hover:underline"
                      >
                        {r.sku}
                      </Link>
                      <p className="text-[11px] text-zinc-600">{r.name}</p>
                    </td>
                    <td className="px-3 py-2.5 text-right font-mono">
                      {formatNumberID(r.minStock)} {r.uomCode}
                    </td>
                    <td className="px-3 py-2.5 text-right font-mono font-semibold text-amber-800">
                      {formatNumberID(r.totalOnHand)}
                    </td>
                    <td className="px-3 py-2.5 text-right">
                      <Badge variant="destructive">
                        <AlertTriangle className="mr-1 h-3 w-3" />-{formatNumberID(r.deficit)} {r.uomCode}
                      </Badge>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        ) : tab === 'velocity' ? (
          <table className="w-full text-left text-xs">
            <thead className="border-b border-zinc-200 bg-zinc-50 text-[11px] font-bold uppercase text-zinc-700">
              <tr>
                <th className="px-3 py-2.5">SKU &amp; Nama Item</th>
                <th className="px-3 py-2.5">Klasifikasi</th>
                <th className="px-3 py-2.5 text-right">On Hand</th>
                <th className="px-3 py-2.5 text-right">Keluar ({periodDays} Hr)</th>
                <th className="px-3 py-2.5 text-right">Est. Habis</th>
                <th className="px-3 py-2.5 text-right">Frekuensi</th>
                <th className="px-3 py-2.5">Terakhir Keluar</th>
                <th className="px-3 py-2.5">Rekomendasi Operasional</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-200">
              {filteredVelocity.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-3 py-8 text-center text-zinc-500">
                    Tidak ada item pada kategori klasifikasi ini.
                  </td>
                </tr>
              ) : (
                filteredVelocity.map((row) => {
                  const meta = VELOCITY_META[row.classification];
                  return (
                    <tr key={row.id} className="hover:bg-zinc-50/70">
                      <td className="px-3 py-2.5">
                        <Link
                          href={`/master/items/detail?id=${row.id}`}
                          className="font-mono font-bold text-zinc-950 hover:underline"
                        >
                          {row.sku}
                        </Link>
                        <p className="text-[11px] text-zinc-600">{row.name}</p>
                        <p className="text-[10px] text-zinc-400">{row.categoryName}</p>
                      </td>
                      <td className="px-3 py-2.5 whitespace-nowrap">
                        <div className="flex flex-col items-start gap-1">
                          <Badge variant={meta.badgeVariant}>{meta.label}</Badge>
                          <span className="text-[10px] text-zinc-500">
                            {row.classificationSource === 'MANUAL' ? 'Manual (Master Item)' : 'Otomatis (Transaksi)'}
                          </span>
                          {row.isMismatch && row.actualClassification && (
                            <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-semibold text-amber-800">
                              Aktual: {VELOCITY_META[row.actualClassification].shortLabel}
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono font-semibold text-zinc-900 whitespace-nowrap">
                        {formatNumberID(row.totalOnHand)} {row.uomCode}
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono font-bold text-zinc-950 whitespace-nowrap">
                        {formatNumberID(row.totalOutQty)} {row.uomCode}
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono whitespace-nowrap">
                        {row.estimatedWeeksLeft !== null && row.estimatedWeeksLeft !== undefined ? (
                          <span
                            className={cn(
                              'font-semibold',
                              row.estimatedWeeksLeft <= 2
                                ? 'text-red-700'
                                : row.estimatedWeeksLeft <= 4
                                  ? 'text-amber-700'
                                  : 'text-zinc-700',
                            )}
                          >
                            {row.estimatedWeeksLeft < 1 ? '< 1 mgg' : `±${row.estimatedWeeksLeft} mgg`}
                          </span>
                        ) : (
                          <span className="text-zinc-400">-</span>
                        )}
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono text-zinc-700 whitespace-nowrap">
                        {formatNumberID(row.outTxCount)}x
                      </td>
                      <td className="px-3 py-2.5 font-mono text-[11px] text-zinc-600 whitespace-nowrap">
                        {row.lastOutDate ? formatDateTimeID(row.lastOutDate) : 'Belum pernah'}
                      </td>
                      <td className="px-3 py-2.5 text-[11px] text-zinc-700">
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
        ) : tab === 'grn_reject' ? (
          <table className="w-full text-left text-xs">
            <thead className="border-b border-zinc-200 bg-zinc-50 text-[11px] font-bold uppercase text-zinc-700">
              <tr>
                <th className="px-3 py-2.5">GRN &amp; PO</th>
                <th className="px-3 py-2.5">Item Ditolak</th>
                <th className="px-3 py-2.5">Status Tindak Lanjut</th>
                <th className="px-3 py-2.5">Alasan / Catatan</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-200">
              {filteredGrns.length === 0 ? (
                <tr>
                  <td colSpan={4} className="px-3 py-8 text-center text-zinc-500">
                    {statusMode === 'open'
                      ? 'Semua temuan reject GRN sudah terselesaikan.'
                      : 'Tidak ada catatan reject GRN.'}
                  </td>
                </tr>
              ) : (
                filteredGrns.map((g) => {
                  const solved = isGrnSolved(g);
                  return (
                    <tr key={g.id}>
                      <td className="px-3 py-2.5">
                        <ReferenceLink
                          referenceId={g.grnNumber}
                          referenceType="GOODS_RECEIPT"
                          targetId={g.id}
                          className="text-xs font-bold"
                        />
                        <div className="mt-0.5 flex flex-wrap items-center gap-1 text-[11px] text-zinc-600">
                          <ReferenceLink
                            referenceId={g.purchase.poNumber}
                            referenceType="PURCHASE"
                            className="text-[11px]"
                          />
                          <span>· {formatDateTimeID(g.createdAt)}</span>
                        </div>
                      </td>
                      <td className="px-3 py-2.5">
                        {g.items.map((it) => (
                          <p key={it.id} className="font-mono text-red-700 font-semibold">
                            {it.item.sku}: {formatNumberID(it.qtyRejected)} / {formatNumberID(it.qtyTally)} ditolak
                          </p>
                        ))}
                      </td>
                      <td className="px-3 py-2.5">
                        <Badge variant={solved ? 'success' : 'warning'}>
                          {solved ? 'SELESAI (PO Completed)' : 'OPEN'}
                        </Badge>
                      </td>
                      <td className="px-3 py-2.5 text-zinc-700">{g.notes || '-'}</td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        ) : tab === 'stocktake' ? (
          <table className="w-full text-left text-xs">
            <thead className="border-b border-zinc-200 bg-zinc-50 text-[11px] font-bold uppercase text-zinc-700">
              <tr>
                <th className="px-3 py-2.5">No. Stocktake</th>
                <th className="px-3 py-2.5">Bin &amp; Item</th>
                <th className="px-3 py-2.5 text-right">Sistem</th>
                <th className="px-3 py-2.5 text-right">Fisik</th>
                <th className="px-3 py-2.5 text-right">Variance</th>
                <th className="px-3 py-2.5">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-200">
              {filteredStocktakes.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-3 py-8 text-center text-zinc-500">
                    {statusMode === 'open'
                      ? 'Semua selisih stocktake sudah disetujui & dikoreksi.'
                      : 'Tidak ada selisih stocktake.'}
                  </td>
                </tr>
              ) : (
                filteredStocktakes.map((sv) => {
                  const solved = isStocktakeSolved(sv);
                  return (
                    <tr key={sv.id}>
                      <td className="px-3 py-2.5 font-mono font-bold">{sv.stocktake.stNumber}</td>
                      <td className="px-3 py-2.5">
                        <span className="font-mono font-semibold">{sv.bin.code}</span> · {sv.item.sku}
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono">{formatNumberID(sv.systemQty)}</td>
                      <td className="px-3 py-2.5 text-right font-mono">{formatNumberID(sv.physicalQty ?? 0)}</td>
                      <td className="px-3 py-2.5 text-right font-mono font-bold text-red-700">
                        {formatNumberID(sv.varianceQty ?? 0)}
                      </td>
                      <td className="px-3 py-2.5">
                        <Badge variant={solved ? 'success' : 'warning'}>
                          {solved ? 'SELESAI (Approved)' : `OPEN (${sv.stocktake.status})`}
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
            <thead className="border-b border-zinc-200 bg-zinc-50 text-[11px] font-bold uppercase text-zinc-700">
              <tr>
                <th className="px-3 py-2.5">No. Invoice</th>
                <th className="px-3 py-2.5">PO / GRN</th>
                <th className="px-3 py-2.5 text-right">Nominal</th>
                <th className="px-3 py-2.5">Status</th>
                <th className="px-3 py-2.5">Catatan</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-200">
              {filteredInvoices.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-3 py-8 text-center text-zinc-500">
                    {statusMode === 'open'
                      ? 'Tidak ada discrepancy invoice yang belum terselesaikan.'
                      : 'Tidak ada discrepancy invoice.'}
                  </td>
                </tr>
              ) : (
                filteredInvoices.map((inv) => {
                  const solved = isInvoiceSolved(inv);
                  return (
                    <tr key={inv.id}>
                      <td className="px-3 py-2.5">
                        <ReferenceLink
                          referenceId={inv.invoiceNumber}
                          referenceType="INVOICE"
                          className="text-xs font-bold"
                        />
                      </td>
                      <td className="px-3 py-2.5">
                        <div className="flex flex-wrap items-center gap-1.5 text-xs">
                          <ReferenceLink
                            referenceId={inv.purchase.poNumber}
                            referenceType="PURCHASE"
                            className="text-xs"
                          />
                          <span className="text-slate-400">/</span>
                          <ReferenceLink
                            referenceId={inv.goodsReceipt.grnNumber}
                            referenceType="GOODS_RECEIPT"
                            className="text-xs"
                          />
                        </div>
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono font-semibold">
                        {formatCurrencyIDR(inv.invoiceAmount)}
                      </td>
                      <td className="px-3 py-2.5">
                        <div className="flex flex-wrap items-center gap-1">
                          <Badge variant={solved ? 'success' : 'destructive'}>
                            {solved ? 'SELESAI' : 'OPEN'}
                          </Badge>
                          <Badge variant="secondary">{inv.matchStatus}</Badge>
                        </div>
                      </td>
                      <td className="px-3 py-2.5 text-zinc-700">{inv.notes || '-'}</td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
