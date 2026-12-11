'use client';

import * as React from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { ColumnDef } from '@tanstack/react-table';
import { Edit2, Info, Loader2, Plus, QrCode, RefreshCw, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import {
  CreateItemSchema,
  ItemCategorySchema,
  ItemTypeEnum,
  TrackingModeEnum,
  UomSchema,
  UpdateItemSchema,
  type CreateItemInput,
  type ItemCategoryInput,
  type ItemTypeValue,
  type TrackingModeValue,
  type UomInput,
  type UpdateItemInput,
} from '@wms/shared';
import { BarcodeLabelDialog } from '@/components/shared/barcode-label-dialog';
import { DataTable } from '@/components/shared/data-table';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select } from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { useAuth } from '@/hooks/use-auth';
import { apiClient, ApiError } from '@/lib/api-client';
import { formatNumberID } from '@/lib/utils';

interface CategoryOption {
  id: string;
  code: string;
  name: string;
}

interface UomOption {
  id: string;
  code: string;
  name: string;
}

interface ItemRecord {
  id: string;
  sku: string;
  barcode: string | null;
  name: string;
  description: string | null;
  categoryId: string;
  uomId: string;
  itemType: ItemTypeValue;
  trackingMode: TrackingModeValue;
  minStock: string | number;
  isActive: boolean;
  category: CategoryOption;
  uom: UomOption;
}

const ITEM_TYPE_LABELS: Record<ItemTypeValue, string> = {
  SPAREPART: 'Sparepart',
  CBU_UNIT: 'Unit CBU',
  CKD_SKD: 'CKD / SKD',
  CONSUMABLE: 'Consumable',
  SERVICE_LTS: 'Jasa / LTS',
};

const TRACKING_MODE_LABELS: Record<TrackingModeValue, string> = {
  NONE: 'Tanpa Pelacakan (NONE)',
  BATCH: 'Nomor Batch (BATCH)',
  SERIAL_VIN: 'Serial / VIN (SERIAL_VIN)',
};

const TRACKING_MODE_NOTES: Record<TrackingModeValue, string> = {
  NONE: 'Stok dicatat secara agregat per SKU dan lokasi bin (tanpa batch/VIN).',
  BATCH: 'Setiap mutasi penerimaan/pengeluaran wajib menyertakan Nomor Batch.',
  SERIAL_VIN: 'Setiap unit memiliki Nomor Rangka/VIN unik dengan kuantitas tepat 1 per transaksi.',
};

function generateClientEan13(): string {
  const timePart = String(Date.now()).slice(-6);
  const randPart = String(Math.floor(100 + Math.random() * 900));
  const base12 = `899${timePart}${randPart}`;
  let sum = 0;
  for (let i = 0; i < 12; i++) {
    const digit = Number(base12[i]);
    sum += i % 2 === 0 ? digit : digit * 3;
  }
  const checkDigit = (10 - (sum % 10)) % 10;
  return `${base12}${checkDigit}`;
}

export default function MasterItemsPage() {
  const queryClient = useQueryClient();
  const { hasPermission } = useAuth();

  const [page, setPage] = React.useState(1);
  const [search, setSearch] = React.useState('');
  const [sortBy, setSortBy] = React.useState('createdAt');
  const [sortOrder, setSortOrder] = React.useState<'asc' | 'desc'>('desc');
  const [filterItemType, setFilterItemType] = React.useState('');
  const [filterTrackingMode, setFilterTrackingMode] = React.useState('');

  const [dialogOpen, setDialogOpen] = React.useState(false);
  const [editingItem, setEditingItem] = React.useState<ItemRecord | null>(null);
  const [catDialogOpen, setCatDialogOpen] = React.useState(false);
  const [uomDialogOpen, setUomDialogOpen] = React.useState(false);
  const [labelItem, setLabelItem] = React.useState<ItemRecord | null>(null);

  const canCreate = hasPermission('master.item:create');
  const canUpdate = hasPermission('master.item:update');
  const canDelete = hasPermission('master.item:delete');

  const itemsQuery = useQuery({
    queryKey: ['items', { page, search, sortBy, sortOrder, filterItemType, filterTrackingMode }],
    queryFn: () =>
      apiClient.getPaginated<ItemRecord>('/items', {
        page,
        limit: 15,
        search,
        sortBy,
        sortOrder,
        itemType: filterItemType || undefined,
        trackingMode: filterTrackingMode || undefined,
      }),
    enabled: hasPermission('master.item:read'),
  });

  const categoriesQuery = useQuery({
    queryKey: ['item-categories', 'options'],
    queryFn: () => apiClient.getPaginated<CategoryOption>('/item-categories', { page: 1, limit: 100 }),
    enabled: hasPermission('master.item:read'),
  });

  const uomsQuery = useQuery({
    queryKey: ['uoms', 'options'],
    queryFn: () => apiClient.getPaginated<UomOption>('/uoms', { page: 1, limit: 100 }),
    enabled: hasPermission('master.item:read'),
  });

  const itemForm = useForm<CreateItemInput>({
    resolver: zodResolver(CreateItemSchema),
    defaultValues: {
      sku: '',
      barcode: '',
      name: '',
      description: '',
      categoryId: '',
      uomId: '',
      itemType: 'SPAREPART',
      trackingMode: 'NONE',
      minStock: 0,
      isActive: true,
    },
  });

  const watchedTrackingMode = itemForm.watch('trackingMode');

  const catForm = useForm<ItemCategoryInput>({
    resolver: zodResolver(ItemCategorySchema),
    defaultValues: { code: '', name: '', description: '' },
  });

  const uomForm = useForm<UomInput>({
    resolver: zodResolver(UomSchema),
    defaultValues: { code: '', name: '' },
  });

  const createMutation = useMutation({
    mutationFn: (payload: CreateItemInput) => apiClient.post<ItemRecord>('/items', payload),
    onSuccess: () => {
      toast.success('Master item berhasil ditambahkan.');
      queryClient.invalidateQueries({ queryKey: ['items'] });
      setDialogOpen(false);
    },
    onError: (err) => {
      toast.error(err instanceof ApiError ? err.message : 'Gagal menambahkan item.');
    },
  });

  const updateMutation = useMutation({
    mutationFn: ({ id, payload }: { id: string; payload: UpdateItemInput }) =>
      apiClient.put<ItemRecord>(`/items/${id}`, payload),
    onSuccess: () => {
      toast.success('Master item berhasil diperbarui.');
      queryClient.invalidateQueries({ queryKey: ['items'] });
      setDialogOpen(false);
      setEditingItem(null);
    },
    onError: (err) => {
      toast.error(err instanceof ApiError ? err.message : 'Gagal memperbarui item.');
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => apiClient.delete(`/items/${id}`),
    onSuccess: () => {
      toast.success('Item berhasil dinonaktifkan.');
      queryClient.invalidateQueries({ queryKey: ['items'] });
    },
    onError: (err) => {
      toast.error(err instanceof ApiError ? err.message : 'Gagal menonaktifkan item.');
    },
  });

  const createCatMutation = useMutation({
    mutationFn: (payload: ItemCategoryInput) => apiClient.post<CategoryOption>('/item-categories', payload),
    onSuccess: (created) => {
      toast.success('Kategori item ditambahkan.');
      queryClient.invalidateQueries({ queryKey: ['item-categories'] });
      itemForm.setValue('categoryId', created.id);
      setCatDialogOpen(false);
      catForm.reset();
    },
    onError: (err) => {
      toast.error(err instanceof ApiError ? err.message : 'Gagal menambah kategori.');
    },
  });

  const createUomMutation = useMutation({
    mutationFn: (payload: UomInput) => apiClient.post<UomOption>('/uoms', payload),
    onSuccess: (created) => {
      toast.success('Satuan (UOM) ditambahkan.');
      queryClient.invalidateQueries({ queryKey: ['uoms'] });
      itemForm.setValue('uomId', created.id);
      setUomDialogOpen(false);
      uomForm.reset();
    },
    onError: (err) => {
      toast.error(err instanceof ApiError ? err.message : 'Gagal menambah satuan.');
    },
  });

  const openCreateDialog = () => {
    setEditingItem(null);
    itemForm.reset({
      sku: '',
      barcode: '',
      name: '',
      description: '',
      categoryId: categoriesQuery.data?.data[0]?.id ?? '',
      uomId: uomsQuery.data?.data[0]?.id ?? '',
      itemType: 'SPAREPART',
      trackingMode: 'NONE',
      minStock: 0,
      isActive: true,
    });
    setDialogOpen(true);
  };

  const openEditDialog = (item: ItemRecord) => {
    setEditingItem(item);
    itemForm.reset({
      sku: item.sku,
      barcode: item.barcode ?? '',
      name: item.name,
      description: item.description ?? '',
      categoryId: item.categoryId,
      uomId: item.uomId,
      itemType: item.itemType,
      trackingMode: item.trackingMode,
      minStock: Number(item.minStock),
      isActive: item.isActive,
    });
    setDialogOpen(true);
  };

  const onSubmitItem = (values: CreateItemInput) => {
    const normalized: CreateItemInput = {
      ...values,
      barcode: values.barcode ? values.barcode : null,
      description: values.description ? values.description : null,
    };

    if (editingItem) {
      const parsedUpdate = UpdateItemSchema.safeParse(normalized);
      if (!parsedUpdate.success) {
        toast.error(parsedUpdate.error.errors[0]?.message || 'Input tidak valid.');
        return;
      }
      updateMutation.mutate({ id: editingItem.id, payload: parsedUpdate.data });
    } else {
      createMutation.mutate(normalized);
    }
  };

  const columns: ColumnDef<ItemRecord, unknown>[] = [
    {
      accessorKey: 'sku',
      header: 'SKU / Barcode',
      cell: ({ row }) => (
        <div>
          <p className="font-mono text-xs font-bold text-slate-900">{row.original.sku}</p>
          {row.original.barcode ? (
            <p className="font-mono text-[11px] text-slate-500">{row.original.barcode}</p>
          ) : null}
        </div>
      ),
    },
    {
      accessorKey: 'name',
      header: 'Nama Item',
      cell: ({ row }) => (
        <div>
          <p className="font-medium text-slate-900">{row.original.name}</p>
          <p className="text-xs text-slate-500">
            {row.original.category?.name} &bull; {row.original.uom?.code}
          </p>
        </div>
      ),
    },
    {
      accessorKey: 'itemType',
      header: 'Tipe',
      cell: ({ row }) => (
        <Badge variant="outline">{ITEM_TYPE_LABELS[row.original.itemType] ?? row.original.itemType}</Badge>
      ),
    },
    {
      accessorKey: 'trackingMode',
      header: 'Pelacakan',
      cell: ({ row }) => {
        const mode = row.original.trackingMode;
        const variant = mode === 'SERIAL_VIN' ? 'warning' : mode === 'BATCH' ? 'default' : 'secondary';
        return <Badge variant={variant}>{mode}</Badge>;
      },
    },
    {
      id: 'minStock',
      header: 'Min. Stok',
      enableSorting: false,
      cell: ({ row }) => (
        <span className="text-sm font-medium">
          {formatNumberID(row.original.minStock)} {row.original.uom?.code}
        </span>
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
          <Button
            variant="outline"
            size="sm"
            onClick={() => setLabelItem(row.original)}
            title="Cetak label barcode Code-128"
          >
            <QrCode className="h-3.5 w-3.5" />
            Label
          </Button>
          {canUpdate ? (
            <Button variant="outline" size="sm" onClick={() => openEditDialog(row.original)}>
              <Edit2 className="h-3.5 w-3.5" />
              Ubah
            </Button>
          ) : null}
          {canDelete && row.original.isActive ? (
            <Button
              variant="ghost"
              size="sm"
              className="text-red-600 hover:bg-red-50 hover:text-red-700"
              disabled={deleteMutation.isPending}
              onClick={() => {
                if (window.confirm(`Nonaktifkan item "${row.original.sku} - ${row.original.name}"?`)) {
                  deleteMutation.mutate(row.original.id);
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

  if (!hasPermission('master.item:read')) {
    return (
      <div className="rounded-xl border border-amber-200 bg-amber-50 p-6 text-sm text-amber-800">
        Anda tidak memiliki izin akses untuk melihat halaman Master Item.
      </div>
    );
  }

  const isSubmitting = createMutation.isPending || updateMutation.isPending;

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl font-bold text-slate-900">Master Item & SKU</h1>
          <p className="text-sm text-slate-600">
            Kelola katalog barang, unit CBU, komponen CKD/SKD, kategori, satuan, dan mode pelacakan stok.
          </p>
        </div>
        {canCreate ? (
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" onClick={() => setCatDialogOpen(true)}>
              + Kategori
            </Button>
            <Button variant="outline" onClick={() => setUomDialogOpen(true)}>
              + Satuan
            </Button>
            <Button onClick={openCreateDialog} className="min-h-[42px]">
              <Plus className="h-4 w-4" />
              Tambah Item
            </Button>
          </div>
        ) : null}
      </div>

      <DataTable
        columns={columns}
        data={itemsQuery.data?.data ?? []}
        meta={itemsQuery.data?.meta}
        isLoading={itemsQuery.isLoading}
        isFetching={itemsQuery.isFetching}
        isError={itemsQuery.isError}
        errorMessage={itemsQuery.error instanceof ApiError ? itemsQuery.error.message : undefined}
        onRetry={() => itemsQuery.refetch()}
        search={search}
        onSearchChange={(val) => {
          setSearch(val);
          setPage(1);
        }}
        searchPlaceholder="Cari SKU, barcode, atau nama item..."
        page={page}
        onPageChange={setPage}
        sortBy={sortBy}
        sortOrder={sortOrder}
        onSortChange={(col, order) => {
          setSortBy(col);
          setSortOrder(order);
          setPage(1);
        }}
        filters={
          <>
            <Select
              value={filterItemType}
              onChange={(e) => {
                setFilterItemType(e.target.value);
                setPage(1);
              }}
              className="w-40"
              aria-label="Filter tipe item"
            >
              <option value="">Semua Tipe</option>
              {ItemTypeEnum.options.map((t) => (
                <option key={t} value={t}>
                  {ITEM_TYPE_LABELS[t]}
                </option>
              ))}
            </Select>
            <Select
              value={filterTrackingMode}
              onChange={(e) => {
                setFilterTrackingMode(e.target.value);
                setPage(1);
              }}
              className="w-44"
              aria-label="Filter mode pelacakan"
            >
              <option value="">Semua Pelacakan</option>
              {TrackingModeEnum.options.map((m) => (
                <option key={m} value={m}>
                  {m}
                </option>
              ))}
            </Select>
          </>
        }
        emptyTitle="Belum ada master item"
      />

      {/* Dialog Create/Edit Item */}
      <Dialog
        open={dialogOpen}
        onOpenChange={(open) => {
          setDialogOpen(open);
          if (!open) setEditingItem(null);
        }}
        title={editingItem ? `Ubah Item: ${editingItem.sku}` : 'Tambah Master Item Baru'}
        maxWidthClassName="max-w-xl"
      >
        <form onSubmit={itemForm.handleSubmit(onSubmitItem)} className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <Label htmlFor="item-sku">SKU</Label>
              <Input id="item-sku" placeholder="SP-OIL-001" {...itemForm.register('sku')} />
              {itemForm.formState.errors.sku ? (
                <p className="mt-1 text-xs text-red-600">{itemForm.formState.errors.sku.message}</p>
              ) : null}
            </div>
            <div>
              <Label htmlFor="item-barcode">Barcode (Auto-Generate jika kosong)</Label>
              <div className="flex items-center gap-1.5">
                <Input
                  id="item-barcode"
                  placeholder="Kosongkan untuk auto-generate"
                  className="font-mono"
                  {...itemForm.register('barcode')}
                />
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    const generated = generateClientEan13();
                    itemForm.setValue('barcode', generated, { shouldDirty: true });
                  }}
                  title="Generate kode barcode EAN-13 internal"
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                  Generate
                </Button>
              </div>
              <p className="mt-1 text-[11px] text-zinc-600">
                Otomatis dibuatkan kode EAN-13 unik saat disimpan (kecuali Jasa/LTS).
              </p>
            </div>
          </div>

          <div>
            <Label htmlFor="item-name">Nama Item</Label>
            <Input id="item-name" placeholder="Filter Oli Mesin..." {...itemForm.register('name')} />
            {itemForm.formState.errors.name ? (
              <p className="mt-1 text-xs text-red-600">{itemForm.formState.errors.name.message}</p>
            ) : null}
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <Label htmlFor="item-category">Kategori</Label>
              <Select id="item-category" {...itemForm.register('categoryId')}>
                <option value="">Pilih Kategori...</option>
                {(categoriesQuery.data?.data ?? []).map((cat) => (
                  <option key={cat.id} value={cat.id}>
                    {cat.name} ({cat.code})
                  </option>
                ))}
              </Select>
              {itemForm.formState.errors.categoryId ? (
                <p className="mt-1 text-xs text-red-600">{itemForm.formState.errors.categoryId.message}</p>
              ) : null}
            </div>

            <div>
              <Label htmlFor="item-uom">Satuan (UOM)</Label>
              <Select id="item-uom" {...itemForm.register('uomId')}>
                <option value="">Pilih Satuan...</option>
                {(uomsQuery.data?.data ?? []).map((uom) => (
                  <option key={uom.id} value={uom.id}>
                    {uom.name} ({uom.code})
                  </option>
                ))}
              </Select>
              {itemForm.formState.errors.uomId ? (
                <p className="mt-1 text-xs text-red-600">{itemForm.formState.errors.uomId.message}</p>
              ) : null}
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <Label htmlFor="item-type">Tipe Item</Label>
              <Select id="item-type" {...itemForm.register('itemType')}>
                {ItemTypeEnum.options.map((t) => (
                  <option key={t} value={t}>
                    {ITEM_TYPE_LABELS[t]}
                  </option>
                ))}
              </Select>
            </div>
            <div>
              <Label htmlFor="item-tracking">Mode Pelacakan Stok</Label>
              <Select id="item-tracking" {...itemForm.register('trackingMode')}>
                {TrackingModeEnum.options.map((m) => (
                  <option key={m} value={m}>
                    {TRACKING_MODE_LABELS[m]}
                  </option>
                ))}
              </Select>
            </div>
          </div>

          <div className="flex items-start gap-2.5 rounded-lg border border-sky-200 bg-sky-50 p-3 text-xs text-sky-900">
            <Info className="mt-0.5 h-4 w-4 shrink-0 text-sky-600" />
            <div>
              <p className="font-semibold">Konsekuensi Mode Pelacakan ({watchedTrackingMode}):</p>
              <p className="mt-0.5">{TRACKING_MODE_NOTES[watchedTrackingMode]}</p>
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <Label htmlFor="item-minStock">Stok Minimum</Label>
              <Input
                id="item-minStock"
                type="number"
                min={0}
                step="0.001"
                value={itemForm.watch('minStock') ?? 0}
                onChange={(e) =>
                  itemForm.setValue('minStock', e.target.value === '' ? 0 : Number(e.target.value), {
                    shouldValidate: true,
                    shouldDirty: true,
                  })
                }
              />
              {itemForm.formState.errors.minStock ? (
                <p className="mt-1 text-xs text-red-600">{itemForm.formState.errors.minStock.message}</p>
              ) : null}
            </div>
            <div className="flex items-end pb-2">
              <label className="flex items-center gap-2 text-sm text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  className="h-4 w-4 rounded border-slate-300"
                  {...itemForm.register('isActive')}
                />
                Item Aktif
              </label>
            </div>
          </div>

          <div>
            <Label htmlFor="item-desc">Deskripsi (Opsional)</Label>
            <Textarea id="item-desc" {...itemForm.register('description')} />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <Button variant="outline" onClick={() => setDialogOpen(false)}>
              Batal
            </Button>
            <Button type="submit" disabled={isSubmitting}>
              {isSubmitting ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
              {editingItem ? 'Simpan Perubahan' : 'Simpan Item'}
            </Button>
          </div>
        </form>
      </Dialog>

      {/* Dialog Quick Add Category */}
      <Dialog open={catDialogOpen} onOpenChange={setCatDialogOpen} title="Tambah Kategori Item">
        <form
          onSubmit={catForm.handleSubmit((vals) => createCatMutation.mutate(vals))}
          className="space-y-4"
        >
          <div>
            <Label htmlFor="cat-code">Kode Kategori</Label>
            <Input id="cat-code" placeholder="SP-ENGINE" {...catForm.register('code')} />
            {catForm.formState.errors.code ? (
              <p className="mt-1 text-xs text-red-600">{catForm.formState.errors.code.message}</p>
            ) : null}
          </div>
          <div>
            <Label htmlFor="cat-name">Nama Kategori</Label>
            <Input id="cat-name" placeholder="Sparepart Mesin" {...catForm.register('name')} />
            {catForm.formState.errors.name ? (
              <p className="mt-1 text-xs text-red-600">{catForm.formState.errors.name.message}</p>
            ) : null}
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setCatDialogOpen(false)}>
              Batal
            </Button>
            <Button type="submit" disabled={createCatMutation.isPending}>
              {createCatMutation.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
              Simpan
            </Button>
          </div>
        </form>
      </Dialog>

      {/* Dialog Quick Add UOM */}
      <Dialog open={uomDialogOpen} onOpenChange={setUomDialogOpen} title="Tambah Satuan (UOM)">
        <form
          onSubmit={uomForm.handleSubmit((vals) => createUomMutation.mutate(vals))}
          className="space-y-4"
        >
          <div>
            <Label htmlFor="uom-code">Kode Satuan</Label>
            <Input id="uom-code" placeholder="PCS" {...uomForm.register('code')} />
            {uomForm.formState.errors.code ? (
              <p className="mt-1 text-xs text-red-600">{uomForm.formState.errors.code.message}</p>
            ) : null}
          </div>
          <div>
            <Label htmlFor="uom-name">Nama Satuan</Label>
            <Input id="uom-name" placeholder="Pieces" {...uomForm.register('name')} />
            {uomForm.formState.errors.name ? (
              <p className="mt-1 text-xs text-red-600">{uomForm.formState.errors.name.message}</p>
            ) : null}
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setUomDialogOpen(false)}>
              Batal
            </Button>
            <Button type="submit" disabled={createUomMutation.isPending}>
              {createUomMutation.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
              Simpan
            </Button>
          </div>
        </form>
      </Dialog>

      <BarcodeLabelDialog
        open={Boolean(labelItem)}
        onOpenChange={(open) => {
          if (!open) setLabelItem(null);
        }}
        code={labelItem?.barcode || labelItem?.sku || ''}
        title={labelItem?.name || ''}
        subtitle={labelItem ? `SKU: ${labelItem.sku} • ${labelItem.category?.name ?? ''}` : undefined}
      />
    </div>
  );
}
