'use client';

import * as React from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ArrowLeft,
  Box,
  ClipboardList,
  Edit2,
  FileText,
  Image as ImageIcon,
  Layers,
  Loader2,
  QrCode,
  Snowflake,
  Upload,
  X,
} from 'lucide-react';
import { toast } from 'sonner';
import type {
  ItemSpecification,
  ItemTypeValue,
  MovementClassValue,
  TrackingModeValue,
} from '@wms/shared';
import { BarcodeLabelDialog } from '@/components/shared/barcode-label-dialog';
import { DocumentAttachmentsPanel } from '@/components/shared/document-attachments';
import { ReferenceLink } from '@/components/shared/reference-link';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { useAuth } from '@/hooks/use-auth';
import { API_BASE_URL, apiClient, getAuthToken } from '@/lib/api-client';
import { cn, formatCurrencyIDR, formatDateTimeID, formatNumberID } from '@/lib/utils';

interface ItemAttachment {
  id: string;
  docCategory: string;
  originalName: string;
  mimeType: string;
  fileSize: number;
  createdAt: string;
  uploader?: { fullName: string };
}

interface ItemDetailData {
  id: string;
  sku: string;
  barcode: string | null;
  name: string;
  description: string | null;
  specifications: ItemSpecification[] | null;
  itemType: ItemTypeValue;
  trackingMode: TrackingModeValue;
  movementClass?: MovementClassValue;
  minStock: string | number;
  defaultPrice?: number | null;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
  category: { id: string; code: string; name: string };
  uom: { id: string; code: string; name: string };
  stockBalances: Array<{
    id: string;
    batchNo: string;
    vinNo: string;
    qtyOnHand: string | number;
    qtyReserved: string | number;
    bin: {
      id: string;
      code: string;
      name: string | null;
      isFrozen: boolean;
      warehouse: { id: string; code: string; name: string; warehouseType: string };
    };
  }>;
  stockLedgers: Array<{
    id: string;
    movementType: string;
    qtyDelta: string | number;
    balanceAfter: string | number;
    referenceType: string;
    referenceId: string;
    createdAt: string;
    bin: { id: string; code: string; warehouse: { code: string } };
  }>;
  itemUnits: Array<{
    id: string;
    vinNo: string;
    engineNo: string | null;
    color: string | null;
    productionYear: number | null;
    currentStatus: string;
    currentBin: { id: string; code: string } | null;
    customer: { id: string; code: string; name: string } | null;
  }>;
  attachments: ItemAttachment[];
  parentUnits?: Array<{
    id: string;
    parentItemId: string;
    sku: string;
    name: string;
    itemType: ItemTypeValue;
    qtyPerUnit: number | null;
    positionNotes: string | null;
  }>;
  childParts?: Array<{
    id: string;
    childItemId: string;
    sku: string;
    name: string;
    itemType: ItemTypeValue;
    uomCode: string;
    qtyPerUnit: number | null;
    positionNotes: string | null;
    totalOnHand: number;
    available: number;
    minStock: number;
  }>;
}

const ITEM_TYPE_LABEL: Record<ItemTypeValue, string> = {
  SPAREPART: 'Sparepart',
  CBU_UNIT: 'Unit CBU',
  CKD_SKD: 'CKD / SKD',
  CONSUMABLE: 'Consumable',
  SERVICE_LTS: 'Jasa / LTS',
};

function AuthenticatedPhoto({
  fileId,
  alt,
  className = 'h-36 w-full',
  onClick,
}: {
  fileId: string;
  alt: string;
  className?: string;
  onClick?: (src: string) => void;
}) {
  const [src, setSrc] = React.useState<string | null>(null);
  const [failed, setFailed] = React.useState(false);

  React.useEffect(() => {
    let active = true;
    let objectUrl: string | null = null;
    setFailed(false);
    setSrc(null);
    const token = getAuthToken();

    fetch(`${API_BASE_URL}/files/${fileId}`, {
      headers: token ? { Authorization: `Bearer ${token}` } : undefined,
    })
      .then((res) => (res.ok ? res.blob() : null))
      .then((blob) => {
        if (!active) return;
        if (!blob) {
          setFailed(true);
          return;
        }
        objectUrl = URL.createObjectURL(blob);
        setSrc(objectUrl);
      })
      .catch(() => {
        if (active) setFailed(true);
      });

    return () => {
      active = false;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [fileId]);

  if (failed) {
    return (
      <div
        className={cn(
          'flex flex-col items-center justify-center gap-1 rounded-lg border border-dashed border-rose-200 bg-rose-50/40 px-2 text-center text-[11px] text-rose-600',
          className,
        )}
      >
        <ImageIcon className="h-4 w-4 opacity-60" />
        <span>Tidak tersedia</span>
      </div>
    );
  }

  if (!src) {
    return (
      <div
        className={cn(
          'flex items-center justify-center rounded-lg border border-slate-200 bg-slate-50 text-xs text-slate-400',
          className,
        )}
      >
        ...
      </div>
    );
  }

  return (
    <button
      type="button"
      onClick={() => onClick?.(src)}
      className={cn(
        'group relative block overflow-hidden rounded-lg border border-slate-200 bg-slate-50 cursor-pointer',
        className,
      )}
    >
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={src}
        alt={alt}
        className="h-full w-full object-cover transition-transform duration-200 group-hover:scale-105"
      />
    </button>
  );
}

type DetailTab = 'in_stock' | 'history' | 'locations' | 'associations' | 'docs';

function ItemDetailContent() {
  const searchParams = useSearchParams();
  const itemId = searchParams.get('id') ?? '';
  const queryClient = useQueryClient();
  const { hasPermission } = useAuth();
  const canEdit = hasPermission('master.item:update');

  const [activeTab, setActiveTab] = React.useState<DetailTab>('in_stock');
  const [qrOpen, setQrOpen] = React.useState(false);
  const [lightboxSrc, setLightboxSrc] = React.useState<string | null>(null);
  const [uploadingPhoto, setUploadingPhoto] = React.useState(false);
  const photoInputRef = React.useRef<HTMLInputElement>(null);

  const itemQuery = useQuery({
    queryKey: ['item-detail', itemId],
    queryFn: () => apiClient.get<ItemDetailData>(`/items/${itemId}`),
    enabled: Boolean(itemId),
  });

  const handleUploadPhoto = async (file: File) => {
    if (!itemId) return;
    setUploadingPhoto(true);
    try {
      const formData = new FormData();
      formData.append('file', file);
      formData.append('referenceType', 'ITEM');
      formData.append('referenceId', itemId);
      formData.append('docCategory', 'PHOTO');

      const token = getAuthToken();
      const res = await fetch(`${API_BASE_URL}/files/upload`, {
        method: 'POST',
        headers: token ? { Authorization: `Bearer ${token}` } : undefined,
        body: formData,
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.message || 'Gagal mengunggah foto.');
      }
      toast.success('Foto produk berhasil ditambahkan.');
      queryClient.invalidateQueries({ queryKey: ['item-detail', itemId] });
      setActiveTab('docs');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Gagal mengunggah foto.');
    } finally {
      setUploadingPhoto(false);
    }
  };

  if (!itemId) {
    return (
      <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center">
        <p className="text-sm text-slate-600">Parameter ID Item tidak ditemukan.</p>
        <Link href="/master/items" className="mt-4 inline-block">
          <Button variant="outline" size="sm">
            <ArrowLeft className="h-3.5 w-3.5" />
            Kembali ke Master Item
          </Button>
        </Link>
      </div>
    );
  }

  if (itemQuery.isLoading) {
    return (
      <div className="flex min-h-[50vh] items-center justify-center gap-2 text-slate-500">
        <Loader2 className="h-6 w-6 animate-spin text-orange-500" />
        <span className="text-sm font-medium">Memuat kartu stok item...</span>
      </div>
    );
  }

  if (itemQuery.isError || !itemQuery.data) {
    return (
      <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center">
        <p className="text-sm font-semibold text-rose-600">Item tidak ditemukan atau gagal dimuat.</p>
        <Link href="/master/items" className="mt-4 inline-block">
          <Button variant="outline" size="sm">
            <ArrowLeft className="h-3.5 w-3.5" />
            Kembali ke Master Item
          </Button>
        </Link>
      </div>
    );
  }

  const item = itemQuery.data;
  const uomCode = item.uom?.code ?? 'PCS';
  const totalOnHand = item.stockBalances.reduce((s, b) => s + Number(b.qtyOnHand), 0);
  const totalReserved = item.stockBalances.reduce((s, b) => s + Number(b.qtyReserved), 0);
  const totalAvailable = Math.max(0, totalOnHand - totalReserved);
  const minStock = Number(item.minStock);

  // Demand from recent OUT ledgers (last 30 days)
  const thirtyDaysAgo = Date.now() - 30 * 24 * 60 * 60 * 1000;
  const monthlyDemand = item.stockLedgers
    .filter((l) => l.movementType === 'OUT' && new Date(l.createdAt).getTime() >= thirtyDaysAgo)
    .reduce((s, l) => s + Math.abs(Number(l.qtyDelta)), 0);
  const onHandMonths = monthlyDemand > 0 ? Number((totalAvailable / monthlyDemand).toFixed(1)) : null;

  // Group stock balances by Warehouse for "Semua Lokasi" tab
  const warehouseSummary = Array.from(
    item.stockBalances.reduce((map, b) => {
      const wh = b.bin.warehouse;
      const prev = map.get(wh.id) ?? {
        id: wh.id,
        code: wh.code,
        name: wh.name,
        warehouseType: wh.warehouseType,
        binCount: 0,
        onHand: 0,
        reserved: 0,
      };
      prev.binCount += 1;
      prev.onHand += Number(b.qtyOnHand);
      prev.reserved += Number(b.qtyReserved);
      map.set(wh.id, prev);
      return map;
    }, new Map<string, { id: string; code: string; name: string; warehouseType: string; binCount: number; onHand: number; reserved: number }>()).values(),
  );

  const photos = item.attachments.filter((a) => a.mimeType.startsWith('image/'));
  const primaryPhoto = photos[0];
  const parentUnits = item.parentUnits ?? [];
  const childParts = item.childParts ?? [];

  const stockStatusBadge =
    item.itemType === 'SERVICE_LTS'
      ? { label: 'Jasa / Non-Stok', cls: 'bg-slate-100 text-slate-700' }
      : totalAvailable <= 0
        ? { label: 'Out of Stock', cls: 'bg-rose-100 text-rose-700' }
        : minStock > 0 && totalOnHand <= minStock
          ? { label: 'Low Stock', cls: 'bg-amber-100 text-amber-800' }
          : { label: 'In Stock', cls: 'bg-emerald-100 text-emerald-700' };

  const tabs: Array<{ key: DetailTab; label: string; count?: number }> = [
    { key: 'in_stock', label: 'In Stock', count: item.stockBalances.length },
    { key: 'history', label: 'Stock History', count: item.stockLedgers.length },
    { key: 'locations', label: 'All Locations', count: warehouseSummary.length },
    {
      key: 'associations',
      label: 'Kompatibilitas & Unit',
      count: parentUnits.length + childParts.length + item.itemUnits.length,
    },
    { key: 'docs', label: 'Spesifikasi & Dokumen', count: item.attachments.length },
  ];

  return (
    <div className="space-y-5">
      {/* Back breadcrumb */}
      <div>
        <Link
          href="/master/items"
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-500 transition-colors hover:text-orange-600"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Master Item &amp; SKU
        </Link>
      </div>

      {/* 1. OpenBoxes-style Product Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="flex items-start gap-3.5">
          {primaryPhoto ? (
            <AuthenticatedPhoto
              fileId={primaryPhoto.id}
              alt={item.name}
              className="h-14 w-14 shrink-0 rounded-xl"
              onClick={(src) => setLightboxSrc(src)}
            />
          ) : (
            <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-400">
              <Box className="h-7 w-7" />
            </div>
          )}

          <div className="min-w-0 space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded-md border border-slate-200 bg-white px-2 py-0.5 font-mono text-xs font-bold text-slate-700">
                {item.sku}
              </span>
              <h1 className="text-xl font-extrabold tracking-tight text-slate-900 sm:text-2xl">
                {item.name}
              </h1>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="rounded-md bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-700 ring-1 ring-emerald-200/70">
                {item.category?.name ?? '-'}
              </span>
              <span className="rounded-md bg-orange-50 px-2 py-0.5 text-[11px] font-semibold text-orange-700 ring-1 ring-orange-200/70">
                {ITEM_TYPE_LABEL[item.itemType]}
              </span>
              {item.movementClass && item.movementClass !== 'AUTO' ? (
                <span className="rounded-md bg-blue-50 px-2 py-0.5 text-[11px] font-semibold text-blue-700 ring-1 ring-blue-200/70">
                  {item.movementClass.replace('_', ' ')}
                </span>
              ) : null}
              {item.barcode ? (
                <span className="font-mono text-[11px] text-slate-400">Barcode: {item.barcode}</span>
              ) : null}
            </div>
          </div>
        </div>

        <span
          className={cn(
            'inline-flex shrink-0 items-center self-start rounded-lg px-3 py-1.5 text-xs font-bold',
            stockStatusBadge.cls,
          )}
        >
          {stockStatusBadge.label}
        </span>
      </div>

      {/* 2. Action Toolbar Row */}
      <div className="flex flex-wrap items-center gap-2">
        <Link href="/inventory">
          <Button variant="outline" size="sm" className="bg-white">
            <ClipboardList className="h-3.5 w-3.5" />
            Kartu Stok
          </Button>
        </Link>
        <Link href="/stocktake">
          <Button variant="outline" size="sm" className="bg-white">
            <Layers className="h-3.5 w-3.5" />
            Catat Opname Stok
          </Button>
        </Link>
        <Button variant="outline" size="sm" className="bg-white" onClick={() => setQrOpen(true)}>
          <QrCode className="h-3.5 w-3.5" />
          Cetak Barcode / QR
        </Button>
        {canEdit ? (
          <Link href="/master/items">
            <Button variant="outline" size="sm" className="bg-white">
              <Edit2 className="h-3.5 w-3.5" />
              Edit Item
            </Button>
          </Link>
        ) : null}
        {canEdit ? (
          <div className="sm:ml-auto">
            <input
              ref={photoInputRef}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) void handleUploadPhoto(f);
                e.target.value = '';
              }}
            />
            <Button
              variant="outline"
              size="sm"
              className="bg-white"
              disabled={uploadingPhoto}
              onClick={() => photoInputRef.current?.click()}
            >
              {uploadingPhoto ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <FileText className="h-3.5 w-3.5" />
              )}
              Tambah Foto / Dokumen
            </Button>
          </div>
        ) : null}
      </div>

      {/* 3. Main 2-Column Stock Card Layout (Status Left + Tabbed Detail Right) */}
      <div className="grid gap-5 lg:grid-cols-12 lg:items-start">
        {/* LEFT SIDEBAR: Status Summary Card */}
        <div className="overflow-hidden rounded-2xl border border-slate-200/80 bg-white lg:col-span-3">
          <div className="border-b border-slate-100 px-4 py-3">
            <h2 className="text-sm font-bold text-slate-900">Status</h2>
          </div>
          <dl className="divide-y divide-slate-100 text-xs">
            <div className="grid grid-cols-2 gap-2 px-4 py-3">
              <dt className="font-medium text-slate-500">On hand quantity</dt>
              <dd className="text-right font-mono font-bold text-slate-900">
                {formatNumberID(totalOnHand)} {uomCode}
              </dd>
            </div>
            <div className="grid grid-cols-2 gap-2 px-4 py-3">
              <dt className="font-medium text-slate-500">Quantity Available</dt>
              <dd className="text-right font-mono font-bold text-emerald-700">
                {formatNumberID(totalAvailable)} {uomCode}
              </dd>
            </div>
            <div className="grid grid-cols-2 gap-2 px-4 py-3">
              <dt className="font-medium text-slate-500">Reserved</dt>
              <dd className="text-right font-mono font-semibold text-slate-800">
                {formatNumberID(totalReserved)} {uomCode}
              </dd>
            </div>
            <div className="grid grid-cols-2 gap-2 px-4 py-3">
              <dt className="font-medium text-slate-500">Min. Stock</dt>
              <dd className="text-right font-mono font-semibold text-slate-800">
                {formatNumberID(minStock)} {uomCode}
              </dd>
            </div>
            <div className="grid grid-cols-2 gap-2 px-4 py-3">
              <dt className="font-medium text-slate-500">Demand (30 hari)</dt>
              <dd className="text-right font-mono font-semibold text-slate-800">
                {formatNumberID(monthlyDemand)} / bulan
              </dd>
            </div>
            <div className="grid grid-cols-2 gap-2 px-4 py-3">
              <dt className="font-medium text-slate-500">On hand months</dt>
              <dd className="text-right font-mono font-semibold text-slate-800">
                {onHandMonths !== null ? `${onHandMonths} bulan` : '-'}
              </dd>
            </div>
            {item.itemType !== 'CBU_UNIT' && item.defaultPrice !== null && item.defaultPrice !== undefined ? (
              <div className="grid grid-cols-2 gap-2 px-4 py-3">
                <dt className="font-medium text-slate-500">Harga Satuan</dt>
                <dd className="text-right font-mono font-bold text-slate-900">
                  {formatCurrencyIDR(item.defaultPrice)}
                </dd>
              </div>
            ) : null}
            <div className="grid grid-cols-2 gap-2 px-4 py-3">
              <dt className="font-medium text-slate-500">Tracking Mode</dt>
              <dd className="text-right font-mono text-[11px] font-semibold text-slate-700">
                {item.trackingMode}
              </dd>
            </div>
          </dl>
        </div>

        {/* RIGHT PANEL: Underline Tabs + Content Card */}
        <div className="space-y-4 lg:col-span-9">
          {/* Underline Tabs */}
          <div className="no-scrollbar flex items-center gap-1 overflow-x-auto border-b border-slate-200">
            {tabs.map((tab) => {
              const isActive = activeTab === tab.key;
              return (
                <button
                  key={tab.key}
                  type="button"
                  onClick={() => setActiveTab(tab.key)}
                  className={cn(
                    'relative shrink-0 whitespace-nowrap px-4 py-2.5 text-xs font-semibold transition-colors cursor-pointer',
                    isActive
                      ? 'border-b-2 border-orange-500 text-orange-600'
                      : 'text-slate-500 hover:text-slate-900',
                  )}
                >
                  {tab.label}
                  {tab.count !== undefined && tab.count > 0 ? (
                    <span
                      className={cn(
                        'ml-1.5 rounded-full px-1.5 py-0.5 font-mono text-[10px]',
                        isActive ? 'bg-orange-50 text-orange-700' : 'bg-slate-100 text-slate-500',
                      )}
                    >
                      {tab.count}
                    </span>
                  ) : null}
                </button>
              );
            })}
          </div>

          {/* TAB 1: IN STOCK (Current Stock per Bin) */}
          {activeTab === 'in_stock' ? (
            <div className="overflow-hidden rounded-2xl border border-slate-200/80 bg-white">
              <div className="flex items-center justify-between border-b border-slate-100 px-5 py-3.5">
                <div className="flex items-center gap-2">
                  <h3 className="text-sm font-bold text-slate-900">Current Stock</h3>
                  <span className="text-xs text-slate-500">
                    ({item.stockBalances.length} lokasi bin aktif)
                  </span>
                </div>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-slate-200 bg-slate-50/70 text-[11px] font-bold text-slate-600">
                    <tr>
                      <th className="px-5 py-3">Bin Location</th>
                      <th className="px-4 py-3">Gudang</th>
                      <th className="px-4 py-3">Lot / Batch / VIN</th>
                      <th className="px-4 py-3 text-right">On Hand</th>
                      <th className="px-4 py-3 text-right">Reserved</th>
                      <th className="px-5 py-3 text-right">Available</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {item.stockBalances.length === 0 ? (
                      <tr>
                        <td colSpan={6} className="px-5 py-8 text-center text-slate-400">
                          Belum ada saldo stok di bin manapun.
                        </td>
                      </tr>
                    ) : (
                      item.stockBalances.map((b) => {
                        const onHand = Number(b.qtyOnHand);
                        const reserved = Number(b.qtyReserved);
                        const avail = Math.max(0, onHand - reserved);
                        return (
                          <tr key={b.id} className="hover:bg-slate-50/60">
                            <td className="px-5 py-3 font-mono font-bold text-slate-900">
                              <span className="inline-flex items-center gap-1.5">
                                {b.bin.code}
                                {b.bin.isFrozen ? (
                                  <span title="Bin Frozen">
                                    <Snowflake className="h-3.5 w-3.5 text-sky-500" />
                                  </span>
                                ) : null}
                              </span>
                            </td>
                            <td className="px-4 py-3 text-slate-600">
                              {b.bin.warehouse.name}{' '}
                              <span className="font-mono text-[11px] text-slate-400">
                                ({b.bin.warehouse.code})
                              </span>
                            </td>
                            <td className="px-4 py-3 font-mono text-slate-600">
                              {b.vinNo || b.batchNo || <span className="text-slate-400">Default</span>}
                            </td>
                            <td className="px-4 py-3 text-right font-mono font-semibold text-slate-900">
                              {formatNumberID(onHand)} {uomCode}
                            </td>
                            <td className="px-4 py-3 text-right font-mono text-slate-500">
                              {formatNumberID(reserved)} {uomCode}
                            </td>
                            <td className="px-5 py-3 text-right font-mono font-bold text-emerald-700">
                              {formatNumberID(avail)} {uomCode}
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                  {item.stockBalances.length > 0 ? (
                    <tfoot className="border-t border-slate-200 bg-slate-50/50 font-mono text-xs font-bold text-slate-900">
                      <tr>
                        <td colSpan={3} className="px-5 py-3 text-right text-slate-500 font-sans">
                          Total
                        </td>
                        <td className="px-4 py-3 text-right">
                          {formatNumberID(totalOnHand)} {uomCode}
                        </td>
                        <td className="px-4 py-3 text-right text-slate-500">
                          {formatNumberID(totalReserved)} {uomCode}
                        </td>
                        <td className="px-5 py-3 text-right text-emerald-700">
                          {formatNumberID(totalAvailable)} {uomCode}
                        </td>
                      </tr>
                    </tfoot>
                  ) : null}
                </table>
              </div>
            </div>
          ) : null}

          {/* TAB 2: STOCK HISTORY */}
          {activeTab === 'history' ? (
            <div className="overflow-hidden rounded-2xl border border-slate-200/80 bg-white">
              <div className="border-b border-slate-100 px-5 py-3.5">
                <h3 className="text-sm font-bold text-slate-900">Riwayat Pergerakan Stok (Terbaru)</h3>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-slate-200 bg-slate-50/70 text-[11px] font-bold text-slate-600">
                    <tr>
                      <th className="px-5 py-3">Tanggal</th>
                      <th className="px-4 py-3">Tipe</th>
                      <th className="px-4 py-3">Referensi</th>
                      <th className="px-4 py-3">Bin</th>
                      <th className="px-4 py-3 text-right">Perubahan</th>
                      <th className="px-5 py-3 text-right">Saldo Akhir</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {item.stockLedgers.length === 0 ? (
                      <tr>
                        <td colSpan={6} className="px-5 py-8 text-center text-slate-400">
                          Belum ada riwayat mutasi stok.
                        </td>
                      </tr>
                    ) : (
                      item.stockLedgers.map((l) => {
                        const delta = Number(l.qtyDelta);
                        return (
                          <tr key={l.id} className="hover:bg-slate-50/60">
                            <td className="px-5 py-3 text-slate-600 whitespace-nowrap">
                              {formatDateTimeID(l.createdAt)}
                            </td>
                            <td className="px-4 py-3">
                              <Badge variant={delta >= 0 ? 'success' : 'warning'}>{l.movementType}</Badge>
                            </td>
                            <td className="px-4 py-3">
                              <ReferenceLink
                                referenceId={l.referenceId}
                                referenceType={l.referenceType}
                                className="text-xs"
                              />
                              <p className="text-[10px] text-slate-400">{l.referenceType}</p>
                            </td>
                            <td className="px-4 py-3 font-mono text-slate-600">
                              {l.bin.warehouse.code}/{l.bin.code}
                            </td>
                            <td
                              className={cn(
                                'px-4 py-3 text-right font-mono font-bold',
                                delta >= 0 ? 'text-emerald-700' : 'text-rose-600',
                              )}
                            >
                              {delta >= 0 ? `+${formatNumberID(delta)}` : formatNumberID(delta)}
                            </td>
                            <td className="px-5 py-3 text-right font-mono font-semibold text-slate-900">
                              {formatNumberID(l.balanceAfter)} {uomCode}
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          ) : null}

          {/* TAB 3: ALL LOCATIONS (Grouped by Warehouse) */}
          {activeTab === 'locations' ? (
            <div className="overflow-hidden rounded-2xl border border-slate-200/80 bg-white">
              <div className="border-b border-slate-100 px-5 py-3.5">
                <h3 className="text-sm font-bold text-slate-900">Ringkasan Stok per Gudang</h3>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-slate-200 bg-slate-50/70 text-[11px] font-bold text-slate-600">
                    <tr>
                      <th className="px-5 py-3">Gudang</th>
                      <th className="px-4 py-3">Tipe</th>
                      <th className="px-4 py-3 text-right">Jumlah Bin</th>
                      <th className="px-4 py-3 text-right">On Hand</th>
                      <th className="px-5 py-3 text-right">Available</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {warehouseSummary.length === 0 ? (
                      <tr>
                        <td colSpan={5} className="px-5 py-8 text-center text-slate-400">
                          Item ini belum tersimpan di gudang manapun.
                        </td>
                      </tr>
                    ) : (
                      warehouseSummary.map((wh) => (
                        <tr key={wh.id}>
                          <td className="px-5 py-3">
                            <p className="font-semibold text-slate-900">{wh.name}</p>
                            <p className="font-mono text-[11px] text-slate-400">{wh.code}</p>
                          </td>
                          <td className="px-4 py-3">
                            <Badge variant="outline">{wh.warehouseType}</Badge>
                          </td>
                          <td className="px-4 py-3 text-right font-mono">{wh.binCount}</td>
                          <td className="px-4 py-3 text-right font-mono font-semibold">
                            {formatNumberID(wh.onHand)} {uomCode}
                          </td>
                          <td className="px-5 py-3 text-right font-mono font-bold text-emerald-700">
                            {formatNumberID(Math.max(0, wh.onHand - wh.reserved))} {uomCode}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          ) : null}

          {/* TAB 4: PRODUCT ASSOCIATIONS (Parent Units, Child Parts, VIN Units) */}
          {activeTab === 'associations' ? (
            <div className="space-y-4">
              {/* Parent Units */}
              <div className="overflow-hidden rounded-2xl border border-slate-200/80 bg-white">
                <div className="border-b border-slate-100 px-5 py-3.5">
                  <h3 className="text-sm font-bold text-slate-900">
                    Cocok untuk Unit Induk / CBU ({parentUnits.length})
                  </h3>
                </div>
                {parentUnits.length === 0 ? (
                  <p className="px-5 py-6 text-center text-xs text-slate-400">
                    Belum ada unit induk yang dihubungkan ke part ini.
                  </p>
                ) : (
                  <div className="divide-y divide-slate-100">
                    {parentUnits.map((pu) => (
                      <Link
                        key={pu.id}
                        href={`/master/items/detail?id=${pu.parentItemId}`}
                        className="flex items-center justify-between px-5 py-3 text-xs hover:bg-orange-50/40"
                      >
                        <div>
                          <p className="font-semibold text-slate-900">{pu.name}</p>
                          <p className="font-mono text-[11px] text-slate-500">
                            {pu.sku}
                            {pu.positionNotes ? ` · ${pu.positionNotes}` : ''}
                          </p>
                        </div>
                        <Badge variant="outline">
                          {pu.qtyPerUnit ? `${formatNumberID(pu.qtyPerUnit)} / unit` : pu.itemType}
                        </Badge>
                      </Link>
                    ))}
                  </div>
                )}
              </div>

              {/* Child Parts (if this item is a Parent Unit) */}
              {childParts.length > 0 ? (
                <div className="overflow-hidden rounded-2xl border border-slate-200/80 bg-white">
                  <div className="border-b border-slate-100 px-5 py-3.5">
                    <h3 className="text-sm font-bold text-slate-900">
                      Daftar Sparepart Kompatibel ({childParts.length})
                    </h3>
                  </div>
                  <div className="divide-y divide-slate-100">
                    {childParts.map((cp) => (
                      <Link
                        key={cp.id}
                        href={`/master/items/detail?id=${cp.childItemId}`}
                        className="flex items-center justify-between px-5 py-3 text-xs hover:bg-orange-50/40"
                      >
                        <div>
                          <p className="font-semibold text-slate-900">{cp.name}</p>
                          <p className="font-mono text-[11px] text-slate-500">
                            {cp.sku}
                            {cp.positionNotes ? ` · ${cp.positionNotes}` : ''}
                          </p>
                        </div>
                        <span className="font-mono font-bold text-emerald-700">
                          {formatNumberID(cp.available)} {cp.uomCode} tersedia
                        </span>
                      </Link>
                    ))}
                  </div>
                </div>
              ) : null}

              {/* Registered VIN Units */}
              {item.itemUnits.length > 0 ? (
                <div className="overflow-hidden rounded-2xl border border-slate-200/80 bg-white">
                  <div className="border-b border-slate-100 px-5 py-3.5">
                    <h3 className="text-sm font-bold text-slate-900">
                      Daftar Unit Terdaftar / VIN ({item.itemUnits.length})
                    </h3>
                  </div>
                  <div className="divide-y divide-slate-100 text-xs">
                    {item.itemUnits.map((u) => (
                      <div key={u.id} className="flex items-center justify-between px-5 py-3">
                        <div>
                          <p className="font-mono font-bold text-slate-900">{u.vinNo}</p>
                          <p className="text-[11px] text-slate-500">
                            {u.customer ? u.customer.name : 'Gudang Pusat'} · Mesin: {u.engineNo || '-'}
                          </p>
                        </div>
                        <Badge variant={u.currentStatus === 'IN_SERVICE' ? 'destructive' : 'success'}>
                          {u.currentStatus === 'IN_SERVICE' ? 'In Service' : 'Normal'}
                        </Badge>
                      </div>
                    ))}
                  </div>
                </div>
              ) : null}
            </div>
          ) : null}

          {/* TAB 5: SPECIFICATIONS, PHOTOS & DOCUMENTS */}
          {activeTab === 'docs' ? (
            <div className="space-y-4">
              {/* Description & Specs */}
              <div className="rounded-2xl border border-slate-200/80 bg-white p-5">
                <h3 className="text-sm font-bold text-slate-900">Deskripsi &amp; Spesifikasi Teknis</h3>
                <p className="mt-1.5 text-xs leading-relaxed text-slate-600">
                  {item.description || 'Belum ada deskripsi item.'}
                </p>
                {Array.isArray(item.specifications) && item.specifications.length > 0 ? (
                  <dl className="mt-4 grid gap-2 sm:grid-cols-2">
                    {item.specifications.map((sp, i) => (
                      <div
                        key={i}
                        className="flex items-center justify-between rounded-xl border border-slate-100 bg-slate-50/70 px-3 py-2 text-xs"
                      >
                        <dt className="text-slate-500">{sp.label}</dt>
                        <dd className="font-semibold text-slate-900">{sp.value}</dd>
                      </div>
                    ))}
                  </dl>
                ) : null}
              </div>

              {/* Photo Gallery */}
              <div className="rounded-2xl border border-slate-200/80 bg-white p-5">
                <div className="mb-3 flex items-center justify-between">
                  <h3 className="text-sm font-bold text-slate-900">Galeri Foto ({photos.length})</h3>
                  {canEdit ? (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={uploadingPhoto}
                      onClick={() => photoInputRef.current?.click()}
                    >
                      <Upload className="h-3.5 w-3.5" />
                      Tambah Foto
                    </Button>
                  ) : null}
                </div>
                {photos.length === 0 ? (
                  <p className="rounded-xl border border-dashed border-slate-200 py-6 text-center text-xs text-slate-400">
                    Belum ada foto produk.
                  </p>
                ) : (
                  <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                    {photos.map((p) => (
                      <AuthenticatedPhoto
                        key={p.id}
                        fileId={p.id}
                        alt={p.originalName}
                        onClick={(src) => setLightboxSrc(src)}
                      />
                    ))}
                  </div>
                )}
              </div>

              {/* Document Attachments Panel */}
              <DocumentAttachmentsPanel
                referenceType="ITEM"
                referenceId={item.id}
                canUpload={canEdit}
                categories={['PHOTO', 'SPEC_SHEET', 'MANUAL']}
                title="Dokumen & Lampiran Item"
              />
            </div>
          ) : null}
        </div>
      </div>

      {/* Barcode / QR Dialog */}
      <BarcodeLabelDialog
        open={qrOpen}
        onOpenChange={setQrOpen}
        code={item.barcode || item.sku}
        title={`${item.sku} — ${item.name}`}
        subtitle={`${item.category?.name ?? ''} • ${uomCode}`}
        defaultFormat="barcode"
      />

      {/* Lightbox */}
      {lightboxSrc ? (
        <div
          className="fixed inset-0 z-[70] flex items-center justify-center bg-slate-950/85 p-4"
          onClick={() => setLightboxSrc(null)}
        >
          <div className="relative max-h-[90vh] max-w-3xl overflow-hidden rounded-2xl bg-slate-900 shadow-2xl">
            <button
              type="button"
              onClick={() => setLightboxSrc(null)}
              className="absolute right-3 top-3 rounded-full bg-black/50 p-1.5 text-white hover:bg-black/80 cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={lightboxSrc} alt={item.name} className="max-h-[85vh] w-auto object-contain" />
          </div>
        </div>
      ) : null}
    </div>
  );
}

export default function ItemDetailPage() {
  return (
    <React.Suspense
      fallback={
        <div className="flex min-h-[50vh] items-center justify-center gap-2 text-slate-500">
          <Loader2 className="h-6 w-6 animate-spin text-orange-500" />
          <span className="text-sm font-medium">Memuat detail item...</span>
        </div>
      }
    >
      <ItemDetailContent />
    </React.Suspense>
  );
}
