'use client';

import * as React from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { ColumnDef } from '@tanstack/react-table';
import { Edit2, Loader2, Plus, Snowflake, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import {
  CreateWarehouseBinSchema,
  CreateWarehouseSchema,
  UpdateWarehouseBinSchema,
  UpdateWarehouseSchema,
  WarehouseModeEnum,
  WarehouseTypeEnum,
  type CreateWarehouseBinInput,
  type CreateWarehouseInput,
  type UpdateWarehouseBinInput,
  type UpdateWarehouseInput,
  type WarehouseModeValue,
  type WarehouseTypeValue,
} from '@wms/shared';
import { DataTable } from '@/components/shared/data-table';
import { PageHeader } from '@/components/shared/page-header';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select } from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { useAuth } from '@/hooks/use-auth';
import { apiClient, ApiError } from '@/lib/api-client';
import { cn } from '@/lib/utils';

interface WarehouseRecord {
  id: string;
  code: string;
  name: string;
  warehouseType: WarehouseTypeValue;
  warehouseMode?: WarehouseModeValue;
  mobileUnitInfo?: string | null;
  address: string | null;
  isActive: boolean;
  _count?: { bins: number };
}

interface WarehouseBinRecord {
  id: string;
  warehouseId: string;
  code: string;
  name: string | null;
  zone: string | null;
  isFrozen: boolean;
  isActive: boolean;
  warehouse?: {
    id: string;
    code: string;
    name: string;
  };
}

const WAREHOUSE_TYPE_LABELS: Record<WarehouseTypeValue, string> = {
  MAIN: 'Utama',
  CKD_SKD: 'CKD / SKD',
  WORKSHOP: 'Bengkel',
  QUARANTINE: 'Karantina',
};

export default function MasterWarehousesPage() {
  const queryClient = useQueryClient();
  const { hasPermission } = useAuth();

  const [activeTab, setActiveTab] = React.useState<'warehouses' | 'bins'>('warehouses');

  // Warehouses table state
  const [whPage, setWhPage] = React.useState(1);
  const [whSearch, setWhSearch] = React.useState('');
  const [whModeFilter, setWhModeFilter] = React.useState('');
  const [whSortBy, setWhSortBy] = React.useState('code');
  const [whSortOrder, setWhSortOrder] = React.useState<'asc' | 'desc'>('asc');
  const [whDialogOpen, setWhDialogOpen] = React.useState(false);
  const [editingWh, setEditingWh] = React.useState<WarehouseRecord | null>(null);

  // Bins table state
  const [binPage, setBinPage] = React.useState(1);
  const [binSearch, setBinSearch] = React.useState('');
  const [binSortBy, setBinSortBy] = React.useState('code');
  const [binSortOrder, setBinSortOrder] = React.useState<'asc' | 'desc'>('asc');
  const [filterWarehouseId, setFilterWarehouseId] = React.useState('');
  const [binDialogOpen, setBinDialogOpen] = React.useState(false);
  const [editingBin, setEditingBin] = React.useState<WarehouseBinRecord | null>(null);

  const canCreate = hasPermission('master.warehouse:create');
  const canUpdate = hasPermission('master.warehouse:update');
  const canDelete = hasPermission('master.warehouse:delete');

  const warehousesQuery = useQuery({
    queryKey: ['warehouses', { whPage, whSearch, whModeFilter, whSortBy, whSortOrder }],
    queryFn: () =>
      apiClient.getPaginated<WarehouseRecord>('/warehouses', {
        page: whPage,
        limit: 15,
        search: whSearch,
        warehouseMode: whModeFilter || undefined,
        sortBy: whSortBy,
        sortOrder: whSortOrder,
      }),
    enabled: hasPermission('master.warehouse:read'),
  });

  const warehouseOptionsQuery = useQuery({
    queryKey: ['warehouses', 'options'],
    queryFn: () => apiClient.getPaginated<WarehouseRecord>('/warehouses', { page: 1, limit: 100 }),
    enabled: hasPermission('master.warehouse:read'),
  });

  const binsQuery = useQuery({
    queryKey: ['warehouse-bins', { binPage, binSearch, binSortBy, binSortOrder, filterWarehouseId }],
    queryFn: () =>
      apiClient.getPaginated<WarehouseBinRecord>('/warehouse-bins', {
        page: binPage,
        limit: 15,
        search: binSearch,
        sortBy: binSortBy,
        sortOrder: binSortOrder,
        warehouseId: filterWarehouseId || undefined,
      }),
    enabled: hasPermission('master.warehouse:read') && activeTab === 'bins',
  });

  const whForm = useForm<CreateWarehouseInput>({
    resolver: zodResolver(CreateWarehouseSchema),
    defaultValues: {
      code: '',
      name: '',
      warehouseType: 'MAIN',
      warehouseMode: 'FIXED',
      mobileUnitInfo: '',
      address: '',
      isActive: true,
    },
  });

  const binForm = useForm<CreateWarehouseBinInput>({
    resolver: zodResolver(CreateWarehouseBinSchema),
    defaultValues: {
      warehouseId: '',
      code: '',
      name: '',
      zone: '',
      isFrozen: false,
      isActive: true,
    },
  });

  const createWhMutation = useMutation({
    mutationFn: (payload: CreateWarehouseInput) => apiClient.post<WarehouseRecord>('/warehouses', payload),
    onSuccess: () => {
      toast.success('Gudang dibuat.');
      queryClient.invalidateQueries({ queryKey: ['warehouses'] });
      setWhDialogOpen(false);
    },
    onError: (err) => toast.error(err instanceof ApiError ? err.message : 'Gagal membuat gudang.'),
  });

  const updateWhMutation = useMutation({
    mutationFn: ({ id, payload }: { id: string; payload: UpdateWarehouseInput }) =>
      apiClient.put<WarehouseRecord>(`/warehouses/${id}`, payload),
    onSuccess: () => {
      toast.success('Gudang disimpan.');
      queryClient.invalidateQueries({ queryKey: ['warehouses'] });
      setWhDialogOpen(false);
      setEditingWh(null);
    },
    onError: (err) => toast.error(err instanceof ApiError ? err.message : 'Gagal memperbarui gudang.'),
  });

  const deleteWhMutation = useMutation({
    mutationFn: (id: string) => apiClient.delete(`/warehouses/${id}`),
    onSuccess: () => {
      toast.success('Gudang dinonaktifkan.');
      queryClient.invalidateQueries({ queryKey: ['warehouses'] });
    },
    onError: (err) => toast.error(err instanceof ApiError ? err.message : 'Gagal menonaktifkan gudang.'),
  });

  const createBinMutation = useMutation({
    mutationFn: (payload: CreateWarehouseBinInput) =>
      apiClient.post<WarehouseBinRecord>('/warehouse-bins', payload),
    onSuccess: () => {
      toast.success('Bin ditambahkan.');
      queryClient.invalidateQueries({ queryKey: ['warehouse-bins'] });
      queryClient.invalidateQueries({ queryKey: ['warehouses'] });
      setBinDialogOpen(false);
    },
    onError: (err) => toast.error(err instanceof ApiError ? err.message : 'Gagal menambah bin.'),
  });

  const updateBinMutation = useMutation({
    mutationFn: ({ id, payload }: { id: string; payload: UpdateWarehouseBinInput }) =>
      apiClient.put<WarehouseBinRecord>(`/warehouse-bins/${id}`, payload),
    onSuccess: () => {
      toast.success('Bin disimpan.');
      queryClient.invalidateQueries({ queryKey: ['warehouse-bins'] });
      setBinDialogOpen(false);
      setEditingBin(null);
    },
    onError: (err) => toast.error(err instanceof ApiError ? err.message : 'Gagal memperbarui bin.'),
  });

  const deleteBinMutation = useMutation({
    mutationFn: (id: string) => apiClient.delete(`/warehouse-bins/${id}`),
    onSuccess: () => {
      toast.success('Bin dinonaktifkan.');
      queryClient.invalidateQueries({ queryKey: ['warehouse-bins'] });
    },
    onError: (err) => toast.error(err instanceof ApiError ? err.message : 'Gagal menonaktifkan bin.'),
  });

  const whColumns: ColumnDef<WarehouseRecord, unknown>[] = [
    {
      accessorKey: 'code',
      header: 'Kode',
      cell: ({ row }) => <span className="font-mono text-xs font-medium">{row.original.code}</span>,
    },
    {
      accessorKey: 'name',
      header: 'Nama',
      cell: ({ row }) => (
        <div>
          <p className="font-medium text-slate-900">{row.original.name}</p>
          {row.original.address ? <p className="text-xs text-slate-500">{row.original.address}</p> : null}
        </div>
      ),
    },
    {
      accessorKey: 'warehouseType',
      header: 'Tipe / Mode',
      cell: ({ row }) => {
        const isMobile = row.original.warehouseMode === 'MOBILE';
        return (
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-1.5">
              <Badge variant={isMobile ? 'default' : 'secondary'}>
                {isMobile ? 'Mobile' : 'Tetap'}
              </Badge>
              <Badge variant="outline">
                {WAREHOUSE_TYPE_LABELS[row.original.warehouseType] ?? row.original.warehouseType}
              </Badge>
            </div>
            {isMobile && row.original.mobileUnitInfo ? (
              <p className="text-xs text-slate-500">{row.original.mobileUnitInfo}</p>
            ) : null}
          </div>
        );
      },
    },
    {
      id: 'binsCount',
      header: 'Bin',
      enableSorting: false,
      cell: ({ row }) => <span className="tabular-nums">{row.original._count?.bins ?? 0}</span>,
    },
    {
      accessorKey: 'isActive',
      header: 'Status',
      cell: ({ row }) =>
        row.original.isActive ? (
          <Badge variant="success">Aktif</Badge>
        ) : (
          <Badge variant="destructive">Nonaktif</Badge>
        ),
    },
    {
      id: 'actions',
      header: 'Aksi',
      enableSorting: false,
      cell: ({ row }) => (
        <div className="flex items-center gap-1.5">
          {canUpdate ? (
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                setEditingWh(row.original);
                whForm.reset({
                  code: row.original.code,
                  name: row.original.name,
                  warehouseType: row.original.warehouseType,
                  warehouseMode: row.original.warehouseMode ?? 'FIXED',
                  mobileUnitInfo: row.original.mobileUnitInfo ?? '',
                  address: row.original.address ?? '',
                  isActive: row.original.isActive,
                });
                setWhDialogOpen(true);
              }}
            >
              <Edit2 className="h-3.5 w-3.5" />
              Ubah
            </Button>
          ) : null}
          {canDelete && row.original.isActive ? (
            <Button
              variant="ghost"
              size="sm"
              className="text-red-600 hover:bg-red-50 hover:text-red-700"
              onClick={() => {
                if (window.confirm(`Nonaktifkan gudang "${row.original.name}"?`)) {
                  deleteWhMutation.mutate(row.original.id);
                }
              }}
            >
              <Trash2 className="h-3.5 w-3.5" />
            </Button>
          ) : null}
        </div>
      ),
    },
  ];

  const binColumns: ColumnDef<WarehouseBinRecord, unknown>[] = [
    {
      accessorKey: 'code',
      header: 'Kode',
      cell: ({ row }) => <span className="font-mono text-xs font-medium">{row.original.code}</span>,
    },
    {
      accessorKey: 'name',
      header: 'Nama',
      cell: ({ row }) => <span className="text-slate-900">{row.original.name || '—'}</span>,
    },
    {
      accessorKey: 'zone',
      header: 'Zona',
      cell: ({ row }) => <span className="text-slate-700">{row.original.zone || '—'}</span>,
    },
    {
      id: 'warehouse',
      header: 'Gudang',
      enableSorting: false,
      cell: ({ row }) => <span className="text-slate-700">{row.original.warehouse?.name ?? '—'}</span>,
    },
    {
      accessorKey: 'isFrozen',
      header: 'Beku',
      cell: ({ row }) =>
        row.original.isFrozen ? (
          <Badge variant="warning" className="gap-1">
            <Snowflake className="h-3 w-3" />
            Beku
          </Badge>
        ) : (
          <span className="text-slate-400">—</span>
        ),
    },
    {
      accessorKey: 'isActive',
      header: 'Status',
      cell: ({ row }) =>
        row.original.isActive ? (
          <Badge variant="success">Aktif</Badge>
        ) : (
          <Badge variant="destructive">Nonaktif</Badge>
        ),
    },
    {
      id: 'actions',
      header: 'Aksi',
      enableSorting: false,
      cell: ({ row }) => (
        <div className="flex items-center gap-1.5">
          {canUpdate ? (
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                setEditingBin(row.original);
                binForm.reset({
                  warehouseId: row.original.warehouseId,
                  code: row.original.code,
                  name: row.original.name ?? '',
                  zone: row.original.zone ?? '',
                  isFrozen: row.original.isFrozen,
                  isActive: row.original.isActive,
                });
                setBinDialogOpen(true);
              }}
            >
              <Edit2 className="h-3.5 w-3.5" />
              Ubah
            </Button>
          ) : null}
          {canDelete && row.original.isActive ? (
            <Button
              variant="ghost"
              size="sm"
              className="text-red-600 hover:bg-red-50 hover:text-red-700"
              onClick={() => {
                if (window.confirm(`Nonaktifkan bin "${row.original.code}"?`)) {
                  deleteBinMutation.mutate(row.original.id);
                }
              }}
            >
              <Trash2 className="h-3.5 w-3.5" />
            </Button>
          ) : null}
        </div>
      ),
    },
  ];

  if (!hasPermission('master.warehouse:read')) {
    return (
      <div className="rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800">
        Anda tidak memiliki akses ke halaman ini.
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <PageHeader
        title="Gudang & Bin"
        actions={
          canCreate ? (
          <Button
            onClick={() => {
              if (activeTab === 'warehouses') {
                setEditingWh(null);
                whForm.reset({ code: '', name: '', warehouseType: 'MAIN', address: '', isActive: true });
                setWhDialogOpen(true);
              } else {
                setEditingBin(null);
                binForm.reset({
                  warehouseId: warehouseOptionsQuery.data?.data[0]?.id ?? '',
                  code: '',
                  name: '',
                  zone: '',
                  isFrozen: false,
                  isActive: true,
                });
                setBinDialogOpen(true);
              }
            }}
          >
            <Plus className="h-4 w-4" />
            {activeTab === 'warehouses' ? 'Tambah Gudang' : 'Tambah Bin'}
          </Button>
          ) : null
        }
      />

      <div className="flex gap-2 border-b border-slate-200">
        <button
          type="button"
          onClick={() => setActiveTab('warehouses')}
          className={cn(
            'border-b-2 px-4 py-2.5 text-sm font-medium transition-colors cursor-pointer',
            activeTab === 'warehouses'
              ? 'border-slate-900 text-slate-900'
              : 'border-transparent text-slate-500 hover:text-slate-800',
          )}
        >
          Gudang
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('bins')}
          className={cn(
            'border-b-2 px-4 py-2.5 text-sm font-medium transition-colors cursor-pointer',
            activeTab === 'bins'
              ? 'border-slate-900 text-slate-900'
              : 'border-transparent text-slate-500 hover:text-slate-800',
          )}
        >
          Bin
        </button>
      </div>

      {activeTab === 'warehouses' ? (
        <DataTable
          columns={whColumns}
          data={warehousesQuery.data?.data ?? []}
          meta={warehousesQuery.data?.meta}
          isLoading={warehousesQuery.isLoading}
          isFetching={warehousesQuery.isFetching}
          isError={warehousesQuery.isError}
          errorMessage={warehousesQuery.error instanceof ApiError ? warehousesQuery.error.message : undefined}
          onRetry={() => warehousesQuery.refetch()}
          search={whSearch}
          onSearchChange={(val) => {
            setWhSearch(val);
            setWhPage(1);
          }}
          filters={
            <Select
              value={whModeFilter}
              onChange={(e) => {
                setWhModeFilter(e.target.value);
                setWhPage(1);
              }}
              className="w-44"
              aria-label="Filter mode gudang"
            >
              <option value="">Semua Mode</option>
              <option value="FIXED">Tetap</option>
              <option value="MOBILE">Mobile</option>
            </Select>
          }
          searchPlaceholder="Cari kode, nama…"
          page={whPage}
          onPageChange={setWhPage}
          sortBy={whSortBy}
          sortOrder={whSortOrder}
          onSortChange={(col, order) => {
            setWhSortBy(col);
            setWhSortOrder(order);
            setWhPage(1);
          }}
          emptyTitle="Belum ada gudang."
        />
      ) : (
        <DataTable
          columns={binColumns}
          data={binsQuery.data?.data ?? []}
          meta={binsQuery.data?.meta}
          isLoading={binsQuery.isLoading}
          isFetching={binsQuery.isFetching}
          isError={binsQuery.isError}
          errorMessage={binsQuery.error instanceof ApiError ? binsQuery.error.message : undefined}
          onRetry={() => binsQuery.refetch()}
          search={binSearch}
          onSearchChange={(val) => {
            setBinSearch(val);
            setBinPage(1);
          }}
          searchPlaceholder="Cari kode, nama, zona…"
          page={binPage}
          onPageChange={setBinPage}
          sortBy={binSortBy}
          sortOrder={binSortOrder}
          onSortChange={(col, order) => {
            setBinSortBy(col);
            setBinSortOrder(order);
            setBinPage(1);
          }}
          filters={
            <Select
              value={filterWarehouseId}
              onChange={(e) => {
                setFilterWarehouseId(e.target.value);
                setBinPage(1);
              }}
              className="w-52"
              aria-label="Filter gudang"
            >
              <option value="">Semua Gudang</option>
              {(warehouseOptionsQuery.data?.data ?? []).map((wh) => (
                <option key={wh.id} value={wh.id}>
                  {wh.name} ({wh.code})
                </option>
              ))}
            </Select>
          }
          emptyTitle="Belum ada bin."
        />
      )}

      {/* Dialog Warehouse */}
      <Dialog
        open={whDialogOpen}
        onOpenChange={(open) => {
          setWhDialogOpen(open);
          if (!open) setEditingWh(null);
        }}
        title={editingWh ? `Ubah Gudang ${editingWh.code}` : 'Tambah Gudang'}
      >
        <form
          onSubmit={whForm.handleSubmit((vals) => {
            const payload = {
              ...vals,
              address: vals.address ? vals.address : null,
              mobileUnitInfo: vals.warehouseMode === 'MOBILE' && vals.mobileUnitInfo ? vals.mobileUnitInfo : null,
            };
            if (editingWh) {
              const parsed = UpdateWarehouseSchema.safeParse(payload);
              if (parsed.success) updateWhMutation.mutate({ id: editingWh.id, payload: parsed.data });
            } else {
              createWhMutation.mutate(payload);
            }
          })}
          className="space-y-4"
        >
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <Label htmlFor="wh-code">Kode</Label>
              <Input id="wh-code" placeholder="MAIN / MOB-01" {...whForm.register('code')} />
              {whForm.formState.errors.code ? (
                <p className="mt-1 text-xs text-red-600">{whForm.formState.errors.code.message}</p>
              ) : null}
            </div>
            <div>
              <Label htmlFor="wh-mode">Mode</Label>
              <Select id="wh-mode" {...whForm.register('warehouseMode')}>
                {WarehouseModeEnum.options.map((m) => (
                  <option key={m} value={m}>
                    {m === 'MOBILE' ? 'Mobile' : 'Tetap'}
                  </option>
                ))}
              </Select>
            </div>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <Label htmlFor="wh-name">Nama</Label>
              <Input id="wh-name" placeholder="Gudang Utama" {...whForm.register('name')} />
              {whForm.formState.errors.name ? (
                <p className="mt-1 text-xs text-red-600">{whForm.formState.errors.name.message}</p>
              ) : null}
            </div>
            <div>
              <Label htmlFor="wh-type">Kategori</Label>
              <Select id="wh-type" {...whForm.register('warehouseType')}>
                {WarehouseTypeEnum.options.map((t) => (
                  <option key={t} value={t}>
                    {WAREHOUSE_TYPE_LABELS[t]}
                  </option>
                ))}
              </Select>
            </div>
          </div>
          {whForm.watch('warehouseMode') === 'MOBILE' ? (
            <div>
              <Label htmlFor="wh-mobile-info">Unit / Site</Label>
              <Input
                id="wh-mobile-info"
                placeholder="B 9120 MTI · Site Kalimantan"
                {...whForm.register('mobileUnitInfo')}
              />
            </div>
          ) : null}
          <div>
            <Label htmlFor="wh-address">Alamat</Label>
            <Textarea id="wh-address" {...whForm.register('address')} />
          </div>
          <label className="flex items-center gap-2 text-sm text-slate-700 cursor-pointer">
            <input type="checkbox" className="h-4 w-4 rounded border-slate-300" {...whForm.register('isActive')} />
            Aktif
          </label>
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="outline" onClick={() => setWhDialogOpen(false)}>
              Batal
            </Button>
            <Button type="submit" disabled={createWhMutation.isPending || updateWhMutation.isPending}>
              {createWhMutation.isPending || updateWhMutation.isPending ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : null}
              Simpan
            </Button>
          </div>
        </form>
      </Dialog>

      {/* Dialog Bin */}
      <Dialog
        open={binDialogOpen}
        onOpenChange={(open) => {
          setBinDialogOpen(open);
          if (!open) setEditingBin(null);
        }}
        title={editingBin ? `Ubah Bin ${editingBin.code}` : 'Tambah Bin'}
      >
        <form
          onSubmit={binForm.handleSubmit((vals) => {
            const payload = {
              ...vals,
              name: vals.name ? vals.name : null,
              zone: vals.zone ? vals.zone : null,
            };
            if (editingBin) {
              const parsed = UpdateWarehouseBinSchema.safeParse(payload);
              if (parsed.success) updateBinMutation.mutate({ id: editingBin.id, payload: parsed.data });
            } else {
              createBinMutation.mutate(payload);
            }
          })}
          className="space-y-4"
        >
          <div>
            <Label htmlFor="bin-warehouse">Gudang</Label>
            <Select id="bin-warehouse" {...binForm.register('warehouseId')}>
              <option value="">Pilih gudang</option>
              {(warehouseOptionsQuery.data?.data ?? []).map((wh) => (
                <option key={wh.id} value={wh.id}>
                  {wh.name} ({wh.code})
                </option>
              ))}
            </Select>
            {binForm.formState.errors.warehouseId ? (
              <p className="mt-1 text-xs text-red-600">{binForm.formState.errors.warehouseId.message}</p>
            ) : null}
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <Label htmlFor="bin-code">Kode</Label>
              <Input id="bin-code" placeholder="MAIN-A1" {...binForm.register('code')} />
              {binForm.formState.errors.code ? (
                <p className="mt-1 text-xs text-red-600">{binForm.formState.errors.code.message}</p>
              ) : null}
            </div>
            <div>
              <Label htmlFor="bin-zone">Zona</Label>
              <Input id="bin-zone" placeholder="ZONE-A" {...binForm.register('zone')} />
            </div>
          </div>
          <div>
            <Label htmlFor="bin-name">Nama</Label>
            <Input id="bin-name" placeholder="Rak Utama A1" {...binForm.register('name')} />
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <Label htmlFor="bin-maxqty">Kapasitas Maks (Qty)</Label>
              <Input
                id="bin-maxqty"
                type="number"
                min="0"
                step="any"
                placeholder="Tak terbatas"
                {...binForm.register('maxQty', { setValueAs: (v) => (v === '' ? null : Number(v)) })}
              />
            </div>
            <div>
              <Label htmlFor="bin-pickseq">Urutan Rute Pick</Label>
              <Input
                id="bin-pickseq"
                type="number"
                min="0"
                {...binForm.register('pickSequence', { valueAsNumber: true })}
              />
            </div>
          </div>
          <div className="space-y-2">
            <label className="flex items-center gap-2 text-sm text-slate-700 cursor-pointer">
              <input type="checkbox" className="h-4 w-4 rounded border-slate-300" {...binForm.register('isFrozen')} />
              Bekukan saat stocktake
            </label>
            <label className="flex items-center gap-2 text-sm text-slate-700 cursor-pointer">
              <input type="checkbox" className="h-4 w-4 rounded border-slate-300" {...binForm.register('isActive')} />
              Aktif
            </label>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="outline" onClick={() => setBinDialogOpen(false)}>
              Batal
            </Button>
            <Button type="submit" disabled={createBinMutation.isPending || updateBinMutation.isPending}>
              {createBinMutation.isPending || updateBinMutation.isPending ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : null}
              Simpan
            </Button>
          </div>
        </form>
      </Dialog>
    </div>
  );
}
