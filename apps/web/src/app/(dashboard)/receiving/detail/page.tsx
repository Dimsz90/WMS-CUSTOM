'use client';

import * as React from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ArrowLeft,
  ClipboardCheck,
  ExternalLink,
  Loader2,
  Printer,
  QrCode,
  Trash2,
} from 'lucide-react';
import { toast } from 'sonner';
import type { InspectionStatusValue } from '@wms/shared';
import {
  BarcodeLabelDialog,
  BatchGrnLabelDialog,
} from '@/components/shared/barcode-label-dialog';
import { DocumentAttachmentsPanel } from '@/components/shared/document-attachments';
import { PageHeader } from '@/components/shared/page-header';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { useAuth } from '@/hooks/use-auth';
import { apiClient, ApiError } from '@/lib/api-client';
import { printGoodsReceiptDocument } from '@/lib/print-document';
import { formatDateTimeID, formatNumberID } from '@/lib/utils';

interface GrnItemRecord {
  id: string;
  purchaseItemId: string;
  itemId: string;
  qtyTally: string | number;
  qtyAccepted: string | number;
  qtyRejected: string | number;
  batchNo: string;
  vinNo: string;
  targetBinId: string;
  item: { id: string; sku: string; name: string; trackingMode: string };
  targetBin: { id: string; code: string; name: string | null };
}

interface GrnRecord {
  id: string;
  grnNumber: string;
  purchaseId: string;
  warehouseId: string;
  inspectionStatus: InspectionStatusValue;
  notes: string | null;
  createdAt: string;
  updatedAt: string;
  purchase: {
    id: string;
    poNumber: string;
    poType: string;
    status: string;
    supplier: { id: string; code: string; name: string };
    items?: Array<{
      id: string;
      itemId: string;
      qtyOrdered: string | number;
      qtyReceived: string | number;
      item: { sku: string; name: string };
    }>;
  };
  warehouse: { id: string; code: string; name: string };
  inspector: { id: string; username: string; fullName: string } | null;
  approver: { id: string; username: string; fullName: string } | null;
  items: GrnItemRecord[];
}

const INSPECTION_BADGE: Record<InspectionStatusValue, 'default' | 'success' | 'warning' | 'destructive'> = {
  PENDING: 'warning',
  PASSED: 'success',
  PARTIAL_REJECT: 'warning',
  REJECTED: 'destructive',
};

function ReceivingDetailContent() {
  const searchParams = useSearchParams();
  const poId = searchParams.get('poId') || '';
  const queryClient = useQueryClient();
  const { hasPermission } = useAuth();
  const canCreate = hasPermission('receiving:create');
  const canUpdate = hasPermission('receiving:update');
  const canPurchasing = hasPermission('purchasing:read');

  const [labelData, setLabelData] = React.useState<{
    code: string;
    title: string;
    subtitle?: string;
    defaultFormat?: 'qr' | 'barcode';
  } | null>(null);
  const [batchLabelGrn, setBatchLabelGrn] = React.useState<GrnRecord | null>(null);

  const [inspectGrn, setInspectGrn] = React.useState<GrnRecord | null>(null);
  const [inspectDecisions, setInspectDecisions] = React.useState<
    Record<string, { qtyAccepted: number; qtyRejected: number }>
  >({});
  const [inspectNotes, setInspectNotes] = React.useState('');

  const grnsQuery = useQuery({
    queryKey: ['goods-receipts', 'detail-by-po', poId],
    queryFn: () =>
      apiClient.getPaginated<GrnRecord>('/goods-receipts', {
        page: 1,
        limit: 100,
        purchaseId: poId,
        sortBy: 'createdAt',
        sortOrder: 'asc',
      }),
    enabled: Boolean(poId),
  });

  const openInspectModal = (grn: GrnRecord) => {
    setInspectGrn(grn);
    setInspectNotes(grn.notes ?? '');
    const map: Record<string, { qtyAccepted: number; qtyRejected: number }> = {};
    for (const item of grn.items) {
      map[item.id] = {
        qtyAccepted: Number(item.qtyAccepted) || Number(item.qtyTally),
        qtyRejected: Number(item.qtyRejected) || 0,
      };
    }
    setInspectDecisions(map);
  };

  const inspectMutation = useMutation({
    mutationFn: (grnId: string) =>
      apiClient.post(`/goods-receipts/${grnId}/inspect`, {
        notes: inspectNotes.trim() || undefined,
        items: Object.entries(inspectDecisions).map(([grnItemId, val]) => ({
          grnItemId,
          qtyAccepted: val.qtyAccepted,
          qtyRejected: val.qtyRejected,
        })),
      }),
    onSuccess: () => {
      toast.success('Inspeksi QC disimpan.');
      queryClient.invalidateQueries({ queryKey: ['goods-receipts'] });
      queryClient.invalidateQueries({ queryKey: ['purchases'] });
      queryClient.invalidateQueries({ queryKey: ['inventory-balances'] });
      setInspectGrn(null);
    },
    onError: (err) => toast.error(err instanceof ApiError ? err.message : 'Gagal menyimpan inspeksi GRN.'),
  });

  const deleteGrnMutation = useMutation({
    mutationFn: (grnId: string) => apiClient.delete(`/goods-receipts/${grnId}`),
    onSuccess: () => {
      toast.success('Draft GRN dihapus.');
      queryClient.invalidateQueries({ queryKey: ['goods-receipts'] });
      queryClient.invalidateQueries({ queryKey: ['purchases'] });
    },
    onError: (err) => toast.error(err instanceof ApiError ? err.message : 'Gagal menghapus draft GRN.'),
  });

  if (!poId) {
    return (
      <div className="rounded-lg border border-slate-200 bg-white p-6 text-center">
        <p className="text-sm text-slate-700">Parameter PO tidak ditemukan.</p>
        <Link href="/receiving" className="mt-3 inline-block">
          <Button size="sm" variant="outline">
            <ArrowLeft className="h-3.5 w-3.5" />
            Kembali
          </Button>
        </Link>
      </div>
    );
  }

  if (grnsQuery.isLoading) {
    return (
      <div className="flex items-center justify-center py-20 text-sm text-slate-500">
        <Loader2 className="mr-2 h-4 w-4 animate-spin" />
        Memuat GRN...
      </div>
    );
  }

  const grns = grnsQuery.data?.data ?? [];
  const first = grns[0];

  if (grnsQuery.isError || !first) {
    return (
      <div className="rounded-lg border border-slate-200 bg-white p-6 text-center">
        <p className="text-sm text-slate-700">Belum ada GRN untuk PO ini.</p>
        <Link href="/receiving" className="mt-3 inline-block">
          <Button size="sm" variant="outline">
            <ArrowLeft className="h-3.5 w-3.5" />
            Kembali
          </Button>
        </Link>
      </div>
    );
  }

  const purchase = first.purchase;
  const poItems = purchase.items ?? [];
  const totalOrdered = poItems.reduce((s, it) => s + Number(it.qtyOrdered), 0);
  const totalAccAll = grns.reduce(
    (s, g) => s + g.items.reduce((acc, it) => acc + Number(it.qtyAccepted), 0),
    0,
  );
  const totalRejAll = grns.reduce(
    (s, g) => s + g.items.reduce((acc, it) => acc + Number(it.qtyRejected), 0),
    0,
  );
  const pendingCount = grns.filter((g) => g.inspectionStatus === 'PENDING').length;

  // Build chronological timeline (oldest -> newest)
  const timelineEvents = grns
    .flatMap((grn) => {
      const tally = grn.items.reduce((s, it) => s + Number(it.qtyTally), 0);
      const acc = grn.items.reduce((s, it) => s + Number(it.qtyAccepted), 0);
      const rej = grn.items.reduce((s, it) => s + Number(it.qtyRejected), 0);
      const events: Array<{
        id: string;
        timestamp: string;
        title: string;
        description: string;
        actor: string | null;
        badge: string;
        tone: 'slate' | 'emerald' | 'amber' | 'rose';
      }> = [
        {
          id: `create-${grn.id}`,
          timestamp: grn.createdAt,
          title: `GRN ${grn.grnNumber} dicatat`,
          description: `${grn.warehouse.name} · Tally ${formatNumberID(tally)} (${grn.items.length} baris)`,
          actor: grn.inspector?.fullName ?? null,
          badge: 'TALLY',
          tone: 'slate',
        },
      ];

      if (grn.inspectionStatus !== 'PENDING') {
        events.push({
          id: `qc-${grn.id}`,
          timestamp: grn.updatedAt,
          title: `QC ${grn.grnNumber} · ${grn.inspectionStatus}`,
          description: `Diterima: ${formatNumberID(acc)}${rej > 0 ? ` · Ditolak: ${formatNumberID(rej)}` : ''}${grn.notes ? ` · ${grn.notes}` : ''}`,
          actor: grn.approver?.fullName ?? null,
          badge: grn.inspectionStatus,
          tone:
            grn.inspectionStatus === 'PASSED'
              ? 'emerald'
              : grn.inspectionStatus === 'REJECTED'
                ? 'rose'
                : 'amber',
        });
      }
      return events;
    })
    .sort((a, b) => new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime());

  return (
    <div className="space-y-4">
      <PageHeader
        back={
          <Link
            href="/receiving"
            className="inline-flex items-center gap-1 text-xs text-slate-500 hover:text-slate-900"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Penerimaan Barang
          </Link>
        }
        title={<span className="font-mono">{purchase.poNumber}</span>}
        meta={
          <>
            <Badge variant={purchase.status === 'COMPLETED' ? 'success' : 'warning'}>{purchase.status}</Badge>
            <Badge variant="outline">{purchase.poType}</Badge>
            {pendingCount > 0 ? <Badge variant="destructive">{pendingCount} Menunggu QC</Badge> : null}
          </>
        }
        description={`${purchase.supplier.name} (${purchase.supplier.code})`}
        actions={
          canPurchasing ? (
            <Link href={`/purchasing/detail?id=${purchase.id}`}>
              <Button variant="outline" size="sm">
                <ExternalLink className="h-3.5 w-3.5" />
                Lihat PO
              </Button>
            </Link>
          ) : null
        }
      />

      {/* KPI Strip */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-lg border border-slate-200 bg-white p-4">
          <p className="text-xs text-slate-500">Qty PO ({poItems.length} SKU)</p>
          <p className="mt-1 text-xl font-semibold tabular-nums text-slate-900">{formatNumberID(totalOrdered)}</p>
        </div>
        <div className="rounded-lg border border-slate-200 bg-white p-4">
          <p className="text-xs text-slate-500">Diterima Baik</p>
          <p className="mt-1 text-xl font-semibold tabular-nums text-emerald-700">{formatNumberID(totalAccAll)}</p>
        </div>
        <div className="rounded-lg border border-slate-200 bg-white p-4">
          <p className="text-xs text-slate-500">Ditolak / Karantina</p>
          <p className="mt-1 text-xl font-semibold tabular-nums text-rose-700">{formatNumberID(totalRejAll)}</p>
        </div>
        <div className="rounded-lg border border-slate-200 bg-white p-4">
          <p className="text-xs text-slate-500">Dokumen GRN</p>
          <p className="mt-1 text-xl font-semibold tabular-nums text-slate-900">{grns.length}</p>
        </div>
      </div>

      {/* Main 2-Column Layout */}
      <div className="grid gap-4 lg:grid-cols-12">
        {/* Left: Progress per SKU & GRN Cards */}
        <div className="space-y-4 lg:col-span-8">
          {/* Progres per SKU */}
          {poItems.length > 0 ? (
            <div className="overflow-hidden rounded-lg border border-slate-200 bg-white">
              <div className="border-b border-slate-200 px-4 py-3">
                <h2 className="text-sm font-semibold text-slate-900">Progres per SKU</h2>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
                    <tr>
                      <th className="px-4 py-2.5">Item</th>
                      <th className="px-4 py-2.5 text-right">Dipesan</th>
                      <th className="px-4 py-2.5 text-right">Diterima</th>
                      <th className="px-4 py-2.5 text-right">Sisa</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {poItems.map((pi) => {
                      const ord = Number(pi.qtyOrdered);
                      const rec = Number(pi.qtyReceived);
                      const rem = Math.max(0, ord - rec);
                      return (
                        <tr key={pi.id}>
                          <td className="px-4 py-2.5">
                            <p className="font-mono font-semibold text-slate-900">{pi.item.sku}</p>
                            <p className="text-[11px] text-slate-500">{pi.item.name}</p>
                          </td>
                          <td className="px-4 py-2.5 text-right font-mono tabular-nums">{formatNumberID(ord)}</td>
                          <td className="px-4 py-2.5 text-right font-mono font-semibold tabular-nums text-emerald-700">
                            {formatNumberID(rec)}
                          </td>
                          <td className="px-4 py-2.5 text-right font-mono font-semibold tabular-nums text-amber-700">
                            {rem > 0 ? formatNumberID(rem) : '0'}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          ) : null}

          {/* GRN Cards (Oldest -> Newest) */}
          <div className="space-y-4">
            {grns.map((grn, idx) => (
              <div key={grn.id} className="overflow-hidden rounded-lg border border-slate-200 bg-white">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 px-4 py-3">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-sm font-semibold text-slate-900">
                        #{idx + 1} · {grn.grnNumber}
                      </span>
                      <Badge variant={INSPECTION_BADGE[grn.inspectionStatus]}>{grn.inspectionStatus}</Badge>
                    </div>
                    <p className="mt-0.5 text-xs text-slate-500">
                      {grn.warehouse.name} · {formatDateTimeID(grn.createdAt)}
                      {grn.approver ? ` · QC: ${grn.approver.fullName}` : ''}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {canUpdate && grn.inspectionStatus === 'PENDING' ? (
                      <Button size="sm" onClick={() => openInspectModal(grn)}>
                        <ClipboardCheck className="h-3.5 w-3.5" />
                        Inspeksi QC
                      </Button>
                    ) : null}
                    {(canCreate || canUpdate) && grn.inspectionStatus === 'PENDING' ? (
                      <Button
                        variant="outline"
                        size="sm"
                        className="text-rose-600 hover:bg-rose-50 hover:text-rose-700"
                        disabled={deleteGrnMutation.isPending}
                        onClick={() => {
                          if (window.confirm(`Hapus draft GRN ${grn.grnNumber} yang masih PENDING?`)) {
                            deleteGrnMutation.mutate(grn.id);
                          }
                        }}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        Hapus Draft
                      </Button>
                    ) : null}
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => setBatchLabelGrn(grn)}
                    >
                      <QrCode className="h-3.5 w-3.5" />
                      Label Batch
                    </Button>
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() =>
                        printGoodsReceiptDocument({
                          grnNumber: grn.grnNumber,
                          createdAt: grn.createdAt,
                          inspectionStatus: grn.inspectionStatus,
                          poNumber: purchase.poNumber,
                          poType: purchase.poType,
                          supplierCode: purchase.supplier.code,
                          supplierName: purchase.supplier.name,
                          warehouseCode: grn.warehouse.code,
                          warehouseName: grn.warehouse.name,
                          notes: grn.notes,
                          items: grn.items.map((it) => ({
                            sku: it.item.sku,
                            name: it.item.name,
                            binCode: it.targetBin.code,
                            batchNo: it.batchNo,
                            vinNo: it.vinNo,
                            qtyTally: it.qtyTally,
                            qtyAccepted: it.qtyAccepted,
                            qtyRejected: it.qtyRejected,
                          })),
                        })
                      }
                    >
                      <Printer className="h-3.5 w-3.5" />
                      Cetak GRN
                    </Button>
                  </div>
                </div>

                {grn.notes ? (
                  <div className="border-b border-rose-100 bg-rose-50 px-4 py-2 text-xs text-rose-900">
                    {grn.notes}
                  </div>
                ) : null}

                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
                      <tr>
                        <th className="px-4 py-2.5">Item &amp; Bin</th>
                        <th className="px-4 py-2.5">Batch / VIN</th>
                        <th className="px-4 py-2.5 text-right">Tally</th>
                        <th className="px-4 py-2.5 text-right">Diterima</th>
                        <th className="px-4 py-2.5 text-right">Ditolak</th>
                        <th className="px-4 py-2.5 text-right">Label</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {grn.items.map((it) => {
                        const hasRej = Number(it.qtyRejected) > 0;
                        const labelCode = it.vinNo || it.batchNo || it.item.sku;
                        return (
                          <tr key={it.id} className={hasRej ? 'bg-rose-50/40' : undefined}>
                            <td className="px-4 py-2.5">
                              <p className="font-mono font-semibold text-slate-900">{it.item.sku}</p>
                              <p className="text-[11px] text-slate-500">
                                {it.item.name} · <span className="font-mono">{it.targetBin.code}</span>
                              </p>
                            </td>
                            <td className="px-4 py-2.5 font-mono text-[11px] text-slate-700">
                              {it.batchNo || it.vinNo || '—'}
                            </td>
                            <td className="px-4 py-2.5 text-right font-mono tabular-nums">
                              {formatNumberID(it.qtyTally)}
                            </td>
                            <td className="px-4 py-2.5 text-right font-mono font-semibold tabular-nums text-emerald-700">
                              {formatNumberID(it.qtyAccepted)}
                            </td>
                            <td className="px-4 py-2.5 text-right font-mono font-semibold tabular-nums text-rose-700">
                              {formatNumberID(it.qtyRejected)}
                            </td>
                            <td className="px-4 py-2.5 text-right">
                              <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                onClick={() =>
                                  setLabelData({
                                    code: labelCode,
                                    title: `${it.item.sku} — ${it.item.name}`,
                                    subtitle: `GRN: ${grn.grnNumber} · Bin: ${it.targetBin.code}`,
                                    defaultFormat: 'qr',
                                  })
                                }
                              >
                                <QrCode className="h-3.5 w-3.5" />
                                QR
                              </Button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                <div className="border-t border-slate-200 p-4">
                  <DocumentAttachmentsPanel
                    referenceType="GRN_INSPECTION"
                    referenceId={grn.id}
                    categories={['PHOTO']}
                    canUpload={canUpdate || canCreate}
                    title="Foto Inspeksi"
                  />
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Right: Chronological Log Timeline */}
        <div className="lg:col-span-4">
          <div className="rounded-lg border border-slate-200 bg-white p-4">
            <div className="mb-3 border-b border-slate-200 pb-2.5">
              <h2 className="text-sm font-semibold text-slate-900">Aktivitas</h2>
            </div>

            <ol className="relative ml-2.5 space-y-4 border-l border-slate-200 pl-4">
              {timelineEvents.map((ev) => (
                <li key={ev.id} className="relative">
                  <span
                    className={`absolute -left-[21px] top-1 flex h-2.5 w-2.5 rounded-full ring-4 ring-white ${
                      ev.tone === 'emerald'
                        ? 'bg-emerald-600'
                        : ev.tone === 'rose'
                          ? 'bg-rose-600'
                          : ev.tone === 'amber'
                            ? 'bg-amber-600'
                            : 'bg-slate-900'
                    }`}
                  />
                  <div className="flex flex-wrap items-center justify-between gap-1">
                    <span className="font-mono text-[11px] text-slate-500">
                      {formatDateTimeID(ev.timestamp)}
                    </span>
                    <Badge variant="outline">{ev.badge}</Badge>
                  </div>
                  <p className="mt-1 text-xs font-semibold text-slate-900">{ev.title}</p>
                  <p className="mt-0.5 text-xs text-slate-600">{ev.description}</p>
                  {ev.actor ? (
                    <p className="mt-0.5 text-[11px] text-slate-400">{ev.actor}</p>
                  ) : null}
                </li>
              ))}
            </ol>
          </div>
        </div>
      </div>

      {/* Modal Inspeksi & Approve QC */}
      <Dialog
        open={Boolean(inspectGrn)}
        onOpenChange={(open) => {
          if (!open) setInspectGrn(null);
        }}
        title={`Inspeksi QC · ${inspectGrn?.grnNumber ?? ''}`}
        description="Barang ditolak otomatis dipindahkan ke Gudang Karantina."
        maxWidthClassName="max-w-2xl"
      >
        {inspectGrn ? (
          <div className="space-y-4">
            <div className="space-y-2.5">
              {inspectGrn.items.map((it) => {
                const dec = inspectDecisions[it.id] ?? {
                  qtyAccepted: Number(it.qtyTally),
                  qtyRejected: 0,
                };
                return (
                  <div
                    key={it.id}
                    className="grid items-center gap-3 rounded-lg border border-slate-200 p-3 sm:grid-cols-12"
                  >
                    <div className="sm:col-span-6">
                      <p className="font-mono text-xs font-semibold text-slate-900">{it.item.sku}</p>
                      <p className="text-xs text-slate-500">
                        {it.item.name} · Tally: <strong>{formatNumberID(it.qtyTally)}</strong>
                      </p>
                    </div>
                    <div className="sm:col-span-3">
                      <Label className="text-xs">Diterima Baik</Label>
                      <Input
                        type="number"
                        min={0}
                        value={dec.qtyAccepted}
                        onChange={(e) => {
                          const acc = Number(e.target.value);
                          const rej = Math.max(0, Number(it.qtyTally) - acc);
                          setInspectDecisions((prev) => ({
                            ...prev,
                            [it.id]: { qtyAccepted: acc, qtyRejected: rej },
                          }));
                        }}
                      />
                    </div>
                    <div className="sm:col-span-3">
                      <Label className="text-xs">Ditolak</Label>
                      <Input
                        type="number"
                        min={0}
                        value={dec.qtyRejected}
                        onChange={(e) => {
                          const rej = Number(e.target.value);
                          const acc = Math.max(0, Number(it.qtyTally) - rej);
                          setInspectDecisions((prev) => ({
                            ...prev,
                            [it.id]: { qtyAccepted: acc, qtyRejected: rej },
                          }));
                        }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>

            <div>
              <Label>Catatan (wajib jika ditolak)</Label>
              <Textarea
                value={inspectNotes}
                onChange={(e) => setInspectNotes(e.target.value)}
                placeholder="Alasan penolakan..."
              />
            </div>

            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={() => setInspectGrn(null)}>
                Batal
              </Button>
              <Button
                onClick={() => inspectMutation.mutate(inspectGrn.id)}
                disabled={inspectMutation.isPending}
              >
                {inspectMutation.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
                Setujui QC
              </Button>
            </div>
          </div>
        ) : null}
      </Dialog>

      <BarcodeLabelDialog
        open={Boolean(labelData)}
        onOpenChange={(open) => {
          if (!open) setLabelData(null);
        }}
        code={labelData?.code ?? ''}
        title={labelData?.title ?? ''}
        subtitle={labelData?.subtitle}
        defaultFormat={labelData?.defaultFormat ?? 'qr'}
      />

      <BatchGrnLabelDialog
        open={Boolean(batchLabelGrn)}
        onOpenChange={(open) => {
          if (!open) setBatchLabelGrn(null);
        }}
        grnNumber={batchLabelGrn?.grnNumber ?? ''}
        rows={(batchLabelGrn?.items ?? []).map((it) => ({
          id: it.id,
          code: it.vinNo || it.item.sku,
          title: it.item.name,
          subtitle: `${batchLabelGrn?.grnNumber ?? ''} · Bin ${it.targetBin.code}${it.batchNo ? ` · Batch ${it.batchNo}` : ''}`,
          qtyReceived: Number(it.qtyAccepted) || Number(it.qtyTally) || 1,
        }))}
      />
    </div>
  );
}

export default function ReceivingDetailPage() {
  return (
    <React.Suspense
      fallback={
        <div className="flex items-center justify-center py-20 text-sm text-slate-500">
          <Loader2 className="mr-2 h-4 w-4 animate-spin" />
          Memuat GRN...
        </div>
      }
    >
      <ReceivingDetailContent />
    </React.Suspense>
  );
}
