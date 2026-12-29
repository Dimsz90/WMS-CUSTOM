'use client';

import * as React from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ArrowLeft,
  ClipboardList,
  Edit2,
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
import { PageHeader } from '@/components/shared/page-header';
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
      toast.success('Foto diunggah.');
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
      <div className="rounded-lg border border-slate-200 bg-white p-6 text-center">
        <p className="text-sm text-slate-600">ID item tidak ditemukan.</p>
        <Link href="/master/items" className="mt-4 inline-block">
          <Button variant="outline" size="sm">
            <ArrowLeft className="h-3.5 w-3.5" />
            Master Item
          </Button>
        </Link>
      </div>
    );
  }

  if (itemQuery.isLoading) {
    return (
      <div className="flex min-h-[50vh] items-center justify-center gap-2 text-slate-500">
        <Loader2 className="h-5 w-5 animate-spin text-slate-400" />
        <span className="text-sm">Memuat…</span>
      </div>
    );
  }

  if (itemQuery.isError || !itemQuery.data) {
    return (
      <div className="rounded-lg border border-slate-200 bg-white p-6 text-center">
        <p className="text-sm font-medium text-rose-600">Item tidak ditemukan.</p>
        <Link href="/master/items" className="mt-4 inline-block">
          <Button variant="outline" size="sm">
            <ArrowLeft className="h-3.5 w-3.5" />
            Master Item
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

  const stockStatus: { label: string; variant: 'secondary' | 'destructive' | 'warning' | 'success' } =
    item.itemType === 'SERVICE_LTS'
      ? { label: 'Non-Stok', variant: 'secondary' }
      : totalAvailable <= 0
        ? { label: 'Habis', variant: 'destructive' }
        : minStock > 0 && totalOnHand <= minStock
          ? { label: 'Stok Menipis', variant: 'warning' }
          : { label: 'Tersedia', variant: 'success' };

  const tabs: Array<{ key: DetailTab; label: string; count?: number }> = [
    { key: 'in_stock', label: 'Stok per Bin', count: item.stockBalances.length },
    { key: 'history', label: 'Riwayat Mutasi', count: item.stockLedgers.length },
    { key: 'locations', label: 'Per Gudang', count: warehouseSummary.length },
    {
      key: 'associations',
      label: 'Kompatibilitas & Unit',
      count: parentUnits.length + childParts.length + item.itemUnits.length,
    },
    { key: 'docs', label: 'Spesifikasi & Dokumen', count: item.attachments.length },
  ];

  return (
    <div className="space-y-5">
      <PageHeader
        back={
          <Link
            href="/master/items"
            className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 hover:text-slate-900"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Master Item
          </Link>
        }
        title={item.name}
        meta={
          <>
            <Badge variant="outline" className="font-mono">
              {item.sku}
            </Badge>
            <Badge variant="secondary">{item.category?.name ?? '—'}</Badge>
            <Badge variant="outline">{ITEM_TYPE_LABEL[item.itemType]}</Badge>
            {item.movementClass && item.movementClass !== 'AUTO' ? (
              <Badge variant="outline">{item.movementClass.replace('_', ' ')}</Badge>
            ) : null}
            <Badge variant={stockStatus.variant}>{stockStatus.label}</Badge>
          </>
        }
        actions={
          <>
            <Link href="/inventory">
              <Button variant="outline" size="sm">
                <ClipboardList className="h-3.5 w-3.5" />
                Kartu Stok
              </Button>
            </Link>
            <Link href="/stocktake">
              <Button variant="outline" size="sm">
                <Layers className="h-3.5 w-3.5" />
                Stocktake
              </Button>
            </Link>
            <Button variant="outline" size="sm" onClick={() => setQrOpen(true)}>
              <QrCode className="h-3.5 w-3.5" />
              Label
            </Button>
            {canEdit ? (
              <>
                <Link href="/master/items">
                  <Button variant="outline" size="sm">
                    <Edit2 className="h-3.5 w-3.5" />
                    Ubah
                  </Button>
                </Link>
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
                  disabled={uploadingPhoto}
                  onClick={() => photoInputRef.current?.click()}
                >
                  {uploadingPhoto ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Upload className="h-3.5 w-3.5" />
                  )}
                  Unggah Foto
                </Button>
              </>
            ) : null}
          </>
        }
      />

      <div className="grid gap-5 lg:grid-cols-12 lg:items-start">
        {/* LEFT SIDEBAR: Status Summary Card */}
        <div className="overflow-hidden rounded-lg border border-slate-200 bg-white lg:col-span-3">
          {primaryPhoto ? (
            <div className="border-b border-slate-100 p-3">
              <AuthenticatedPhoto
                fileId={primaryPhoto.id}
                alt={item.name}
                className="h-32 w-full"
                onClick={(src) => setLightboxSrc(src)}
              />
            </div>
          ) : null}
          <div className="border-b border-slate-100 px-4 py-3">
            <h2 className="text-sm font-semibold text-slate-900">Ringkasan Stok</h2>
          </div>
          <dl className="divide-y divide-slate-100 text-xs">
            <div className="grid grid-cols-2 gap-2 px-4 py-2.5">
              <dt className="text-slate-500">Stok Fisik</dt>
              <dd className="text-right font-mono font-semibold tabular-nums text-slate-900">
                {formatNumberID(totalOnHand)} {uomCode}
              </dd>
            </div>
            <div className="grid grid-cols-2 gap-2 px-4 py-2.5">
              <dt className="text-slate-500">Tersedia</dt>
              <dd className="text-right font-mono font-semibold tabular-nums text-emerald-700">
                {formatNumberID(totalAvailable)} {uomCode}
              </dd>
            </div>
            <div className="grid grid-cols-2 gap-2 px-4 py-2.5">
              <dt className="text-slate-500">Direservasi</dt>
              <dd className="text-right font-mono tabular-nums text-slate-800">
                {formatNumberID(totalReserved)} {uomCode}
              </dd>
            </div>
            <div className="grid grid-cols-2 gap-2 px-4 py-2.5">
              <dt className="text-slate-500">Stok Minimum</dt>
              <dd className="text-right font-mono tabular-nums text-slate-800">
                {formatNumberID(minStock)} {uomCode}
              </dd>
            </div>
            <div className="grid grid-cols-2 gap-2 px-4 py-2.5">
              <dt className="text-slate-500">Pemakaian (30 hr)</dt>
              <dd className="text-right font-mono tabular-nums text-slate-800">
                {formatNumberID(monthlyDemand)} {uomCode}
              </dd>
            </div>
            <div className="grid grid-cols-2 gap-2 px-4 py-2.5">
              <dt className="text-slate-500">Estimasi Cukup</dt>
              <dd className="text-right font-mono tabular-nums text-slate-800">
                {onHandMonths !== null ? `${onHandMonths} bln` : '—'}
              </dd>
            </div>
            {item.itemType !== 'CBU_UNIT' && item.defaultPrice !== null && item.defaultPrice !== undefined ? (
              <div className="grid grid-cols-2 gap-2 px-4 py-2.5">
                <dt className="text-slate-500">Harga Satuan</dt>
                <dd className="text-right font-mono font-semibold tabular-nums text-slate-900">
                  {formatCurrencyIDR(item.defaultPrice)}
                </dd>
              </div>
            ) : null}
            <div className="grid grid-cols-2 gap-2 px-4 py-2.5">
              <dt className="text-slate-500">Pelacakan</dt>
              <dd className="text-right font-mono text-[11px] font-medium text-slate-700">
                {item.trackingMode}
              </dd>
            </div>
            {item.barcode ? (
              <div className="grid grid-cols-2 gap-2 px-4 py-2.5">
                <dt className="text-slate-500">Barcode</dt>
                <dd className="text-right font-mono text-[11px] text-slate-700">{item.barcode}</dd>
              </div>
            ) : null}
          </dl>
        </div>

        {/* RIGHT PANEL: Underline Tabs + Content Card */}
        <div className="space-y-4 lg:col-span-9">
          <div className="no-scrollbar flex items-center gap-1 overflow-x-auto border-b border-slate-200">
            {tabs.map((tab) => {
              const isActive = activeTab === tab.key;
              return (
                <button
                  key={tab.key}
                  type="button"
                  onClick={() => setActiveTab(tab.key)}
                  className={cn(
                    'relative shrink-0 whitespace-nowrap border-b-2 px-4 py-2.5 text-sm font-medium transition-colors cursor-pointer',
                    isActive
                      ? 'border-slate-900 text-slate-900'
                      : 'border-transparent text-slate-500 hover:text-slate-900',
                  )}
                >
                  {tab.label}
                  {tab.count !== undefined && tab.count > 0 ? (
                    <span className="ml-1.5 rounded-full bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] text-slate-600">
                      {tab.count}
                    </span>
                  ) : null}
                </button>
              );
            })}
          </div>

          {/* TAB 1: STOK PER BIN */}
          {activeTab === 'in_stock' ? (
            <div className="overflow-hidden rounded-lg border border-slate-200 bg-white">
              <div className="border-b border-slate-100 px-5 py-3">
                <h3 className="text-sm font-semibold text-slate-900">Stok per Bin</h3>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-600">
                    <tr>
                      <th className="px-5 py-2.5">Bin</th>
                      <th className="px-4 py-2.5">Gudang</th>
                      <th className="px-4 py-2.5">Batch / VIN</th>
                      <th className="px-4 py-2.5 text-right">Fisik</th>
                      <th className="px-4 py-2.5 text-right">Reservasi</th>
                      <th className="px-5 py-2.5 text-right">Tersedia</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-xs">
                    {item.stockBalances.length === 0 ? (
                      <tr>
                        <td colSpan={6} className="px-5 py-8 text-center text-slate-400">
                          Belum ada stok.
                        </td>
                      </tr>
                    ) : (
                      item.stockBalances.map((b) => {
                        const onHand = Number(b.qtyOnHand);
                        const reserved = Number(b.qtyReserved);
                        const avail = Math.max(0, onHand - reserved);
                        return (
                          <tr key={b.id} className="hover:bg-slate-50">
                            <td className="px-5 py-3 font-mono font-medium text-slate-900">
                              <span className="inline-flex items-center gap-1.5">
                                {b.bin.code}
                                {b.bin.isFrozen ? (
                                  <span title="Bin beku">
                                    <Snowflake className="h-3.5 w-3.5 text-slate-400" />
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
                              {b.vinNo || b.batchNo || <span className="text-slate-400">&mdash;</span>}
                            </td>
                            <td className="px-4 py-3 text-right font-mono font-medium tabular-nums text-slate-900">
                              {formatNumberID(onHand)} {uomCode}
                            </td>
                            <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-500">
                              {formatNumberID(reserved)} {uomCode}
                            </td>
                            <td className="px-5 py-3 text-right font-mono font-semibold tabular-nums text-emerald-700">
                              {formatNumberID(avail)} {uomCode}
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                  {item.stockBalances.length > 0 ? (
                    <tfoot className="border-t border-slate-200 bg-slate-50 font-mono text-xs font-semibold tabular-nums text-slate-900">
                      <tr>
                        <td colSpan={3} className="px-5 py-2.5 text-right font-sans text-slate-500">
                          Total
                        </td>
                        <td className="px-4 py-2.5 text-right">
                          {formatNumberID(totalOnHand)} {uomCode}
                        </td>
                        <td className="px-4 py-2.5 text-right text-slate-500">
                          {formatNumberID(totalReserved)} {uomCode}
                        </td>
                        <td className="px-5 py-2.5 text-right text-emerald-700">
                          {formatNumberID(totalAvailable)} {uomCode}
                        </td>
                      </tr>
                    </tfoot>
                  ) : null}
                </table>
              </div>
            </div>
          ) : null}

          {/* TAB 2: RIWAYAT MUTASI */}
          {activeTab === 'history' ? (
            <div className="overflow-hidden rounded-lg border border-slate-200 bg-white">
              <div className="border-b border-slate-100 px-5 py-3">
                <h3 className="text-sm font-semibold text-slate-900">Riwayat Mutasi</h3>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-600">
                    <tr>
                      <th className="px-5 py-2.5">Tanggal</th>
                      <th className="px-4 py-2.5">Tipe</th>
                      <th className="px-4 py-2.5">Referensi</th>
                      <th className="px-4 py-2.5">Bin</th>
                      <th className="px-4 py-2.5 text-right">Perubahan</th>
                      <th className="px-5 py-2.5 text-right">Saldo Akhir</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-xs">
                    {item.stockLedgers.length === 0 ? (
                      <tr>
                        <td colSpan={6} className="px-5 py-8 text-center text-slate-400">
                          Belum ada mutasi stok.
                        </td>
                      </tr>
                    ) : (
                      item.stockLedgers.map((l) => {
                        const delta = Number(l.qtyDelta);
                        return (
                          <tr key={l.id} className="hover:bg-slate-50">
                            <td className="px-5 py-3 whitespace-nowrap tabular-nums text-slate-600">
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
                              <p className="text-[11px] text-slate-400">{l.referenceType}</p>
                            </td>
                            <td className="px-4 py-3 font-mono text-slate-600">
                              {l.bin.warehouse.code}/{l.bin.code}
                            </td>
                            <td
                              className={cn(
                                'px-4 py-3 text-right font-mono font-semibold tabular-nums',
                                delta >= 0 ? 'text-emerald-700' : 'text-rose-600',
                              )}
                            >
                              {delta >= 0 ? `+${formatNumberID(delta)}` : formatNumberID(delta)}
                            </td>
                            <td className="px-5 py-3 text-right font-mono font-medium tabular-nums text-slate-900">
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

          {/* TAB 3: PER GUDANG */}
          {activeTab === 'locations' ? (
            <div className="overflow-hidden rounded-lg border border-slate-200 bg-white">
              <div className="border-b border-slate-100 px-5 py-3">
                <h3 className="text-sm font-semibold text-slate-900">Stok per Gudang</h3>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-600">
                    <tr>
                      <th className="px-5 py-2.5">Gudang</th>
                      <th className="px-4 py-2.5">Tipe</th>
                      <th className="px-4 py-2.5 text-right">Bin</th>
                      <th className="px-4 py-2.5 text-right">Fisik</th>
                      <th className="px-5 py-2.5 text-right">Tersedia</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-xs">
                    {warehouseSummary.length === 0 ? (
                      <tr>
                        <td colSpan={5} className="px-5 py-8 text-center text-slate-400">
                          Belum ada stok di gudang.
                        </td>
                      </tr>
                    ) : (
                      warehouseSummary.map((wh) => (
                        <tr key={wh.id}>
                          <td className="px-5 py-3">
                            <p className="font-medium text-slate-900">{wh.name}</p>
                            <p className="font-mono text-[11px] text-slate-400">{wh.code}</p>
                          </td>
                          <td className="px-4 py-3">
                            <Badge variant="outline">{wh.warehouseType}</Badge>
                          </td>
                          <td className="px-4 py-3 text-right font-mono tabular-nums">{wh.binCount}</td>
                          <td className="px-4 py-3 text-right font-mono font-medium tabular-nums">
                            {formatNumberID(wh.onHand)} {uomCode}
                          </td>
                          <td className="px-5 py-3 text-right font-mono font-semibold tabular-nums text-emerald-700">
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
              <div className="overflow-hidden rounded-lg border border-slate-200 bg-white">
                <div className="border-b border-slate-100 px-5 py-3">
                  <h3 className="text-sm font-semibold text-slate-900">
                    Unit Induk ({parentUnits.length})
                  </h3>
                </div>
                {parentUnits.length === 0 ? (
                  <p className="px-5 py-6 text-center text-xs text-slate-400">
                    Belum dikaitkan ke unit induk.
                  </p>
                ) : (
                  <div className="divide-y divide-slate-100">
                    {parentUnits.map((pu) => (
                      <Link
                        key={pu.id}
                        href={`/master/items/detail?id=${pu.parentItemId}`}
                        className="flex items-center justify-between px-5 py-3 text-xs hover:bg-slate-50"
                      >
                        <div>
                          <p className="font-medium text-slate-900">{pu.name}</p>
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

              {childParts.length > 0 ? (
                <div className="overflow-hidden rounded-lg border border-slate-200 bg-white">
                  <div className="border-b border-slate-100 px-5 py-3">
                    <h3 className="text-sm font-semibold text-slate-900">
                      Sparepart Kompatibel ({childParts.length})
                    </h3>
                  </div>
                  <div className="divide-y divide-slate-100">
                    {childParts.map((cp) => (
                      <Link
                        key={cp.id}
                        href={`/master/items/detail?id=${cp.childItemId}`}
                        className="flex items-center justify-between px-5 py-3 text-xs hover:bg-slate-50"
                      >
                        <div>
                          <p className="font-medium text-slate-900">{cp.name}</p>
                          <p className="font-mono text-[11px] text-slate-500">
                            {cp.sku}
                            {cp.positionNotes ? ` · ${cp.positionNotes}` : ''}
                          </p>
                        </div>
                        <span className="font-mono font-semibold tabular-nums text-emerald-700">
                          {formatNumberID(cp.available)} {cp.uomCode}
                        </span>
                      </Link>
                    ))}
                  </div>
                </div>
              ) : null}

              {item.itemUnits.length > 0 ? (
                <div className="overflow-hidden rounded-lg border border-slate-200 bg-white">
                  <div className="border-b border-slate-100 px-5 py-3">
                    <h3 className="text-sm font-semibold text-slate-900">
                      Unit VIN ({item.itemUnits.length})
                    </h3>
                  </div>
                  <div className="divide-y divide-slate-100 text-xs">
                    {item.itemUnits.map((u) => (
                      <div key={u.id} className="flex items-center justify-between px-5 py-3">
                        <div>
                          <p className="font-mono font-medium text-slate-900">{u.vinNo}</p>
                          <p className="text-[11px] text-slate-500">
                            {u.customer ? u.customer.name : 'Gudang Pusat'} &middot; Mesin: {u.engineNo || '—'}
                          </p>
                        </div>
                        <Badge variant={u.currentStatus === 'IN_SERVICE' ? 'destructive' : 'success'}>
                          {u.currentStatus === 'IN_SERVICE' ? 'Servis' : 'Normal'}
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
              <div className="rounded-lg border border-slate-200 bg-white p-5">
                <h3 className="text-sm font-semibold text-slate-900">Spesifikasi</h3>
                <p className="mt-1.5 text-xs leading-relaxed text-slate-600">
                  {item.description || '—'}
                </p>
                {Array.isArray(item.specifications) && item.specifications.length > 0 ? (
                  <dl className="mt-4 grid gap-2 sm:grid-cols-2">
                    {item.specifications.map((sp, i) => (
                      <div
                        key={i}
                        className="flex items-center justify-between rounded-md border border-slate-200 px-3 py-2 text-xs"
                      >
                        <dt className="text-slate-500">{sp.label}</dt>
                        <dd className="font-medium text-slate-900">{sp.value}</dd>
                      </div>
                    ))}
                  </dl>
                ) : null}
              </div>

              <div className="rounded-lg border border-slate-200 bg-white p-5">
                <div className="mb-3 flex items-center justify-between">
                  <h3 className="text-sm font-semibold text-slate-900">Foto ({photos.length})</h3>
                  {canEdit ? (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={uploadingPhoto}
                      onClick={() => photoInputRef.current?.click()}
                    >
                      <Upload className="h-3.5 w-3.5" />
                      Unggah Foto
                    </Button>
                  ) : null}
                </div>
                {photos.length === 0 ? (
                  <p className="rounded-lg border border-dashed border-slate-200 py-6 text-center text-xs text-slate-400">
                    Belum ada foto.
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

              <DocumentAttachmentsPanel
                referenceType="ITEM"
                referenceId={item.id}
                canUpload={canEdit}
                categories={['PHOTO', 'SPEC_SHEET', 'MANUAL']}
                title="Dokumen & Lampiran"
              />
            </div>
          ) : null}
        </div>
      </div>

      <BarcodeLabelDialog
        open={qrOpen}
        onOpenChange={setQrOpen}
        code={item.barcode || item.sku}
        title={`${item.sku} — ${item.name}`}
        subtitle={`${item.category?.name ?? ''} • ${uomCode}`}
        defaultFormat="barcode"
      />

      {lightboxSrc ? (
        <div
          className="fixed inset-0 z-[70] flex items-center justify-center bg-slate-950/85 p-4"
          onClick={() => setLightboxSrc(null)}
        >
          <div className="relative max-h-[90vh] max-w-3xl overflow-hidden rounded-lg bg-slate-900">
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
          <Loader2 className="h-5 w-5 animate-spin text-slate-400" />
          <span className="text-sm">Memuat…</span>
        </div>
      }
    >
      <ItemDetailContent />
    </React.Suspense>
  );
}
