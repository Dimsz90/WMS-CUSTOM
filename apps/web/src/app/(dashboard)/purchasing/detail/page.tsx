'use client';

import * as React from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ArrowLeft,
  CheckCircle2,
  Clock,
  FileText,
  Loader2,
  PackageCheck,
  ReceiptText,
  Ship,
} from 'lucide-react';
import { toast } from 'sonner';
import {
  ClearanceStatusEnum,
  CustomsLaneEnum,
  type ClearanceStatusValue,
  type CustomsLaneValue,
  type PoTypeValue,
  type PurchaseStatusValue,
} from '@wms/shared';
import { DocumentAttachmentsPanel } from '@/components/shared/document-attachments';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select } from '@/components/ui/select';
import { useAuth } from '@/hooks/use-auth';
import { apiClient, ApiError } from '@/lib/api-client';
import { formatCurrencyIDR, formatDateTimeID, formatNumberID } from '@/lib/utils';

interface TimelineEvent {
  id: string;
  timestamp: string;
  category: 'PO' | 'CLEARANCE' | 'GRN' | 'INVOICE';
  title: string;
  description: string;
  actor: string | null;
  status?: string;
}

interface PurchaseDetailData {
  id: string;
  poNumber: string;
  poType: PoTypeValue;
  currency: string;
  status: PurchaseStatusValue;
  notes: string | null;
  createdAt: string;
  supplier: {
    id: string;
    code: string;
    name: string;
    phone: string | null;
    email: string | null;
    address: string | null;
    isImport: boolean;
  };
  items: Array<{
    id: string;
    itemId: string;
    qtyOrdered: string | number;
    qtyReceived: string | number;
    unitPrice: string | number;
    item: {
      id: string;
      sku: string;
      name: string;
      uom: { code: string };
    };
  }>;
  importClearance: {
    id: string;
    blNo: string | null;
    pibNo: string | null;
    customsLane: CustomsLaneValue | null;
    sppbNo: string | null;
    clearanceStatus: ClearanceStatusValue;
  } | null;
  goodsReceipts: Array<{
    id: string;
    grnNumber: string;
    inspectionStatus: 'PENDING' | 'PASSED' | 'PARTIAL_REJECT' | 'REJECTED';
    notes: string | null;
    createdAt: string;
    updatedAt: string;
    warehouse: { id: string; code: string; name: string };
    inspector: { id: string; fullName: string } | null;
    approver: { id: string; fullName: string } | null;
    items: Array<{
      id: string;
      qtyTally: string | number;
      qtyAccepted: string | number;
      qtyRejected: string | number;
      batchNo: string;
      vinNo: string;
      item: { id: string; sku: string; name: string };
      targetBin: { id: string; code: string };
    }>;
  }>;
  supplierInvoices: Array<{
    id: string;
    invoiceNumber: string;
    invoiceAmount: string | number;
    matchStatus: 'MATCHED' | 'DISCREPANCY' | 'APPROVED_OVERRIDE';
    paymentStatus: 'UNPAID' | 'PARTIAL' | 'PAID';
    notes: string | null;
    createdAt: string;
    goodsReceipt: { id: string; grnNumber: string };
  }>;
  timeline: TimelineEvent[];
}

const STATUS_BADGE: Record<PurchaseStatusValue, 'default' | 'success' | 'warning' | 'secondary' | 'destructive'> = {
  DRAFT: 'default',
  APPROVED: 'secondary',
  PARTIAL_RECEIVED: 'warning',
  COMPLETED: 'success',
  CANCELLED: 'destructive',
};

const GRN_BADGE: Record<string, 'default' | 'success' | 'warning' | 'destructive'> = {
  PENDING: 'warning',
  PASSED: 'success',
  PARTIAL_REJECT: 'warning',
  REJECTED: 'destructive',
};

function PurchaseDetailContent() {
  const searchParams = useSearchParams();
  const poId = searchParams.get('id') || '';
  const queryClient = useQueryClient();
  const { hasPermission } = useAuth();
  const canUpdate = hasPermission('purchasing:update');

  const detailQuery = useQuery({
    queryKey: ['purchase-detail', poId],
    queryFn: () => apiClient.get<PurchaseDetailData>(`/purchases/${poId}`),
    enabled: Boolean(poId),
  });

  const po = detailQuery.data;

  // Inline Import Clearance form state
  const [blNo, setBlNo] = React.useState('');
  const [pibNo, setPibNo] = React.useState('');
  const [sppbNo, setSppbNo] = React.useState('');
  const [customsLane, setCustomsLane] = React.useState<CustomsLaneValue | ''>('');
  const [clearanceStatus, setClearanceStatus] = React.useState<ClearanceStatusValue>('DOCS_PENDING');

  React.useEffect(() => {
    if (!po?.importClearance) return;
    setBlNo(po.importClearance.blNo ?? '');
    setPibNo(po.importClearance.pibNo ?? '');
    setSppbNo(po.importClearance.sppbNo ?? '');
    setCustomsLane(po.importClearance.customsLane ?? '');
    setClearanceStatus(po.importClearance.clearanceStatus);
  }, [po?.importClearance]);

  const approveMutation = useMutation({
    mutationFn: () => apiClient.post(`/purchases/${poId}/approve`),
    onSuccess: () => {
      toast.success('Purchase Order berhasil disetujui (APPROVED).');
      queryClient.invalidateQueries({ queryKey: ['purchase-detail', poId] });
      queryClient.invalidateQueries({ queryKey: ['purchases'] });
    },
    onError: (err) => toast.error(err instanceof ApiError ? err.message : 'Gagal menyetujui PO.'),
  });

  const clearanceMutation = useMutation({
    mutationFn: () =>
      apiClient.put(`/purchases/${poId}/clearance`, {
        blNo: blNo || null,
        pibNo: pibNo || null,
        sppbNo: sppbNo || null,
        customsLane: customsLane || null,
        clearanceStatus,
      }),
    onSuccess: () => {
      toast.success('Data Import Clearance berhasil diperbarui.');
      queryClient.invalidateQueries({ queryKey: ['purchase-detail', poId] });
      queryClient.invalidateQueries({ queryKey: ['purchases'] });
    },
    onError: (err) => toast.error(err instanceof ApiError ? err.message : 'Gagal menyimpan Import Clearance.'),
  });

  if (!poId) {
    return (
      <div className="rounded-xl border border-slate-200 bg-white p-8 text-center">
        <p className="text-sm font-semibold text-slate-800">ID Purchase Order tidak ditemukan di URL.</p>
        <Link href="/purchasing" className="mt-4 inline-block">
          <Button size="sm" variant="outline">
            <ArrowLeft className="h-3.5 w-3.5" />
            Kembali ke Daftar PO
          </Button>
        </Link>
      </div>
    );
  }

  if (detailQuery.isLoading) {
    return (
      <div className="flex items-center justify-center py-20 text-sm text-slate-500">
        <Loader2 className="mr-2 h-4 w-4 animate-spin" />
        Memuat detail Purchase Order...
      </div>
    );
  }

  if (detailQuery.isError || !po) {
    return (
      <div className="rounded-xl border border-rose-200 bg-white p-8 text-center">
        <p className="text-sm font-semibold text-rose-700">Gagal memuat detail Purchase Order.</p>
        <div className="mt-4 flex justify-center gap-2">
          <Link href="/purchasing">
            <Button size="sm" variant="outline">
              <ArrowLeft className="h-3.5 w-3.5" />
              Kembali
            </Button>
          </Link>
          <Button size="sm" onClick={() => detailQuery.refetch()}>
            Coba Lagi
          </Button>
        </div>
      </div>
    );
  }

  const totalAmount = po.items.reduce(
    (sum, it) => sum + Number(it.qtyOrdered) * Number(it.unitPrice),
    0,
  );
  const totalOrdered = po.items.reduce((sum, it) => sum + Number(it.qtyOrdered), 0);
  const totalReceived = po.items.reduce((sum, it) => sum + Number(it.qtyReceived), 0);
  const progressPct = totalOrdered > 0 ? Math.min(100, Math.round((totalReceived / totalOrdered) * 100)) : 0;

  return (
    <div className="space-y-6">
      {/* Top Bar */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="space-y-1">
          <Link
            href="/purchasing"
            className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 hover:text-slate-900"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Kembali ke Daftar Purchase Order
          </Link>
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="font-mono text-2xl font-bold tracking-tight text-slate-900">{po.poNumber}</h1>
            <Badge variant={STATUS_BADGE[po.status]}>{po.status}</Badge>
            <Badge variant="outline">{po.poType}</Badge>
          </div>
          <p className="text-xs text-slate-500">
            Vendor: <span className="font-semibold text-slate-800">{po.supplier.name}</span> ({po.supplier.code}) ·
            Dibuat: {formatDateTimeID(po.createdAt)}
          </p>
        </div>

        <div className="flex items-center gap-2">
          {canUpdate && po.status === 'DRAFT' ? (
            <Button onClick={() => approveMutation.mutate()} disabled={approveMutation.isPending}>
              {approveMutation.isPending ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <CheckCircle2 className="h-4 w-4" />
              )}
              Approve PO
            </Button>
          ) : null}
        </div>
      </div>

      {/* KPI Summary Strip */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-xl border border-slate-200/80 bg-white p-4">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">Total Nilai PO</p>
          <p className="mt-1.5 font-mono text-xl font-bold text-slate-900">{formatCurrencyIDR(totalAmount)}</p>
          <p className="mt-0.5 text-xs text-slate-500">{po.items.length} baris item ({po.currency})</p>
        </div>

        <div className="rounded-xl border border-slate-200/80 bg-white p-4">
          <div className="flex items-center justify-between">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">Realisasi Terima</p>
            <span className="font-mono text-xs font-bold text-slate-900">{progressPct}%</span>
          </div>
          <p className="mt-1.5 font-mono text-xl font-bold text-slate-900">
            {formatNumberID(totalReceived)} / {formatNumberID(totalOrdered)}
          </p>
          <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
            <div className="h-full rounded-full bg-slate-900 transition-all" style={{ width: `${progressPct}%` }} />
          </div>
        </div>

        <div className="rounded-xl border border-slate-200/80 bg-white p-4">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">Dokumen Penerimaan</p>
          <p className="mt-1.5 font-mono text-xl font-bold text-slate-900">{po.goodsReceipts.length} GRN</p>
          <p className="mt-0.5 text-xs text-slate-500">Riwayat penerimaan gudang</p>
        </div>

        <div className="rounded-xl border border-slate-200/80 bg-white p-4">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">Tagihan Vendor</p>
          <p className="mt-1.5 font-mono text-xl font-bold text-slate-900">{po.supplierInvoices.length} Invoice</p>
          <p className="mt-0.5 text-xs text-slate-500">Verifikasi 3-Way Match</p>
        </div>
      </div>

      {/* Main 2-Column Workspace */}
      <div className="grid gap-6 lg:grid-cols-12">
        {/* Left: Items, Clearance, GRN & Invoice */}
        <div className="space-y-6 lg:col-span-8">
          {/* Item List */}
          <div className="overflow-hidden rounded-xl border border-slate-200/80 bg-white">
            <div className="flex items-center justify-between border-b border-slate-100 px-5 py-3.5">
              <div className="flex items-center gap-2">
                <FileText className="h-4 w-4 text-slate-600" />
                <h2 className="text-sm font-bold text-slate-900">Rincian Item Pesanan</h2>
              </div>
              {po.notes ? <span className="text-xs text-slate-500">Catatan: {po.notes}</span> : null}
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-200 bg-slate-50/80 text-[11px] font-semibold uppercase text-slate-500">
                  <tr>
                    <th className="px-4 py-2.5">SKU &amp; Nama Item</th>
                    <th className="px-4 py-2.5 text-right">Dipesan</th>
                    <th className="px-4 py-2.5 text-right">Diterima</th>
                    <th className="px-4 py-2.5 text-right">Sisa</th>
                    <th className="px-4 py-2.5 text-right">Harga Satuan</th>
                    <th className="px-4 py-2.5 text-right">Subtotal</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {po.items.map((it) => {
                    const ord = Number(it.qtyOrdered);
                    const rec = Number(it.qtyReceived);
                    const rem = Math.max(0, ord - rec);
                    const sub = ord * Number(it.unitPrice);
                    return (
                      <tr key={it.id}>
                        <td className="px-4 py-3">
                          <p className="font-mono font-semibold text-slate-900">{it.item.sku}</p>
                          <p className="text-[11px] text-slate-500">{it.item.name}</p>
                        </td>
                        <td className="px-4 py-3 text-right font-mono">
                          {formatNumberID(ord)} {it.item.uom.code}
                        </td>
                        <td className="px-4 py-3 text-right font-mono font-semibold text-emerald-700">
                          {formatNumberID(rec)}
                        </td>
                        <td className="px-4 py-3 text-right font-mono font-semibold text-amber-700">
                          {rem > 0 ? formatNumberID(rem) : '0'}
                        </td>
                        <td className="px-4 py-3 text-right font-mono">{formatCurrencyIDR(it.unitPrice)}</td>
                        <td className="px-4 py-3 text-right font-mono font-bold text-slate-900">
                          {formatCurrencyIDR(sub)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {/* Import Clearance (only for IMPORT / CKD_SKD) */}
          {po.poType !== 'LOCAL' ? (
            <div className="space-y-4 rounded-xl border border-slate-200/80 bg-white p-5">
              <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                <div className="flex items-center gap-2">
                  <Ship className="h-4 w-4 text-slate-700" />
                  <h2 className="text-sm font-bold text-slate-900">Import Clearance &amp; 7 Dokumen Bea Cukai</h2>
                </div>
                {po.importClearance ? (
                  <Badge variant={po.importClearance.clearanceStatus === 'SPPB_RELEASED' ? 'success' : 'warning'}>
                    {po.importClearance.clearanceStatus}
                  </Badge>
                ) : null}
              </div>

              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  clearanceMutation.mutate();
                }}
                className="space-y-3"
              >
                <div className="grid gap-3 sm:grid-cols-3">
                  <div>
                    <Label>No. B/L</Label>
                    <Input value={blNo} onChange={(e) => setBlNo(e.target.value)} disabled={!canUpdate} />
                  </div>
                  <div>
                    <Label>No. PIB</Label>
                    <Input value={pibNo} onChange={(e) => setPibNo(e.target.value)} disabled={!canUpdate} />
                  </div>
                  <div>
                    <Label>No. SPPB</Label>
                    <Input value={sppbNo} onChange={(e) => setSppbNo(e.target.value)} disabled={!canUpdate} />
                  </div>
                  <div>
                    <Label>Jalur Bea Cukai</Label>
                    <Select
                      value={customsLane}
                      onChange={(e) => setCustomsLane(e.target.value as CustomsLaneValue | '')}
                      disabled={!canUpdate}
                    >
                      <option value="">Belum ditetapkan</option>
                      {CustomsLaneEnum.options.map((lane) => (
                        <option key={lane} value={lane}>
                          {lane}
                        </option>
                      ))}
                    </Select>
                  </div>
                  <div className="sm:col-span-2">
                    <Label>Status Clearance</Label>
                    <Select
                      value={clearanceStatus}
                      onChange={(e) => setClearanceStatus(e.target.value as ClearanceStatusValue)}
                      disabled={!canUpdate}
                    >
                      {ClearanceStatusEnum.options.map((st) => (
                        <option key={st} value={st}>
                          {st}
                        </option>
                      ))}
                    </Select>
                  </div>
                </div>

                {canUpdate ? (
                  <div className="flex justify-end">
                    <Button type="submit" size="sm" disabled={clearanceMutation.isPending}>
                      {clearanceMutation.isPending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : null}
                      Simpan Clearance
                    </Button>
                  </div>
                ) : null}
              </form>

              {po.importClearance ? (
                <DocumentAttachmentsPanel
                  referenceType="CLEARANCE"
                  referenceId={po.importClearance.id}
                  categories={['PI', 'CI', 'BL', 'PL', 'PIB', 'BILLING_DJBC', 'SPPB']}
                  canUpload={canUpdate}
                  title="Lampiran 7 Dokumen Impor (PI, CI, B/L, Packing List, PIB, Billing DJBC, SPPB)"
                />
              ) : (
                <p className="text-xs text-slate-500">
                  Simpan data Import Clearance terlebih dahulu untuk mengunggah 7 dokumen kepabeanan.
                </p>
              )}
            </div>
          ) : null}

          {/* Related GRN & Supplier Invoices */}
          <div className="grid gap-4 md:grid-cols-2">
            <div className="rounded-xl border border-slate-200/80 bg-white p-4">
              <div className="mb-3 flex items-center gap-2 border-b border-slate-100 pb-2.5">
                <PackageCheck className="h-4 w-4 text-slate-600" />
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-700">
                  Riwayat Penerimaan (GRN)
                </h3>
              </div>
              {po.goodsReceipts.length === 0 ? (
                <p className="py-4 text-center text-xs text-slate-400">Belum ada penerimaan barang.</p>
              ) : (
                <div className="space-y-2.5">
                  {po.goodsReceipts.map((grn) => (
                    <div key={grn.id} className="rounded-lg border border-slate-200/80 bg-slate-50/60 p-3 text-xs">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono font-bold text-slate-900">{grn.grnNumber}</span>
                        <Badge variant={GRN_BADGE[grn.inspectionStatus] ?? 'default'}>
                          {grn.inspectionStatus}
                        </Badge>
                      </div>
                      <p className="mt-1 text-[11px] text-slate-500">
                        {grn.warehouse.name} · {formatDateTimeID(grn.createdAt)}
                      </p>
                      <div className="mt-2 space-y-0.5 font-mono text-[11px]">
                        {grn.items.map((gi) => (
                          <p key={gi.id} className="text-slate-700">
                            {gi.item.sku}: Terima <strong className="text-emerald-700">{formatNumberID(gi.qtyAccepted)}</strong>
                            {Number(gi.qtyRejected) > 0 ? (
                              <span className="text-rose-700"> · Reject {formatNumberID(gi.qtyRejected)}</span>
                            ) : null}
                          </p>
                        ))}
                      </div>
                      {grn.notes ? <p className="mt-1.5 text-[11px] text-rose-700">Catatan: {grn.notes}</p> : null}
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="rounded-xl border border-slate-200/80 bg-white p-4">
              <div className="mb-3 flex items-center gap-2 border-b border-slate-100 pb-2.5">
                <ReceiptText className="h-4 w-4 text-slate-600" />
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-700">
                  Tagihan Vendor (3-Way Match)
                </h3>
              </div>
              {po.supplierInvoices.length === 0 ? (
                <p className="py-4 text-center text-xs text-slate-400">Belum ada invoice vendor tercatat.</p>
              ) : (
                <div className="space-y-2.5">
                  {po.supplierInvoices.map((inv) => (
                    <div key={inv.id} className="rounded-lg border border-slate-200/80 bg-slate-50/60 p-3 text-xs">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono font-bold text-slate-900">{inv.invoiceNumber}</span>
                        <Badge
                          variant={
                            inv.matchStatus === 'MATCHED'
                              ? 'success'
                              : inv.matchStatus === 'DISCREPANCY'
                                ? 'destructive'
                                : 'warning'
                          }
                        >
                          {inv.matchStatus}
                        </Badge>
                      </div>
                      <p className="mt-1 font-mono text-sm font-bold text-slate-900">
                        {formatCurrencyIDR(inv.invoiceAmount)}
                      </p>
                      <p className="mt-0.5 text-[11px] text-slate-500">
                        Ref: {inv.goodsReceipt.grnNumber} · Bayar: <strong>{inv.paymentStatus}</strong>
                      </p>
                      {inv.notes ? <p className="mt-1 text-[11px] text-slate-600">{inv.notes}</p> : null}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Right: Chronological Log Timeline */}
        <div className="lg:col-span-4">
          <div className="rounded-xl border border-slate-200/80 bg-white p-5">
            <div className="mb-4 flex items-center justify-between border-b border-slate-100 pb-3">
              <div className="flex items-center gap-2">
                <Clock className="h-4 w-4 text-slate-700" />
                <h2 className="text-sm font-bold text-slate-900">Log Timeline Aktivitas</h2>
              </div>
              <span className="text-[11px] text-slate-500">Terlama → Terbaru</span>
            </div>

            {po.timeline.length === 0 ? (
              <p className="py-6 text-center text-xs text-slate-400">Belum ada riwayat aktivitas.</p>
            ) : (
              <ol className="relative ml-2.5 space-y-5 border-l border-slate-200 pl-5">
                {po.timeline.map((ev) => (
                  <li key={ev.id} className="relative">
                    <span
                      className={`absolute -left-[25px] top-1 flex h-2.5 w-2.5 rounded-full ring-4 ring-white ${
                        ev.category === 'PO'
                          ? 'bg-slate-900'
                          : ev.category === 'CLEARANCE'
                            ? 'bg-indigo-600'
                            : ev.category === 'GRN'
                              ? 'bg-emerald-600'
                              : 'bg-amber-600'
                      }`}
                    />
                    <div className="flex flex-wrap items-center justify-between gap-1">
                      <span className="font-mono text-[10px] font-semibold text-slate-500">
                        {formatDateTimeID(ev.timestamp)}
                      </span>
                      <Badge variant="outline" className="text-[10px]">
                        {ev.category}
                      </Badge>
                    </div>
                    <p className="mt-1 text-xs font-bold text-slate-900">{ev.title}</p>
                    <p className="mt-0.5 text-[11px] leading-relaxed text-slate-600">{ev.description}</p>
                    {ev.actor ? (
                      <p className="mt-1 text-[10px] font-medium text-slate-400">Oleh: {ev.actor}</p>
                    ) : null}
                  </li>
                ))}
              </ol>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

export default function PurchaseDetailPage() {
  return (
    <React.Suspense
      fallback={
        <div className="flex items-center justify-center py-20 text-sm text-slate-500">
          <Loader2 className="mr-2 h-4 w-4 animate-spin" />
          Memuat halaman detail PO...
        </div>
      }
    >
      <PurchaseDetailContent />
    </React.Suspense>
  );
}
