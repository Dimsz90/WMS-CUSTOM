'use client';

import * as React from 'react';
import Link from 'next/link';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { ColumnDef } from '@tanstack/react-table';
import { ClipboardCheck, Eye, Loader2, Plus, Printer, QrCode, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import {
  InspectionStatusEnum,
  type InspectionStatusValue,
} from '@wms/shared';
import { BarcodeLabelDialog } from '@/components/shared/barcode-label-dialog';
import { BarcodeScanInput } from '@/components/shared/barcode-scanner';
import { DataTable } from '@/components/shared/data-table';
import { DocumentAttachmentsPanel } from '@/components/shared/document-attachments';
import { AsyncSearchableSelect } from '@/components/ui/async-searchable-select';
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
  purchase: {
    id: string;
    poNumber: string;
    poType: string;
    status: string;
    supplier: { code: string; name: string };
    items?: Array<{
      id: string;
      itemId: string;
      qtyOrdered: string | number;
      qtyReceived: string | number;
      item: { sku: string; name: string };
    }>;
  };
  warehouse: { id: string; code: string; name: string };
  items: GrnItemRecord[];
}

interface ApprovedPoOption {
  id: string;
  poNumber: string;
  status: string;
  supplier: { id: string; code?: string; name: string };
  items: Array<{
    id: string;
    itemId: string;
    qtyOrdered: string | number;
    qtyReceived: string | number;
    item: { sku: string; barcode?: string | null; name: string; trackingMode: string };
  }>;
}

interface VendorOption {
  id: string;
  code: string;
  name: string;
}

interface TallyDraftRow {
  key: string;
  purchaseItemId: string;
  qtyTally: number;
  batchNo: string;
  vinNo: string;
  targetBinId: string;
}

interface WarehouseOption {
  id: string;
  code: string;
  name: string;
}

interface BinOption {
  id: string;
  code: string;
  warehouseId: string;
}

const INSPECTION_BADGE: Record<InspectionStatusValue, 'warning' | 'success' | 'secondary' | 'destructive'> = {
  PENDING: 'warning',
  PASSED: 'success',
  PARTIAL_REJECT: 'secondary',
  REJECTED: 'destructive',
};

export default function ReceivingPage() {
  const queryClient = useQueryClient();
  const { hasPermission } = useAuth();
  const canCreate = hasPermission('receiving:create');
  const canUpdate = hasPermission('receiving:update');

  const [detailPoId, setDetailPoId] = React.useState<string | null>(null);
  const [page, setPage] = React.useState(1);
  const limit = 20;
  const [search, setSearch] = React.useState('');
  const [statusFilter, setStatusFilter] = React.useState('');

  React.useEffect(() => {
    const q = new URLSearchParams(window.location.search).get('search');
    if (q) setSearch(q);
  }, []);

  const [createOpen, setCreateOpen] = React.useState(false);
  const [selectedVendorId, setSelectedVendorId] = React.useState('');
  const [selectedPoId, setSelectedPoId] = React.useState('');
  const [warehouseId, setWarehouseId] = React.useState('');
  const [defaultBinId, setDefaultBinId] = React.useState('');
  const [tallyRows, setTallyRows] = React.useState<TallyDraftRow[]>([]);

  const [inspectGrn, setInspectGrn] = React.useState<GrnRecord | null>(null);
  const [decisions, setDecisions] = React.useState<Record<string, { accepted: number; rejected: number }>>({});
  const [inspectNotes, setInspectNotes] = React.useState('');
  const [qrLabelTarget, setQrLabelTarget] = React.useState<{
    code: string;
    title: string;
    subtitle: string;
  } | null>(null);

  const grnQuery = useQuery({
    queryKey: ['goods-receipts', { page, limit, search, statusFilter }],
    queryFn: () =>
      apiClient.getPaginated<GrnRecord>('/goods-receipts', {
        page,
        limit,
        search: search || undefined,
        inspectionStatus: statusFilter || undefined,
      }),
  });

  const posQuery = useQuery({
    queryKey: ['purchases', 'approved', selectedVendorId],
    queryFn: () =>
      apiClient.getPaginated<ApprovedPoOption>('/purchases', {
        page: 1,
        limit: 100,
        supplierId: selectedVendorId || undefined,
      }),
    enabled: createOpen,
  });

  const warehousesQuery = useQuery({
    queryKey: ['warehouses', 'all'],
    queryFn: () => apiClient.getPaginated<WarehouseOption>('/warehouses', { page: 1, limit: 100 }),
    enabled: createOpen,
  });

  const binsQuery = useQuery({
    queryKey: ['warehouse-bins', warehouseId],
    queryFn: () =>
      apiClient.getPaginated<BinOption>('/warehouse-bins', {
        page: 1,
        limit: 100,
        warehouseId: warehouseId || undefined,
      }),
    enabled: createOpen && Boolean(warehouseId),
  });

  const receivablePos = React.useMemo(() => {
    return (posQuery.data?.data ?? []).filter(
      (p) =>
        (p.status === 'APPROVED' || p.status === 'PARTIAL_RECEIVED') &&
        p.items.some((pi) => Number(pi.qtyOrdered) - Number(pi.qtyReceived) > 0),
    );
  }, [posQuery.data]);

  const selectedPo = React.useMemo(
    () => receivablePos.find((p) => p.id === selectedPoId) ?? null,
    [receivablePos, selectedPoId],
  );

  const remainingPoItems = React.useMemo(() => {
    if (!selectedPo) return [];
    return selectedPo.items.filter((pi) => Number(pi.qtyOrdered) - Number(pi.qtyReceived) > 0);
  }, [selectedPo]);

  const handleScanInReceiving = React.useCallback(
    (code: string) => {
      if (!selectedPo) {
        toast.error('Pilih Vendor & PO aktif terlebih dahulu sebelum scan.');
        return;
      }
      const normalized = code.trim().toLowerCase();

      // 1. STRICT: Only allow items that exist in remainingPoItems of the selected PO
      const matchedItem = remainingPoItems.find(
        (pi) =>
          pi.item.sku.toLowerCase() === normalized ||
          (pi.item.barcode && pi.item.barcode.toLowerCase() === normalized),
      );
      if (matchedItem) {
        const rem = Math.max(0, Number(matchedItem.qtyOrdered) - Number(matchedItem.qtyReceived));
        setTallyRows((prev) => {
          const existingIdx = prev.findIndex((r) => r.purchaseItemId === matchedItem.id);
          if (existingIdx !== -1 && matchedItem.item.trackingMode !== 'SERIAL_VIN') {
            const cur = prev[existingIdx];
            if (cur.qtyTally >= rem) {
              toast.warning(
                `Qty tally ${matchedItem.item.sku} sudah mencapai batas sisa PO (${formatNumberID(rem)}).`,
              );
              return prev;
            }
            const next = [...prev];
            next[existingIdx] = { ...cur, qtyTally: Math.min(rem, cur.qtyTally + 1) };
            toast.success(
              `${matchedItem.item.sku} +1 (Tally: ${formatNumberID(next[existingIdx].qtyTally)} / Sisa PO: ${formatNumberID(rem)})`,
            );
            return next;
          }
          const added: TallyDraftRow = {
            key: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            purchaseItemId: matchedItem.id,
            qtyTally: 1,
            batchNo: '',
            vinNo: '',
            targetBinId: defaultBinId,
          };
          toast.success(
            `Masuk ke daftar tally: ${matchedItem.item.sku} (Sisa PO: ${formatNumberID(rem)})`,
          );
          return [...prev, added];
        });
        return;
      }

      // 2. Check if scanned code matches a Bin code in selected warehouse
      const matchedBin = (binsQuery.data?.data ?? []).find(
        (b) => b.code.toLowerCase() === normalized,
      );
      if (matchedBin) {
        setDefaultBinId(matchedBin.id);
        setTallyRows((prev) =>
          prev.map((r) => (r.targetBinId ? r : { ...r, targetBinId: matchedBin.id })),
        );
        toast.success(`Bin putaway dipilih: ${matchedBin.code}`);
        return;
      }

      toast.error(
        `Ditolak! Kode "${code}" tidak terdaftar di PO ${selectedPo.poNumber}. Hanya item pada PO ini yang dapat diterima.`,
      );
    },
    [selectedPo, remainingPoItems, binsQuery.data, defaultBinId],
  );

  const createMutation = useMutation({
    mutationFn: () => {
      if (!selectedPoId) throw new Error('Pilih PO aktif terlebih dahulu.');
      if (!warehouseId) throw new Error('Pilih Gudang penerima terlebih dahulu.');
      const validRows = tallyRows.filter((r) => r.purchaseItemId && r.qtyTally > 0);
      if (validRows.length === 0) {
        throw new Error('Scan atau tambahkan minimal 1 item dari PO ini terlebih dahulu.');
      }
      for (const r of validRows) {
        const bin = r.targetBinId || defaultBinId;
        if (!bin) throw new Error('Pilih Bin Putaway untuk setiap baris item.');
      }
      return apiClient.post<GrnRecord>('/goods-receipts', {
        purchaseId: selectedPoId,
        warehouseId,
        items: validRows.map((r) => ({
          purchaseItemId: r.purchaseItemId,
          qtyTally: r.qtyTally,
          batchNo: r.batchNo.trim(),
          vinNo: r.vinNo.trim(),
          targetBinId: r.targetBinId || defaultBinId,
        })),
      });
    },
    onSuccess: () => {
      toast.success('Draft Penerimaan Barang (GRN) berhasil dibuat. Silakan lanjut Inspeksi QC.');
      queryClient.invalidateQueries({ queryKey: ['goods-receipts'] });
      queryClient.invalidateQueries({ queryKey: ['purchases'] });
      setCreateOpen(false);
      setSelectedVendorId('');
      setSelectedPoId('');
      setDefaultBinId('');
      setTallyRows([]);
    },
    onError: (err) =>
      toast.error(
        err instanceof ApiError
          ? err.message
          : err instanceof Error
            ? err.message
            : 'Gagal membuat GRN.',
      ),
  });

  const inspectMutation = useMutation({
    mutationFn: (id: string) => {
      const grn = inspectGrn!;
      const payloadItems = grn.items.map((it) => ({
        grnItemId: it.id,
        qtyAccepted: decisions[it.id]?.accepted ?? Number(it.qtyTally),
        qtyRejected: decisions[it.id]?.rejected ?? 0,
      }));
      const hasRejected = payloadItems.some((it) => it.qtyRejected > 0);
      if (hasRejected && !inspectNotes.trim()) {
        throw new Error('Alasan penolakan wajib diisi jika ada barang yang ditolak.');
      }
      return apiClient.post(`/goods-receipts/${id}/inspect`, {
        notes: inspectNotes.trim() || null,
        items: payloadItems,
      });
    },
    onSuccess: () => {
      toast.success('Inspeksi GRN selesai & stok gudang telah diperbarui.');
      queryClient.invalidateQueries({ queryKey: ['goods-receipts'] });
      queryClient.invalidateQueries({ queryKey: ['purchases'] });
      queryClient.invalidateQueries({ queryKey: ['stock-balances'] });
      setInspectGrn(null);
      setInspectNotes('');
    },
    onError: (err) =>
      toast.error(err instanceof ApiError || err instanceof Error ? err.message : 'Gagal memproses inspeksi GRN.'),
  });

  const openInspectModal = (grn: GrnRecord) => {
    const initial: Record<string, { accepted: number; rejected: number }> = {};
    grn.items.forEach((it) => {
      initial[it.id] = { accepted: Number(it.qtyTally), rejected: 0 };
    });
    setDecisions(initial);
    setInspectNotes(grn.notes ?? '');
    setInspectGrn(grn);
  };

  const groupedByPo = React.useMemo(() => {
    const map = new Map<
      string,
      {
        purchase: GrnRecord['purchase'];
        warehouseName: string;
        latestDate: string;
        grns: GrnRecord[];
      }
    >();
    for (const grn of grnQuery.data?.data ?? []) {
      const existing = map.get(grn.purchaseId);
      if (existing) {
        existing.grns.push(grn);
      } else {
        map.set(grn.purchaseId, {
          purchase: grn.purchase,
          warehouseName: grn.warehouse.name,
          latestDate: grn.createdAt,
          grns: [grn],
        });
      }
    }
    return Array.from(map.values()).map((group) => ({
      ...group,
      grns: [...group.grns].sort(
        (a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime(),
      ),
    }));
  }, [grnQuery.data]);

  const activePoGroup = React.useMemo(
    () => groupedByPo.find((g) => g.purchase.id === detailPoId) ?? null,
    [groupedByPo, detailPoId],
  );

  const poColumns: ColumnDef<(typeof groupedByPo)[number]>[] = [
    {
      id: 'po',
      header: 'No. PO & Vendor',
      cell: ({ row }) => (
        <div>
          <p className="font-mono font-bold text-zinc-950">{row.original.purchase.poNumber}</p>
          <p className="text-xs text-zinc-600">{row.original.purchase.supplier.name}</p>
        </div>
      ),
    },
    {
      id: 'warehouse',
      header: 'Gudang Tujuan',
      cell: ({ row }) => (
        <div>
          <p className="font-medium text-zinc-900">{row.original.warehouseName}</p>
          <p className="text-[11px] text-zinc-500">Update: {formatDateTimeID(row.original.latestDate)}</p>
        </div>
      ),
    },
    {
      id: 'progress',
      header: 'Progres Penerimaan',
      cell: ({ row }) => {
        const poItems = row.original.purchase.items ?? [];
        if (poItems.length === 0) {
          return <Badge variant="secondary">{row.original.grns.length} GRN</Badge>;
        }
        return (
          <div className="flex flex-wrap gap-1.5">
            {poItems.map((pi) => {
              const ord = Number(pi.qtyOrdered);
              const rec = Number(pi.qtyReceived);
              const rem = Math.max(0, ord - rec);
              return (
                <span
                  key={pi.id}
                  className={`inline-flex items-center gap-1 rounded border px-1.5 py-0.5 font-mono text-[11px] ${
                    rem === 0
                      ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
                      : 'border-amber-200 bg-amber-50 text-amber-950'
                  }`}
                >
                  <span className="font-bold">{pi.item.sku}</span>
                  <span>
                    {formatNumberID(rec)}/{formatNumberID(ord)}
                  </span>
                </span>
              );
            })}
          </div>
        );
      },
    },
    {
      id: 'status',
      header: 'Status PO & GRN',
      cell: ({ row }) => {
        const pendingCount = row.original.grns.filter((g) => g.inspectionStatus === 'PENDING').length;
        return (
          <div className="flex flex-wrap items-center gap-1.5">
            <Badge variant={row.original.purchase.status === 'COMPLETED' ? 'success' : 'warning'}>
              {row.original.purchase.status}
            </Badge>
            <Badge variant="secondary">{row.original.grns.length} GRN</Badge>
            {pendingCount > 0 ? <Badge variant="destructive">{pendingCount} Pending QC</Badge> : null}
          </div>
        );
      },
    },
    {
      id: 'actions',
      header: 'Aksi',
      cell: ({ row }) => {
        const poItems = row.original.purchase.items ?? [];
        const hasRemaining = poItems.some((pi) => Number(pi.qtyOrdered) > Number(pi.qtyReceived));
        return (
          <div className="flex items-center gap-1.5">
            <Link href={`/receiving/detail?poId=${row.original.purchase.id}`}>
              <Button variant="outline" size="sm">
                <Eye className="h-3.5 w-3.5" />
                Detail &amp; Log
              </Button>
            </Link>
            {canCreate && hasRemaining ? (
              <Button
                size="sm"
                onClick={() => {
                  setSelectedPoId(row.original.purchase.id);
                  setTallyRows([]);
                  setCreateOpen(true);
                }}
              >
                <Plus className="h-3.5 w-3.5" />
                Terima Sisa
              </Button>
            ) : null}
          </div>
        );
      },
    },
  ];

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl font-bold text-zinc-950">Receiving &amp; Inspeksi (GRN / LPB)</h1>
          <p className="text-xs text-zinc-600">
            Ringkasan penerimaan per PO. Klik <strong>Detail &amp; Log</strong> untuk melihat riwayat GRN, inspeksi QC, dan cetak QR.
          </p>
        </div>
        {canCreate ? (
          <Button onClick={() => setCreateOpen(true)}>
            <Plus className="h-4 w-4" />
            Terima Barang (GRN)
          </Button>
        ) : null}
      </div>

      <DataTable
        columns={poColumns}
        data={groupedByPo}
        meta={{
          page,
          limit,
          total: groupedByPo.length,
          totalPages: Math.max(1, Math.ceil(groupedByPo.length / limit)),
        }}
        isLoading={grnQuery.isLoading}
        isError={grnQuery.isError}
        onRetry={() => grnQuery.refetch()}
        search={search}
        onSearchChange={(v) => {
          setSearch(v);
          setPage(1);
        }}
        searchPlaceholder="Cari No. PO atau No. GRN..."
        page={page}
        onPageChange={setPage}
        filters={
          <Select
            value={statusFilter}
            onChange={(e) => {
              setStatusFilter(e.target.value);
              setPage(1);
            }}
            className="w-44"
          >
            <option value="">Semua Status GRN</option>
            {InspectionStatusEnum.options.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </Select>
        }
      />

      {/* Modal Detail & Timeline Log Penerimaan PO */}
      <Dialog
        open={Boolean(activePoGroup)}
        onOpenChange={(open) => {
          if (!open) setDetailPoId(null);
        }}
        title={`Detail & Log Penerimaan — ${activePoGroup?.purchase.poNumber ?? ''}`}
        description={
          activePoGroup
            ? `${activePoGroup.purchase.supplier.name} · ${activePoGroup.warehouseName}`
            : undefined
        }
        maxWidthClassName="max-w-3xl"
      >
        {activePoGroup ? (
          (() => {
            const poItems = activePoGroup.purchase.items ?? [];
            const remainingMap = new Map(
              poItems.map((pi) => [pi.itemId, Math.max(0, Number(pi.qtyOrdered) - Number(pi.qtyReceived))]),
            );
            const hasRemaining = poItems.some((pi) => Number(pi.qtyOrdered) > Number(pi.qtyReceived));

            return (
              <div className="space-y-5">
                {/* 1. Ringkasan Progres PO */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <h3 className="text-xs font-bold uppercase tracking-wider text-zinc-700">
                      Ringkasan Progres Item PO
                    </h3>
                    <div className="flex items-center gap-2">
                      <Badge variant={activePoGroup.purchase.status === 'COMPLETED' ? 'success' : 'warning'}>
                        {activePoGroup.purchase.status}
                      </Badge>
                      {canCreate && hasRemaining ? (
                        <Button
                          size="sm"
                          onClick={() => {
                            setSelectedPoId(activePoGroup.purchase.id);
                            setTallyRows([]);
                            setDetailPoId(null);
                            setCreateOpen(true);
                          }}
                        >
                          <Plus className="h-3.5 w-3.5" />
                          Terima Sisa Barang
                        </Button>
                      ) : null}
                    </div>
                  </div>
                  <div className="overflow-x-auto rounded-md border border-zinc-200">
                    <table className="w-full text-left text-xs">
                      <thead className="border-b border-zinc-200 bg-zinc-50 text-[11px] font-bold uppercase text-zinc-700">
                        <tr>
                          <th className="px-3 py-2">SKU &amp; Nama Item</th>
                          <th className="px-3 py-2 text-right">Order</th>
                          <th className="px-3 py-2 text-right">Diterima</th>
                          <th className="px-3 py-2 text-right">Sisa</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-zinc-200 bg-white">
                        {poItems.map((pi) => {
                          const ord = Number(pi.qtyOrdered);
                          const rec = Number(pi.qtyReceived);
                          const rem = Math.max(0, ord - rec);
                          return (
                            <tr key={pi.id}>
                              <td className="px-3 py-2">
                                <span className="font-mono font-bold text-zinc-950">{pi.item.sku}</span>
                                <span className="ml-2 text-zinc-600">{pi.item.name}</span>
                              </td>
                              <td className="px-3 py-2 text-right font-mono">{formatNumberID(ord)}</td>
                              <td className="px-3 py-2 text-right font-mono font-semibold text-emerald-700">
                                {formatNumberID(rec)}
                              </td>
                              <td className="px-3 py-2 text-right">
                                {rem > 0 ? (
                                  <Badge variant="warning">Sisa {formatNumberID(rem)}</Badge>
                                ) : (
                                  <Badge variant="success">Lengkap</Badge>
                                )}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>

                {/* 2. Timeline Log Penerimaan (GRN) */}
                <div className="space-y-2.5">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-zinc-700">
                    Log Riwayat Penerimaan ({activePoGroup.grns.length} GRN)
                  </h3>
                  <div className="relative space-y-3 pl-5 before:absolute before:bottom-2 before:left-1.5 before:top-2 before:w-0.5 before:bg-zinc-200">
                    {activePoGroup.grns.map((grn) => {
                      const rejectedItems = grn.items.filter((it) => Number(it.qtyRejected) > 0);
                      const allRejectsReplaced =
                        rejectedItems.length > 0 &&
                        rejectedItems.every((it) => (remainingMap.get(it.itemId) ?? 0) === 0);

                      const dotColor =
                        grn.inspectionStatus === 'PASSED' || allRejectsReplaced
                          ? 'bg-emerald-600'
                          : grn.inspectionStatus === 'PENDING'
                            ? 'bg-amber-500'
                            : 'bg-red-600';

                      return (
                        <div key={grn.id} className="relative rounded-md border border-zinc-200 bg-white">
                          <span
                            className={`absolute -left-[21px] top-3.5 h-3 w-3 rounded-full ring-4 ring-white ${dotColor}`}
                          />

                          {/* Log Entry Header */}
                          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-100 bg-zinc-50 px-3 py-2">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="font-mono text-xs font-bold text-zinc-950">{grn.grnNumber}</span>
                              <span className="text-[11px] text-zinc-500">{formatDateTimeID(grn.createdAt)}</span>
                              <Badge variant={INSPECTION_BADGE[grn.inspectionStatus]}>
                                {grn.inspectionStatus}
                              </Badge>
                              {allRejectsReplaced ? (
                                <Badge variant="success">Reject Sudah Diganti</Badge>
                              ) : null}
                            </div>
                            <div className="flex items-center gap-1.5">
                              {canUpdate && grn.inspectionStatus === 'PENDING' ? (
                                <Button size="sm" onClick={() => openInspectModal(grn)}>
                                  <ClipboardCheck className="h-3.5 w-3.5" />
                                  Inspeksi &amp; Putaway
                                </Button>
                              ) : (
                                <Button variant="outline" size="sm" onClick={() => openInspectModal(grn)}>
                                  Foto &amp; Cetak
                                </Button>
                              )}
                            </div>
                          </div>

                          {/* Log Entry Items Table */}
                          <div className="overflow-x-auto">
                            <table className="w-full text-left text-xs">
                              <tbody className="divide-y divide-zinc-100">
                                {grn.items.map((it) => {
                                  const qrCodeValue = it.vinNo || it.batchNo || it.item.sku;
                                  return (
                                    <tr key={it.id}>
                                      <td className="px-3 py-2">
                                        <span className="font-mono font-semibold text-zinc-950">{it.item.sku}</span>
                                        <span className="ml-1.5 text-zinc-600">{it.item.name}</span>
                                      </td>
                                      <td className="px-2 py-2 font-mono text-[11px] text-zinc-600">
                                        Bin {it.targetBin.code}
                                      </td>
                                      <td className="px-2 py-2 text-right font-mono text-emerald-700 font-semibold">
                                        +{formatNumberID(it.qtyAccepted)} diterima
                                      </td>
                                      <td className="px-2 py-2 text-right font-mono">
                                        {Number(it.qtyRejected) > 0 ? (
                                          <span className="font-semibold text-red-700">
                                            {formatNumberID(it.qtyRejected)} ditolak
                                          </span>
                                        ) : (
                                          <span className="text-zinc-400">0 ditolak</span>
                                        )}
                                      </td>
                                      <td className="px-3 py-2 text-right">
                                        <Button
                                          type="button"
                                          variant="outline"
                                          size="sm"
                                          onClick={() =>
                                            setQrLabelTarget({
                                              code: qrCodeValue,
                                              title: `${it.item.sku} — ${it.item.name}`,
                                              subtitle: `GRN: ${grn.grnNumber} • Bin: ${it.targetBin.code}`,
                                            })
                                          }
                                        >
                                          <QrCode className="h-3 w-3" />
                                          QR
                                        </Button>
                                      </td>
                                    </tr>
                                  );
                                })}
                              </tbody>
                            </table>
                          </div>

                          {grn.notes ? (
                            <div className="border-t border-zinc-100 bg-amber-50/70 px-3 py-2 text-[11px] text-amber-950">
                              <span className="font-bold">Catatan / Alasan:</span> {grn.notes}
                            </div>
                          ) : null}
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>
            );
          })()
        ) : null}
      </Dialog>

      {/* Modal Buat GRN (Terpadu: Pilih Vendor -> PO Berjalan -> Scan Item Khusus PO) */}
      <Dialog
        open={createOpen}
        onOpenChange={setCreateOpen}
        title="Buat Penerimaan Barang Masuk (GRN)"
        description="Pilih Vendor & PO berjalan, lalu scan barcode barang — hanya item yang terdaftar di PO tersebut yang dapat diterima."
        maxWidthClassName="max-w-3xl"
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            createMutation.mutate();
          }}
          className="space-y-4"
        >
          {/* Step 1: Vendor & PO Berjalan */}
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <Label>1. Pilih Vendor / Pengirim</Label>
              <AsyncSearchableSelect<VendorOption>
                value={selectedVendorId}
                onChange={(val) => {
                  setSelectedVendorId(val);
                  setSelectedPoId('');
                  setTallyRows([]);
                }}
                endpoint="/vendors"
                placeholder="Semua Vendor (atau filter 1 vendor)..."
                searchPlaceholder="Cari kode atau nama vendor..."
                mapOption={(v) => ({
                  value: v.id,
                  label: `${v.code} — ${v.name}`,
                })}
              />
            </div>
            <div>
              <Label>2. Pilih PO Berjalan (Approved / Partial) *</Label>
              <SearchableSelect
                value={selectedPoId}
                onChange={(val) => {
                  setSelectedPoId(val);
                  setTallyRows([]);
                }}
                placeholder={
                  posQuery.isLoading
                    ? 'Memuat PO berjalan...'
                    : receivablePos.length === 0
                      ? 'Tidak ada PO berjalan untuk vendor ini'
                      : 'Pilih PO Berjalan...'
                }
                searchPlaceholder="Cari nomor PO atau vendor..."
                required
                options={receivablePos.map((p) => ({
                  value: p.id,
                  label: `${p.poNumber} — ${p.supplier.name}`,
                  sublabel: `Status: ${p.status} · ${p.items.filter((i) => Number(i.qtyOrdered) - Number(i.qtyReceived) > 0).length} item tersisa`,
                }))}
              />
            </div>
          </div>

          {/* Step 2: Gudang & Bin Putaway Default */}
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <Label>3. Gudang Penerima *</Label>
              <Select
                value={warehouseId}
                onChange={(e) => {
                  setWarehouseId(e.target.value);
                  setDefaultBinId('');
                  setTallyRows((prev) => prev.map((r) => ({ ...r, targetBinId: '' })));
                }}
                required
              >
                <option value="">Pilih Gudang...</option>
                {(warehousesQuery.data?.data ?? []).map((w) => (
                  <option key={w.id} value={w.id}>
                    {w.code} — {w.name}
                  </option>
                ))}
              </Select>
            </div>
            <div>
              <Label>Bin Putaway Default</Label>
              <SearchableSelect
                value={defaultBinId}
                onChange={(binId) => {
                  setDefaultBinId(binId);
                  setTallyRows((prev) =>
                    prev.map((r) => (r.targetBinId ? r : { ...r, targetBinId: binId })),
                  );
                }}
                placeholder={!warehouseId ? 'Pilih gudang dulu...' : 'Pilih Bin default...'}
                searchPlaceholder="Cari kode bin..."
                options={(binsQuery.data?.data ?? []).map((b) => ({
                  value: b.id,
                  label: b.code,
                }))}
              />
            </div>
          </div>

          {/* Step 3: Strict PO-Only Barcode Scan & Multi-Item Tally */}
          {selectedPo ? (
            <div className="space-y-3 rounded-2xl border border-orange-200/80 bg-[#FFF7ED]/50 p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="text-xs font-bold text-slate-900">
                    Scan &amp; Tally Barang Masuk ({selectedPo.poNumber})
                  </p>
                  <p className="text-[11px] text-slate-600">
                    Hanya {remainingPoItems.length} item sisa pada PO ini yang dapat di-scan atau dimasukkan.
                  </p>
                </div>
                <div className="flex items-center gap-1.5">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      setTallyRows(
                        remainingPoItems.map((pi, idx) => ({
                          key: `po-${pi.id}-${idx}`,
                          purchaseItemId: pi.id,
                          qtyTally:
                            pi.item.trackingMode === 'SERIAL_VIN'
                              ? 1
                              : Math.max(1, Number(pi.qtyOrdered) - Number(pi.qtyReceived)),
                          batchNo: '',
                          vinNo: '',
                          targetBinId: defaultBinId,
                        })),
                      );
                    }}
                  >
                    Muat Semua Sisa PO
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() =>
                      setTallyRows((prev) => [
                        ...prev,
                        {
                          key: `${Date.now()}-${prev.length}`,
                          purchaseItemId: '',
                          qtyTally: 1,
                          batchNo: '',
                          vinNo: '',
                          targetBinId: defaultBinId,
                        },
                      ])
                    }
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Baris
                  </Button>
                </div>
              </div>

              <BarcodeScanInput
                label="Scan Barcode SKU / EAN (Terkunci ke Item PO Ini)"
                onScan={handleScanInReceiving}
                placeholder={`Scan SKU atau barcode item yang ada di ${selectedPo.poNumber}...`}
                compact
              />

              {tallyRows.length === 0 ? (
                <div className="rounded-xl border border-dashed border-orange-200 bg-white px-4 py-5 text-center text-xs text-slate-500">
                  Scan barcode barang di atas atau klik <strong>Muat Semua Sisa PO</strong> / <strong>+ Baris</strong> untuk memulai tally.
                </div>
              ) : (
                <div className="space-y-2.5">
                  {tallyRows.map((row, idx) => {
                    const poItem = remainingPoItems.find((pi) => pi.id === row.purchaseItemId);
                    const maxRem = poItem
                      ? Math.max(0, Number(poItem.qtyOrdered) - Number(poItem.qtyReceived))
                      : undefined;
                    const mode = poItem?.item.trackingMode ?? 'NONE';

                    return (
                      <div
                        key={row.key}
                        className="grid grid-cols-1 gap-2 rounded-xl border border-slate-200/80 bg-white p-3 sm:grid-cols-12 sm:items-end"
                      >
                        <div className="sm:col-span-5">
                          <Label className="text-[11px]">Item PO *</Label>
                          <SearchableSelect
                            value={row.purchaseItemId}
                            onChange={(id) => {
                              const found = remainingPoItems.find((pi) => pi.id === id);
                              const rem = found
                                ? Math.max(1, Number(found.qtyOrdered) - Number(found.qtyReceived))
                                : 1;
                              setTallyRows((prev) =>
                                prev.map((r) =>
                                  r.key === row.key
                                    ? {
                                        ...r,
                                        purchaseItemId: id,
                                        qtyTally: found?.item.trackingMode === 'SERIAL_VIN' ? 1 : rem,
                                      }
                                    : r,
                                ),
                              );
                            }}
                            placeholder="Pilih Sisa Item PO..."
                            searchPlaceholder="Cari SKU di PO ini..."
                            required
                            options={remainingPoItems.map((pi) => {
                              const rem = Number(pi.qtyOrdered) - Number(pi.qtyReceived);
                              return {
                                value: pi.id,
                                label: `${pi.item.sku} — ${pi.item.name}`,
                                sublabel: `Sisa PO: ${formatNumberID(rem)}`,
                              };
                            })}
                          />
                        </div>
                        <div className="sm:col-span-3">
                          <Label className="text-[11px]">Bin Putaway *</Label>
                          <SearchableSelect
                            value={row.targetBinId}
                            onChange={(val) =>
                              setTallyRows((prev) =>
                                prev.map((r) => (r.key === row.key ? { ...r, targetBinId: val } : r)),
                              )
                            }
                            placeholder="Pilih Bin..."
                            searchPlaceholder="Cari kode bin..."
                            required
                            options={(binsQuery.data?.data ?? []).map((b) => ({
                              value: b.id,
                              label: b.code,
                            }))}
                          />
                        </div>
                        <div className="sm:col-span-2">
                          <Label className="text-[11px]">
                            Qty {maxRem !== undefined ? `(≤${formatNumberID(maxRem)})` : ''}
                          </Label>
                          <Input
                            type="number"
                            min="0.001"
                            max={maxRem}
                            step="any"
                            value={row.qtyTally}
                            onChange={(e) =>
                              setTallyRows((prev) =>
                                prev.map((r) =>
                                  r.key === row.key ? { ...r, qtyTally: Number(e.target.value) } : r,
                                ),
                              )
                            }
                            className="h-9 text-xs"
                            required
                          />
                        </div>
                        <div className="flex items-end gap-1.5 sm:col-span-2">
                          {mode === 'BATCH' ? (
                            <div className="flex-1">
                              <Label className="text-[11px]">Batch *</Label>
                              <Input
                                value={row.batchNo}
                                onChange={(e) =>
                                  setTallyRows((prev) =>
                                    prev.map((r) =>
                                      r.key === row.key ? { ...r, batchNo: e.target.value } : r,
                                    ),
                                  )
                                }
                                placeholder="BATCH..."
                                className="h-9 text-xs"
                                required
                              />
                            </div>
                          ) : mode === 'SERIAL_VIN' ? (
                            <div className="flex-1">
                              <Label className="text-[11px]">VIN *</Label>
                              <Input
                                value={row.vinNo}
                                onChange={(e) =>
                                  setTallyRows((prev) =>
                                    prev.map((r) =>
                                      r.key === row.key ? { ...r, vinNo: e.target.value } : r,
                                    ),
                                  )
                                }
                                placeholder="VIN..."
                                className="h-9 text-xs"
                                required
                              />
                            </div>
                          ) : (
                            <div className="flex-1 text-center text-[10px] text-slate-400 pb-2">
                              Non-Batch
                            </div>
                          )}
                          <button
                            type="button"
                            onClick={() => setTallyRows((prev) => prev.filter((_, i) => i !== idx))}
                            className="mb-1 p-1.5 text-slate-400 hover:text-rose-600 cursor-pointer"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          ) : null}

          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setCreateOpen(false)}>
              Batal
            </Button>
            <Button type="submit" disabled={createMutation.isPending || tallyRows.length === 0}>
              {createMutation.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
              Simpan Draft GRN ({tallyRows.length} Item)
            </Button>
          </div>
        </form>
      </Dialog>

      {/* Modal Inspeksi GRN */}
      <Dialog
        open={Boolean(inspectGrn)}
        onOpenChange={(open) => {
          if (!open) setInspectGrn(null);
        }}
        title={`Inspeksi GRN ${inspectGrn?.grnNumber ?? ''}`}
        maxWidthClassName="max-w-2xl"
      >
        {inspectGrn ? (
          <div className="space-y-4">
            {inspectGrn.inspectionStatus !== 'PENDING' && inspectGrn.notes ? (
              <div
                className={`rounded-md border p-3 text-xs ${
                  inspectGrn.inspectionStatus === 'PARTIAL_REJECT' || inspectGrn.inspectionStatus === 'REJECTED'
                    ? 'border-red-200 bg-red-50 text-red-900'
                    : 'border-emerald-200 bg-emerald-50 text-emerald-900'
                }`}
              >
                <p className="font-bold">Catatan / Alasan Inspeksi:</p>
                <p className="mt-0.5">{inspectGrn.notes}</p>
              </div>
            ) : null}

            <div className="overflow-x-auto rounded-md border border-zinc-200">
              <table className="w-full text-left text-sm">
                <thead className="bg-zinc-50 text-xs uppercase text-zinc-700">
                  <tr>
                    <th className="px-3 py-2">Item &amp; Bin</th>
                    <th className="px-3 py-2 text-right">Tally</th>
                    <th className="px-3 py-2 text-right">Diterima</th>
                    <th className="px-3 py-2 text-right">Ditolak</th>
                    <th className="px-3 py-2 text-right">Label</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-200">
                  {inspectGrn.items.map((it) => {
                    const rejCount =
                      inspectGrn.inspectionStatus === 'PENDING'
                        ? (decisions[it.id]?.rejected ?? 0)
                        : Number(it.qtyRejected);
                    const qrCodeValue = it.vinNo || it.batchNo || it.item.sku;
                    return (
                      <tr key={it.id} className={rejCount > 0 ? 'bg-red-50/60' : ''}>
                        <td className="px-3 py-2">
                          <div className="flex items-center gap-2">
                            <p className="font-medium text-zinc-950">{it.item.name}</p>
                            {rejCount > 0 ? <Badge variant="destructive">Ada Reject</Badge> : null}
                          </div>
                          <p className="font-mono text-xs text-zinc-600">
                            {it.item.sku} → Bin {it.targetBin.code}
                            {it.batchNo ? ` • Batch: ${it.batchNo}` : ''}
                            {it.vinNo ? ` • VIN: ${it.vinNo}` : ''}
                          </p>
                        </td>
                        <td className="px-3 py-2 text-right">{formatNumberID(it.qtyTally)}</td>
                        <td className="px-3 py-2 text-right font-semibold text-emerald-700">
                          {inspectGrn.inspectionStatus === 'PENDING' ? (
                            <Input
                              type="number"
                              min="0"
                              max={Number(it.qtyTally)}
                              step="any"
                              className="ml-auto w-24 text-right"
                              value={decisions[it.id]?.accepted ?? Number(it.qtyTally)}
                              onChange={(e) => {
                                const acc = Number(e.target.value);
                                const tally = Number(it.qtyTally);
                                setDecisions((prev) => ({
                                  ...prev,
                                  [it.id]: { accepted: acc, rejected: Math.max(0, tally - acc) },
                                }));
                              }}
                            />
                          ) : (
                            formatNumberID(it.qtyAccepted)
                          )}
                        </td>
                        <td className="px-3 py-2 text-right font-semibold text-red-700">
                          {formatNumberID(rejCount)}
                        </td>
                        <td className="px-3 py-2 text-right">
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            onClick={() =>
                              setQrLabelTarget({
                                code: qrCodeValue,
                                title: `${it.item.sku} — ${it.item.name}`,
                                subtitle: `GRN: ${inspectGrn.grnNumber} • Bin: ${it.targetBin.code}${
                                  it.batchNo ? ` • Batch: ${it.batchNo}` : ''
                                }${it.vinNo ? ` • VIN: ${it.vinNo}` : ''}`,
                              })
                            }
                            title="Generate & Cetak QR / Barcode Putaway"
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

            {canUpdate && inspectGrn.inspectionStatus === 'PENDING' ? (
              <div>
                <Label>Catatan / Alasan Inspeksi (Wajib jika ada Qty Ditolak)</Label>
                <Textarea
                  value={inspectNotes}
                  onChange={(e) => setInspectNotes(e.target.value)}
                  placeholder="Contoh: 5 set kampas rem kemasan penyok / rusak saat pengiriman..."
                />
              </div>
            ) : null}

            <DocumentAttachmentsPanel
              referenceType="GRN_INSPECTION"
              referenceId={inspectGrn.id}
              categories={['PHOTO']}
              canUpload={canUpdate || canCreate}
              title="Foto Bukti Inspeksi / Kerusakan (Kompresi Otomatis)"
            />

            <div className="flex flex-wrap justify-between gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() =>
                  printGoodsReceiptDocument({
                    grnNumber: inspectGrn.grnNumber,
                    createdAt: inspectGrn.createdAt,
                    inspectionStatus: inspectGrn.inspectionStatus,
                    poNumber: inspectGrn.purchase.poNumber,
                    poType: inspectGrn.purchase.poType,
                    supplierCode: inspectGrn.purchase.supplier.code,
                    supplierName: inspectGrn.purchase.supplier.name,
                    warehouseCode: inspectGrn.warehouse.code,
                    warehouseName: inspectGrn.warehouse.name,
                    notes: inspectGrn.notes,
                    items: inspectGrn.items.map((it) => ({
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
                Cetak GRN / Report
              </Button>
              <div className="flex gap-2">
              {canUpdate && inspectGrn.inspectionStatus === 'PENDING' ? (
                <Button onClick={() => inspectMutation.mutate(inspectGrn.id)} disabled={inspectMutation.isPending}>
                  {inspectMutation.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
                  Approve & Masuk Stok
                </Button>
              ) : null}
              <Button variant="outline" onClick={() => setInspectGrn(null)}>
                Tutup
              </Button>
              </div>
            </div>
          </div>
        ) : null}
      </Dialog>

      <BarcodeLabelDialog
        open={Boolean(qrLabelTarget)}
        onOpenChange={(open) => {
          if (!open) setQrLabelTarget(null);
        }}
        code={qrLabelTarget?.code ?? ''}
        title={qrLabelTarget?.title ?? ''}
        subtitle={qrLabelTarget?.subtitle}
        defaultFormat="qr"
      />
    </div>
  );
}
