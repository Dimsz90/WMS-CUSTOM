'use client';

import * as React from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { ColumnDef } from '@tanstack/react-table';
import { ArrowUpRight, Camera, CheckCircle2, Loader2, Package, Plus, UserCheck } from 'lucide-react';
import { toast } from 'sonner';
import { WorkOrderStatusEnum, type WorkOrderStatusValue } from '@wms/shared';
import { DataTable } from '@/components/shared/data-table';
import { AsyncSearchableSelect } from '@/components/ui/async-searchable-select';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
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

const WO_BADGE: Record<WorkOrderStatusValue, 'default' | 'secondary' | 'warning' | 'success'> = {
  OPEN: 'default',
  WAITING_PARTS: 'warning',
  IN_PROGRESS: 'secondary',
  COMPLETED: 'success',
};

const OWNER_PILL_STYLE: Record<WorkOrderStatusValue, string> = {
  OPEN: 'text-orange-700 bg-orange-50 border-orange-200/80',
  WAITING_PARTS: 'text-amber-800 bg-amber-50 border-amber-200/80',
  IN_PROGRESS: 'text-blue-700 bg-blue-50 border-blue-200/80',
  COMPLETED: 'text-emerald-700 bg-emerald-50 border-emerald-200/80',
};

export default function WorkshopPage() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const { hasPermission } = useAuth();
  const canCreate = hasPermission('workshop:create');

  const [page, setPage] = React.useState(1);
  const limit = 20;
  const [search, setSearch] = React.useState('');
  const [statusFilter, setStatusFilter] = React.useState('');
  const [mechanicFilter, setMechanicFilter] = React.useState('');

  const [createOpen, setCreateOpen] = React.useState(false);
  const [customerId, setCustomerId] = React.useState('');
  const [itemUnitId, setItemUnitId] = React.useState('');
  const [mechanicId, setMechanicId] = React.useState('');
  const [complaintNotes, setComplaintNotes] = React.useState('');

  const woQuery = useQuery({
    queryKey: ['work-orders', { page, limit, search, statusFilter, mechanicFilter }],
    queryFn: () =>
      apiClient.getPaginated<WoDetailRecord>('/work-orders', {
        page,
        limit,
        search: search || undefined,
        status: statusFilter || undefined,
        mechanicId: mechanicFilter || undefined,
      }),
  });

  const createMutation = useMutation({
    mutationFn: () =>
      apiClient.post<WoDetailRecord>('/work-orders', {
        customerId,
        itemUnitId: itemUnitId || null,
        mechanicId: mechanicId || null,
        complaintNotes: complaintNotes || null,
      }),
    onSuccess: (created) => {
      toast.success('Work Order berhasil dibuat.');
      queryClient.invalidateQueries({ queryKey: ['work-orders'] });
      setCreateOpen(false);
      setCustomerId('');
      setItemUnitId('');
      setMechanicId('');
      setComplaintNotes('');
      router.push(`/workshop/detail?id=${created.id}`);
    },
    onError: (err) => toast.error(err instanceof ApiError ? err.message : 'Gagal membuat Work Order.'),
  });

  const columns: ColumnDef<WoDetailRecord>[] = [
    {
      accessorKey: 'woNumber',
      header: 'No. Work Order',
      cell: ({ row }) => (
        <div>
          <Link
            href={`/workshop/detail?id=${row.original.id}`}
            className="font-mono font-semibold text-orange-600 hover:text-orange-700 hover:underline"
          >
            {row.original.woNumber}
          </Link>
          <p className="text-xs text-slate-500">{formatDateTimeID(row.original.createdAt)}</p>
        </div>
      ),
    },
    {
      id: 'customer',
      header: 'Pelanggan & Unit VIN',
      cell: ({ row }) => (
        <div>
          <p className="font-medium text-slate-900">{row.original.customer.name}</p>
          <p className="font-mono text-xs text-slate-500">
            {row.original.itemUnit ? `VIN: ${row.original.itemUnit.vinNo}` : 'Servis Umum (Tanpa VIN)'}
          </p>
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
      header: 'Status & Giliran',
      cell: ({ row }) => {
        const st = row.original.status;
        const meta = WO_STAGE_META[st];
        const pendingCount = (row.original.partRequests ?? []).filter((r) => r.status === 'PENDING').length;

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
                {st === 'COMPLETED' ? 'Arsip' : `Giliran: ${meta.owner}`}
              </span>
            </div>
            {st === 'WAITING_PARTS' && pendingCount > 0 ? (
              <span className="inline-flex items-center gap-1 text-[11px] font-medium text-amber-700">
                <Package className="h-3 w-3" />
                {pendingCount} permintaan part menunggu serah terima
              </span>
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
            Alur serah-terima terstruktur: Dibuka (Mekanik) → Menunggu Part (Staff Gudang) → Dikerjakan (Mekanik) → Selesai dengan foto Before &amp; After.
          </p>
        </div>
        {canCreate ? (
          <Button onClick={() => setCreateOpen(true)}>
            <Plus className="h-4 w-4" />
            Buat Work Order
          </Button>
        ) : null}
      </div>

      <DataTable
        columns={columns}
        data={woQuery.data?.data ?? []}
        meta={woQuery.data?.meta}
        isLoading={woQuery.isLoading}
        isError={woQuery.isError}
        onRetry={() => woQuery.refetch()}
        search={search}
        onSearchChange={(v) => {
          setSearch(v);
          setPage(1);
        }}
        searchPlaceholder="Cari No. WO, customer, atau VIN..."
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
          </>
        }
      />

      {/* Modal Buat WO */}
      <Dialog open={createOpen} onOpenChange={setCreateOpen} title="Buat Work Order Baru">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            createMutation.mutate();
          }}
          className="space-y-4"
        >
          <div>
            <Label>Pelanggan</Label>
            <AsyncSearchableSelect<CustomerOption>
              value={customerId}
              onChange={(val) => setCustomerId(val)}
              endpoint="/customers"
              placeholder="Cari & Pilih Pelanggan..."
              searchPlaceholder="Ketik kode atau nama pelanggan..."
              required
              mapOption={(c) => ({
                value: c.id,
                label: `${c.code} — ${c.name}`,
              })}
            />
          </div>
          <div>
            <Label>Unit Kendaraan / VIN (Opsional)</Label>
            <AsyncSearchableSelect<{ id: string; vinNo: string; color: string | null; item: { name: string } }>
              value={itemUnitId}
              onChange={(val) => setItemUnitId(val)}
              endpoint="/item-units"
              placeholder="Tanpa VIN / Servis Umum"
              searchPlaceholder="Ketik nomor VIN atau model..."
              mapOption={(u) => ({
                value: u.id,
                label: `${u.vinNo} — ${u.item.name}`,
                sublabel: u.color ?? undefined,
              })}
            />
          </div>
          <div>
            <Label>Penugasan Mekanik / PIC</Label>
            <AsyncSearchableSelect<AssigneeOption>
              value={mechanicId}
              onChange={(val) => setMechanicId(val)}
              endpoint="/work-orders/assignees"
              placeholder="Pilih Mekanik / PIC yang ditugaskan..."
              searchPlaceholder="Ketik nama mekanik atau teknisi..."
              mapOption={(u) => ({
                value: u.id,
                label: u.fullName,
                sublabel: `${u.role.name} (@${u.username})`,
              })}
            />
          </div>
          <div>
            <Label>Keluhan / Instruksi Servis</Label>
            <Textarea
              value={complaintNotes}
              onChange={(e) => setComplaintNotes(e.target.value)}
              placeholder="Contoh: Servis berkala 10.000 KM..."
            />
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
