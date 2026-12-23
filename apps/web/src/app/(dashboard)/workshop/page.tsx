'use client';

import * as React from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { ColumnDef } from '@tanstack/react-table';
import {
  ArrowUpRight,
  Building2,
  Camera,
  CheckCircle2,
  Loader2,
  Package,
  Plus,
  Trash2,
  UserCheck,
} from 'lucide-react';
import { toast } from 'sonner';
import { WorkOrderStatusEnum, type ItemTypeValue, type WorkOrderStatusValue } from '@wms/shared';
import { DataTable } from '@/components/shared/data-table';
import { AsyncSearchableSelect } from '@/components/ui/async-searchable-select';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select } from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { WO_STAGE_META, type WoDetailRecord } from '@/components/workshop/wo-detail-view';
import { useAuth } from '@/hooks/use-auth';
import { apiClient, ApiError } from '@/lib/api-client';
import { cn, formatDateTimeID } from '@/lib/utils';

interface CustomerOption {
  id: string;
  code: string;
  name: string;
}

interface AssigneeOption {
  id: string;
  username: string;
  fullName: string;
  role: { code: string; name: string };
}

interface UnitOption {
  id: string;
  vinNo: string;
  plateNumber?: string | null;
  color: string | null;
  customer?: { id: string; code: string; name: string } | null;
  item: { id: string; name: string };
}

interface PartOption {
  id: string;
  sku: string;
  name: string;
  itemType: ItemTypeValue;
  uom?: { code: string; name: string } | null;
  parentUnits?: Array<{ parentItemId: string; positionNotes: string | null }>;
}

const WO_BADGE: Record<WorkOrderStatusValue, 'default' | 'secondary' | 'warning' | 'success'> = {
  OPEN: 'default',
  WAITING_PARTS: 'warning',
  IN_PROGRESS: 'secondary',
  COMPLETED: 'success',
};

const OWNER_PILL_STYLE: Record<WorkOrderStatusValue, string> = {
  OPEN: 'text-blue-700 bg-blue-50 border-blue-200/80',
  WAITING_PARTS: 'text-amber-800 bg-amber-50 border-amber-200/80',
  IN_PROGRESS: 'text-blue-700 bg-blue-50 border-blue-200/80',
  COMPLETED: 'text-emerald-700 bg-emerald-50 border-emerald-200/80',
};

export default function WorkshopPage() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const { user, hasPermission } = useAuth();
  const canCreate = hasPermission('workshop:create');
  const roleCode = user?.role?.code ?? '';
  const isBarrackPic = roleCode === 'BARRACK_PIC';
  const isMechanic = roleCode === 'MECHANIC';
  const isWarehouse = roleCode === 'WAREHOUSE_STAFF' || roleCode === 'WAREHOUSE_MANAGER';

  const [viewMode, setViewMode] = React.useState<'mine' | 'all'>(() =>
    isMechanic || isWarehouse ? 'mine' : 'all',
  );
  const [page, setPage] = React.useState(1);
  const limit = 20;
  const [search, setSearch] = React.useState('');
  const [statusFilter, setStatusFilter] = React.useState('');
  const [mechanicFilter, setMechanicFilter] = React.useState('');

  React.useEffect(() => {
    if (isMechanic || isWarehouse) {
      setViewMode('mine');
    }
  }, [isMechanic, isWarehouse]);

  React.useEffect(() => {
    const q = new URLSearchParams(window.location.search).get('search');
    if (q) setSearch(q);
  }, []);

  const [createOpen, setCreateOpen] = React.useState(false);
  const [customerId, setCustomerId] = React.useState('');
  const [customerInitialLabel, setCustomerInitialLabel] = React.useState<string | undefined>(undefined);
  const [itemUnitId, setItemUnitId] = React.useState('');
  const [selectedUnitItemId, setSelectedUnitItemId] = React.useState<string | undefined>(undefined);
  const [mechanicId, setMechanicId] = React.useState('');
  const [complaintNotes, setComplaintNotes] = React.useState('');
  const [suggestedRows, setSuggestedRows] = React.useState<
    Array<{ key: string; itemId: string; uomCode: string; qtyRequested: number; notes: string }>
  >([]);

  const effectiveStatusFilter =
    viewMode === 'mine' && isWarehouse ? 'WAITING_PARTS' : statusFilter || undefined;

  const woQuery = useQuery({
    queryKey: ['work-orders', { page, limit, search, statusFilter: effectiveStatusFilter, mechanicFilter }],
    queryFn: () =>
      apiClient.getPaginated<WoDetailRecord>('/work-orders', {
        page,
        limit,
        search: search || undefined,
        status: effectiveStatusFilter,
        mechanicId: mechanicFilter || undefined,
      }),
  });

  const displayedWos = React.useMemo(() => {
    const raw = woQuery.data?.data ?? [];
    if (viewMode !== 'mine') return raw;
    if (isMechanic) {
      return raw.filter(
        (w) =>
          (w.status === 'OPEN' || w.status === 'IN_PROGRESS') &&
          (!w.mechanic || w.mechanic.id === user?.id),
      );
    }
    if (isWarehouse) {
      return raw.filter((w) => w.status === 'WAITING_PARTS');
    }
    return raw.filter((w) => w.status !== 'COMPLETED');
  }, [woQuery.data, viewMode, isMechanic, isWarehouse, user?.id]);

  const createMutation = useMutation({
    mutationFn: () => {
      const validParts = suggestedRows.filter((r) => r.itemId);
      if (!complaintNotes.trim() && validParts.length === 0) {
        throw new Error('Isi keluhan/instruksi servis atau pilih minimal 1 usulan sparepart.');
      }
      return apiClient.post<WoDetailRecord>('/work-orders', {
        ...(isBarrackPic ? {} : { customerId: customerId || undefined }),
        itemUnitId: itemUnitId || null,
        mechanicId: isBarrackPic ? null : mechanicId || null,
        complaintNotes: complaintNotes.trim() || null,
        suggestedParts: validParts.map((r) => ({
          itemId: r.itemId,
          qtyRequested: r.qtyRequested,
          notes: r.notes.trim() || null,
        })),
      });
    },
    onSuccess: (created) => {
      toast.success('Work Order berhasil dibuat.');
      queryClient.invalidateQueries({ queryKey: ['work-orders'] });
      setCreateOpen(false);
      setCustomerId('');
      setCustomerInitialLabel(undefined);
      setItemUnitId('');
      setSelectedUnitItemId(undefined);
      setMechanicId('');
      setComplaintNotes('');
      setSuggestedRows([]);
      router.push(`/workshop/detail?id=${created.id}`);
    },
    onError: (err) =>
      toast.error(
        err instanceof ApiError
          ? err.message
          : err instanceof Error
            ? err.message
            : 'Gagal membuat Work Order.',
      ),
  });

  const columns: ColumnDef<WoDetailRecord>[] = [
    {
      accessorKey: 'woNumber',
      header: 'No. Work Order',
      cell: ({ row }) => (
        <div>
          <Link
            href={`/workshop/detail?id=${row.original.id}`}
            className="font-mono font-semibold text-blue-600 hover:text-blue-700 hover:underline"
          >
            {row.original.woNumber}
          </Link>
          <p className="text-xs text-slate-500">{formatDateTimeID(row.original.createdAt)}</p>
        </div>
      ),
    },
    {
      id: 'customer',
      header: 'Lokasi / Site & Unit (Plat / VIN)',
      cell: ({ row }) => (
        <div>
          <p className="font-medium text-slate-900">{row.original.customer.name}</p>
          <div className="mt-0.5 flex flex-wrap items-center gap-1.5">
            {row.original.itemUnit?.plateNumber ? (
              <span className="inline-flex items-center rounded bg-slate-900 px-1.5 py-0.5 font-mono text-[10px] font-bold tracking-wider text-white">
                {row.original.itemUnit.plateNumber}
              </span>
            ) : null}
            <span className="font-mono text-xs text-slate-500">
              {row.original.itemUnit ? `VIN: ${row.original.itemUnit.vinNo}` : 'Servis Umum (Tanpa VIN)'}
            </span>
          </div>
        </div>
      ),
    },
    {
      id: 'mechanic',
      header: 'Mekanik / PIC',
      cell: ({ row }) =>
        row.original.mechanic ? (
          <span className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-800">
            <UserCheck className="h-3.5 w-3.5 text-slate-400" />
            {row.original.mechanic.fullName}
          </span>
        ) : (
          <span className="text-xs italic text-slate-400">Belum ditugaskan</span>
        ),
    },
    {
      accessorKey: 'status',
      header: 'Status & Penanggung Jawab',
      cell: ({ row }) => {
        const st = row.original.status;
        const meta = WO_STAGE_META[st];
        const pendingReqs = (row.original.partRequests ?? []).filter((r) => r.status === 'PENDING');

        return (
          <div className="flex flex-col items-start gap-1">
            <div className="flex flex-wrap items-center gap-1.5">
              <Badge variant={WO_BADGE[st]}>{meta.label}</Badge>
              <span
                className={cn(
                  'inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-semibold',
                  OWNER_PILL_STYLE[st],
                )}
              >
                {st === 'COMPLETED' ? 'Selesai' : `PIC: ${meta.owner}`}
              </span>
            </div>
            {st === 'WAITING_PARTS' && pendingReqs.length > 0 ? (
              <div className="flex flex-wrap items-center gap-1 text-[11px] font-medium text-amber-800">
                <Package className="h-3 w-3 shrink-0" />
                <span>
                  {pendingReqs
                    .slice(0, 2)
                    .map((r) => `${r.item.sku} ×${r.qtyRequested}`)
                    .join(', ')}
                  {pendingReqs.length > 2 ? ` (+${pendingReqs.length - 2} lainnya)` : ''}
                </span>
              </div>
            ) : null}
          </div>
        );
      },
    },
    {
      id: 'evidence',
      header: 'Foto B / A',
      cell: ({ row }) => {
        const evs = row.original.evidences ?? [];
        const beforeCount = evs.filter((e) => e.stage === 'BEFORE').length;
        const afterCount = evs.filter((e) => e.stage === 'AFTER').length;
        const ready = beforeCount >= 1 && afterCount >= 1;
        return (
          <span
            className={cn(
              'inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium tabular-nums',
              ready
                ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                : 'border-slate-200 bg-slate-50 text-slate-600',
            )}
            title={`Foto Before: ${beforeCount}, Foto After: ${afterCount}`}
          >
            {ready ? (
              <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
            ) : (
              <Camera className="h-3.5 w-3.5 text-slate-400" />
            )}
            <span>
              B:{beforeCount} · A:{afterCount}
            </span>
          </span>
        );
      },
    },
    {
      id: 'actions',
      header: 'Aksi',
      cell: ({ row }) => (
        <Link href={`/workshop/detail?id=${row.original.id}`}>
          <Button variant="outline" size="sm">
            Buka Detail
            <ArrowUpRight className="h-3.5 w-3.5" />
          </Button>
        </Link>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Workshop &amp; Work Order Bengkel</h1>
          <p className="text-sm text-slate-500">
            {isBarrackPic && user?.customer
              ? `Portal pengajuan & pemantauan Work Order khusus ${user.customer.name}.`
              : 'Alur serah-terima terstruktur: Dibuka (Mekanik) → Menunggu Part (Staff Gudang) → Dikerjakan (Mekanik) → Selesai dengan foto kamera & Dual TTD.'}
          </p>
        </div>
        {canCreate ? (
          <Button onClick={() => setCreateOpen(true)}>
            <Plus className="h-4 w-4" />
            Buat Work Order
          </Button>
        ) : null}
      </div>

      {!isBarrackPic ? (
        <div className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-white p-1 shadow-2xs">
          <button
            type="button"
            onClick={() => {
              setViewMode('mine');
              setPage(1);
            }}
            className={cn(
              'rounded-full px-3.5 py-1.5 text-xs font-semibold transition-colors cursor-pointer',
              viewMode === 'mine'
                ? 'bg-blue-600 text-white shadow-2xs'
                : 'text-slate-600 hover:bg-slate-100',
            )}
          >
            {isWarehouse
              ? 'Antrean Permintaan Part'
              : isMechanic
                ? 'Tugas Saya'
                : 'Menunggu Tindakan'}
          </button>
          <button
            type="button"
            onClick={() => {
              setViewMode('all');
              setPage(1);
            }}
            className={cn(
              'rounded-full px-3.5 py-1.5 text-xs font-semibold transition-colors cursor-pointer',
              viewMode === 'all'
                ? 'bg-blue-600 text-white shadow-2xs'
                : 'text-slate-600 hover:bg-slate-100',
            )}
          >
            Semua Work Order
          </button>
        </div>
      ) : null}

      <DataTable
        columns={columns}
        data={displayedWos}
        meta={woQuery.data?.meta}
        isLoading={woQuery.isLoading}
        isError={woQuery.isError}
        onRetry={() => woQuery.refetch()}
        search={search}
        onSearchChange={(v) => {
          setSearch(v);
          setPage(1);
        }}
        searchPlaceholder="Cari No. WO, nomor plat, lokasi/site, atau VIN..."
        page={page}
        onPageChange={setPage}
        filters={
          <>
            <Select
              value={statusFilter}
              onChange={(e) => {
                setStatusFilter(e.target.value);
                setPage(1);
              }}
              className="w-56"
            >
              <option value="">Semua Status</option>
              {WorkOrderStatusEnum.options.map((s) => (
                <option key={s} value={s}>
                  {WO_STAGE_META[s].label} ({WO_STAGE_META[s].owner})
                </option>
              ))}
            </Select>
            {!isBarrackPic ? (
              <div className="w-56">
                <AsyncSearchableSelect<AssigneeOption>
                  value={mechanicFilter}
                  onChange={(val) => {
                    setMechanicFilter(val);
                    setPage(1);
                  }}
                  endpoint="/work-orders/assignees"
                  placeholder="Semua Mekanik / PIC"
                  searchPlaceholder="Cari nama mekanik / PIC..."
                  mapOption={(u) => ({
                    value: u.id,
                    label: u.fullName,
                    sublabel: `${u.role.name} (@${u.username})`,
                  })}
                />
              </div>
            ) : null}
          </>
        }
      />

      {/* Modal Buat WO */}
      <Dialog
        open={createOpen}
        onOpenChange={setCreateOpen}
        title="Buat Work Order Baru"
        description="Pilih unit berdasarkan Nomor Plat/VIN, tulis keluhan, dan/atau lampirkan usulan sparepart untuk dianalisa Mekanik."
        maxWidthClassName="max-w-2xl"
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            createMutation.mutate();
          }}
          className="space-y-4"
        >
          <div>
            <Label>Unit Kendaraan (Nomor Plat / VIN)</Label>
            <AsyncSearchableSelect<UnitOption>
              value={itemUnitId}
              onChange={(val, chosen) => {
                setItemUnitId(val);
                setSelectedUnitItemId(chosen?.item?.id);
                if (!isBarrackPic && chosen?.customer && !customerId) {
                  setCustomerId(chosen.customer.id);
                  setCustomerInitialLabel(`${chosen.customer.code} — ${chosen.customer.name}`);
                }
              }}
              endpoint="/item-units"
              placeholder="Cari Nomor Plat, VIN, atau model unit..."
              searchPlaceholder="Ketik Nomor Plat (misal B 1234 TNI) atau VIN..."
              mapOption={(u) => ({
                value: u.id,
                label: `${u.plateNumber ? `[${u.plateNumber}] ` : ''}${u.item.name}`,
                sublabel: `VIN: ${u.vinNo}${u.customer ? ` · ${u.customer.name}` : ''}`,
              })}
            />
          </div>

          {isBarrackPic ? (
            <div className="flex items-center gap-2 rounded-xl border border-blue-200/80 bg-blue-50/50 px-3.5 py-2.5 text-xs">
              <Building2 className="h-4 w-4 shrink-0 text-blue-600" />
              <div>
                <p className="text-[11px] text-slate-500">Lokasi / Site Pemohon</p>
                <p className="font-bold text-slate-900">
                  {user?.customer ? `${user.customer.code} — ${user.customer.name}` : 'Belum terhubung ke Lokasi'}
                </p>
              </div>
            </div>
          ) : (
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <Label>Lokasi / Site Tujuan *</Label>
                <AsyncSearchableSelect<CustomerOption>
                  value={customerId}
                  initialLabel={customerInitialLabel}
                  onChange={(val) => setCustomerId(val)}
                  endpoint="/customers"
                  placeholder="Cari & Pilih Lokasi / Site..."
                  searchPlaceholder="Ketik kode atau nama lokasi/customer..."
                  required
                  mapOption={(c) => ({
                    value: c.id,
                    label: `${c.code} — ${c.name}`,
                  })}
                />
              </div>
              <div>
                <Label>Penugasan Mekanik / PIC</Label>
                <AsyncSearchableSelect<AssigneeOption>
                  value={mechanicId}
                  onChange={(val) => setMechanicId(val)}
                  endpoint="/work-orders/assignees"
                  placeholder="Pilih Mekanik / PIC..."
                  searchPlaceholder="Ketik nama mekanik..."
                  mapOption={(u) => ({
                    value: u.id,
                    label: u.fullName,
                    sublabel: `${u.role.name} (@${u.username})`,
                  })}
                />
              </div>
            </div>
          )}

          <div>
            <Label>Keluhan / Instruksi Servis</Label>
            <Textarea
              value={complaintNotes}
              onChange={(e) => setComplaintNotes(e.target.value)}
              placeholder="Contoh: Rem depan bunyi saat mengerem, perlu cek kampas rem & minyak rem..."
            />
          </div>

          {/* Optional Suggested Spareparts */}
          <div className="space-y-2.5 rounded-2xl border border-slate-200/80 bg-slate-50/60 p-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="text-xs font-bold text-slate-900">
                  Usulan Sparepart (Opsional — untuk dianalisa Mekanik)
                </p>
                <p className="text-[11px] text-slate-500">
                  Boleh dikosongkan jika hanya menulis keluhan. Mekanik akan meninjau sebelum meminta ke Gudang Kudus.
                </p>
              </div>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() =>
                  setSuggestedRows((prev) => [
                    ...prev,
                    { key: `${Date.now()}-${prev.length}`, itemId: '', uomCode: '', qtyRequested: 1, notes: '' },
                  ])
                }
              >
                <Plus className="h-3.5 w-3.5" />
                Tambah Part
              </Button>
            </div>

            {suggestedRows.length > 0 ? (
              <div className="space-y-2">
                <div className="hidden px-2.5 text-[11px] font-bold uppercase tracking-wide text-slate-500 sm:grid sm:grid-cols-12 sm:gap-2">
                  <div className="sm:col-span-5">Sparepart / Item</div>
                  <div className="sm:col-span-2">Jumlah (Qty)</div>
                  <div className="sm:col-span-2">Satuan</div>
                  <div className="sm:col-span-3">Catatan</div>
                </div>
                {suggestedRows.map((row, idx) => (
                  <div
                    key={row.key}
                    className="grid grid-cols-1 gap-2 rounded-xl border border-slate-200/70 bg-white p-2.5 sm:grid-cols-12 sm:items-center"
                  >
                    <div className="sm:col-span-5">
                      <Label className="mb-1 block text-[11px] text-slate-500 sm:hidden">
                        Sparepart / Item
                      </Label>
                      <AsyncSearchableSelect<PartOption>
                        value={row.itemId}
                        onChange={(val, chosen) =>
                          setSuggestedRows((prev) =>
                            prev.map((r) =>
                              r.key === row.key
                                ? { ...r, itemId: val, uomCode: chosen?.uom?.code ?? (val ? r.uomCode : '') }
                                : r,
                            ),
                          )
                        }
                        endpoint="/items"
                        placeholder="Cari & Pilih Sparepart..."
                        searchPlaceholder="Ketik SKU atau nama sparepart..."
                        sortItems={(list) => {
                          if (!selectedUnitItemId) return list;
                          return list.sort((a, b) => {
                            const am = (a.parentUnits ?? []).some((p) => p.parentItemId === selectedUnitItemId) ? 1 : 0;
                            const bm = (b.parentUnits ?? []).some((p) => p.parentItemId === selectedUnitItemId) ? 1 : 0;
                            return bm - am;
                          });
                        }}
                        mapOption={(it) => {
                          const match = selectedUnitItemId
                            ? (it.parentUnits ?? []).find((p) => p.parentItemId === selectedUnitItemId)
                            : undefined;
                          const uomTag = it.uom?.code ? `${it.uom.code} · ` : '';
                          return {
                            value: it.id,
                            label: `${match ? '★ ' : ''}${it.sku} — ${it.name}`,
                            sublabel: match ? `${uomTag}Cocok untuk Unit Ini` : `${uomTag}${it.itemType}`,
                          };
                        }}
                      />
                    </div>
                    <div className="grid grid-cols-2 gap-2 sm:col-span-4 sm:grid-cols-4">
                      <div className="sm:col-span-2">
                        <Label className="mb-1 block text-[11px] text-slate-500 sm:hidden">
                          Jumlah (Qty)
                        </Label>
                        <Input
                          type="number"
                          min="0.001"
                          step="any"
                          value={row.qtyRequested}
                          onChange={(e) =>
                            setSuggestedRows((prev) =>
                              prev.map((r) =>
                                r.key === row.key ? { ...r, qtyRequested: Number(e.target.value) } : r,
                              ),
                            )
                          }
                          placeholder="Qty"
                          className="h-9 text-xs"
                        />
                      </div>
                      <div className="sm:col-span-2">
                        <Label className="mb-1 block text-[11px] text-slate-500 sm:hidden">
                          Satuan
                        </Label>
                        <div className="flex h-9 items-center justify-center rounded-lg border border-slate-200 bg-slate-50 px-2 font-mono text-xs font-bold text-slate-700">
                          {row.uomCode || <span className="font-sans font-normal text-slate-400">-</span>}
                        </div>
                      </div>
                    </div>
                    <div className="sm:col-span-3">
                      <Label className="mb-1 block text-[11px] text-slate-500 sm:hidden">
                        Catatan
                      </Label>
                      <div className="flex items-center gap-1.5">
                        <Input
                          value={row.notes}
                          onChange={(e) =>
                            setSuggestedRows((prev) =>
                              prev.map((r) => (r.key === row.key ? { ...r, notes: e.target.value } : r)),
                            )
                          }
                          placeholder="Catatan (opsional)"
                          className="h-9 text-xs"
                        />
                        <button
                          type="button"
                          onClick={() => setSuggestedRows((prev) => prev.filter((_, i) => i !== idx))}
                          className="p-1.5 text-slate-400 hover:text-rose-600 cursor-pointer"
                          title="Hapus baris"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            ) : null}
          </div>

          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setCreateOpen(false)}>
              Batal
            </Button>
            <Button type="submit" disabled={createMutation.isPending}>
              {createMutation.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
              Simpan &amp; Buka WO
            </Button>
          </div>
        </form>
      </Dialog>
    </div>
  );
}
