'use client';

import * as React from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, Loader2, Plus, RotateCw, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { AsyncSearchableSelect } from '@/components/ui/async-searchable-select';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { SearchableSelect } from '@/components/ui/searchable-select';
import { Select } from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { apiClient, ApiError } from '@/lib/api-client';
import { formatNumberID } from '@/lib/utils';

interface ItemOption {
  id: string;
  sku: string;
  name: string;
  itemType: string;
}

interface VendorOption {
  id: string;
  code: string;
  name: string;
}

interface GrnOption {
  id: string;
  grnNumber: string;
  inspectionStatus: string;
  purchase?: {
    id: string;
    poNumber: string;
    supplier?: { id: string; code: string; name: string } | null;
  } | null;
}

interface BalanceOption {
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

interface OutboundReturnRow {
  key: string;
  itemId: string;
  itemLabel: string;
  balanceId: string;
  binId: string;
  batchNo: string;
  qty: number;
  reason: string;
  notes: string;
}

function createReturnRow(): OutboundReturnRow {
  return {
    key: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    itemId: '',
    itemLabel: '',
    balanceId: '',
    binId: '',
    batchNo: '',
    qty: 1,
    reason: 'RUSAK_CACAT',
    notes: '',
  };
}

function OutboundReturnRowEditor({
  row,
  canRemove,
  onChange,
  onRemove,
}: {
  row: OutboundReturnRow;
  canRemove: boolean;
  onChange: (patch: Partial<OutboundReturnRow>) => void;
  onRemove: () => void;
}) {
  const balancesQuery = useQuery({
    queryKey: ['inventory-balances', 'outbound-return', row.itemId],
    queryFn: () =>
      apiClient.getPaginated<BalanceOption>('/inventory/balances', {
        page: 1,
        limit: 50,
        itemId: row.itemId,
      }),
    enabled: Boolean(row.itemId),
  });

  // Include QUARANTINE bins so damaged/rejected items can be returned to Vendor / Kemenhan
  const available = React.useMemo(
    () =>
      (balancesQuery.data?.data ?? []).filter(
        (b) => !b.bin.isFrozen && Number(b.qtyOnHand) - Number(b.qtyReserved) > 0,
      ),
    [balancesQuery.data],
  );

  React.useEffect(() => {
    if (!row.itemId || balancesQuery.isLoading) return;
    if (row.balanceId && available.some((b) => b.id === row.balanceId)) return;
    // Prefer QUARANTINE bin first for outbound returns
    const preferred =
      available.find((b) => b.bin.warehouse.warehouseType === 'QUARANTINE') ?? available[0];
    if (preferred) {
      onChange({ balanceId: preferred.id, binId: preferred.binId, batchNo: preferred.batchNo });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [row.itemId, available, balancesQuery.isLoading]);

  return (
    <div className="grid grid-cols-1 gap-2.5 rounded-xl border border-slate-200/70 bg-slate-50/60 p-3 sm:grid-cols-12 sm:items-end">
      <div className="sm:col-span-4">
        <Label className="text-[11px]">Item / SKU *</Label>
        <AsyncSearchableSelect<ItemOption>
          value={row.itemId}
          initialLabel={row.itemLabel || undefined}
          onChange={(val, chosen) =>
            onChange({
              itemId: val,
              itemLabel: chosen ? `${chosen.sku} — ${chosen.name}` : '',
              balanceId: '',
              binId: '',
              batchNo: '',
            })
          }
          endpoint="/items"
          placeholder="Cari & Pilih Item..."
          searchPlaceholder="Ketik SKU atau nama barang..."
          required
          mapOption={(it) => ({
            value: it.id,
            label: `${it.sku} — ${it.name}`,
            sublabel: it.itemType,
          })}
        />
      </div>
      <div className="sm:col-span-3">
        <Label className="text-[11px]">Bin Sumber (Normal / Karantina) *</Label>
        <SearchableSelect
          value={row.balanceId}
          onChange={(balId) => {
            const chosen = available.find((b) => b.id === balId);
            if (chosen) {
              onChange({ balanceId: balId, binId: chosen.binId, batchNo: chosen.batchNo });
            } else {
              onChange({ balanceId: '', binId: '', batchNo: '' });
            }
          }}
          placeholder={
            !row.itemId
              ? 'Pilih item dulu...'
              : balancesQuery.isLoading
                ? 'Memuat bin...'
                : available.length === 0
                  ? 'Stok kosong'
                  : 'Pilih Bin Sumber...'
          }
          searchPlaceholder="Cari bin atau karantina..."
          required
          options={available.map((b) => {
            const avail = Math.max(0, Number(b.qtyOnHand) - Number(b.qtyReserved));
            const isQ = b.bin.warehouse.warehouseType === 'QUARANTINE';
            return {
              value: b.id,
              label: `${isQ ? '[KARANTINA] ' : ''}${b.bin.warehouse.code}/${b.bin.code}${b.batchNo ? ` (${b.batchNo})` : ''}`,
              sublabel: `Tersedia: ${formatNumberID(avail)}`,
            };
          })}
        />
      </div>
      <div className="sm:col-span-2">
        <Label className="text-[11px]">Alasan Retur *</Label>
        <Select
          value={row.reason}
          onChange={(e) => onChange({ reason: e.target.value })}
          className="h-9 text-xs"
        >
          <option value="RUSAK_CACAT">Rusak / Cacat</option>
          <option value="SALAH_KIRIM">Salah Kirim</option>
          <option value="KADALUARSA">Kadaluarsa</option>
          <option value="KELEBIHAN_KIRIM">Kelebihan Kirim</option>
          <option value="LAINNYA">Lainnya</option>
        </Select>
      </div>
      <div className="sm:col-span-1">
        <Label className="text-[11px]">Qty *</Label>
        <Input
          type="number"
          min="0.001"
          step="any"
          value={row.qty}
          onChange={(e) => onChange({ qty: Number(e.target.value) })}
          className="h-9 text-xs"
          required
        />
      </div>
      <div className="flex items-end gap-1.5 sm:col-span-2">
        <div className="flex-1">
          <Label className="text-[11px]">Catatan</Label>
          <Input
            value={row.notes}
            onChange={(e) => onChange({ notes: e.target.value })}
            placeholder="Detail..."
            className="h-9 text-xs"
          />
        </div>
        {canRemove ? (
          <button
            type="button"
            onClick={onRemove}
            className="mb-1 p-1.5 text-slate-400 hover:text-rose-600 cursor-pointer"
          >
            <Trash2 className="h-4 w-4" />
          </button>
        ) : null}
      </div>
    </div>
  );
}

export default function CreateOutboundReturnPage() {
  const router = useRouter();
  const queryClient = useQueryClient();

  const [destinationType, setDestinationType] = React.useState<'VENDOR' | 'KEMENHAN' | 'OTHER'>('VENDOR');
  const [vendorId, setVendorId] = React.useState('');
  const [vendorLabel, setVendorLabel] = React.useState('');
  const [selectedGrnId, setSelectedGrnId] = React.useState('');
  const [selectedGrnLabel, setSelectedGrnLabel] = React.useState('');
  const [destinationRef, setDestinationRef] = React.useState('');
  const [shippedDate, setShippedDate] = React.useState(() => new Date().toISOString().slice(0, 10));
  const [notes, setNotes] = React.useState('');
  const [rows, setRows] = React.useState<OutboundReturnRow[]>([createReturnRow()]);

  const submitMutation = useMutation({
    mutationFn: () => {
      const valid = rows.filter((r) => r.itemId && r.binId && r.qty > 0);
      if (valid.length === 0) {
        throw new Error('Lengkapi minimal 1 baris barang retur dan Bin sumber.');
      }
      return apiClient.post('/outbound-movements', {
        movementKind: 'RETURN',
        destinationType,
        vendorId: destinationType === 'VENDOR' ? vendorId || null : null,
        destinationRef: destinationRef.trim() || null,
        shippedDate: shippedDate ? new Date(`${shippedDate}T08:00:00`).toISOString() : undefined,
        notes: notes.trim() || null,
        items: valid.map((r) => ({
          itemId: r.itemId,
          binId: r.binId,
          batchNo: r.batchNo.trim(),
          qty: r.qty,
          reason: r.reason,
          notes: r.notes.trim() || null,
        })),
      });
    },
    onSuccess: () => {
      toast.success('Retur Keluar berhasil dicatat & stok telah dipotong.');
      queryClient.invalidateQueries({ queryKey: ['outbound-movements'] });
      queryClient.invalidateQueries({ queryKey: ['stock-balances'] });
      queryClient.invalidateQueries({ queryKey: ['inventory-balances'] });
      router.push('/outbound/list');
    },
    onError: (err) =>
      toast.error(
        err instanceof ApiError
          ? err.message
          : err instanceof Error
            ? err.message
            : 'Gagal menyimpan Retur Keluar.',
      ),
  });

  return (
    <div className="space-y-5">
      <div>
        <Link
          href="/outbound/list"
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-500 hover:text-blue-600"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Kembali ke Daftar Barang Keluar
        </Link>
        <h1 className="mt-1 text-2xl font-bold text-slate-900">Buat Retur Keluar (Outbound Return)</h1>
        <p className="text-sm text-slate-500">
          Kembalikan barang rusak, cacat, atau salah kirim (termasuk dari Bin Karantina) keluar dari Gudang Kudus ke Vendor / Kemenhan.
        </p>
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          submitMutation.mutate();
        }}
        className="space-y-5"
      >
        <div className="grid gap-4 rounded-2xl border border-slate-200/80 bg-white p-5 sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <Label>Tujuan Retur *</Label>
            <Select
              value={destinationType}
              onChange={(e) => {
                const nextType = e.target.value as 'VENDOR' | 'KEMENHAN' | 'OTHER';
                setDestinationType(nextType);
                setVendorId('');
                setVendorLabel('');
                setSelectedGrnId('');
                setSelectedGrnLabel('');
                setDestinationRef('');
              }}
            >
              <option value="VENDOR">Vendor / Supplier</option>
              <option value="KEMENHAN">Kemenhan / Principal</option>
              <option value="OTHER">Lainnya</option>
            </Select>
          </div>
          {destinationType === 'VENDOR' ? (
            <>
              <div>
                <Label>Pilih Vendor</Label>
                <AsyncSearchableSelect<VendorOption>
                  value={vendorId}
                  initialLabel={vendorLabel || undefined}
                  onChange={(val, chosen) => {
                    setVendorId(val);
                    setVendorLabel(chosen ? `${chosen.code} — ${chosen.name}` : '');
                    setSelectedGrnId('');
                    setSelectedGrnLabel('');
                    setDestinationRef('');
                  }}
                  endpoint="/vendors"
                  placeholder="Cari & Pilih Vendor..."
                  searchPlaceholder="Ketik kode atau nama vendor..."
                  mapOption={(v) => ({ value: v.id, label: `${v.code} — ${v.name}` })}
                />
              </div>
              <div>
                <Label>Referensi GRN</Label>
                <AsyncSearchableSelect<GrnOption>
                  value={selectedGrnId}
                  initialLabel={selectedGrnLabel || undefined}
                  onChange={(val, chosen) => {
                    setSelectedGrnId(val);
                    if (chosen) {
                      setSelectedGrnLabel(chosen.grnNumber);
                      setDestinationRef(chosen.grnNumber);
                      if (!vendorId && chosen.purchase?.supplier) {
                        setVendorId(chosen.purchase.supplier.id);
                        setVendorLabel(
                          `${chosen.purchase.supplier.code} — ${chosen.purchase.supplier.name}`,
                        );
                      }
                    } else {
                      setSelectedGrnLabel('');
                      setDestinationRef('');
                    }
                  }}
                  endpoint="/goods-receipts"
                  extraParams={vendorId ? { supplierId: vendorId } : undefined}
                  placeholder={vendorId ? 'Cari & Pilih GRN vendor ini...' : 'Cari & Pilih GRN...'}
                  searchPlaceholder="Ketik nomor GRN atau PO..."
                  emptyMessage={
                    vendorId
                      ? 'Belum ada data GRN untuk vendor ini.'
                      : 'Data GRN tidak ditemukan.'
                  }
                  mapOption={(g) => ({
                    value: g.id,
                    label: g.grnNumber,
                    sublabel: [
                      g.purchase?.poNumber ? `PO: ${g.purchase.poNumber}` : null,
                      g.purchase?.supplier?.name ?? null,
                      g.inspectionStatus,
                    ]
                      .filter(Boolean)
                      .join(' · '),
                  })}
                />
              </div>
            </>
          ) : (
            <div>
              <Label>No. Referensi (BA Retur / Surat Jalan)</Label>
              <Input
                value={destinationRef}
                onChange={(e) => setDestinationRef(e.target.value)}
                placeholder="Contoh: BA-RTO-01"
              />
            </div>
          )}
          <div>
            <Label>Tanggal Retur Keluar *</Label>
            <Input
              type="date"
              value={shippedDate}
              onChange={(e) => setShippedDate(e.target.value)}
              required
            />
          </div>
          <div className="sm:col-span-2 lg:col-span-4">
            <Label>Keterangan / Berita Acara Retur</Label>
            <Textarea
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Contoh: Pengembalian 3 pcs filter rusak dari Bin Karantina sesuai Berita Acara QC..."
            />
          </div>
        </div>

        <div className="space-y-4 rounded-2xl border border-slate-200/80 bg-white p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-bold text-slate-900">Barang yang Diretur Keluar ({rows.length} baris)</h2>
              <p className="text-xs text-slate-500">
                Stok dari <strong>Bin Karantina</strong> otomatis diprioritaskan agar barang reject mudah dikeluarkan.
              </p>
            </div>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setRows((prev) => [...prev, createReturnRow()])}
            >
              <Plus className="h-3.5 w-3.5" />
              Tambah Baris
            </Button>
          </div>

          <div className="space-y-3">
            {rows.map((row, idx) => (
              <OutboundReturnRowEditor
                key={row.key}
                row={row}
                canRemove={rows.length > 1}
                onChange={(patch) =>
                  setRows((prev) => prev.map((r) => (r.key === row.key ? { ...r, ...patch } : r)))
                }
                onRemove={() => setRows((prev) => prev.filter((_, i) => i !== idx))}
              />
            ))}
          </div>

          <div className="flex justify-end gap-2 border-t border-slate-100 pt-4">
            <Link href="/outbound/list">
              <Button type="button" variant="outline">
                Batal
              </Button>
            </Link>
            <Button type="submit" disabled={submitMutation.isPending}>
              {submitMutation.isPending ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <RotateCw className="h-4 w-4" />
              )}
              Simpan Retur Keluar
            </Button>
          </div>
        </div>
      </form>
    </div>
  );
}
