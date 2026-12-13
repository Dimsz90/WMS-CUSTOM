'use client';

import * as React from 'react';
import Link from 'next/link';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { ColumnDef } from '@tanstack/react-table';
import { CheckCircle2, Eye, FileText, Loader2, Plus, Ship, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import {
  ClearanceStatusEnum,
  CustomsLaneEnum,
  PoTypeEnum,
  PurchaseStatusEnum,
  type ClearanceStatusValue,
  type CustomsLaneValue,
  type PoTypeValue,
  type PurchaseStatusValue,
} from '@wms/shared';
import { DataTable } from '@/components/shared/data-table';
import { DocumentAttachmentsPanel } from '@/components/shared/document-attachments';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { SearchableSelect } from '@/components/ui/searchable-select';
import { Select } from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { useAuth } from '@/hooks/use-auth';
import { apiClient, ApiError } from '@/lib/api-client';
import { formatCurrencyIDR, formatDateTimeID, formatNumberID } from '@/lib/utils';

interface VendorOption {
  id: string;
  code: string;
  name: string;
  isImport: boolean;
}

interface ItemOption {
  id: string;
  sku: string;
  name: string;
}

interface PurchaseItemRecord {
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
}

interface ImportClearanceRecord {
  id: string;
  blNo: string | null;
  pibNo: string | null;
  customsLane: CustomsLaneValue | null;
  sppbNo: string | null;
  clearanceStatus: ClearanceStatusValue;
}

interface PurchaseGrnSummary {
  id: string;
  grnNumber: string;
  inspectionStatus: 'PENDING' | 'PASSED' | 'PARTIAL_REJECT' | 'REJECTED';
  notes: string | null;
  createdAt: string;
  items: Array<{
    id: string;
    qtyTally: string | number;
    qtyAccepted: string | number;
    qtyRejected: string | number;
    item: { sku: string; name: string };
  }>;
}

interface PurchaseRecord {
  id: string;
  poNumber: string;
  supplierId: string;
  poType: PoTypeValue;
  currency: string;
  status: PurchaseStatusValue;
  notes: string | null;
  createdAt: string;
  supplier: VendorOption;
  items: PurchaseItemRecord[];
  importClearance: ImportClearanceRecord | null;
  goodsReceipts?: PurchaseGrnSummary[];
}

const STATUS_BADGE: Record<PurchaseStatusValue, 'default' | 'success' | 'warning' | 'secondary' | 'destructive'> = {
  DRAFT: 'default',
  APPROVED: 'secondary',
  PARTIAL_RECEIVED: 'warning',
  COMPLETED: 'success',
  CANCELLED: 'destructive',
};

const LANE_BADGE: Record<CustomsLaneValue, 'success' | 'warning' | 'destructive'> = {
  GREEN: 'success',
  YELLOW: 'warning',
  RED: 'destructive',
};

export default function PurchasingPage() {
  const queryClient = useQueryClient();
  const { hasPermission } = useAuth();
  const canCreate = hasPermission('purchasing:create');
  const canUpdate = hasPermission('purchasing:update');

  const [page, setPage] = React.useState(1);
  const limit = 20;
  const [search, setSearch] = React.useState('');
  const [statusFilter, setStatusFilter] = React.useState('');
  const [poTypeFilter, setPoTypeFilter] = React.useState('');

  const [createOpen, setCreateOpen] = React.useState(false);
  const [detailPo, setDetailPo] = React.useState<PurchaseRecord | null>(null);
  const [clearancePo, setClearancePo] = React.useState<PurchaseRecord | null>(null);

  // Create PO state
  const [supplierId, setSupplierId] = React.useState('');
  const [poType, setPoType] = React.useState<PoTypeValue>('LOCAL');
  const [notes, setNotes] = React.useState('');
  const [lineItems, setLineItems] = React.useState<Array<{ itemId: string; qtyOrdered: number; unitPrice: number }>>([
    { itemId: '', qtyOrdered: 1, unitPrice: 0 },
  ]);

  // Clearance state
  const [blNo, setBlNo] = React.useState('');
  const [pibNo, setPibNo] = React.useState('');
  const [customsLane, setCustomsLane] = React.useState<CustomsLaneValue>('GREEN');
  const [sppbNo, setSppbNo] = React.useState('');
  const [clearanceStatus, setClearanceStatus] = React.useState<ClearanceStatusValue>('DOCS_PENDING');

  const poQuery = useQuery({
    queryKey: ['purchases', { page, limit, search, statusFilter, poTypeFilter }],
    queryFn: () =>
      apiClient.getPaginated<PurchaseRecord>('/purchases', {
        page,
        limit,
        search: search || undefined,
        status: statusFilter || undefined,
        poType: poTypeFilter || undefined,
      }),
  });

  const vendorsQuery = useQuery({
    queryKey: ['vendors', 'all'],
    queryFn: () => apiClient.getPaginated<VendorOption>('/vendors', { page: 1, limit: 100 }),
  });

  const itemsQuery = useQuery({
    queryKey: ['items', 'all'],
    queryFn: () => apiClient.getPaginated<ItemOption>('/items', { page: 1, limit: 100 }),
  });

  const createMutation = useMutation({
    mutationFn: () =>
      apiClient.post<PurchaseRecord>('/purchases', {
        supplierId,
        poType,
        notes: notes || null,
        items: lineItems,
      }),
    onSuccess: () => {
      toast.success('Purchase Order (DRAFT) berhasil dibuat.');
      queryClient.invalidateQueries({ queryKey: ['purchases'] });
      setCreateOpen(false);
      setLineItems([{ itemId: '', qtyOrdered: 1, unitPrice: 0 }]);
      setNotes('');
    },
    onError: (err) => toast.error(err instanceof ApiError ? err.message : 'Gagal membuat PO.'),
  });

  const approveMutation = useMutation({
    mutationFn: (id: string) => apiClient.post<PurchaseRecord>(`/purchases/${id}/approve`),
    onSuccess: () => {
      toast.success('Purchase Order berhasil di-approve.');
      queryClient.invalidateQueries({ queryKey: ['purchases'] });
      setDetailPo(null);
    },
    onError: (err) => toast.error(err instanceof ApiError ? err.message : 'Gagal approve PO.'),
  });

  const clearanceMutation = useMutation({
    mutationFn: (id: string) =>
      apiClient.put(`/purchases/${id}/clearance`, {
        blNo: blNo || null,
        pibNo: pibNo || null,
        customsLane,
        sppbNo: sppbNo || null,
        clearanceStatus,
      }),
    onSuccess: () => {
      toast.success('Dokumen Import Clearance berhasil diperbarui.');
      queryClient.invalidateQueries({ queryKey: ['purchases'] });
      setClearancePo(null);
    },
    onError: (err) => toast.error(err instanceof ApiError ? err.message : 'Gagal memperbarui clearance.'),
  });

  const openClearanceModal = (po: PurchaseRecord) => {
    setClearancePo(po);
    setBlNo(po.importClearance?.blNo ?? '');
    setPibNo(po.importClearance?.pibNo ?? '');
    setCustomsLane(po.importClearance?.customsLane ?? 'GREEN');
    setSppbNo(po.importClearance?.sppbNo ?? '');
    setClearanceStatus(po.importClearance?.clearanceStatus ?? 'DOCS_PENDING');
  };

  const columns: ColumnDef<PurchaseRecord>[] = [
    {
      accessorKey: 'poNumber',
      header: 'No. PO',
      cell: ({ row }) => (
        <div>
          <p className="font-mono font-semibold text-slate-900">{row.original.poNumber}</p>
          <p className="text-xs text-slate-500">{formatDateTimeID(row.original.createdAt)}</p>
        </div>
      ),
    },
    {
      id: 'supplier',
      header: 'Vendor / Pemasok',
      cell: ({ row }) => (
        <div>
          <p className="font-medium text-slate-900">{row.original.supplier.name}</p>
          <p className="text-xs text-slate-500">{row.original.supplier.code}</p>
        </div>
      ),
    },
    {
      accessorKey: 'poType',
      header: 'Tipe',
      cell: ({ row }) => <Badge variant="secondary">{row.original.poType}</Badge>,
    },
    {
      id: 'totalAmount',
      header: 'Nilai PO (IDR)',
      cell: ({ row }) => {
        const total = row.original.items.reduce(
          (sum, it) => sum + Number(it.qtyOrdered) * Number(it.unitPrice),
          0,
        );
        return <span className="font-medium text-slate-900">{formatCurrencyIDR(total)}</span>;
      },
    },
    {
      id: 'clearance',
      header: 'Bea Cukai',
      cell: ({ row }) => {
        if (row.original.poType === 'LOCAL') return <span className="text-xs text-slate-400">Lokal</span>;
        const cl = row.original.importClearance;
        if (!cl) return <Badge variant="warning">Belum Ada</Badge>;
        return (
          <div className="flex flex-col gap-1">
            <Badge variant={cl.clearanceStatus === 'SPPB_RELEASED' ? 'success' : 'warning'}>
              {cl.clearanceStatus}
            </Badge>
            {cl.customsLane ? <Badge variant={LANE_BADGE[cl.customsLane]}>Jalur {cl.customsLane}</Badge> : null}
          </div>
        );
      },
    },
    {
      accessorKey: 'status',
      header: 'Status',
      cell: ({ row }) => {
        const po = row.original;
        const partialItems = po.items.filter(
          (it) => Number(it.qtyReceived) < Number(it.qtyOrdered),
        );
        const partialSkuSet = new Set(partialItems.map((it) => it.item.sku));
        const activeRejectGrn = (po.goodsReceipts ?? []).find(
          (g) =>
            (g.inspectionStatus === 'PARTIAL_REJECT' || g.inspectionStatus === 'REJECTED') &&
            g.items.some((gi) => Number(gi.qtyRejected) > 0 && partialSkuSet.has(gi.item.sku)),
        );
        return (
          <div className="space-y-1">
            <Badge variant={STATUS_BADGE[po.status]}>{po.status}</Badge>
            {po.status === 'PARTIAL_RECEIVED' ? (
              <div className="space-y-0.5 text-[11px] text-zinc-700">
                {partialItems.map((it) => {
                  const rec = Number(it.qtyReceived);
                  const ord = Number(it.qtyOrdered);
                  return (
                    <p key={it.id} className="font-mono">
                      {it.item.sku}: {formatNumberID(rec)}/{formatNumberID(ord)}{' '}
                      <span className="font-semibold text-amber-800">
                        (sisa {formatNumberID(ord - rec)})
                      </span>
                    </p>
                  );
                })}
                {activeRejectGrn?.notes ? (
                  <p className="max-w-[230px] text-[11px] text-red-700">
                    Reject belum diganti ({activeRejectGrn.grnNumber}): {activeRejectGrn.notes}
                  </p>
                ) : null}
              </div>
            ) : null}
          </div>
        );
      },
    },
    {
      id: 'actions',
      header: 'Aksi',
      cell: ({ row }) => (
        <div className="flex items-center gap-1.5">
          <Link href={`/purchasing/detail?id=${row.original.id}`}>
            <Button variant="outline" size="sm">
              <Eye className="h-3.5 w-3.5" />
              Detail
            </Button>
          </Link>
          {canUpdate && row.original.poType !== 'LOCAL' ? (
            <Button variant="outline" size="sm" onClick={() => openClearanceModal(row.original)}>
              <Ship className="h-3.5 w-3.5" />
              Clearance
            </Button>
          ) : null}
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Purchasing & Import Clearance</h1>
          <p className="text-sm text-slate-500">
            Kelola Purchase Order (Lokal, Impor, CKD/SKD), persetujuan PO, dan status PIB/SPPB Bea Cukai.
          </p>
        </div>
        {canCreate ? (
          <Button onClick={() => setCreateOpen(true)}>
            <Plus className="h-4 w-4" />
            Buat PO Baru
          </Button>
        ) : null}
      </div>

      <DataTable
        columns={columns}
        data={poQuery.data?.data ?? []}
        meta={poQuery.data?.meta}
        isLoading={poQuery.isLoading}
        isError={poQuery.isError}
        errorMessage={poQuery.error instanceof ApiError ? poQuery.error.message : undefined}
        onRetry={() => poQuery.refetch()}
        search={search}
        onSearchChange={(val) => {
          setSearch(val);
          setPage(1);
        }}
        searchPlaceholder="Cari No. PO atau nama vendor..."
        page={page}
        onPageChange={setPage}
        filters={
          <div className="flex flex-wrap gap-2">
            <Select
              value={poTypeFilter}
              onChange={(e) => {
                setPoTypeFilter(e.target.value);
                setPage(1);
              }}
              className="w-36"
            >
              <option value="">Semua Tipe</option>
              {PoTypeEnum.options.map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </Select>
            <Select
              value={statusFilter}
              onChange={(e) => {
                setStatusFilter(e.target.value);
                setPage(1);
              }}
              className="w-44"
            >
              <option value="">Semua Status</option>
              {PurchaseStatusEnum.options.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </Select>
          </div>
        }
      />

      {/* Modal Buat PO */}
      <Dialog
        open={createOpen}
        onOpenChange={setCreateOpen}
        title="Buat Purchase Order Baru"
        description="Mata uang default adalah IDR sesuai kebijakan sistem."
        maxWidthClassName="max-w-2xl"
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            createMutation.mutate();
          }}
          className="space-y-4"
        >
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <Label>Vendor / Pemasok</Label>
              <SearchableSelect
                value={supplierId}
                onChange={setSupplierId}
                placeholder="Pilih Vendor..."
                searchPlaceholder="Cari kode atau nama vendor..."
                required
                options={(vendorsQuery.data?.data ?? []).map((v) => ({
                  value: v.id,
                  label: `${v.code} — ${v.name}`,
                  sublabel: v.isImport ? 'Vendor Impor' : 'Vendor Lokal',
                }))}
              />
            </div>
            <div>
              <Label>Tipe PO</Label>
              <Select value={poType} onChange={(e) => setPoType(e.target.value as PoTypeValue)}>
                {PoTypeEnum.options.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </Select>
            </div>
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <Label>Daftar Item Pesanan</Label>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setLineItems((prev) => [...prev, { itemId: '', qtyOrdered: 1, unitPrice: 0 }])}
              >
                <Plus className="h-3.5 w-3.5" />
                Tambah Baris
              </Button>
            </div>
            {lineItems.map((line, idx) => (
              <div key={idx} className="grid grid-cols-12 items-end gap-2 rounded-lg border border-slate-200 p-2.5">
                <div className="col-span-12 sm:col-span-6">
                  <Label className="text-xs">Item / SKU</Label>
                  <SearchableSelect
                    value={line.itemId}
                    onChange={(val) => {
                      const next = [...lineItems];
                      next[idx].itemId = val;
                      setLineItems(next);
                    }}
                    placeholder="Pilih Item..."
                    searchPlaceholder="Cari SKU atau nama item..."
                    required
                    options={(itemsQuery.data?.data ?? []).map((it) => ({
                      value: it.id,
                      label: `${it.sku} — ${it.name}`,
                    }))}
                  />
                </div>
                <div className="col-span-5 sm:col-span-2">
                  <Label className="text-xs">Qty</Label>
                  <Input
                    type="number"
                    min="0.001"
                    step="any"
                    value={line.qtyOrdered}
                    onChange={(e) => {
                      const next = [...lineItems];
                      next[idx].qtyOrdered = Number(e.target.value);
                      setLineItems(next);
                    }}
                    required
                  />
                </div>
                <div className="col-span-5 sm:col-span-3">
                  <Label className="text-xs">Harga (IDR)</Label>
                  <Input
                    type="number"
                    min="0"
                    step="any"
                    value={line.unitPrice}
                    onChange={(e) => {
                      const next = [...lineItems];
                      next[idx].unitPrice = Number(e.target.value);
                      setLineItems(next);
                    }}
                    required
                  />
                </div>
                <div className="col-span-2 sm:col-span-1">
                  {lineItems.length > 1 ? (
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() => setLineItems((prev) => prev.filter((_, i) => i !== idx))}
                    >
                      <Trash2 className="h-4 w-4 text-red-500" />
                    </Button>
                  ) : null}
                </div>
              </div>
            ))}
          </div>

          <div>
            <Label>Catatan</Label>
            <Textarea value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Catatan PO (opsional)..." />
          </div>

          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setCreateOpen(false)}>
              Batal
            </Button>
            <Button type="submit" disabled={createMutation.isPending}>
              {createMutation.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
              Simpan PO (Draft)
            </Button>
          </div>
        </form>
      </Dialog>

      {/* Modal Detail PO */}
      <Dialog
        open={Boolean(detailPo)}
        onOpenChange={(open) => {
          if (!open) setDetailPo(null);
        }}
        title={`Detail PO ${detailPo?.poNumber ?? ''}`}
        maxWidthClassName="max-w-2xl"
      >
        {detailPo ? (
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-3 rounded-lg bg-slate-50 p-3 text-sm">
              <div>
                <p className="text-xs text-slate-500">Vendor</p>
                <p className="font-semibold text-slate-900">{detailPo.supplier.name}</p>
              </div>
              <div>
                <p className="text-xs text-slate-500">Status</p>
                <Badge variant={STATUS_BADGE[detailPo.status]}>{detailPo.status}</Badge>
              </div>
            </div>

            <div className="overflow-x-auto rounded-lg border border-slate-200">
              <table className="w-full text-left text-sm">
                <thead className="bg-zinc-50 text-xs uppercase text-zinc-700">
                  <tr>
                    <th className="px-3 py-2">Item</th>
                    <th className="px-3 py-2 text-right">Order</th>
                    <th className="px-3 py-2 text-right">Diterima</th>
                    <th className="px-3 py-2 text-right">Sisa</th>
                    <th className="px-3 py-2 text-right">Harga Satuan</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-200">
                  {detailPo.items.map((it) => {
                    const ordered = Number(it.qtyOrdered);
                    const received = Number(it.qtyReceived);
                    const remaining = Math.max(0, ordered - received);
                    return (
                      <tr key={it.id} className={remaining > 0 && received > 0 ? 'bg-amber-50/50' : ''}>
                        <td className="px-3 py-2">
                          <p className="font-medium text-zinc-950">{it.item.name}</p>
                          <p className="font-mono text-xs text-zinc-600">{it.item.sku}</p>
                        </td>
                        <td className="px-3 py-2 text-right">
                          {formatNumberID(ordered)} {it.item.uom.code}
                        </td>
                        <td className="px-3 py-2 text-right font-semibold text-emerald-700">
                          {formatNumberID(received)}
                        </td>
                        <td className="px-3 py-2 text-right">
                          {remaining > 0 ? (
                            <Badge variant="warning">Sisa {formatNumberID(remaining)}</Badge>
                          ) : (
                            <Badge variant="success">Lengkap</Badge>
                          )}
                        </td>
                        <td className="px-3 py-2 text-right">{formatCurrencyIDR(it.unitPrice)}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {(detailPo.goodsReceipts ?? []).length > 0 ? (
              <div className="space-y-2 rounded-md border border-zinc-200 bg-zinc-50 p-3">
                <p className="text-xs font-bold uppercase tracking-wider text-zinc-700">
                  Riwayat Penerimaan (GRN) &amp; Keterangan
                </p>
                <div className="space-y-2">
                  {(detailPo.goodsReceipts ?? []).map((grn) => (
                    <div key={grn.id} className="rounded border border-zinc-200 bg-white p-2.5 text-xs">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-mono font-bold text-zinc-950">{grn.grnNumber}</span>
                        <Badge
                          variant={
                            grn.inspectionStatus === 'PASSED'
                              ? 'success'
                              : grn.inspectionStatus === 'REJECTED'
                                ? 'destructive'
                                : 'warning'
                          }
                        >
                          {grn.inspectionStatus}
                        </Badge>
                      </div>
                      <div className="mt-1.5 space-y-0.5 text-zinc-700">
                        {grn.items.map((gi) => (
                          <p key={gi.id} className="font-mono text-[11px]">
                            • {gi.item.sku} ({gi.item.name}):{' '}
                            <span className="font-semibold text-emerald-700">
                              +{formatNumberID(gi.qtyAccepted)} diterima
                            </span>
                            {Number(gi.qtyRejected) > 0 ? (
                              <span className="ml-1.5 font-semibold text-red-700">
                                / {formatNumberID(gi.qtyRejected)} ditolak
                              </span>
                            ) : null}
                          </p>
                        ))}
                      </div>
                      {grn.notes ? (
                        <p className="mt-1.5 rounded bg-amber-50 px-2 py-1 text-[11px] font-medium text-amber-950 border border-amber-200">
                          Alasan / Catatan: {grn.notes}
                        </p>
                      ) : null}
                    </div>
                  ))}
                </div>
              </div>
            ) : null}

            <div className="flex justify-end gap-2">
              {canUpdate && detailPo.status === 'DRAFT' ? (
                <Button onClick={() => approveMutation.mutate(detailPo.id)} disabled={approveMutation.isPending}>
                  {approveMutation.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <CheckCircle2 className="h-4 w-4" />}
                  Approve PO
                </Button>
              ) : null}
              <Button variant="outline" onClick={() => setDetailPo(null)}>
                Tutup
              </Button>
            </div>
          </div>
        ) : null}
      </Dialog>

      {/* Modal Import Clearance */}
      <Dialog
        open={Boolean(clearancePo)}
        onOpenChange={(open) => {
          if (!open) setClearancePo(null);
        }}
        title={`Import Clearance — ${clearancePo?.poNumber ?? ''}`}
        description="Perbarui dokumen PIB, jalur Bea Cukai (Hijau/Kuning/Merah), dan SPPB."
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (clearancePo) clearanceMutation.mutate(clearancePo.id);
          }}
          className="space-y-4"
        >
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <Label>No. Bill of Lading (BL)</Label>
              <Input value={blNo} onChange={(e) => setBlNo(e.target.value)} placeholder="BL-..." />
            </div>
            <div>
              <Label>No. PIB</Label>
              <Input value={pibNo} onChange={(e) => setPibNo(e.target.value)} placeholder="PIB-..." />
            </div>
            <div>
              <Label>Jalur Bea Cukai</Label>
              <Select value={customsLane} onChange={(e) => setCustomsLane(e.target.value as CustomsLaneValue)}>
                {CustomsLaneEnum.options.map((lane) => (
                  <option key={lane} value={lane}>
                    {lane}
                  </option>
                ))}
              </Select>
            </div>
            <div>
              <Label>No. SPPB</Label>
              <Input value={sppbNo} onChange={(e) => setSppbNo(e.target.value)} placeholder="SPPB-..." />
            </div>
          </div>
          <div>
            <Label>Status Clearance</Label>
            <Select
              value={clearanceStatus}
              onChange={(e) => setClearanceStatus(e.target.value as ClearanceStatusValue)}
            >
              {ClearanceStatusEnum.options.map((st) => (
                <option key={st} value={st}>
                  {st}
                </option>
              ))}
            </Select>
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setClearancePo(null)}>
              Batal
            </Button>
            <Button type="submit" disabled={clearanceMutation.isPending}>
              {clearanceMutation.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <FileText className="h-4 w-4" />}
              Simpan Clearance
            </Button>
          </div>
        </form>
        {clearancePo?.importClearance ? (
          <div className="mt-4">
            <DocumentAttachmentsPanel
              referenceType="CLEARANCE"
              referenceId={clearancePo.importClearance.id}
              categories={['PI', 'CI', 'BL', 'PL', 'PIB', 'BILLING_DJBC', 'SPPB']}
              canUpload={canUpdate}
              title="Dokumen Bea Cukai (PI, CI, B/L, PL, PIB, Billing DJBC, SPPB)"
            />
          </div>
        ) : (
          <p className="mt-3 text-[11px] text-zinc-600">
            Simpan data clearance terlebih dahulu untuk mengunggah lampiran dokumen Bea Cukai.
          </p>
        )}
      </Dialog>
    </div>
  );
}
