'use client';

import * as React from 'react';
import { useQuery } from '@tanstack/react-query';
import { AlertTriangle, Download, Printer } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { apiClient } from '@/lib/api-client';
import { printOperationalReportDocument } from '@/lib/print-document';
import { cn, formatCurrencyIDR, formatDateTimeID, formatNumberID } from '@/lib/utils';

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
}

export default function ReportsPage() {
  const [tab, setTab] = React.useState<'low_stock' | 'grn_reject' | 'stocktake' | 'invoice'>('low_stock');
  const [statusMode, setStatusMode] = React.useState<'open' | 'all'>('open');

  const reportQuery = useQuery({
    queryKey: ['operational-reports'],
    queryFn: () => apiClient.get<OperationalReportsData>('/reports/operational'),
  });

  const data = reportQuery.data;

  const isGrnSolved = (g: OperationalReportsData['rejectedGrns'][number]) =>
    g.purchase.status === 'COMPLETED';
  const isStocktakeSolved = (sv: OperationalReportsData['stocktakeVariances'][number]) =>
    sv.stocktake.status === 'APPROVED';
  const isInvoiceSolved = (inv: OperationalReportsData['discrepancyInvoices'][number]) =>
    inv.matchStatus === 'APPROVED_OVERRIDE' || inv.paymentStatus === 'PAID';

  const filteredLowStock = data?.lowStockItems ?? [];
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

  const exportLowStockCsv = () => {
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
          <h1 className="text-xl font-bold text-zinc-950">Laporan Operasional &amp; Discrepancy Report</h1>
          <p className="text-xs text-zinc-600">
            Pantau stok di bawah minimum, laporan barang reject GRN, selisih stocktake, dan discrepancy 3-Way Match.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="outline" size="sm" onClick={exportLowStockCsv}>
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
      </div>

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
                      <p className="font-mono font-bold text-zinc-950">{r.sku}</p>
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
                        <p className="font-mono font-bold text-zinc-950">{g.grnNumber}</p>
                        <p className="font-mono text-[11px] text-zinc-600">
                          {g.purchase.poNumber} · {formatDateTimeID(g.createdAt)}
                        </p>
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
                      <td className="px-3 py-2.5 font-mono font-bold">{inv.invoiceNumber}</td>
                      <td className="px-3 py-2.5 font-mono">
                        {inv.purchase.poNumber} / {inv.goodsReceipt.grnNumber}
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
