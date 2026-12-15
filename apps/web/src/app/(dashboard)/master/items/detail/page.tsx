'use client';

import * as React from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ArrowLeft,
  Boxes,
  Clock,
  FileText,
  Image as ImageIcon,
  Layers,
  Loader2,
  QrCode,
  Snowflake,
  Upload,
} from 'lucide-react';
import { toast } from 'sonner';
import type { ItemSpecification, ItemTypeValue, MovementClassValue, TrackingModeValue } from '@wms/shared';
import { BarcodeLabelDialog } from '@/components/shared/barcode-label-dialog';
import { DocumentAttachmentsPanel } from '@/components/shared/document-attachments';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { useAuth } from '@/hooks/use-auth';
import { API_BASE_URL, apiClient, getAuthToken } from '@/lib/api-client';
import { formatDateTimeID, formatNumberID } from '@/lib/utils';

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

function AuthenticatedPhoto({
  fileId,
  alt,
  onClick,
}: {
  fileId: string;
  alt: string;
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
      <div className="flex h-36 w-full flex-col items-center justify-center gap-1 rounded-lg border border-dashed border-rose-200 bg-rose-50/40 px-3 text-center text-[11px] text-rose-600">
        <ImageIcon className="h-5 w-5 opacity-60" />
        <span className="font-semibold">File gambar tidak tersedia</span>
        <span className="text-[10px] text-slate-500">Silakan unggah ulang via &quot;Tambah Foto&quot;</span>
      </div>
    );
  }

  if (!src) {
    return (
      <div className="flex h-36 w-full items-center justify-center rounded-lg border border-slate-200 bg-slate-50 text-xs text-slate-400">
        Memuat foto...
      </div>
    );
  }

  return (
    <button
      type="button"
      onClick={() => onClick?.(src)}
      className="group relative block h-36 w-full overflow-hidden rounded-lg border border-slate-200 bg-slate-50 cursor-pointer"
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

function ItemDetailContent() {
  const searchParams = useSearchParams();
  const itemId = searchParams.get('id') || '';
  const queryClient = useQueryClient();
  const { hasPermission } = useAuth();
  const canUpdate = hasPermission('master.item:update');

  const [labelOpen, setLabelOpen] = React.useState(false);
  const [lightboxSrc, setLightboxSrc] = React.useState<string | null>(null);
  const [uploadingPhoto, setUploadingPhoto] = React.useState(false);
  const photoInputRef = React.useRef<HTMLInputElement>(null);

  const detailQuery = useQuery({
    queryKey: ['item-detail', itemId],
    queryFn: () => apiClient.get<ItemDetailData>(`/items/${itemId}`),
    enabled: Boolean(itemId),
  });

  const item = detailQuery.data;

  const handleQuickPhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !item) return;
    setUploadingPhoto(true);
    try {
      const formData = new FormData();
      formData.append('file', file);
      formData.append('referenceType', 'ITEM');
      formData.append('referenceId', item.id);
      formData.append('docCategory', 'PHOTO');

      const token = getAuthToken();
      const res = await fetch(`${API_BASE_URL}/files/upload`, {
        method: 'POST',
        headers: token ? { Authorization: `Bearer ${token}` } : undefined,
        body: formData,
      });
      if (!res.ok) {
        const json = await res.json().catch(() => null);
        throw new Error(json?.message || 'Gagal mengunggah foto.');
      }
      toast.success('Foto barang berhasil ditambahkan.');
      queryClient.invalidateQueries({ queryKey: ['item-detail', itemId] });
      queryClient.invalidateQueries({ queryKey: ['documents', 'ITEM', itemId] });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Gagal mengunggah foto.');
    } finally {
      setUploadingPhoto(false);
      if (photoInputRef.current) photoInputRef.current.value = '';
    }
  };

  if (!itemId) {
    return (
      <div className="rounded-xl border border-slate-200 bg-white p-8 text-center">
        <p className="text-sm font-semibold text-slate-800">ID Item tidak ditemukan.</p>
        <Link href="/master/items" className="mt-4 inline-block">
          <Button size="sm" variant="outline">
            <ArrowLeft className="h-3.5 w-3.5" />
            Kembali ke Master Item
          </Button>
        </Link>
      </div>
    );
  }

  if (detailQuery.isLoading) {
    return (
      <div className="flex items-center justify-center py-20 text-sm text-slate-500">
        <Loader2 className="mr-2 h-4 w-4 animate-spin" />
        Memuat detail barang...
      </div>
    );
  }

  if (detailQuery.isError || !item) {
    return (
      <div className="rounded-xl border border-rose-200 bg-white p-8 text-center">
        <p className="text-sm font-semibold text-rose-700">Gagal memuat detail item.</p>
        <Link href="/master/items" className="mt-4 inline-block">
          <Button size="sm" variant="outline">
            <ArrowLeft className="h-3.5 w-3.5" />
            Kembali ke Master Item
          </Button>
        </Link>
      </div>
    );
  }

  const photos = (item.attachments ?? []).filter(
    (a) => a.docCategory === 'PHOTO' || a.mimeType.startsWith('image/'),
  );
  const specs = Array.isArray(item.specifications) ? item.specifications : [];

  const totalOnHand = item.stockBalances.reduce((s, b) => s + Number(b.qtyOnHand), 0);
  const totalReserved = item.stockBalances.reduce((s, b) => s + Number(b.qtyReserved), 0);
  const totalEligible = item.stockBalances.reduce(
    (s, b) =>
      b.bin.isFrozen || b.bin.warehouse.warehouseType === 'QUARANTINE'
        ? s
        : s + Math.max(0, Number(b.qtyOnHand) - Number(b.qtyReserved)),
    0,
  );

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="space-y-1">
          <Link
            href="/master/items"
            className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 hover:text-slate-900"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Kembali ke Master Item &amp; SKU
          </Link>
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="text-2xl font-bold tracking-tight text-slate-900">{item.name}</h1>
            <Badge variant={item.isActive ? 'success' : 'destructive'}>
              {item.isActive ? 'Aktif' : 'Nonaktif'}
            </Badge>
            <Badge variant="outline">{item.itemType}</Badge>
            <Badge variant="secondary">{item.trackingMode}</Badge>
            <Badge
              variant={
                item.movementClass === 'FAST_MOVING'
                  ? 'success'
                  : item.movementClass === 'SLOW_MOVING'
                    ? 'warning'
                    : item.movementClass === 'NON_MOVING'
                      ? 'destructive'
                      : 'secondary'
              }
            >
              FSN:{' '}
              {item.movementClass === 'FAST_MOVING'
                ? 'Fast Moving (Manual)'
                : item.movementClass === 'SLOW_MOVING'
                  ? 'Slow Moving (Manual)'
                  : item.movementClass === 'NON_MOVING'
                    ? 'Non-Moving (Manual)'
                    : 'Auto (Transaksi)'}
            </Badge>
          </div>
          <p className="font-mono text-xs text-slate-500">
            SKU: <strong className="text-slate-900">{item.sku}</strong>
            {item.barcode ? ` · Barcode: ${item.barcode}` : ''} · Kategori: {item.category.name} · Satuan:{' '}
            {item.uom.code}
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Button variant="outline" size="sm" onClick={() => setLabelOpen(true)}>
            <QrCode className="h-3.5 w-3.5" />
            Cetak Label Barcode
          </Button>
        </div>
      </div>

      {/* Stock KPI Strip */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-xl border border-slate-200/80 bg-white p-4">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">Total On Hand</p>
          <p className="mt-1.5 font-mono text-xl font-bold text-slate-900">
            {formatNumberID(totalOnHand)} {item.uom.code}
          </p>
          <p className="mt-0.5 text-xs text-slate-500">Di {item.stockBalances.length} baris saldo bin</p>
        </div>
        <div className="rounded-xl border border-slate-200/80 bg-white p-4">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">Stok Tersedia (Layak)</p>
          <p className="mt-1.5 font-mono text-xl font-bold text-emerald-700">
            {formatNumberID(totalEligible)} {item.uom.code}
          </p>
          <p className="mt-0.5 text-xs text-slate-500">Di luar Karantina &amp; Frozen</p>
        </div>
        <div className="rounded-xl border border-slate-200/80 bg-white p-4">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">Sedang Direservasi</p>
          <p className="mt-1.5 font-mono text-xl font-bold text-amber-700">
            {formatNumberID(totalReserved)} {item.uom.code}
          </p>
          <p className="mt-0.5 text-xs text-slate-500">Terkunci oleh Sales Order</p>
        </div>
        <div className="rounded-xl border border-slate-200/80 bg-white p-4">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">Batas Stok Minimum</p>
          <p className="mt-1.5 font-mono text-xl font-bold text-slate-900">
            {formatNumberID(item.minStock)} {item.uom.code}
          </p>
          <p className="mt-0.5 text-xs text-slate-500">
            {totalOnHand < Number(item.minStock) ? 'Di bawah batas minimum' : 'Aman di atas minimum'}
          </p>
        </div>
      </div>

      {/* Main 2-Column Layout */}
      <div className="grid gap-6 lg:grid-cols-12">
        {/* Left: Photos, Specs, Documents */}
        <div className="space-y-6 lg:col-span-5">
          {/* Galeri Foto Barang */}
          <div className="rounded-xl border border-slate-200/80 bg-white p-5">
            <div className="mb-3 flex items-center justify-between border-b border-slate-100 pb-3">
              <div className="flex items-center gap-2">
                <ImageIcon className="h-4 w-4 text-slate-700" />
                <h2 className="text-sm font-bold text-slate-900">Foto Barang ({photos.length})</h2>
              </div>
              {canUpdate ? (
                <>
                  <input
                    ref={photoInputRef}
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    onChange={handleQuickPhotoUpload}
                    className="hidden"
                  />
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={uploadingPhoto}
                    onClick={() => photoInputRef.current?.click()}
                  >
                    {uploadingPhoto ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Upload className="h-3.5 w-3.5" />}
                    Tambah Foto
                  </Button>
                </>
              ) : null}
            </div>

            {photos.length === 0 ? (
              <div className="rounded-lg border border-dashed border-slate-200 py-8 text-center text-xs text-slate-400">
                Belum ada foto barang yang diunggah.
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-3">
                {photos.map((p) => (
                  <div key={p.id} className="space-y-1">
                    <AuthenticatedPhoto
                      fileId={p.id}
                      alt={p.originalName}
                      onClick={(src) => setLightboxSrc(src)}
                    />
                    <p className="truncate text-[11px] text-slate-500" title={p.originalName}>
                      {p.originalName}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Induk Unit / Kompatibilitas (untuk Sparepart/Consumable) */}
          {item.itemType !== 'CBU_UNIT' && item.itemType !== 'CKD_SKD' ? (
            <div className="rounded-2xl border border-slate-100 bg-white p-5 shadow-[0_2px_12px_rgba(15,23,42,0.04)]">
              <div className="mb-3 flex items-center justify-between border-b border-slate-100 pb-3">
                <div className="flex items-center gap-2">
                  <Layers className="h-4 w-4 text-orange-600" />
                  <h2 className="text-sm font-bold text-slate-900">
                    Induk Unit / Kompatibilitas ({(item.parentUnits ?? []).length})
                  </h2>
                </div>
              </div>

              {(item.parentUnits ?? []).length === 0 ? (
                <p className="rounded-xl bg-slate-50 p-3 text-xs text-slate-500">
                  Belum dikaitkan ke unit induk (berlaku universal). Anda dapat mengatur induk unit lewat tombol &quot;Ubah&quot; di Master Item.
                </p>
              ) : (
                <div className="space-y-2">
                  {(item.parentUnits ?? []).map((pu) => (
                    <Link
                      key={pu.id}
                      href={`/master/items/detail?id=${pu.parentItemId}`}
                      className="flex items-center justify-between gap-2 rounded-xl border border-orange-100 bg-[#FFF7ED]/60 px-3.5 py-2.5 transition-colors hover:bg-orange-50"
                    >
                      <div className="min-w-0">
                        <p className="truncate text-xs font-bold text-slate-900">{pu.name}</p>
                        <p className="font-mono text-[11px] text-orange-700">
                          {pu.sku}
                          {pu.positionNotes ? ` · ${pu.positionNotes}` : ''}
                        </p>
                      </div>
                      {pu.qtyPerUnit !== null ? (
                        <Badge variant="outline" className="shrink-0">
                          {formatNumberID(pu.qtyPerUnit)} {item.uom.code}/unit
                        </Badge>
                      ) : null}
                    </Link>
                  ))}
                </div>
              )}
            </div>
          ) : null}

          {/* Spesifikasi & Deskripsi */}
          <div className="rounded-xl border border-slate-200/80 bg-white p-5">
            <div className="mb-3 flex items-center gap-2 border-b border-slate-100 pb-3">
              <FileText className="h-4 w-4 text-slate-700" />
              <h2 className="text-sm font-bold text-slate-900">Spesifikasi Teknis &amp; Deskripsi</h2>
            </div>

            {item.description ? (
              <p className="mb-4 text-xs leading-relaxed text-slate-700">{item.description}</p>
            ) : (
              <p className="mb-4 text-xs italic text-slate-400">Tidak ada deskripsi tambahan.</p>
            )}

            {specs.length > 0 ? (
              <table className="w-full text-left text-xs">
                <tbody className="divide-y divide-slate-100">
                  {specs.map((sp, idx) => (
                    <tr key={idx}>
                      <td className="w-2/5 py-2 pr-3 font-semibold text-slate-500">{sp.label}</td>
                      <td className="py-2 font-medium text-slate-900">{sp.value}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : (
              <p className="rounded-lg bg-slate-50 p-3 text-xs text-slate-500">
                Belum ada spesifikasi teknis. Anda dapat menambahkannya lewat tombol &quot;Ubah&quot; di Master Item.
              </p>
            )}
          </div>

          {/* Dokumen / Datasheet / Manual */}
          <div className="rounded-xl border border-slate-200/80 bg-white p-5">
            <DocumentAttachmentsPanel
              referenceType="ITEM"
              referenceId={item.id}
              categories={['SPEC_SHEET', 'MANUAL', 'PHOTO']}
              canUpload={canUpdate}
              title="Dokumen Teknis, Datasheet & Manual"
            />
          </div>
        </div>

        {/* Right: Stock Balances, Units & Recent Ledger */}
        <div className="space-y-6 lg:col-span-7">
          {/* Daftar Sparepart / BOM (untuk Unit Induk CBU_UNIT / CKD_SKD) */}
          {item.itemType === 'CBU_UNIT' || item.itemType === 'CKD_SKD' ? (
            <div className="overflow-hidden rounded-2xl border border-slate-100 bg-white shadow-[0_2px_12px_rgba(15,23,42,0.04)]">
              <div className="flex items-center justify-between border-b border-slate-100 px-5 py-3.5">
                <div className="flex items-center gap-2">
                  <Layers className="h-4 w-4 text-orange-600" />
                  <h2 className="text-sm font-bold text-slate-900">
                    Daftar Sparepart / Komponen Unit ({(item.childParts ?? []).length})
                  </h2>
                </div>
                <Link
                  href="/master/items"
                  className="text-xs font-semibold text-orange-600 hover:underline"
                >
                  Kelola di Master Item
                </Link>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-slate-100 bg-slate-50/70 text-[11px] font-bold text-slate-600">
                    <tr>
                      <th className="px-4 py-2.5">SKU &amp; Nama Part</th>
                      <th className="px-4 py-2.5">Posisi</th>
                      <th className="px-4 py-2.5 text-right">Qty / Unit</th>
                      <th className="px-4 py-2.5 text-right">Stok Tersedia</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {(item.childParts ?? []).length === 0 ? (
                      <tr>
                        <td colSpan={4} className="px-4 py-6 text-center text-slate-400">
                          Belum ada sparepart yang dikaitkan ke unit induk ini.
                        </td>
                      </tr>
                    ) : (
                      (item.childParts ?? []).map((cp) => (
                        <tr key={cp.id} className="hover:bg-orange-50/30">
                          <td className="px-4 py-2.5">
                            <Link
                              href={`/master/items/detail?id=${cp.childItemId}`}
                              className="font-mono font-bold text-slate-900 hover:text-orange-600 hover:underline"
                            >
                              {cp.sku}
                            </Link>
                            <p className="text-[11px] text-slate-600">{cp.name}</p>
                          </td>
                          <td className="px-4 py-2.5 text-slate-600">{cp.positionNotes || '-'}</td>
                          <td className="px-4 py-2.5 text-right font-mono font-semibold text-slate-800">
                            {cp.qtyPerUnit !== null ? `${formatNumberID(cp.qtyPerUnit)} ${cp.uomCode}` : '-'}
                          </td>
                          <td className="px-4 py-2.5 text-right">
                            <span
                              className={`font-mono font-bold ${
                                cp.available <= cp.minStock ? 'text-rose-600' : 'text-emerald-700'
                              }`}
                            >
                              {formatNumberID(cp.available)} {cp.uomCode}
                            </span>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          ) : null}

          {/* Posisi Stok per Bin */}
          <div className="overflow-hidden rounded-xl border border-slate-200/80 bg-white">
            <div className="flex items-center gap-2 border-b border-slate-100 px-5 py-3.5">
              <Boxes className="h-4 w-4 text-slate-700" />
              <h2 className="text-sm font-bold text-slate-900">Posisi Stok Real-Time per Bin</h2>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-200 bg-slate-50/80 text-[11px] font-semibold uppercase text-slate-500">
                  <tr>
                    <th className="px-4 py-2.5">Gudang &amp; Bin</th>
                    <th className="px-4 py-2.5">Batch / VIN</th>
                    <th className="px-4 py-2.5 text-right">On Hand</th>
                    <th className="px-4 py-2.5 text-right">Reserved</th>
                    <th className="px-4 py-2.5 text-right">Tersedia</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {item.stockBalances.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="px-4 py-6 text-center text-slate-400">
                        Belum ada saldo stok di gudang mana pun.
                      </td>
                    </tr>
                  ) : (
                    item.stockBalances.map((b) => {
                      const avail = Math.max(0, Number(b.qtyOnHand) - Number(b.qtyReserved));
                      const isQrn = b.bin.warehouse.warehouseType === 'QUARANTINE';
                      return (
                        <tr key={b.id}>
                          <td className="px-4 py-2.5">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="font-mono font-semibold text-slate-900">
                                {b.bin.warehouse.code} / {b.bin.code}
                              </span>
                              {b.bin.isFrozen ? (
                                <Badge variant="warning">
                                  <Snowflake className="mr-0.5 h-3 w-3" />
                                  Frozen
                                </Badge>
                              ) : null}
                              {isQrn ? <Badge variant="destructive">Karantina</Badge> : null}
                            </div>
                            <p className="text-[11px] text-slate-500">{b.bin.warehouse.name}</p>
                          </td>
                          <td className="px-4 py-2.5 font-mono text-[11px] text-slate-700">
                            {b.batchNo ? `Batch: ${b.batchNo}` : ''}
                            {b.vinNo ? `VIN: ${b.vinNo}` : ''}
                            {!b.batchNo && !b.vinNo ? '-' : ''}
                          </td>
                          <td className="px-4 py-2.5 text-right font-mono font-semibold">
                            {formatNumberID(b.qtyOnHand)}
                          </td>
                          <td className="px-4 py-2.5 text-right font-mono text-amber-700">
                            {formatNumberID(b.qtyReserved)}
                          </td>
                          <td className="px-4 py-2.5 text-right font-mono font-bold text-emerald-700">
                            {formatNumberID(avail)}
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {/* Unit VIN (jika SERIAL_VIN) */}
          {item.trackingMode === 'SERIAL_VIN' || item.itemUnits.length > 0 ? (
            <div className="overflow-hidden rounded-xl border border-slate-200/80 bg-white">
              <div className="flex items-center gap-2 border-b border-slate-100 px-5 py-3.5">
                <Layers className="h-4 w-4 text-slate-700" />
                <h2 className="text-sm font-bold text-slate-900">
                  Daftar Unit VIN Terdaftar ({item.itemUnits.length})
                </h2>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-slate-200 bg-slate-50/80 text-[11px] font-semibold uppercase text-slate-500">
                    <tr>
                      <th className="px-4 py-2.5">Nomor Rangka (VIN)</th>
                      <th className="px-4 py-2.5">Warna / Tahun</th>
                      <th className="px-4 py-2.5">Lokasi Bin</th>
                      <th className="px-4 py-2.5">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {item.itemUnits.map((u) => (
                      <tr key={u.id}>
                        <td className="px-4 py-2.5 font-mono font-semibold text-slate-900">{u.vinNo}</td>
                        <td className="px-4 py-2.5 text-slate-600">
                          {u.color || '-'} {u.productionYear ? `(${u.productionYear})` : ''}
                        </td>
                        <td className="px-4 py-2.5 font-mono">{u.currentBin?.code || '-'}</td>
                        <td className="px-4 py-2.5">
                          <Badge variant="outline">{u.currentStatus}</Badge>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          ) : null}

          {/* Riwayat Mutasi Terakhir */}
          <div className="overflow-hidden rounded-xl border border-slate-200/80 bg-white">
            <div className="flex items-center gap-2 border-b border-slate-100 px-5 py-3.5">
              <Clock className="h-4 w-4 text-slate-700" />
              <h2 className="text-sm font-bold text-slate-900">15 Mutasi Stok Terakhir (Stock Ledger)</h2>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-200 bg-slate-50/80 text-[11px] font-semibold uppercase text-slate-500">
                  <tr>
                    <th className="px-4 py-2.5">Waktu</th>
                    <th className="px-4 py-2.5">Tipe</th>
                    <th className="px-4 py-2.5">Bin</th>
                    <th className="px-4 py-2.5 text-right">Delta</th>
                    <th className="px-4 py-2.5">Referensi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {item.stockLedgers.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="px-4 py-6 text-center text-slate-400">
                        Belum ada riwayat mutasi stok.
                      </td>
                    </tr>
                  ) : (
                    item.stockLedgers.map((l) => {
                      const d = Number(l.qtyDelta);
                      return (
                        <tr key={l.id}>
                          <td className="px-4 py-2.5 font-mono text-[11px] text-slate-500">
                            {formatDateTimeID(l.createdAt)}
                          </td>
                          <td className="px-4 py-2.5">
                            <Badge variant="secondary">{l.movementType}</Badge>
                          </td>
                          <td className="px-4 py-2.5 font-mono">
                            {l.bin.warehouse.code}/{l.bin.code}
                          </td>
                          <td
                            className={`px-4 py-2.5 text-right font-mono font-bold ${
                              d > 0 ? 'text-emerald-700' : d < 0 ? 'text-rose-700' : 'text-slate-700'
                            }`}
                          >
                            {d > 0 ? `+${formatNumberID(d)}` : formatNumberID(d)}
                          </td>
                          <td className="px-4 py-2.5 font-mono text-[11px] text-slate-700">
                            {l.referenceId}
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </div>

      {/* Lightbox preview foto */}
      {lightboxSrc ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 p-6"
          onClick={() => setLightboxSrc(null)}
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={lightboxSrc}
            alt="Preview Foto Barang"
            className="max-h-[85vh] max-w-[90vw] rounded-xl border border-white/20 shadow-2xl"
          />
        </div>
      ) : null}

      <BarcodeLabelDialog
        open={labelOpen}
        onOpenChange={setLabelOpen}
        code={item.barcode || item.sku}
        title={item.name}
        subtitle={`SKU: ${item.sku} • ${item.category.name}`}
      />
    </div>
  );
}

export default function ItemDetailPage() {
  return (
    <React.Suspense
      fallback={
        <div className="flex items-center justify-center py-20 text-sm text-slate-500">
          <Loader2 className="mr-2 h-4 w-4 animate-spin" />
          Memuat halaman detail item...
        </div>
      }
    >
      <ItemDetailContent />
    </React.Suspense>
  );
}
