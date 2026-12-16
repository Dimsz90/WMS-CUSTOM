'use client';

import * as React from 'react';
import Link from 'next/link';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ArrowLeft,
  Camera,
  Check,
  CheckCircle2,
  Circle,
  Loader2,
  PackageCheck,
  Plus,
  Printer,
  Send,
  Trash2,
  Wrench,
  X,
} from 'lucide-react';
import { toast } from 'sonner';
import type { ItemTypeValue, WorkOrderStatusValue } from '@wms/shared';
import { AsyncSearchableSelect } from '@/components/ui/async-searchable-select';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { SearchableSelect } from '@/components/ui/searchable-select';
import { useAuth } from '@/hooks/use-auth';
import { API_BASE_URL, apiClient, ApiError, getAuthToken } from '@/lib/api-client';
import { printWorkOrderDocument } from '@/lib/print-document';
import { cn, formatCurrencyIDR, formatDateTimeID, formatNumberID } from '@/lib/utils';

export interface WoPartRequestRecord {
  id: string;
  itemId: string;
  qtyRequested: number;
  notes: string | null;
  status: 'PENDING' | 'ISSUED';
  requestedByName: string;
  issuedByName: string | null;
  createdAt: string;
  issuedAt: string | null;
  item: { id: string; sku: string; name: string; itemType: ItemTypeValue; uomCode: string };
}

export interface WoEvidenceRecord {
  id: string;
  documentId: string;
  stage: 'BEFORE' | 'AFTER';
  caption: string | null;
  uploadedByName: string;
  createdAt: string;
  originalName: string;
  mimeType: string;
}

export interface WoDetailRecord {
  id: string;
  woNumber: string;
  status: WorkOrderStatusValue;
  complaintNotes: string | null;
  createdAt: string;
  customer: { id: string; code: string; name: string };
  itemUnit: {
    id: string;
    vinNo: string;
    color: string | null;
    item?: { id: string; sku: string; name: string } | null;
  } | null;
  mechanic: { id: string; fullName: string } | null;
  items: Array<{
    id: string;
    itemId: string;
    batchNo: string;
    qtyUsed: string | number;
    unitPrice: string | number;
    item: { id: string; sku: string; name: string; itemType: ItemTypeValue };
    bin: { id: string; code: string } | null;
  }>;
  partRequests?: WoPartRequestRecord[];
  evidences?: WoEvidenceRecord[];
}

interface AssigneeOption {
  id: string;
  username: string;
  fullName: string;
  role: { code: string; name: string };
}

interface ItemOption {
  id: string;
  sku: string;
  name: string;
  itemType: ItemTypeValue;
  parentUnits?: Array<{ parentItemId: string; positionNotes: string | null }>;
}

interface PartBalanceOption {
  id: string;
  binId: string;
  batchNo: string;
  qtyOnHand: string | number;
  qtyReserved: string | number;
  bin: {
    id: string;
    code: string;
    isFrozen: boolean;
    warehouse: { code: string; name: string; warehouseType?: string };
  };
}

export const WO_STAGE_META: Record<
  WorkOrderStatusValue,
  { step: number; label: string; owner: string; description: string }
> = {
  OPEN: {
    step: 1,
    label: 'Dibuka',
    owner: 'Mekanik',
    description:
      'Mekanik memeriksa unit & mengajukan permintaan part ke gudang (atau langsung mulai jika jasa saja).',
  },
  WAITING_PARTS: {
    step: 2,
    label: 'Menunggu Part',
    owner: 'Staff Gudang',
    description: 'Staff Gudang menyiapkan sparepart dari bin dan menyerahkannya ke Mekanik.',
  },
  IN_PROGRESS: {
    step: 3,
    label: 'Dikerjakan',
    owner: 'Mekanik',
    description: 'Mekanik mengerjakan unit, melengkapi Foto BEFORE & AFTER, lalu menyelesaikan WO.',
  },
  COMPLETED: {
    step: 4,
    label: 'Selesai',
    owner: 'Arsip',
    description: 'Work Order selesai beserta bukti dokumentasi Before–After dan potongan stok.',
  },
};

const WO_BADGE: Record<WorkOrderStatusValue, 'default' | 'secondary' | 'warning' | 'success'> = {
  OPEN: 'default',
  WAITING_PARTS: 'warning',
  IN_PROGRESS: 'secondary',
  COMPLETED: 'success',
};

const STEPS: Array<{ status: WorkOrderStatusValue; title: string; owner: string }> = [
  { status: 'OPEN', title: 'Dibuka', owner: 'Mekanik' },
  { status: 'WAITING_PARTS', title: 'Menunggu Part', owner: 'Staff Gudang' },
  { status: 'IN_PROGRESS', title: 'Dikerjakan', owner: 'Mekanik' },
  { status: 'COMPLETED', title: 'Selesai', owner: 'Arsip' },
];

function EvidenceThumb({
  ev,
  canDelete,
  onZoom,
  onDelete,
}: {
  ev: WoEvidenceRecord;
  canDelete: boolean;
  onZoom: (src: string, caption: string) => void;
  onDelete: () => void;
}) {
  const [src, setSrc] = React.useState<string | null>(null);
  const [failed, setFailed] = React.useState(false);

  React.useEffect(() => {
    let active = true;
    let url: string | null = null;
    const token = getAuthToken();
    fetch(`${API_BASE_URL}/files/${ev.documentId}`, {
      headers: token ? { Authorization: `Bearer ${token}` } : undefined,
    })
      .then((r) => (r.ok ? r.blob() : null))
      .then((blob) => {
        if (!active) return;
        if (!blob) {
          setFailed(true);
          return;
        }
        url = URL.createObjectURL(blob);
        setSrc(url);
      })
      .catch(() => {
        if (active) setFailed(true);
      });
    return () => {
      active = false;
      if (url) URL.revokeObjectURL(url);
    };
  }, [ev.documentId]);

  return (
    <div className="group relative overflow-hidden rounded-xl border border-slate-200 bg-white">
      {failed ? (
        <div className="flex h-28 items-center justify-center bg-slate-50 text-[11px] text-slate-400">
          Gambar tidak tersedia
        </div>
      ) : !src ? (
        <div className="flex h-28 items-center justify-center bg-slate-50 text-[11px] text-slate-400">
          Memuat...
        </div>
      ) : (
        <button
          type="button"
          onClick={() => onZoom(src, `${ev.stage} · ${ev.originalName}`)}
          className="block h-28 w-full overflow-hidden bg-slate-100 cursor-pointer"
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={src}
            alt={ev.originalName}
            className="h-full w-full object-cover transition-transform duration-200 group-hover:scale-105"
          />
        </button>
      )}
      <div className="flex items-center justify-between gap-1 px-2 py-1 text-[10px] text-slate-500">
        <span className="truncate">{ev.uploadedByName}</span>
        {canDelete ? (
          <button
            type="button"
            onClick={onDelete}
            className="shrink-0 text-slate-400 hover:text-rose-600 cursor-pointer"
            title="Hapus foto"
          >
            <Trash2 className="h-3 w-3" />
          </button>
        ) : null}
      </div>
    </div>
  );
}

interface IssueRowState {
  requestId: string;
  balanceId: string;
  binId: string;
  batchNo: string;
  qtyIssued: number;
  unitPrice: number;
}

function WarehouseIssueRow({
  reqItem,
  value,
  onChange,
}: {
  reqItem: WoPartRequestRecord;
  value: IssueRowState;
  onChange: (patch: Partial<IssueRowState>) => void;
}) {
  const isService = reqItem.item.itemType === 'SERVICE_LTS';

  const balancesQuery = useQuery({
    queryKey: ['inventory-balances', 'wo-issue', reqItem.itemId],
    queryFn: () =>
      apiClient.getPaginated<PartBalanceOption>('/inventory/balances', {
        page: 1,
        limit: 50,
        itemId: reqItem.itemId,
      }),
    enabled: !isService,
  });

  const available = React.useMemo(
    () =>
      (balancesQuery.data?.data ?? []).filter(
        (b) =>
          !b.bin.isFrozen &&
          b.bin.warehouse.warehouseType !== 'QUARANTINE' &&
          Number(b.qtyOnHand) - Number(b.qtyReserved) > 0,
      ),
    [balancesQuery.data],
  );

  React.useEffect(() => {
    if (isService || balancesQuery.isLoading) return;
    if (value.balanceId && available.some((b) => b.id === value.balanceId)) return;
    const first = available[0];
    if (first) {
      onChange({ balanceId: first.id, binId: first.binId, batchNo: first.batchNo });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [available, balancesQuery.isLoading, isService]);

  return (
    <tr className="border-b border-slate-100 last:border-b-0">
      <td className="py-3 pr-3 align-top">
        <p className="font-mono text-xs font-bold text-slate-900">{reqItem.item.sku}</p>
        <p className="text-xs text-slate-600">{reqItem.item.name}</p>
        {reqItem.notes ? <p className="mt-0.5 text-[11px] text-slate-400">Catatan: {reqItem.notes}</p> : null}
      </td>
      <td className="py-3 pr-3 align-top font-mono text-xs font-semibold text-slate-800 whitespace-nowrap">
        {formatNumberID(reqItem.qtyRequested)} {reqItem.item.uomCode}
      </td>
      <td className="py-3 pr-3 align-top min-w-[220px]">
        {isService ? (
          <span className="text-xs text-slate-400">Jasa / Non-Stok</span>
        ) : (
          <SearchableSelect
            value={value.balanceId}
            onChange={(balId) => {
              const chosen = available.find((b) => b.id === balId);
              if (chosen) {
                onChange({ balanceId: balId, binId: chosen.binId, batchNo: chosen.batchNo });
              } else {
                onChange({ balanceId: '', binId: '', batchNo: '' });
              }
            }}
            placeholder={
              balancesQuery.isLoading
                ? 'Memuat bin...'
                : available.length === 0
                  ? 'Stok bin kosong'
                  : 'Pilih Bin Sumber...'
            }
            searchPlaceholder="Cari bin atau batch..."
            required
            options={available.map((b) => {
              const avail = Math.max(0, Number(b.qtyOnHand) - Number(b.qtyReserved));
              return {
                value: b.id,
                label: `${b.bin.warehouse.code}/${b.bin.code}${b.batchNo ? ` (${b.batchNo})` : ''}`,
                sublabel: `Tersedia: ${formatNumberID(avail)}`,
              };
            })}
          />
        )}
      </td>
      <td className="py-3 pr-2 align-top w-24">
        <Input
          type="number"
          min="0.001"
          step="any"
          value={value.qtyIssued}
          onChange={(e) => onChange({ qtyIssued: Number(e.target.value) })}
          className="h-9 text-xs"
          required
        />
      </td>
      <td className="py-3 align-top w-32">
        <Input
          type="number"
          min="0"
          step="any"
          value={value.unitPrice}
          onChange={(e) => onChange({ unitPrice: Number(e.target.value) })}
          placeholder="Harga (IDR)"
          className="h-9 text-xs"
          required
        />
      </td>
    </tr>
  );
}

interface WorkOrderDetailViewProps {
  wo: WoDetailRecord;
  onUpdated?: (updated: WoDetailRecord) => void;
}

export function WorkOrderDetailView({ wo, onUpdated }: WorkOrderDetailViewProps) {
  const queryClient = useQueryClient();
  const { user, hasPermission } = useAuth();
  const roleCode = user?.role?.code ?? '';
  const canUpdate = hasPermission('workshop:update');
  const isMechanicRole = ['SUPER_ADMIN', 'MECHANIC', 'WAREHOUSE_MANAGER'].includes(roleCode);
  const isWarehouseRole = ['SUPER_ADMIN', 'WAREHOUSE_MANAGER', 'WAREHOUSE_STAFF'].includes(roleCode);

  const [requestRows, setRequestRows] = React.useState<
    Array<{ key: string; itemId: string; qtyRequested: number; notes: string }>
  >([{ key: 'init', itemId: '', qtyRequested: 1, notes: '' }]);

  const [issueMap, setIssueMap] = React.useState<Record<string, IssueRowState>>({});
  const [serviceItemId, setServiceItemId] = React.useState('');
  const [serviceQty, setServiceQty] = React.useState(1);
  const [servicePrice, setServicePrice] = React.useState(0);
  const [uploadingStage, setUploadingStage] = React.useState<'BEFORE' | 'AFTER' | null>(null);
  const [lightbox, setLightbox] = React.useState<{ src: string; caption: string } | null>(null);

  const beforeInputRef = React.useRef<HTMLInputElement>(null);
  const afterInputRef = React.useRef<HTMLInputElement>(null);

  const pendingRequests = React.useMemo(
    () => (wo.partRequests ?? []).filter((r) => r.status === 'PENDING'),
    [wo.partRequests],
  );
  const beforeEvidences = React.useMemo(
    () => (wo.evidences ?? []).filter((e) => e.stage === 'BEFORE'),
    [wo.evidences],
  );
  const afterEvidences = React.useMemo(
    () => (wo.evidences ?? []).filter((e) => e.stage === 'AFTER'),
    [wo.evidences],
  );

  React.useEffect(() => {
    const next: Record<string, IssueRowState> = {};
    for (const pr of pendingRequests) {
      next[pr.id] = issueMap[pr.id] ?? {
        requestId: pr.id,
        balanceId: '',
        binId: '',
        batchNo: '',
        qtyIssued: pr.qtyRequested,
        unitPrice: 0,
      };
    }
    setIssueMap(next);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wo.id, pendingRequests.length]);

  React.useEffect(() => {
    setRequestRows([{ key: `${Date.now()}`, itemId: '', qtyRequested: 1, notes: '' }]);
    setServiceItemId('');
    setServiceQty(1);
    setServicePrice(0);
  }, [wo.id]);

  const invalidateAll = (updated: WoDetailRecord) => {
    queryClient.setQueryData(['work-order', wo.id], updated);
    queryClient.invalidateQueries({ queryKey: ['work-orders'] });
    queryClient.invalidateQueries({ queryKey: ['stock-balances'] });
    queryClient.invalidateQueries({ queryKey: ['inventory-balances'] });
    queryClient.invalidateQueries({ queryKey: ['in-app-notifications'] });
    onUpdated?.(updated);
  };

  const statusMutation = useMutation({
    mutationFn: (payload: { status: WorkOrderStatusValue; mechanicId?: string | null }) =>
      apiClient.patch<WoDetailRecord>(`/work-orders/${wo.id}/status`, payload),
    onSuccess: (updated) => {
      toast.success(`Work Order diperbarui (${WO_STAGE_META[updated.status].label}).`);
      invalidateAll(updated);
    },
    onError: (err) => toast.error(err instanceof ApiError ? err.message : 'Gagal memperbarui Work Order.'),
  });

  const requestPartsMutation = useMutation({
    mutationFn: () => {
      const valid = requestRows.filter((r) => r.itemId);
      if (valid.length === 0) throw new Error('Pilih minimal 1 sparepart untuk diajukan ke gudang.');
      return apiClient.post<WoDetailRecord>(`/work-orders/${wo.id}/part-requests`, {
        items: valid.map((r) => ({
          itemId: r.itemId,
          qtyRequested: r.qtyRequested,
          notes: r.notes.trim() || null,
        })),
      });
    },
    onSuccess: (updated) => {
      toast.success('Permintaan part dikirim ke Staff Gudang (Status: Menunggu Part).');
      setRequestRows([{ key: `${Date.now()}`, itemId: '', qtyRequested: 1, notes: '' }]);
      invalidateAll(updated);
    },
    onError: (err) =>
      toast.error(err instanceof ApiError ? err.message : err instanceof Error ? err.message : 'Gagal mengajukan part.'),
  });

  const issuePartsMutation = useMutation({
    mutationFn: () => {
      const items = pendingRequests.map((pr) => issueMap[pr.id]).filter(Boolean);
      return apiClient.post<WoDetailRecord>(`/work-orders/${wo.id}/issue-parts`, {
        items: items.map((x) => ({
          requestId: x.requestId,
          binId: x.binId || null,
          batchNo: x.batchNo,
          qtyIssued: x.qtyIssued,
          unitPrice: x.unitPrice,
        })),
      });
    },
    onSuccess: (updated) => {
      toast.success('Part diserahkan & stok gudang dipotong. Giliran Mekanik mengerjakan WO.');
      invalidateAll(updated);
    },
    onError: (err) => toast.error(err instanceof ApiError ? err.message : 'Gagal menyerahkan part.'),
  });

  const addServiceMutation = useMutation({
    mutationFn: () =>
      apiClient.post(`/work-orders/${wo.id}/items`, {
        itemId: serviceItemId,
        binId: null,
        batchNo: '',
        qtyUsed: serviceQty,
        unitPrice: servicePrice,
      }),
    onSuccess: async () => {
      toast.success('Jasa servis ditambahkan ke Work Order.');
      setServiceItemId('');
      setServiceQty(1);
      setServicePrice(0);
      const refreshed = await apiClient.get<WoDetailRecord>(`/work-orders/${wo.id}`);
      invalidateAll(refreshed);
    },
    onError: (err) => toast.error(err instanceof ApiError ? err.message : 'Gagal menambah jasa.'),
  });

  const deleteEvidenceMutation = useMutation({
    mutationFn: (evidenceId: string) =>
      apiClient.delete<WoDetailRecord>(`/work-orders/${wo.id}/evidences/${evidenceId}`),
    onSuccess: (updated) => {
      toast.success('Foto dokumentasi dihapus.');
      invalidateAll(updated);
    },
    onError: (err) => toast.error(err instanceof ApiError ? err.message : 'Gagal menghapus foto.'),
  });

  const handleUploadEvidence = async (stage: 'BEFORE' | 'AFTER', file: File) => {
    setUploadingStage(stage);
    try {
      const formData = new FormData();
      formData.append('file', file);
      formData.append('referenceType', 'WORK_ORDER');
      formData.append('referenceId', wo.id);
      formData.append('docCategory', 'PHOTO');

      const token = getAuthToken();
      const uploadRes = await fetch(`${API_BASE_URL}/files/upload`, {
        method: 'POST',
        headers: token ? { Authorization: `Bearer ${token}` } : undefined,
        body: formData,
      });
      if (!uploadRes.ok) {
        const errJson = await uploadRes.json().catch(() => ({}));
        throw new Error(errJson.message || 'Gagal mengunggah file gambar.');
      }
      const uploaded = (await uploadRes.json()) as { data: { id: string } };
      const updated = await apiClient.post<WoDetailRecord>(`/work-orders/${wo.id}/evidences`, {
        documentId: uploaded.data.id,
        stage,
      });
      toast.success(`Foto ${stage} berhasil diunggah.`);
      invalidateAll(updated);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Gagal mengunggah foto.');
    } finally {
      setUploadingStage(null);
    }
  };

  const currentMeta = WO_STAGE_META[wo.status];
  const canComplete =
    wo.status === 'IN_PROGRESS' &&
    pendingRequests.length === 0 &&
    beforeEvidences.length >= 1 &&
    afterEvidences.length >= 1;
  const totalCost = wo.items.reduce((s, it) => s + Number(it.qtyUsed) * Number(it.unitPrice), 0);
  const unitItemId = wo.itemUnit?.item?.id;

  return (
    <>
      <div className="space-y-5">
        {/* Top Page Header */}
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="space-y-1">
            <Link
              href="/workshop"
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-500 transition-colors hover:text-orange-600"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Kembali ke Daftar Work Order
            </Link>
            <div className="flex flex-wrap items-center gap-2.5">
              <h1 className="font-mono text-2xl font-bold text-slate-900">{wo.woNumber}</h1>
              <Badge variant={WO_BADGE[wo.status]}>{currentMeta.label}</Badge>
            </div>
            <p className="text-xs text-slate-500">
              Dibuat {formatDateTimeID(wo.createdAt)} · {wo.customer.name}
              {wo.itemUnit ? ` · VIN ${wo.itemUnit.vinNo}` : ''}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {wo.status === 'OPEN' && canUpdate && isMechanicRole ? (
              <Button
                variant="outline"
                size="sm"
                onClick={() => statusMutation.mutate({ status: 'IN_PROGRESS' })}
                disabled={statusMutation.isPending}
              >
                Mulai Tanpa Part
              </Button>
            ) : null}

            {wo.status === 'IN_PROGRESS' && canUpdate && isMechanicRole ? (
              <Button
                size="sm"
                disabled={!canComplete || statusMutation.isPending}
                onClick={() => statusMutation.mutate({ status: 'COMPLETED' })}
                title={
                  !canComplete
                    ? 'Wajib unggah minimal 1 Foto BEFORE dan 1 Foto AFTER'
                    : 'Tandai Work Order selesai'
                }
              >
                {statusMutation.isPending ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <CheckCircle2 className="h-3.5 w-3.5" />
                )}
                Selesaikan WO
              </Button>
            ) : null}

            <Button
              variant="outline"
              size="sm"
              onClick={() =>
                printWorkOrderDocument({
                  woNumber: wo.woNumber,
                  status: wo.status,
                  createdAt: wo.createdAt,
                  customerCode: wo.customer.code,
                  customerName: wo.customer.name,
                  vinNo: wo.itemUnit?.vinNo ?? null,
                  unitColor: wo.itemUnit?.color ?? null,
                  mechanicName: wo.mechanic?.fullName ?? null,
                  complaintNotes: wo.complaintNotes,
                  items: wo.items.map((it) => ({
                    sku: it.item.sku,
                    name: it.item.name,
                    itemType: it.item.itemType,
                    binCode: it.bin?.code ?? null,
                    batchNo: it.batchNo ?? '',
                    qtyUsed: Number(it.qtyUsed),
                    unitPrice: Number(it.unitPrice),
                  })),
                })
              }
            >
              <Printer className="h-3.5 w-3.5" />
              Cetak WO
            </Button>
          </div>
        </div>

        {/* 1. 4-Step Progress Bar & Active Owner Strip */}
        <div className="rounded-2xl border border-slate-200/80 bg-white p-5">
          <div className="grid grid-cols-4 gap-2">
            {STEPS.map((st, idx) => {
              const stepNum = idx + 1;
              const isDone = currentMeta.step > stepNum || wo.status === 'COMPLETED';
              const isActive = wo.status === st.status && wo.status !== 'COMPLETED';
              return (
                <div key={st.status} className="relative flex flex-col items-center text-center">
                  {idx < STEPS.length - 1 ? (
                    <div
                      className={cn(
                        'absolute left-1/2 top-3.5 hidden h-[2px] w-full sm:block',
                        currentMeta.step > stepNum ? 'bg-emerald-500' : 'bg-slate-200',
                      )}
                    />
                  ) : null}
                  <div
                    className={cn(
                      'relative z-10 flex h-7 w-7 items-center justify-center rounded-full text-xs font-bold transition-colors',
                      isDone
                        ? 'bg-emerald-600 text-white'
                        : isActive
                          ? 'bg-orange-500 text-white ring-4 ring-orange-100'
                          : 'border border-slate-300 bg-white text-slate-400',
                    )}
                  >
                    {isDone ? <Check className="h-3.5 w-3.5 stroke-[2.75]" /> : stepNum}
                  </div>
                  <p
                    className={cn(
                      'mt-1.5 text-xs font-bold leading-tight',
                      isActive ? 'text-slate-950' : isDone ? 'text-emerald-700' : 'text-slate-400',
                    )}
                  >
                    {st.title}
                  </p>
                  <p
                    className={cn(
                      'text-[11px] font-medium',
                      isActive ? 'text-orange-600' : 'text-slate-400',
                    )}
                  >
                    {st.owner}
                  </p>
                </div>
              );
            })}
          </div>

          <div
            className={cn(
              'mt-4 flex flex-col gap-2 rounded-xl border-l-4 px-4 py-3 sm:flex-row sm:items-center sm:justify-between',
              wo.status === 'COMPLETED'
                ? 'border-l-emerald-600 bg-emerald-50/40'
                : wo.status === 'WAITING_PARTS'
                  ? 'border-l-amber-500 bg-amber-50/50'
                  : 'border-l-orange-500 bg-orange-50/40',
            )}
          >
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs font-bold text-slate-900">
                  Tahap Saat Ini: {currentMeta.label}
                </span>
                <span className="rounded-md bg-white px-2 py-0.5 text-[11px] font-bold text-slate-800 ring-1 ring-slate-200">
                  {wo.status === 'COMPLETED' ? 'Selesai · Arsip' : `Giliran: ${currentMeta.owner}`}
                </span>
              </div>
              <p className="mt-0.5 text-xs text-slate-600">{currentMeta.description}</p>
            </div>
            {wo.status === 'IN_PROGRESS' && !canComplete ? (
              <span className="shrink-0 text-[11px] font-semibold text-amber-700">
                Lengkapi Foto Before &amp; After untuk menyelesaikan WO
              </span>
            ) : null}
          </div>
        </div>

        {/* 2. Two-Column Main Workspace */}
        <div className="grid gap-5 lg:grid-cols-12">
          {/* LEFT MAIN COLUMN (8 cols): Handover, Request Parts, Used Parts & Services */}
          <div className="space-y-5 lg:col-span-8">
            {/* Warehouse Handover Panel (when pending part requests exist) */}
            {pendingRequests.length > 0 ? (
              <div className="overflow-hidden rounded-2xl border border-amber-200 bg-white">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-amber-100 bg-amber-50/70 px-5 py-3.5">
                  <div className="flex items-center gap-2.5">
                    <PackageCheck className="h-4 w-4 text-amber-700" />
                    <div>
                      <h2 className="text-sm font-bold text-slate-900">
                        Permintaan Sparepart Menunggu Serah Terima ({pendingRequests.length})
                      </h2>
                      <p className="text-xs text-slate-600">
                        {isWarehouseRole
                          ? 'Pilih Bin Sumber untuk tiap part lalu klik Serahkan Part agar stok terpotong & WO lanjut ke Mekanik.'
                          : 'Menunggu Staff Gudang menyiapkan dan menyerahkan part di bawah ini.'}
                      </p>
                    </div>
                  </div>
                  <Badge variant="warning">Tugas: Staff Gudang</Badge>
                </div>

                {isWarehouseRole && canUpdate ? (
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      issuePartsMutation.mutate();
                    }}
                    className="p-5"
                  >
                    <div className="overflow-x-auto">
                      <table className="w-full text-left">
                        <thead className="border-b border-slate-200 text-[11px] font-bold text-slate-500">
                          <tr>
                            <th className="pb-2.5 pr-3">Sparepart Diminta</th>
                            <th className="pb-2.5 pr-3">Diminta</th>
                            <th className="pb-2.5 pr-3">Bin Sumber (Stok)</th>
                            <th className="pb-2.5 pr-2">Qty Serah</th>
                            <th className="pb-2.5">Harga (IDR)</th>
                          </tr>
                        </thead>
                        <tbody>
                          {pendingRequests.map((pr) => (
                            <WarehouseIssueRow
                              key={pr.id}
                              reqItem={pr}
                              value={
                                issueMap[pr.id] ?? {
                                  requestId: pr.id,
                                  balanceId: '',
                                  binId: '',
                                  batchNo: '',
                                  qtyIssued: pr.qtyRequested,
                                  unitPrice: 0,
                                }
                              }
                              onChange={(patch) =>
                                setIssueMap((prev) => ({
                                  ...prev,
                                  [pr.id]: {
                                    ...(prev[pr.id] ?? {
                                      requestId: pr.id,
                                      balanceId: '',
                                      binId: '',
                                      batchNo: '',
                                      qtyIssued: pr.qtyRequested,
                                      unitPrice: 0,
                                    }),
                                    ...patch,
                                  },
                                }))
                              }
                            />
                          ))}
                        </tbody>
                      </table>
                    </div>
                    <div className="mt-4 flex justify-end border-t border-slate-100 pt-4">
                      <Button type="submit" disabled={issuePartsMutation.isPending}>
                        {issuePartsMutation.isPending ? (
                          <Loader2 className="h-4 w-4 animate-spin" />
                        ) : (
                          <PackageCheck className="h-4 w-4" />
                        )}
                        Serahkan Part &amp; Mulai Kerja (Dikerjakan)
                      </Button>
                    </div>
                  </form>
                ) : (
                  <div className="divide-y divide-slate-100 px-5 py-2 text-xs">
                    {pendingRequests.map((pr) => (
                      <div key={pr.id} className="flex items-center justify-between py-2.5">
                        <div>
                          <span className="font-mono font-bold text-slate-900">{pr.item.sku}</span>
                          <span className="ml-2 text-slate-600">{pr.item.name}</span>
                          {pr.notes ? (
                            <p className="text-[11px] text-slate-400">Catatan: {pr.notes}</p>
                          ) : null}
                        </div>
                        <span className="font-mono font-semibold text-amber-800">
                          {formatNumberID(pr.qtyRequested)} {pr.item.uomCode}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            ) : null}

            {/* Mechanic Part Request Form (when OPEN or IN_PROGRESS) */}
            {(wo.status === 'OPEN' || wo.status === 'IN_PROGRESS') && canUpdate && isMechanicRole ? (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  requestPartsMutation.mutate();
                }}
                className="space-y-3.5 rounded-2xl border border-slate-200/80 bg-white p-5"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="flex items-center gap-1.5 text-sm font-bold text-slate-900">
                      <Wrench className="h-4 w-4 text-orange-600" />
                      {wo.status === 'OPEN'
                        ? 'Ajukan Permintaan Sparepart ke Gudang'
                        : 'Ajukan Permintaan Part Tambahan ke Gudang'}
                    </h2>
                    <p className="text-xs text-slate-500">
                      Pilih sparepart yang dibutuhkan — stok baru dipotong setelah Staff Gudang menyerahkan barang.
                    </p>
                  </div>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() =>
                      setRequestRows((prev) => [
                        ...prev,
                        { key: `${Date.now()}-${prev.length}`, itemId: '', qtyRequested: 1, notes: '' },
                      ])
                    }
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Tambah Baris
                  </Button>
                </div>

                <div className="space-y-2.5">
                  {requestRows.map((row, idx) => (
                    <div
                      key={row.key}
                      className="grid grid-cols-1 gap-2 rounded-xl border border-slate-100 bg-slate-50/70 p-3 sm:grid-cols-12 sm:items-center"
                    >
                      <div className="sm:col-span-6">
                        <AsyncSearchableSelect<ItemOption>
                          value={row.itemId}
                          onChange={(val) =>
                            setRequestRows((prev) =>
                              prev.map((r) => (r.key === row.key ? { ...r, itemId: val } : r)),
                            )
                          }
                          endpoint="/items"
                          placeholder="Cari & Pilih Sparepart..."
                          searchPlaceholder="Ketik SKU, barcode, atau nama part..."
                          required
                          sortItems={(list) => {
                            if (!unitItemId) return list;
                            return list.sort((a, b) => {
                              const am = (a.parentUnits ?? []).some((p) => p.parentItemId === unitItemId) ? 1 : 0;
                              const bm = (b.parentUnits ?? []).some((p) => p.parentItemId === unitItemId) ? 1 : 0;
                              return bm - am;
                            });
                          }}
                          mapOption={(it) => {
                            const match = unitItemId
                              ? (it.parentUnits ?? []).find((p) => p.parentItemId === unitItemId)
                              : undefined;
                            return {
                              value: it.id,
                              label: `${match ? '★ ' : ''}${it.sku} — ${it.name}`,
                              sublabel: match
                                ? `Cocok untuk Unit Ini${match.positionNotes ? ` (${match.positionNotes})` : ''}`
                                : it.itemType,
                            };
                          }}
                        />
                      </div>
                      <div className="sm:col-span-2">
                        <Input
                          type="number"
                          min="0.001"
                          step="any"
                          value={row.qtyRequested}
                          onChange={(e) =>
                            setRequestRows((prev) =>
                              prev.map((r) =>
                                r.key === row.key ? { ...r, qtyRequested: Number(e.target.value) } : r,
                              ),
                            )
                          }
                          placeholder="Qty"
                          className="h-9 text-xs"
                          required
                        />
                      </div>
                      <div className="flex items-center gap-1.5 sm:col-span-4">
                        <Input
                          value={row.notes}
                          onChange={(e) =>
                            setRequestRows((prev) =>
                              prev.map((r) => (r.key === row.key ? { ...r, notes: e.target.value } : r)),
                            )
                          }
                          placeholder="Catatan (opsional)"
                          className="h-9 text-xs"
                        />
                        {requestRows.length > 1 ? (
                          <button
                            type="button"
                            onClick={() => setRequestRows((prev) => prev.filter((_, i) => i !== idx))}
                            className="p-1.5 text-slate-400 hover:text-rose-600 cursor-pointer"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        ) : null}
                      </div>
                    </div>
                  ))}
                </div>

                <div className="flex justify-end">
                  <Button type="submit" disabled={requestPartsMutation.isPending}>
                    {requestPartsMutation.isPending ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <Send className="h-4 w-4" />
                    )}
                    Ajukan ke Gudang (Menunggu Part)
                  </Button>
                </div>
              </form>
            ) : null}

            {/* Issued Parts & Services Summary Table */}
            <div className="overflow-hidden rounded-2xl border border-slate-200/80 bg-white">
              <div className="flex items-center justify-between border-b border-slate-100 px-5 py-3.5">
                <h2 className="text-sm font-bold text-slate-900">
                  Part Terpakai &amp; Jasa Servis ({wo.items.length})
                </h2>
                <span className="font-mono text-sm font-bold text-slate-900">
                  Total: {formatCurrencyIDR(totalCost)}
                </span>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-slate-100 bg-slate-50/70 text-[11px] font-semibold text-slate-500">
                    <tr>
                      <th className="px-5 py-2.5">Item / Jasa</th>
                      <th className="px-4 py-2.5">Bin Sumber</th>
                      <th className="px-4 py-2.5 text-right">Qty</th>
                      <th className="px-5 py-2.5 text-right">Harga Satuan</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {wo.items.length === 0 ? (
                      <tr>
                        <td colSpan={4} className="px-5 py-7 text-center text-slate-400">
                          Belum ada sparepart diserahkan atau jasa dicatat.
                        </td>
                      </tr>
                    ) : (
                      wo.items.map((it) => (
                        <tr key={it.id}>
                          <td className="px-5 py-3">
                            <p className="font-medium text-slate-900">{it.item.name}</p>
                            <p className="font-mono text-[11px] text-slate-500">
                              {it.item.sku} · {it.item.itemType}
                            </p>
                          </td>
                          <td className="px-4 py-3 font-mono text-slate-600">
                            {it.bin?.code ?? 'Non-Stok'}
                          </td>
                          <td className="px-4 py-3 text-right font-mono font-semibold">
                            {formatNumberID(it.qtyUsed)}
                          </td>
                          <td className="px-5 py-3 text-right font-mono">
                            {formatCurrencyIDR(it.unitPrice)}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>

              {wo.status === 'IN_PROGRESS' && canUpdate && isMechanicRole ? (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (!serviceItemId) return;
                    addServiceMutation.mutate();
                  }}
                  className="grid grid-cols-1 gap-2.5 border-t border-slate-100 bg-slate-50/60 p-4 sm:grid-cols-12 sm:items-end"
                >
                  <div className="sm:col-span-6">
                    <Label className="text-[11px]">Tambah Jasa Servis (SERVICE_LTS)</Label>
                    <AsyncSearchableSelect<ItemOption>
                      value={serviceItemId}
                      onChange={(val) => setServiceItemId(val)}
                      endpoint="/items"
                      extraParams={{ itemType: 'SERVICE_LTS' }}
                      placeholder="Pilih Jasa Servis..."
                      searchPlaceholder="Cari nama jasa..."
                      mapOption={(it) => ({ value: it.id, label: `${it.sku} — ${it.name}` })}
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <Label className="text-[11px]">Qty / Jam</Label>
                    <Input
                      type="number"
                      min="0.1"
                      step="any"
                      value={serviceQty}
                      onChange={(e) => setServiceQty(Number(e.target.value))}
                      className="h-9 text-xs"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <Label className="text-[11px]">Tarif (IDR)</Label>
                    <Input
                      type="number"
                      min="0"
                      step="any"
                      value={servicePrice}
                      onChange={(e) => setServicePrice(Number(e.target.value))}
                      className="h-9 text-xs"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <Button
                      type="submit"
                      size="sm"
                      variant="outline"
                      className="h-9 w-full"
                      disabled={!serviceItemId || addServiceMutation.isPending}
                    >
                      + Jasa
                    </Button>
                  </div>
                </form>
              ) : null}
            </div>
          </div>

          {/* RIGHT SIDE COLUMN (4 cols): Info Unit/PIC & Strict Before/After Photos */}
          <div className="space-y-5 lg:col-span-4">
            {/* Info Unit, Pelanggan, Mekanik/PIC, Keluhan */}
            <div className="space-y-4 rounded-2xl border border-slate-200/80 bg-white p-5 text-xs">
              <h2 className="text-sm font-bold text-slate-900">Informasi Unit &amp; Penugasan</h2>

              <div className="space-y-3 divide-y divide-slate-100">
                <div>
                  <p className="text-[11px] font-medium text-slate-400">Pelanggan</p>
                  <p className="mt-0.5 font-semibold text-slate-900">{wo.customer.name}</p>
                  <p className="font-mono text-[11px] text-slate-500">{wo.customer.code}</p>
                </div>

                <div className="pt-3">
                  <p className="text-[11px] font-medium text-slate-400">Unit Kendaraan / VIN</p>
                  {wo.itemUnit ? (
                    <>
                      <p className="mt-0.5 font-mono font-semibold text-slate-900">
                        {wo.itemUnit.vinNo}
                      </p>
                      <p className="text-[11px] text-slate-500">
                        {wo.itemUnit.item?.name ?? 'Unit Terdaftar'}
                        {wo.itemUnit.color ? ` · ${wo.itemUnit.color}` : ''}
                      </p>
                    </>
                  ) : (
                    <p className="mt-0.5 text-slate-500">Servis Umum (Tanpa VIN)</p>
                  )}
                </div>

                <div className="pt-3">
                  <p className="text-[11px] font-medium text-slate-400">Mekanik / PIC Ditugaskan</p>
                  {canUpdate && wo.status !== 'COMPLETED' ? (
                    <div className="mt-1.5">
                      <AsyncSearchableSelect<AssigneeOption>
                        value={wo.mechanic?.id ?? ''}
                        initialLabel={wo.mechanic?.fullName}
                        onChange={(val) =>
                          statusMutation.mutate({ status: wo.status, mechanicId: val || null })
                        }
                        endpoint="/work-orders/assignees"
                        placeholder="Pilih Mekanik / PIC..."
                        searchPlaceholder="Cari nama mekanik..."
                        mapOption={(u) => ({
                          value: u.id,
                          label: u.fullName,
                          sublabel: `${u.role.name} (@${u.username})`,
                        })}
                      />
                    </div>
                  ) : (
                    <p className="mt-0.5 font-semibold text-slate-900">
                      {wo.mechanic?.fullName ?? 'Belum ditugaskan'}
                    </p>
                  )}
                </div>

                <div className="pt-3">
                  <p className="text-[11px] font-medium text-slate-400">Keluhan / Instruksi Servis</p>
                  <p className="mt-1 whitespace-pre-line leading-relaxed text-slate-700">
                    {wo.complaintNotes || '-'}
                  </p>
                </div>
              </div>
            </div>

            {/* Strict Before & After Photo Documentation */}
            <div className="space-y-4 rounded-2xl border border-slate-200/80 bg-white p-5">
              <div className="flex flex-wrap items-start justify-between gap-2 border-b border-slate-100 pb-3">
                <div>
                  <h2 className="text-sm font-bold text-slate-900">Dokumentasi Before &amp; After</h2>
                  <p className="mt-0.5 text-[11px] text-slate-500">
                    Wajib minimal 1 foto BEFORE &amp; 1 foto AFTER sebelum menyelesaikan WO.
                  </p>
                </div>
                <div className="flex items-center gap-1.5 text-[11px] font-semibold">
                  <span
                    className={cn(
                      'inline-flex items-center gap-1 rounded-full px-2 py-0.5',
                      beforeEvidences.length > 0
                        ? 'bg-emerald-50 text-emerald-700'
                        : 'bg-slate-100 text-slate-500',
                    )}
                  >
                    {beforeEvidences.length > 0 ? (
                      <CheckCircle2 className="h-3 w-3" />
                    ) : (
                      <Circle className="h-3 w-3" />
                    )}
                    B:{beforeEvidences.length}
                  </span>
                  <span
                    className={cn(
                      'inline-flex items-center gap-1 rounded-full px-2 py-0.5',
                      afterEvidences.length > 0
                        ? 'bg-emerald-50 text-emerald-700'
                        : 'bg-slate-100 text-slate-500',
                    )}
                  >
                    {afterEvidences.length > 0 ? (
                      <CheckCircle2 className="h-3 w-3" />
                    ) : (
                      <Circle className="h-3 w-3" />
                    )}
                    A:{afterEvidences.length}
                  </span>
                </div>
              </div>

              {/* BEFORE Section */}
              <div className="space-y-2.5 rounded-xl border border-slate-100 bg-slate-50/50 p-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-slate-800">Foto BEFORE (Sebelum)</span>
                  {canUpdate && wo.status !== 'COMPLETED' ? (
                    <>
                      <input
                        ref={beforeInputRef}
                        type="file"
                        accept="image/jpeg,image/png,image/webp"
                        capture="environment"
                        className="hidden"
                        onChange={(e) => {
                          const f = e.target.files?.[0];
                          if (f) void handleUploadEvidence('BEFORE', f);
                          e.target.value = '';
                        }}
                      />
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={uploadingStage === 'BEFORE'}
                        onClick={() => beforeInputRef.current?.click()}
                      >
                        {uploadingStage === 'BEFORE' ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <Camera className="h-3.5 w-3.5" />
                        )}
                        Unggah
                      </Button>
                    </>
                  ) : null}
                </div>
                {beforeEvidences.length === 0 ? (
                  <p className="rounded-lg border border-dashed border-slate-200 bg-white py-5 text-center text-[11px] text-slate-400">
                    Belum ada foto sebelum pengerjaan.
                  </p>
                ) : (
                  <div className="grid grid-cols-2 gap-2">
                    {beforeEvidences.map((ev) => (
                      <EvidenceThumb
                        key={ev.id}
                        ev={ev}
                        canDelete={canUpdate && wo.status !== 'COMPLETED'}
                        onZoom={(src, caption) => setLightbox({ src, caption })}
                        onDelete={() => deleteEvidenceMutation.mutate(ev.id)}
                      />
                    ))}
                  </div>
                )}
              </div>

              {/* AFTER Section */}
              <div className="space-y-2.5 rounded-xl border border-slate-100 bg-slate-50/50 p-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-slate-800">Foto AFTER (Sesudah)</span>
                  {canUpdate && wo.status !== 'COMPLETED' ? (
                    <>
                      <input
                        ref={afterInputRef}
                        type="file"
                        accept="image/jpeg,image/png,image/webp"
                        capture="environment"
                        className="hidden"
                        onChange={(e) => {
                          const f = e.target.files?.[0];
                          if (f) void handleUploadEvidence('AFTER', f);
                          e.target.value = '';
                        }}
                      />
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={uploadingStage === 'AFTER'}
                        onClick={() => afterInputRef.current?.click()}
                      >
                        {uploadingStage === 'AFTER' ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <Camera className="h-3.5 w-3.5" />
                        )}
                        Unggah
                      </Button>
                    </>
                  ) : null}
                </div>
                {afterEvidences.length === 0 ? (
                  <p className="rounded-lg border border-dashed border-slate-200 bg-white py-5 text-center text-[11px] text-slate-400">
                    Belum ada foto hasil selesai.
                  </p>
                ) : (
                  <div className="grid grid-cols-2 gap-2">
                    {afterEvidences.map((ev) => (
                      <EvidenceThumb
                        key={ev.id}
                        ev={ev}
                        canDelete={canUpdate && wo.status !== 'COMPLETED'}
                        onZoom={(src, caption) => setLightbox({ src, caption })}
                        onDelete={() => deleteEvidenceMutation.mutate(ev.id)}
                      />
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Lightbox preview for Before/After photo */}
      {lightbox ? (
        <div
          className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-950/85 p-4 backdrop-blur-xs"
          onClick={() => setLightbox(null)}
        >
          <div className="relative max-h-[90vh] max-w-3xl overflow-hidden rounded-2xl bg-slate-900 shadow-2xl">
            <div className="flex items-center justify-between border-b border-white/10 px-4 py-2.5 text-xs text-white">
              <span className="truncate font-semibold">{lightbox.caption}</span>
              <button
                type="button"
                onClick={() => setLightbox(null)}
                className="rounded-full p-1 text-white/70 hover:bg-white/10 hover:text-white cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={lightbox.src} alt={lightbox.caption} className="max-h-[82vh] w-auto object-contain" />
          </div>
        </div>
      ) : null}
    </>
  );
}
