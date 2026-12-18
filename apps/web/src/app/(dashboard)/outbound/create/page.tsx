'use client';

import * as React from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, ArrowUpFromLine, Loader2, Plus, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { BarcodeScanInput } from '@/components/shared/barcode-scanner';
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

interface CustomerOption {
  id: string;
  code: string;
  name: string;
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

interface OutboundRow {
  key: string;
  itemId: string;
  itemLabel: string;
  balanceId: string;
  binId: string;
  batchNo: string;
  qty: number;
  notes: string;
}

function createRow(): OutboundRow {
  return {
    key: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    itemId: '',
    itemLabel: '',
    balanceId: '',
    binId: '',
    batchNo: '',
    qty: 1,
    notes: '',
  };
}

function OutboundItemRowEditor({
  row,
  canRemove,
  onChange,
  onRemove,
}: {
  row: OutboundRow;
  canRemove: boolean;
  onChange: (patch: Partial<OutboundRow>) => void;
  onRemove: () => void;
}) {
  const balancesQuery = useQuery({
    queryKey: ['inventory-balances', 'direct-outbound', row.itemId],
    queryFn: () =>
      apiClient.getPaginated<BalanceOption>('/inventory/balances', {
        page: 1,
        limit: 50,
        itemId: row.itemId,
      }),
    enabled: Boolean(row.itemId),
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
    if (!row.itemId || balancesQuery.isLoading) return;
    if (row.balanceId && available.some((b) => b.id === row.balanceId)) return;
    const first = available[0];
    if (first) {
      onChange({ balanceId: first.id, binId: first.binId, batchNo: first.batchNo });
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
          searchPlaceholder="Ketik SKU, barcode, atau nama..."
          required
          mapOption={(it) => ({
            value: it.id,
            label: `${it.sku} — ${it.name}`,
            sublabel: it.itemType,
          })}
        />
      </div>
      <div className="sm:col-span-4">
        <Label className="text-[11px]">Bin Sumber (Stok Tersedia) *</Label>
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
                ? 'Memuat stok bin...'
                : available.length === 0
                  ? 'Stok tersedia kosong'
                  : 'Pilih Bin Sumber...'
          }
          searchPlaceholder="Cari bin atau batch..."
          required
          options={available.map((b) => {
            const avail = Math.max(0, Number(b.qtyOnHand) - Number(b.qtyReserved));
            return {
              value: b.id,
              label: `${b.bin.warehouse.code} / ${b.bin.code}${b.batchNo ? ` (${b.batchNo})` : ''}`,
              sublabel: `Tersedia: ${formatNumberID(avail)}`,
            };
          })}
        />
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
      <div className="flex items-end gap-1.5 sm:col-span-3">
        <div className="flex-1">
          <Label className="text-[11px]">Catatan</Label>
          <Input
            value={row.notes}
            onChange={(e) => onChange({ notes: e.target.value })}
            placeholder="Opsional"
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

export default function CreateOutboundMovementPage() {
  const router = useRouter();
  const queryClient = useQueryClient();

  const [destinationType, setDestinationType] = React.useState<'BARRACK' | 'KEMENHAN' | 'OTHER'>('BARRACK');
  const [customerId, setCustomerId] = React.useState('');
  const [destinationRef, setDestinationRef] = React.useState('');
  const [shippedDate, setShippedDate] = React.useState(() => new Date().toISOString().slice(0, 10));
  const [notes, setNotes] = React.useState('');
  const [rows, setRows] = React.useState<OutboundRow[]>([createRow()]);

  const submitMutation = useMutation({
    mutationFn: () => {
      const valid = rows.filter((r) => r.itemId && r.binId && r.qty > 0);
      if (valid.length === 0) {
        throw new Error('Lengkapi minimal 1 baris item dan Bin sumber.');
      }
      return apiClient.post('/outbound-movements', {
        movementKind: 'DIRECT_OUTBOUND',
        destinationType,
        customerId: destinationType === 'BARRACK' ? customerId || null : null,
        destinationRef: destinationRef.trim() || null,
        shippedDate: shippedDate ? new Date(`${shippedDate}T08:00:00`).toISOString() : undefined,
        notes: notes.trim() || null,
        items: valid.map((r) => ({
          itemId: r.itemId,
          binId: r.binId,
          batchNo: r.batchNo.trim(),
          qty: r.qty,
          notes: r.notes.trim() || null,
        })),
      });
    },
    onSuccess: () => {
      toast.success('Barang Keluar berhasil dicatat & stok gudang telah dipotong.');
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
            : 'Gagal menyimpan Barang Keluar.',
      ),
  });

  const handleScanSku = async (code: string) => {
    const cleaned = code.trim();
    if (!cleaned) return;
    try {
      const res = await apiClient.getPaginated<ItemOption>('/items', {
        page: 1,
        limit: 10,
        search: cleaned,
      });
      const exact =
        res.data.find((it) => it.sku.toLowerCase() === cleaned.toLowerCase()) ?? res.data[0];
      if (!exact) {
        toast.error(`SKU / barcode "${cleaned}" tidak ditemukan.`);
        return;
      }
      setRows((prev) => {
        const emptyIdx = prev.findIndex((r) => !r.itemId);
        const filled: OutboundRow = {
          ...createRow(),
          itemId: exact.id,
          itemLabel: `${exact.sku} — ${exact.name}`,
        };
        if (emptyIdx !== -1) {
          const next = [...prev];
          next[emptyIdx] = { ...next[emptyIdx], ...filled, key: next[emptyIdx].key };
          return next;
        }
        return [...prev, filled];
      });
      toast.success(`Ditambahkan: ${exact.sku} — ${exact.name}`);
    } catch {
      toast.error('Gagal mencari SKU dari hasil scan.');
    }
  };

  return (
    <div className="space-y-5">
      <div>
        <Link
          href="/outbound/list"
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-500 hover:text-orange-600"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Kembali ke Daftar Barang Keluar
        </Link>
        <h1 className="mt-1 text-2xl font-bold text-slate-900">Buat Barang Keluar (Outbound Movement)</h1>
        <p className="text-sm text-slate-500">
          Catat pengeluaran barang langsung dari Gudang Pusat Kudus (distribusi Non-SO / pengeluaran internal).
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
            <Label>Tujuan Pengeluaran *</Label>
            <Select
              value={destinationType}
              onChange={(e) => setDestinationType(e.target.value as 'BARRACK' | 'KEMENHAN' | 'OTHER')}
            >
              <option value="BARRACK">Lokasi / Site Tujuan</option>
              <option value="KEMENHAN">Kemenhan / Pusat</option>
              <option value="OTHER">Lainnya</option>
            </Select>
          </div>
          {destinationType === 'BARRACK' ? (
            <div>
              <Label>Pilih Lokasi / Site Tujuan</Label>
              <AsyncSearchableSelect<CustomerOption>
                value={customerId}
                onChange={(val) => setCustomerId(val)}
                endpoint="/customers"
                placeholder="Cari & Pilih Lokasi / Site..."
                searchPlaceholder="Ketik kode atau nama lokasi..."
                mapOption={(c) => ({ value: c.id, label: `${c.code} — ${c.name}` })}
              />
            </div>
          ) : null}
          <div>
            <Label>No. Surat Jalan / Referensi</Label>
            <Input
              value={destinationRef}
              onChange={(e) => setDestinationRef(e.target.value)}
              placeholder="Contoh: SJ-DIST-2026-008"
            />
          </div>
          <div>
            <Label>Tanggal Keluar *</Label>
            <Input
              type="date"
              value={shippedDate}
              onChange={(e) => setShippedDate(e.target.value)}
              required
            />
          </div>
          <div className={destinationType === 'BARRACK' ? 'sm:col-span-2 lg:col-span-4' : 'sm:col-span-2 lg:col-span-1'}>
            <Label>Catatan Pengeluaran</Label>
            <Textarea
              rows={1}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Catatan tambahan (opsional)..."
            />
          </div>
        </div>

        <div className="space-y-4 rounded-2xl border border-slate-200/80 bg-white p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-bold text-slate-900">Daftar Barang Keluar ({rows.length} baris)</h2>
              <p className="text-xs text-slate-500">
                Scan barcode SKU atau pilih manual — Bin dengan stok tersedia akan otomatis dipilih.
              </p>
            </div>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setRows((prev) => [...prev, createRow()])}
            >
              <Plus className="h-3.5 w-3.5" />
              Tambah Baris
            </Button>
          </div>

          <BarcodeScanInput
            compact
            placeholder="Scan barcode SKU barang keluar untuk langsung ditambahkan..."
            onScan={(code) => void handleScanSku(code)}
          />

          <div className="space-y-3">
            {rows.map((row, idx) => (
              <OutboundItemRowEditor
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
                <ArrowUpFromLine className="h-4 w-4" />
              )}
              Simpan Barang Keluar
            </Button>
          </div>
        </div>
      </form>
    </div>
  );
}
