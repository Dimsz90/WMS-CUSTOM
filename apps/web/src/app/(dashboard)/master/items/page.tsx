'use client';

import * as React from 'react';
import Link from 'next/link';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { ColumnDef } from '@tanstack/react-table';
import { Edit2, Eye, Loader2, Plus, QrCode, RefreshCw, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import {
  CreateItemSchema,
  ItemCategorySchema,
  ItemTypeEnum,
  MovementClassEnum,
  TrackingModeEnum,
  UomSchema,
  UpdateItemSchema,
  type CreateItemInput,
  type ItemCategoryInput,
  type ItemSpecification,
  type ItemTypeValue,
  type MovementClassValue,
  type TrackingModeValue,
  type UomInput,
  type UpdateItemInput,
} from '@wms/shared';
import { BarcodeLabelDialog, MultiItemLabelDialog } from '@/components/shared/barcode-label-dialog';
import { DataTable } from '@/components/shared/data-table';
import { PageHeader } from '@/components/shared/page-header';
import { AsyncSearchableSelect } from '@/components/ui/async-searchable-select';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select } from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { useAuth } from '@/hooks/use-auth';
import { API_BASE_URL, apiClient, ApiError, getAuthToken } from '@/lib/api-client';
import { cn, formatCurrencyIDR, formatNumberID } from '@/lib/utils';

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

interface ParentUnitCompat {
  id: string;
  parentItemId: string;
  sku: string;
  name: string;
  itemType: ItemTypeValue;
  qtyPerUnit: number | null;
  positionNotes: string | null;
}

interface ItemRecord {
  id: string;
  sku: string;
  barcode: string | null;
  name: string;
  description: string | null;
  specifications?: ItemSpecification[] | null;
  categoryId: string;
  uomId: string;
  itemType: ItemTypeValue;
  trackingMode: TrackingModeValue;
  movementClass: MovementClassValue;
  minStock: string | number;
  defaultPrice?: number | null;
  isActive: boolean;
  category: CategoryOption;
  uom: UomOption;
  parentUnits?: ParentUnitCompat[];
  childPartsCount?: number;
}

const ITEM_TYPE_LABELS: Record<ItemTypeValue, string> = {
  SPAREPART: 'Sparepart',
  CBU_UNIT: 'Unit CBU',
  CKD_SKD: 'CKD / SKD',
  CONSUMABLE: 'Consumable',
  SERVICE_LTS: 'Jasa / LTS',
};

const TRACKING_MODE_LABELS: Record<TrackingModeValue, string> = {
  NONE: 'Tanpa Pelacakan',
  BATCH: 'Batch',
  SERIAL_VIN: 'Serial / VIN',
};

const MOVEMENT_CLASS_META: Record<
  MovementClassValue,
  { label: string; optionLabel: string; variant: 'secondary' | 'success' | 'warning' | 'destructive' }
> = {
  AUTO: {
    label: 'Auto',
    optionLabel: 'Otomatis',
    variant: 'secondary',
  },
  FAST_MOVING: {
    label: 'Fast',
    optionLabel: 'Fast Moving',
    variant: 'success',
  },
  SLOW_MOVING: {
    label: 'Slow',
    optionLabel: 'Slow Moving',
    variant: 'warning',
  },
  NON_MOVING: {
    label: 'Non-Moving',
    optionLabel: 'Non-Moving',
    variant: 'destructive',
  },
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
  const [filterParentItemId, setFilterParentItemId] = React.useState('');
  const [filterTrackingMode, setFilterTrackingMode] = React.useState('');
  const [filterMovementClass, setFilterMovementClass] = React.useState('');

  const [dialogOpen, setDialogOpen] = React.useState(false);
  const [modalTab, setModalTab] = React.useState<'basic' | 'compat' | 'media'>('basic');
  const [editingItem, setEditingItem] = React.useState<ItemRecord | null>(null);
  const [specRows, setSpecRows] = React.useState<Array<{ label: string; value: string }>>([]);
  const [compatRows, setCompatRows] = React.useState<
    Array<{ parentItemId: string; qtyPerUnit: string; positionNotes: string }>
  >([]);
  const [pendingPhotos, setPendingPhotos] = React.useState<File[]>([]);
  const [pendingDocs, setPendingDocs] = React.useState<File[]>([]);
  const [uploadingFiles, setUploadingFiles] = React.useState(false);
  const [catDialogOpen, setCatDialogOpen] = React.useState(false);
  const [uomDialogOpen, setUomDialogOpen] = React.useState(false);
  const [labelItem, setLabelItem] = React.useState<ItemRecord | null>(null);
  const [multiLabelOpen, setMultiLabelOpen] = React.useState(false);

  const canCreate = hasPermission('master.item:create');
  const canUpdate = hasPermission('master.item:update');
  const canDelete = hasPermission('master.item:delete');

  const itemsQuery = useQuery({
    queryKey: [
      'items',
      { page, search, sortBy, sortOrder, filterItemType, filterParentItemId, filterTrackingMode, filterMovementClass },
    ],
    queryFn: () =>
      apiClient.getPaginated<ItemRecord>('/items', {
        page,
        limit: 15,
        search,
        sortBy,
        sortOrder,
        itemType: filterItemType || undefined,
        parentItemId: filterParentItemId || undefined,
        trackingMode: filterTrackingMode || undefined,
        movementClass: filterMovementClass || undefined,
      }),
    enabled: hasPermission('master.item:read'),
  });

  // Load CBU_UNIT & CKD_SKD items as parent unit options for part compatibility
  const parentCbuQuery = useQuery({
    queryKey: ['items', 'parent-options', 'CBU_UNIT'],
    queryFn: () => apiClient.getPaginated<ItemRecord>('/items', { page: 1, limit: 100, itemType: 'CBU_UNIT' }),
    enabled: hasPermission('master.item:read'),
    staleTime: 60 * 1000,
  });

  const parentCkdQuery = useQuery({
    queryKey: ['items', 'parent-options', 'CKD_SKD'],
    queryFn: () => apiClient.getPaginated<ItemRecord>('/items', { page: 1, limit: 100, itemType: 'CKD_SKD' }),
    enabled: hasPermission('master.item:read'),
    staleTime: 60 * 1000,
  });

  const parentUnitOptions = React.useMemo(() => {
    const merged = [...(parentCbuQuery.data?.data ?? []), ...(parentCkdQuery.data?.data ?? [])];
    return merged.sort((a, b) => a.name.localeCompare(b.name));
  }, [parentCbuQuery.data, parentCkdQuery.data]);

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
      movementClass: 'AUTO',
      minStock: 0,
      defaultPrice: 0,
      isActive: true,
    },
  });

  const catForm = useForm<ItemCategoryInput>({
    resolver: zodResolver(ItemCategorySchema),
    defaultValues: { code: '', name: '', description: '' },
  });

  const uomForm = useForm<UomInput>({
    resolver: zodResolver(UomSchema),
    defaultValues: { code: '', name: '' },
  });

  const uploadQueuedAttachments = async (itemId: string) => {
    const queue: Array<{ file: File; category: 'PHOTO' | 'SPEC_SHEET' }> = [
      ...pendingPhotos.map((file) => ({ file, category: 'PHOTO' as const })),
      ...pendingDocs.map((file) => ({ file, category: 'SPEC_SHEET' as const })),
    ];
    if (queue.length === 0) return;

    setUploadingFiles(true);
    const token = getAuthToken();
    let uploadedCount = 0;
    try {
      for (const entry of queue) {
        const formData = new FormData();
        formData.append('file', entry.file);
        formData.append('referenceType', 'ITEM');
        formData.append('referenceId', itemId);
        formData.append('docCategory', entry.category);

        const res = await fetch(`${API_BASE_URL}/files/upload`, {
          method: 'POST',
          headers: token ? { Authorization: `Bearer ${token}` } : undefined,
          body: formData,
        });
        if (res.ok) uploadedCount += 1;
      }
      if (uploadedCount > 0) {
        toast.success(`${uploadedCount} lampiran diunggah.`);
      }
    } finally {
      setUploadingFiles(false);
      setPendingPhotos([]);
      setPendingDocs([]);
    }
  };

  const createMutation = useMutation({
    mutationFn: (payload: CreateItemInput) => apiClient.post<ItemRecord>('/items', payload),
    onSuccess: async (created) => {
      await uploadQueuedAttachments(created.id);
      toast.success('Item ditambahkan.');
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
    onSuccess: async (updated) => {
      await uploadQueuedAttachments(updated.id);
      toast.success('Item disimpan.');
      queryClient.invalidateQueries({ queryKey: ['items'] });
      queryClient.invalidateQueries({ queryKey: ['item-detail', updated.id] });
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
      toast.success('Item dinonaktifkan.');
      queryClient.invalidateQueries({ queryKey: ['items'] });
    },
    onError: (err) => {
      toast.error(err instanceof ApiError ? err.message : 'Gagal menonaktifkan item.');
    },
  });

  const createCatMutation = useMutation({
    mutationFn: (payload: ItemCategoryInput) => apiClient.post<CategoryOption>('/item-categories', payload),
    onSuccess: (created) => {
      toast.success('Kategori ditambahkan.');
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
      toast.success('Satuan ditambahkan.');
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
    setModalTab('basic');
    setSpecRows([
      { label: 'Merk / OEM', value: '' },
      { label: 'Dimensi / Ukuran', value: '' },
    ]);
    setCompatRows([]);
    setPendingPhotos([]);
    setPendingDocs([]);
    itemForm.reset({
      sku: '',
      barcode: '',
      name: '',
      description: '',
      categoryId: categoriesQuery.data?.data[0]?.id ?? '',
      uomId: uomsQuery.data?.data[0]?.id ?? '',
      itemType: 'SPAREPART',
      trackingMode: 'NONE',
      movementClass: 'AUTO',
      minStock: 0,
      defaultPrice: 0,
      isActive: true,
    });
    setDialogOpen(true);
  };

  const openEditDialog = (item: ItemRecord) => {
    setEditingItem(item);
    setModalTab('basic');
    setSpecRows(
      Array.isArray(item.specifications) && item.specifications.length > 0
        ? item.specifications.map((s) => ({ label: s.label, value: s.value }))
        : [],
    );
    setCompatRows(
      Array.isArray(item.parentUnits) && item.parentUnits.length > 0
        ? item.parentUnits.map((pu) => ({
            parentItemId: pu.parentItemId,
            qtyPerUnit: pu.qtyPerUnit !== null ? String(pu.qtyPerUnit) : '',
            positionNotes: pu.positionNotes ?? '',
          }))
        : [],
    );
    setPendingPhotos([]);
    setPendingDocs([]);
    itemForm.reset({
      sku: item.sku,
      barcode: item.barcode ?? '',
      name: item.name,
      description: item.description ?? '',
      categoryId: item.categoryId,
      uomId: item.uomId,
      itemType: item.itemType,
      trackingMode: item.trackingMode,
      movementClass: item.movementClass ?? 'AUTO',
      minStock: Number(item.minStock),
      defaultPrice: item.itemType === 'CBU_UNIT' ? null : (item.defaultPrice ?? 0),
      isActive: item.isActive,
    });
    setDialogOpen(true);
  };

  const onSubmitItem = (values: CreateItemInput) => {
    const cleanedSpecs = specRows
      .map((s) => ({ label: s.label.trim(), value: s.value.trim() }))
      .filter((s) => s.label.length > 0 && s.value.length > 0);

    const cleanedCompats = compatRows
      .filter((c) => c.parentItemId.trim().length > 0)
      .map((c) => ({
        parentItemId: c.parentItemId,
        qtyPerUnit: c.qtyPerUnit.trim() !== '' && Number(c.qtyPerUnit) > 0 ? Number(c.qtyPerUnit) : null,
        positionNotes: c.positionNotes.trim() || null,
      }));

    const normalized: CreateItemInput = {
      ...values,
      barcode: values.barcode ? values.barcode : null,
      description: values.description ? values.description : null,
      specifications: cleanedSpecs.length > 0 ? cleanedSpecs : null,
      compatibilities: cleanedCompats,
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
          <Link
            href={`/master/items/detail?id=${row.original.id}`}
            className="font-mono text-xs font-medium text-slate-900 hover:text-blue-600 hover:underline"
          >
            {row.original.sku}
          </Link>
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
      id: 'parentUnits',
      header: 'Kompatibilitas',
      enableSorting: false,
      cell: ({ row }) => {
        const isParentType = row.original.itemType === 'CBU_UNIT' || row.original.itemType === 'CKD_SKD';
        if (isParentType) {
          const count = row.original.childPartsCount ?? 0;
          return count > 0 ? (
            <Badge variant="secondary">{count} Part</Badge>
          ) : (
            <span className="text-xs text-slate-400">Unit Induk</span>
          );
        }
        const parents = row.original.parentUnits ?? [];
        if (parents.length === 0) {
          return <span className="text-xs text-slate-400">Universal</span>;
        }
        return (
          <div className="flex flex-wrap gap-1">
            {parents.slice(0, 2).map((p) => (
              <Link
                key={p.id}
                href={`/master/items/detail?id=${p.parentItemId}`}
                className="inline-flex items-center rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 text-xs font-medium text-slate-700 hover:border-blue-300 hover:text-blue-600"
                title={`${p.sku} — ${p.name}${p.positionNotes ? ` (${p.positionNotes})` : ''}`}
              >
                {p.name}
              </Link>
            ))}
            {parents.length > 2 ? (
              <span className="inline-flex items-center rounded-md bg-slate-100 px-1.5 py-0.5 text-xs text-slate-600">
                +{parents.length - 2}
              </span>
            ) : null}
          </div>
        );
      },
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
      accessorKey: 'movementClass',
      header: 'FSN',
      cell: ({ row }) => {
        const mc = row.original.movementClass ?? 'AUTO';
        const meta = MOVEMENT_CLASS_META[mc];
        return <Badge variant={meta.variant}>{meta.label}</Badge>;
      },
    },
    {
      id: 'minStock',
      header: 'Min. Stok',
      enableSorting: false,
      cell: ({ row }) => (
        <span className="text-sm tabular-nums text-slate-700">
          {formatNumberID(row.original.minStock)} {row.original.uom?.code}
        </span>
      ),
    },
    {
      id: 'defaultPrice',
      header: 'Harga',
      enableSorting: false,
      cell: ({ row }) =>
        row.original.itemType === 'CBU_UNIT' ||
        row.original.defaultPrice === null ||
        row.original.defaultPrice === undefined ? (
          <span className="text-xs text-slate-400">&mdash;</span>
        ) : (
          <span className="font-mono text-xs font-medium tabular-nums text-slate-800">
            {formatCurrencyIDR(row.original.defaultPrice)}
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
        <div className="flex items-center gap-1">
          <Link href={`/master/items/detail?id=${row.original.id}`}>
            <Button variant="ghost" size="icon" title="Detail" aria-label="Detail">
              <Eye className="h-4 w-4" />
            </Button>
          </Link>
          <Button
            variant="ghost"
            size="icon"
            onClick={() => setLabelItem(row.original)}
            title="Cetak label"
            aria-label="Cetak label"
          >
            <QrCode className="h-4 w-4" />
          </Button>
          {canUpdate ? (
            <Button
              variant="ghost"
              size="icon"
              onClick={() => openEditDialog(row.original)}
              title="Ubah"
              aria-label="Ubah"
            >
              <Edit2 className="h-4 w-4" />
            </Button>
          ) : null}
          {canDelete && row.original.isActive ? (
            <Button
              variant="ghost"
              size="icon"
              className="text-rose-600 hover:bg-rose-50 hover:text-rose-700"
              disabled={deleteMutation.isPending}
              title="Nonaktifkan"
              aria-label="Nonaktifkan"
              onClick={() => {
                if (window.confirm(`Nonaktifkan item "${row.original.sku} - ${row.original.name}"?`)) {
                  deleteMutation.mutate(row.original.id);
                }
              }}
            >
              <Trash2 className="h-4 w-4" />
            </Button>
          ) : null}
        </div>
      ),
    },
  ];

  if (!hasPermission('master.item:read')) {
    return (
      <div className="rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800">
        Anda tidak memiliki akses ke halaman ini.
      </div>
    );
  }

  const isSubmitting = createMutation.isPending || updateMutation.isPending || uploadingFiles;

  return (
    <div className="space-y-5">
      <PageHeader
        title="Master Item"
        actions={
          <>
            <Button variant="outline" onClick={() => setMultiLabelOpen(true)}>
              <QrCode className="h-4 w-4" />
              Cetak Label
            </Button>
            {canCreate ? (
              <>
                <Button variant="outline" onClick={() => setCatDialogOpen(true)}>
                  + Kategori
                </Button>
                <Button variant="outline" onClick={() => setUomDialogOpen(true)}>
                  + Satuan
                </Button>
                <Button onClick={openCreateDialog}>
                  <Plus className="h-4 w-4" />
                  Tambah Item
                </Button>
              </>
            ) : null}
          </>
        }
      />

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
        searchPlaceholder="Cari SKU, barcode, nama…"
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
            <div className="w-56">
              <AsyncSearchableSelect<ItemRecord>
                value={filterParentItemId}
                onChange={(val) => {
                  setFilterParentItemId(val);
                  setPage(1);
                }}
                endpoint="/items"
                extraParams={{ itemType: 'CBU_UNIT' }}
                placeholder="Semua Induk Unit"
                searchPlaceholder="Cari SKU, nama…"
                mapOption={(u) => ({
                  value: u.id,
                  label: u.name,
                  sublabel: u.sku,
                })}
              />
            </div>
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
            <Select
              value={filterMovementClass}
              onChange={(e) => {
                setFilterMovementClass(e.target.value);
                setPage(1);
              }}
              className="w-40"
              aria-label="Filter klasifikasi FSN"
            >
              <option value="">Semua FSN</option>
              {MovementClassEnum.options.map((mc) => (
                <option key={mc} value={mc}>
                  {MOVEMENT_CLASS_META[mc].label}
                </option>
              ))}
            </Select>
          </>
        }
        emptyTitle="Belum ada item."
      />

      {/* Dialog Create/Edit Item */}
      <Dialog
        open={dialogOpen}
        onOpenChange={(open) => {
          setDialogOpen(open);
          if (!open) setEditingItem(null);
        }}
        title={editingItem ? `Ubah Item ${editingItem.sku}` : 'Tambah Item'}
        maxWidthClassName="max-w-3xl"
      >
        <form onSubmit={itemForm.handleSubmit(onSubmitItem)} className="space-y-5">
          <div className="no-scrollbar flex items-center gap-2 overflow-x-auto border-b border-slate-200">
            {(
              [
                { key: 'basic', label: 'Informasi Dasar' },
                {
                  key: 'compat',
                  label: 'Induk & Spesifikasi',
                  badge: compatRows.length + specRows.filter((s) => s.label.trim()).length,
                },
                {
                  key: 'media',
                  label: 'Foto & Dokumen',
                  badge: pendingPhotos.length + pendingDocs.length,
                },
              ] as const
            ).map((tab) => {
              const active = modalTab === tab.key;
              return (
                <button
                  key={tab.key}
                  type="button"
                  onClick={() => setModalTab(tab.key)}
                  className={cn(
                    'inline-flex shrink-0 items-center gap-1.5 border-b-2 px-3 py-2 text-sm font-medium transition-colors cursor-pointer',
                    active
                      ? 'border-slate-900 text-slate-900'
                      : 'border-transparent text-slate-500 hover:text-slate-800',
                  )}
                >
                  <span>{tab.label}</span>
                  {'badge' in tab && tab.badge > 0 ? (
                    <span className="inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-slate-100 px-1 text-[10px] font-medium text-slate-600">
                      {tab.badge}
                    </span>
                  ) : null}
                </button>
              );
            })}
          </div>

          {/* TAB 1: Informasi Dasar */}
          <div className={modalTab === 'basic' ? 'space-y-4' : 'hidden'}>
            <div className="space-y-3.5">
              <div className="grid gap-3.5 sm:grid-cols-2">
                <div>
                  <Label htmlFor="item-sku">SKU *</Label>
                  <Input id="item-sku" placeholder="SP-OIL-001" {...itemForm.register('sku')} />
                  {itemForm.formState.errors.sku ? (
                    <p className="mt-1 text-xs text-rose-600">{itemForm.formState.errors.sku.message}</p>
                  ) : null}
                </div>
                <div>
                  <Label htmlFor="item-barcode">Barcode</Label>
                  <div className="flex items-center gap-1.5">
                    <Input
                      id="item-barcode"
                      placeholder="8991234567890"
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
                      title="Generate EAN-13"
                    >
                      <RefreshCw className="h-3.5 w-3.5" />
                      Generate
                    </Button>
                  </div>
                </div>
              </div>

              <div>
                <Label htmlFor="item-name">Nama Item *</Label>
                <Input id="item-name" placeholder="Filter Oli Mesin" {...itemForm.register('name')} />
                {itemForm.formState.errors.name ? (
                  <p className="mt-1 text-xs text-rose-600">{itemForm.formState.errors.name.message}</p>
                ) : null}
              </div>

              <div className="grid gap-3.5 sm:grid-cols-2">
                <div>
                  <Label htmlFor="item-category">Kategori *</Label>
                  <Select id="item-category" {...itemForm.register('categoryId')}>
                    <option value="">Pilih kategori</option>
                    {(categoriesQuery.data?.data ?? []).map((cat) => (
                      <option key={cat.id} value={cat.id}>
                        {cat.name} ({cat.code})
                      </option>
                    ))}
                  </Select>
                  {itemForm.formState.errors.categoryId ? (
                    <p className="mt-1 text-xs text-rose-600">{itemForm.formState.errors.categoryId.message}</p>
                  ) : null}
                </div>

                <div>
                  <Label htmlFor="item-uom">Satuan *</Label>
                  <Select id="item-uom" {...itemForm.register('uomId')}>
                    <option value="">Pilih satuan</option>
                    {(uomsQuery.data?.data ?? []).map((uom) => (
                      <option key={uom.id} value={uom.id}>
                        {uom.name} ({uom.code})
                      </option>
                    ))}
                  </Select>
                  {itemForm.formState.errors.uomId ? (
                    <p className="mt-1 text-xs text-rose-600">{itemForm.formState.errors.uomId.message}</p>
                  ) : null}
                </div>
              </div>
            </div>

            <div className="space-y-3.5 border-t border-slate-200 pt-4">
              <div className="flex items-center justify-between">
                <p className="text-sm font-medium text-slate-900">Stok &amp; Pelacakan</p>
                <label className="inline-flex items-center gap-2 text-sm text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    className="h-4 w-4 rounded border-slate-300"
                    {...itemForm.register('isActive')}
                  />
                  Aktif
                </label>
              </div>

              <div className="grid gap-3.5 sm:grid-cols-2">
                <div>
                  <Label htmlFor="item-type">Tipe</Label>
                  <Select id="item-type" {...itemForm.register('itemType')}>
                    {ItemTypeEnum.options.map((t) => (
                      <option key={t} value={t}>
                        {ITEM_TYPE_LABELS[t]}
                      </option>
                    ))}
                  </Select>
                </div>
                <div>
                  <Label htmlFor="item-tracking">Pelacakan</Label>
                  <Select id="item-tracking" {...itemForm.register('trackingMode')}>
                    {TrackingModeEnum.options.map((m) => (
                      <option key={m} value={m}>
                        {TRACKING_MODE_LABELS[m]}
                      </option>
                    ))}
                  </Select>
                </div>
              </div>

              <div className="grid gap-3.5 sm:grid-cols-2">
                <div>
                  <Label htmlFor="item-movementClass">Klasifikasi FSN</Label>
                  <Select id="item-movementClass" {...itemForm.register('movementClass')}>
                    {MovementClassEnum.options.map((mc) => (
                      <option key={mc} value={mc}>
                        {MOVEMENT_CLASS_META[mc].optionLabel}
                      </option>
                    ))}
                  </Select>
                </div>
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
                    <p className="mt-1 text-xs text-rose-600">{itemForm.formState.errors.minStock.message}</p>
                  ) : null}
                </div>
              </div>

              {itemForm.watch('itemType') !== 'CBU_UNIT' ? (
                <div>
                  <Label htmlFor="item-defaultPrice">Harga Satuan (IDR)</Label>
                  <Input
                    id="item-defaultPrice"
                    type="number"
                    min={0}
                    step="any"
                    value={itemForm.watch('defaultPrice') ?? 0}
                    onChange={(e) =>
                      itemForm.setValue(
                        'defaultPrice',
                        e.target.value === '' ? 0 : Number(e.target.value),
                        { shouldValidate: true, shouldDirty: true },
                      )
                    }
                    placeholder="185000"
                  />
                </div>
              ) : null}

              <div>
                <Label htmlFor="item-desc">Deskripsi</Label>
                <Textarea id="item-desc" rows={2} {...itemForm.register('description')} />
              </div>
            </div>
          </div>

          {/* TAB 2: Induk Unit & Spesifikasi Teknis */}
          <div className={modalTab === 'compat' ? 'space-y-4' : 'hidden'}>
            {itemForm.watch('itemType') !== 'CBU_UNIT' && itemForm.watch('itemType') !== 'CKD_SKD' ? (
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-sm font-medium text-slate-900">Kompatibilitas Unit Induk</p>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() =>
                      setCompatRows((prev) => [
                        ...prev,
                        { parentItemId: '', qtyPerUnit: '', positionNotes: '' },
                      ])
                    }
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Tambah Induk
                  </Button>
                </div>

                {compatRows.length === 0 ? (
                  <p className="rounded-lg border border-dashed border-slate-200 py-4 text-center text-xs text-slate-500">
                    Universal (belum dikaitkan ke unit induk).
                  </p>
                ) : (
                  <div className="space-y-2">
                    {compatRows.map((row, idx) => (
                      <div
                        key={idx}
                        className="grid grid-cols-1 gap-2 rounded-lg border border-slate-200 bg-white p-2.5 sm:grid-cols-12 sm:items-center"
                      >
                        <div className="sm:col-span-6">
                          <AsyncSearchableSelect<ItemRecord>
                            value={row.parentItemId}
                            onChange={(val) => {
                              const next = [...compatRows];
                              next[idx] = { ...next[idx], parentItemId: val };
                              setCompatRows(next);
                            }}
                            endpoint="/items"
                            extraParams={{ itemType: 'CBU_UNIT' }}
                            initialLabel={
                              parentUnitOptions.find((u) => u.id === row.parentItemId)?.name
                            }
                            filterItems={(list) => list.filter((u) => u.id !== editingItem?.id)}
                            placeholder="Pilih unit induk…"
                            searchPlaceholder="Cari SKU, nama…"
                            mapOption={(u) => ({
                              value: u.id,
                              label: `${u.name} (${u.sku})`,
                              sublabel: ITEM_TYPE_LABELS[u.itemType] ?? u.itemType,
                            })}
                          />
                        </div>
                        <div className="sm:col-span-2">
                          <Input
                            type="number"
                            min={0.01}
                            step="0.01"
                            value={row.qtyPerUnit}
                            onChange={(e) => {
                              const next = [...compatRows];
                              next[idx] = { ...next[idx], qtyPerUnit: e.target.value };
                              setCompatRows(next);
                            }}
                            placeholder="Qty/unit"
                            className="h-8 text-xs"
                          />
                        </div>
                        <div className="flex items-center gap-1 sm:col-span-4">
                          <Input
                            value={row.positionNotes}
                            onChange={(e) => {
                              const next = [...compatRows];
                              next[idx] = { ...next[idx], positionNotes: e.target.value };
                              setCompatRows(next);
                            }}
                            placeholder="Posisi"
                            className="h-8 text-xs"
                          />
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            className="h-8 w-8 shrink-0"
                            onClick={() => setCompatRows((prev) => prev.filter((_, i) => i !== idx))}
                          >
                            <Trash2 className="h-3.5 w-3.5 text-rose-500" />
                          </Button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            ) : (
              <p className="rounded-lg border border-slate-200 p-3 text-xs text-slate-600">
                Unit induk — tautkan sparepart dari masing-masing item part.
              </p>
            )}

            <div className="space-y-3 border-t border-slate-200 pt-4">
              <div className="flex items-center justify-between gap-2">
                <p className="text-sm font-medium text-slate-900">Spesifikasi Teknis</p>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setSpecRows((prev) => [...prev, { label: '', value: '' }])}
                >
                  <Plus className="h-3.5 w-3.5" />
                  Tambah Baris
                </Button>
              </div>
              {specRows.length === 0 ? (
                <p className="rounded-lg border border-dashed border-slate-200 py-4 text-center text-xs text-slate-500">
                  Belum ada spesifikasi.
                </p>
              ) : (
                <div className="space-y-2">
                  {specRows.map((row, idx) => (
                    <div key={idx} className="flex items-center gap-2">
                      <Input
                        value={row.label}
                        onChange={(e) => {
                          const next = [...specRows];
                          next[idx] = { ...next[idx], label: e.target.value };
                          setSpecRows(next);
                        }}
                        placeholder="Atribut"
                        className="h-8 text-xs"
                      />
                      <Input
                        value={row.value}
                        onChange={(e) => {
                          const next = [...specRows];
                          next[idx] = { ...next[idx], value: e.target.value };
                          setSpecRows(next);
                        }}
                        placeholder="Nilai"
                        className="h-8 text-xs"
                      />
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        className="h-8 w-8 shrink-0"
                        onClick={() => setSpecRows((prev) => prev.filter((_, i) => i !== idx))}
                      >
                        <Trash2 className="h-3.5 w-3.5 text-rose-500" />
                      </Button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* TAB 3: Foto & Dokumen */}
          <div className={modalTab === 'media' ? 'grid gap-4 sm:grid-cols-2' : 'hidden'}>
            <div className="rounded-lg border border-slate-200 p-4">
              <Label className="text-sm font-medium text-slate-900">Foto Barang</Label>
              <p className="mt-0.5 text-xs text-slate-500">JPG, PNG, WEBP &middot; maks. 10 MB</p>
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp"
                multiple
                onChange={(e) => {
                  const files = Array.from(e.target.files ?? []);
                  if (files.length > 0) setPendingPhotos((prev) => [...prev, ...files]);
                }}
                className="mt-3 block w-full text-xs text-slate-600 file:mr-2.5 file:rounded-md file:border file:border-slate-200 file:bg-slate-50 file:px-3 file:py-1.5 file:text-xs file:font-medium file:text-slate-700 hover:file:bg-slate-100 cursor-pointer"
              />
              {pendingPhotos.length > 0 ? (
                <div className="mt-3 space-y-1.5 rounded-md border border-slate-200 p-2">
                  {pendingPhotos.map((f, idx) => (
                    <div key={idx} className="flex items-center justify-between text-xs text-slate-700">
                      <span className="truncate">{f.name}</span>
                      <button
                        type="button"
                        className="ml-2 font-medium text-rose-600 hover:underline cursor-pointer"
                        onClick={() => setPendingPhotos((prev) => prev.filter((_, i) => i !== idx))}
                      >
                        Hapus
                      </button>
                    </div>
                  ))}
                </div>
              ) : null}
            </div>

            <div className="rounded-lg border border-slate-200 p-4">
              <Label className="text-sm font-medium text-slate-900">Dokumen</Label>
              <p className="mt-0.5 text-xs text-slate-500">PDF, XLSX, XLS, CSV</p>
              <input
                type="file"
                accept=".pdf,.xlsx,.xls,.csv"
                multiple
                onChange={(e) => {
                  const files = Array.from(e.target.files ?? []);
                  if (files.length > 0) setPendingDocs((prev) => [...prev, ...files]);
                }}
                className="mt-3 block w-full text-xs text-slate-600 file:mr-2.5 file:rounded-md file:border file:border-slate-200 file:bg-slate-50 file:px-3 file:py-1.5 file:text-xs file:font-medium file:text-slate-700 hover:file:bg-slate-100 cursor-pointer"
              />
              {pendingDocs.length > 0 ? (
                <div className="mt-3 space-y-1.5 rounded-md border border-slate-200 p-2">
                  {pendingDocs.map((f, idx) => (
                    <div key={idx} className="flex items-center justify-between text-xs text-slate-700">
                      <span className="truncate">{f.name}</span>
                      <button
                        type="button"
                        className="ml-2 font-medium text-rose-600 hover:underline cursor-pointer"
                        onClick={() => setPendingDocs((prev) => prev.filter((_, i) => i !== idx))}
                      >
                        Hapus
                      </button>
                    </div>
                  ))}
                </div>
              ) : null}
            </div>
          </div>

          <div className="flex justify-end gap-2 border-t border-slate-200 pt-4">
            <Button type="button" variant="outline" onClick={() => setDialogOpen(false)}>
              Batal
            </Button>
            <Button type="submit" disabled={isSubmitting}>
              {isSubmitting ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
              {uploadingFiles ? 'Mengunggah…' : 'Simpan'}
            </Button>
          </div>
        </form>
      </Dialog>

      {/* Dialog Quick Add Category */}
      <Dialog open={catDialogOpen} onOpenChange={setCatDialogOpen} title="Tambah Kategori">
        <form
          onSubmit={catForm.handleSubmit((vals) => createCatMutation.mutate(vals))}
          className="space-y-4"
        >
          <div>
            <Label htmlFor="cat-code">Kode</Label>
            <Input id="cat-code" placeholder="SP-ENGINE" {...catForm.register('code')} />
            {catForm.formState.errors.code ? (
              <p className="mt-1 text-xs text-red-600">{catForm.formState.errors.code.message}</p>
            ) : null}
          </div>
          <div>
            <Label htmlFor="cat-name">Nama</Label>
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
      <Dialog open={uomDialogOpen} onOpenChange={setUomDialogOpen} title="Tambah Satuan">
        <form
          onSubmit={uomForm.handleSubmit((vals) => createUomMutation.mutate(vals))}
          className="space-y-4"
        >
          <div>
            <Label htmlFor="uom-code">Kode</Label>
            <Input id="uom-code" placeholder="PCS" {...uomForm.register('code')} />
            {uomForm.formState.errors.code ? (
              <p className="mt-1 text-xs text-red-600">{uomForm.formState.errors.code.message}</p>
            ) : null}
          </div>
          <div>
            <Label htmlFor="uom-name">Nama</Label>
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

      <MultiItemLabelDialog
        open={multiLabelOpen}
        onOpenChange={setMultiLabelOpen}
      />
    </div>
  );
}
