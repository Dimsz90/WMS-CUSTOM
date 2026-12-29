'use client';

import * as React from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, CheckCircle2, Loader2 } from 'lucide-react';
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
import { PageHeader } from '@/components/shared/page-header';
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
      toast.success('PO disetujui.');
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
      toast.success('Clearance diperbarui.');
      queryClient.invalidateQueries({ queryKey: ['purchase-detail', poId] });
      queryClient.invalidateQueries({ queryKey: ['purchases'] });
    },
    onError: (err) => toast.error(err instanceof ApiError ? err.message : 'Gagal menyimpan clearance.'),
  });

  if (!poId) {
    return (
      <div className="rounded-lg border border-slate-200 bg-white p-6 text-center">
        <p className="text-sm text-slate-700">ID Purchase Order tidak ditemukan.</p>
        <Link href="/purchasing" className="mt-3 inline-block">
          <Button size="sm" variant="outline">
            <ArrowLeft className="h-3.5 w-3.5" />
            Kembali
          </Button>
        </Link>
      </div>
    );
  }

  if (detailQuery.isLoading) {
    return (
      <div className="flex items-center justify-center py-20 text-sm text-slate-500">
        <Loader2 className="mr-2 h-4 w-4 animate-spin" />
        Memuat PO...
      </div>
    );
  }

  if (detailQuery.isError || !po) {
    return (
      <div className="rounded-lg border border-rose-200 bg-white p-6 text-center">
        <p className="text-sm font-medium text-rose-700">Gagal memuat Purchase Order.</p>
        <div className="mt-3 flex justify-center gap-2">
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
    <div className="space-y-4">
      <PageHeader
        back={
          <Link
            href="/purchasing"
            className="inline-flex items-center gap-1 text-xs text-slate-500 hover:text-slate-900"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Purchase Order
          </Link>
        }
        title={<span className="font-mono">{po.poNumber}</span>}
        meta={
          <>
            <Badge variant={STATUS_BADGE[po.status]}>{po.status}</Badge>
            <Badge variant="outline">{po.poType}</Badge>
          </>
        }
        description={`${po.supplier.name} (${po.supplier.code}) · ${formatDateTimeID(po.createdAt)}`}
        actions={
          canUpdate && po.status === 'DRAFT' ? (
            <Button size="sm" onClick={() => approveMutation.mutate()} disabled={approveMutation.isPending}>
              {approveMutation.isPending ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <CheckCircle2 className="h-4 w-4" />
              )}
              Approve PO
            </Button>
          ) : null
        }
      />

      {/* KPI Strip */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-lg border border-slate-200 bg-white p-4">
          <p className="text-xs text-slate-500">Nilai PO ({po.currency})</p>
          <p className="mt-1 text-xl font-semibold tabular-nums text-slate-900">
            {formatCurrencyIDR(totalAmount)}
          </p>
        </div>

        <div className="rounded-lg border border-slate-200 bg-white p-4">
          <div className="flex items-center justify-between">
            <p className="text-xs text-slate-500">Diterima</p>
            <span className="text-xs font-medium tabular-nums text-slate-600">{progressPct}%</span>
          </div>
          <p className="mt-1 text-xl font-semibold tabular-nums text-slate-900">
            {formatNumberID(totalReceived)} / {formatNumberID(totalOrdered)}
          </p>
          <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
            <div className="h-full rounded-full bg-slate-900 transition-all" style={{ width: `${progressPct}%` }} />
          </div>
        </div>

        <div className="rounded-lg border border-slate-200 bg-white p-4">
          <p className="text-xs text-slate-500">Dokumen GRN</p>
          <p className="mt-1 text-xl font-semibold tabular-nums text-slate-900">{po.goodsReceipts.length}</p>
        </div>

        <div className="rounded-lg border border-slate-200 bg-white p-4">
          <p className="text-xs text-slate-500">Invoice Vendor</p>
          <p className="mt-1 text-xl font-semibold tabular-nums text-slate-900">{po.supplierInvoices.length}</p>
        </div>
      </div>

      {/* Main 2-Column Workspace */}
      <div className="grid gap-4 lg:grid-cols-12">
        {/* Left: Items, Clearance, GRN & Invoice */}
        <div className="space-y-4 lg:col-span-8">
          {/* Item List */}
          <div className="overflow-hidden rounded-lg border border-slate-200 bg-white">
            <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3">
              <h2 className="text-sm font-semibold text-slate-900">Item Pesanan ({po.items.length})</h2>
              {po.notes ? <span className="text-xs text-slate-500">{po.notes}</span> : null}
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
                  <tr>
                    <th className="px-4 py-2.5">Item</th>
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
                        <td className="px-4 py-2.5">
                          <p className="font-mono text-xs font-semibold text-slate-900">{it.item.sku}</p>
                          <p className="text-xs text-slate-500">{it.item.name}</p>
                        </td>
                        <td className="px-4 py-2.5 text-right font-mono text-xs tabular-nums">
                          {formatNumberID(ord)} {it.item.uom.code}
                        </td>
                        <td className="px-4 py-2.5 text-right font-mono text-xs font-semibold tabular-nums text-emerald-700">
                          {formatNumberID(rec)}
                        </td>
                        <td className="px-4 py-2.5 text-right font-mono text-xs font-semibold tabular-nums text-amber-700">
                          {rem > 0 ? formatNumberID(rem) : '0'}
                        </td>
                        <td className="px-4 py-2.5 text-right font-mono text-xs tabular-nums">
                          {formatCurrencyIDR(it.unitPrice)}
                        </td>
                        <td className="px-4 py-2.5 text-right font-mono text-xs font-semibold tabular-nums text-slate-900">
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
            <div className="space-y-4 rounded-lg border border-slate-200 bg-white p-4">
              <div className="flex items-center justify-between border-b border-slate-200 pb-3">
                <h2 className="text-sm font-semibold text-slate-900">Import Clearance</h2>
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
                  title="Dokumen Impor"
                />
              ) : (
                <p className="text-xs text-slate-500">
                  Simpan clearance terlebih dahulu untuk mengunggah dokumen.
                </p>
              )}
            </div>
          ) : null}

          {/* Related GRN & Supplier Invoices */}
          <div className="grid gap-4 md:grid-cols-2">
            <div className="rounded-lg border border-slate-200 bg-white p-4">
              <div className="mb-3 border-b border-slate-200 pb-2.5">
                <h3 className="text-sm font-semibold text-slate-900">Riwayat GRN</h3>
              </div>
              {po.goodsReceipts.length === 0 ? (
                <p className="py-4 text-center text-xs text-slate-400">Belum ada GRN.</p>
              ) : (
                <div className="space-y-2.5">
                  {po.goodsReceipts.map((grn) => (
                    <div key={grn.id} className="rounded-lg border border-slate-200 p-3 text-xs">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono font-semibold text-slate-900">{grn.grnNumber}</span>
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
                            {gi.item.sku}: <strong className="text-emerald-700">+{formatNumberID(gi.qtyAccepted)}</strong>
                            {Number(gi.qtyRejected) > 0 ? (
                              <span className="text-rose-700"> · -{formatNumberID(gi.qtyRejected)} reject</span>
                            ) : null}
                          </p>
                        ))}
                      </div>
                      {grn.notes ? <p className="mt-1.5 text-[11px] text-rose-700">{grn.notes}</p> : null}
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="rounded-lg border border-slate-200 bg-white p-4">
              <div className="mb-3 border-b border-slate-200 pb-2.5">
                <h3 className="text-sm font-semibold text-slate-900">Invoice Vendor</h3>
              </div>
              {po.supplierInvoices.length === 0 ? (
                <p className="py-4 text-center text-xs text-slate-400">Belum ada invoice.</p>
              ) : (
                <div className="space-y-2.5">
                  {po.supplierInvoices.map((inv) => (
                    <div key={inv.id} className="rounded-lg border border-slate-200 p-3 text-xs">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono font-semibold text-slate-900">{inv.invoiceNumber}</span>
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
                      <p className="mt-1 font-mono text-sm font-semibold tabular-nums text-slate-900">
                        {formatCurrencyIDR(inv.invoiceAmount)}
                      </p>
                      <p className="mt-0.5 text-[11px] text-slate-500">
                        {inv.goodsReceipt.grnNumber} · <strong>{inv.paymentStatus}</strong>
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
          <div className="rounded-lg border border-slate-200 bg-white p-4">
            <div className="mb-3 border-b border-slate-200 pb-2.5">
              <h2 className="text-sm font-semibold text-slate-900">Aktivitas</h2>
            </div>

            {po.timeline.length === 0 ? (
              <p className="py-6 text-center text-xs text-slate-400">Belum ada aktivitas.</p>
            ) : (
              <ol className="relative ml-2.5 space-y-4 border-l border-slate-200 pl-4">
                {po.timeline.map((ev) => (
                  <li key={ev.id} className="relative">
                    <span
                      className={`absolute -left-[21px] top-1 flex h-2.5 w-2.5 rounded-full ring-4 ring-white ${
                        ev.category === 'PO'
                          ? 'bg-slate-900'
                          : ev.category === 'CLEARANCE'
                            ? 'bg-blue-600'
                            : ev.category === 'GRN'
                              ? 'bg-emerald-600'
                              : 'bg-amber-600'
                      }`}
                    />
                    <div className="flex flex-wrap items-center justify-between gap-1">
                      <span className="font-mono text-[11px] text-slate-500">
                        {formatDateTimeID(ev.timestamp)}
                      </span>
                      <Badge variant="outline">{ev.category}</Badge>
                    </div>
                    <p className="mt-1 text-xs font-semibold text-slate-900">{ev.title}</p>
                    <p className="mt-0.5 text-xs text-slate-600">{ev.description}</p>
                    {ev.actor ? (
                      <p className="mt-0.5 text-[11px] text-slate-400">{ev.actor}</p>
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
          Memuat PO...
        </div>
      }
    >
      <PurchaseDetailContent />
    </React.Suspense>
  );
}
