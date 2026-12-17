'use client';

import * as React from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { ArrowDownToLine, ArrowLeft, Loader2, Plus, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { BarcodeScanInput } from '@/components/shared/barcode-scanner';
import { AsyncSearchableSelect } from '@/components/ui/async-searchable-select';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select } from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { apiClient, ApiError } from '@/lib/api-client';

interface ItemOption {
  id: string;
  sku: string;
  name: string;
  itemType: string;
  trackingMode: string;
}

interface BinOption {
  id: string;
  code: string;
  name: string | null;
  warehouse: { id: string; code: string; name: string };
}

interface VendorOption {
  id: string;
  code: string;
  name: string;
}

interface InboundRow {
  key: string;
  itemId: string;
  itemLabel: string;
  binId: string;
  batchNo: string;
  qty: number;
  notes: string;
}

function createRow(): InboundRow {
  return {
    key: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    itemId: '',
    itemLabel: '',
    binId: '',
    batchNo: '',
    qty: 1,
    notes: '',
  };
}

export default function CreateInboundMovementPage() {
  const router = useRouter();
  const queryClient = useQueryClient();

  const [sourceType, setSourceType] = React.useState<'KEMENHAN' | 'VENDOR' | 'OTHER'>('KEMENHAN');
  const [vendorId, setVendorId] = React.useState('');
  const [sourceRef, setSourceRef] = React.useState('');
  const [receivedDate, setReceivedDate] = React.useState(() => new Date().toISOString().slice(0, 10));
  const [notes, setNotes] = React.useState('');
  const [rows, setRows] = React.useState<InboundRow[]>([createRow()]);

  const submitMutation = useMutation({
    mutationFn: () => {
      const valid = rows.filter((r) => r.itemId && r.binId && r.qty > 0);
      if (valid.length === 0) {
        throw new Error('Lengkapi minimal 1 baris item dan Bin tujuan.');
      }
      return apiClient.post('/inbound-movements', {
        movementKind: 'DIRECT_INBOUND',
        sourceType,
        vendorId: sourceType === 'VENDOR' ? vendorId || null : null,
        sourceRef: sourceRef.trim() || null,
        receivedDate: receivedDate ? new Date(`${receivedDate}T08:00:00`).toISOString() : undefined,
        notes: notes.trim() || null,
        items: valid.map((r) => ({
          itemId: r.itemId,
          binId: r.binId,
          batchNo: r.batchNo.trim(),
          qty: r.qty,
          itemCondition: 'GOOD',
          notes: r.notes.trim() || null,
        })),
      });
    },
    onSuccess: () => {
      toast.success('Barang Masuk berhasil dicatat & stok gudang telah ditambahkan.');
      queryClient.invalidateQueries({ queryKey: ['inbound-movements'] });
      queryClient.invalidateQueries({ queryKey: ['stock-balances'] });
      queryClient.invalidateQueries({ queryKey: ['inventory-balances'] });
      router.push('/inbound/list');
    },
    onError: (err) =>
      toast.error(
        err instanceof ApiError
          ? err.message
          : err instanceof Error
            ? err.message
            : 'Gagal menyimpan Barang Masuk.',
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
        const filled: InboundRow = {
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
          href="/inbound/list"
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-500 hover:text-orange-600"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Kembali ke Daftar Barang Masuk
        </Link>
        <h1 className="mt-1 text-2xl font-bold text-slate-900">Buat Barang Masuk (Inbound Movement)</h1>
        <p className="text-sm text-slate-500">
          Catat barang masuk langsung ke Gudang Pusat (Alokasi Kemenhan / pengiriman Non-PO) dan langsung tempatkan ke rak/bin.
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
            <Label>Sumber Barang Masuk *</Label>
            <Select
              value={sourceType}
              onChange={(e) => setSourceType(e.target.value as 'KEMENHAN' | 'VENDOR' | 'OTHER')}
            >
              <option value="KEMENHAN">Alokasi Kemenhan</option>
              <option value="VENDOR">Vendor / Principal</option>
              <option value="OTHER">Lainnya</option>
            </Select>
          </div>
          {sourceType === 'VENDOR' ? (
            <div>
              <Label>Pilih Vendor</Label>
              <AsyncSearchableSelect<VendorOption>
                value={vendorId}
                onChange={(val) => setVendorId(val)}
                endpoint="/vendors"
                placeholder="Cari & Pilih Vendor..."
                searchPlaceholder="Ketik kode atau nama vendor..."
                mapOption={(v) => ({ value: v.id, label: `${v.code} — ${v.name}` })}
              />
            </div>
          ) : null}
          <div>
            <Label>No. Surat Jalan / Alokasi</Label>
            <Input
              value={sourceRef}
              onChange={(e) => setSourceRef(e.target.value)}
              placeholder="Contoh: SJ-KEMENHAN-2026-014"
            />
          </div>
          <div>
            <Label>Tanggal Terima *</Label>
            <Input
              type="date"
              value={receivedDate}
              onChange={(e) => setReceivedDate(e.target.value)}
              required
            />
          </div>
          <div className={sourceType === 'VENDOR' ? 'sm:col-span-2 lg:col-span-4' : 'sm:col-span-2 lg:col-span-1'}>
            <Label>Catatan Penerimaan</Label>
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
              <h2 className="text-sm font-bold text-slate-900">Daftar Barang &amp; Bin Tujuan ({rows.length} baris)</h2>
              <p className="text-xs text-slate-500">
                Bisa scan barcode SKU atau cari manual lalu pilih rak/bin penyimpanan di Gudang Kudus.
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
            placeholder="Scan barcode SKU barang masuk untuk langsung ditambahkan ke baris..."
            onScan={(code) => void handleScanSku(code)}
          />

          <div className="space-y-3">
            {rows.map((row, idx) => (
              <div
                key={row.key}
                className="grid grid-cols-1 gap-2.5 rounded-xl border border-slate-200/70 bg-slate-50/60 p-3 sm:grid-cols-12 sm:items-end"
              >
                <div className="sm:col-span-4">
                  <Label className="text-[11px]">Item / SKU *</Label>
                  <AsyncSearchableSelect<ItemOption>
                    value={row.itemId}
                    initialLabel={row.itemLabel || undefined}
                    onChange={(val, chosen) =>
                      setRows((prev) =>
                        prev.map((r) =>
                          r.key === row.key
                            ? { ...r, itemId: val, itemLabel: chosen ? `${chosen.sku} — ${chosen.name}` : '' }
                            : r,
                        ),
                      )
                    }
                    endpoint="/items"
                    placeholder="Cari & Pilih Item..."
                    searchPlaceholder="Ketik SKU, barcode, atau nama..."
                    required
                    mapOption={(it) => ({
                      value: it.id,
                      label: `${it.sku} — ${it.name}`,
                      sublabel: `${it.itemType} · ${it.trackingMode}`,
                    })}
                  />
                </div>
                <div className="sm:col-span-3">
                  <Label className="text-[11px]">Bin Tujuan *</Label>
                  <AsyncSearchableSelect<BinOption>
                    value={row.binId}
                    onChange={(val) =>
                      setRows((prev) => prev.map((r) => (r.key === row.key ? { ...r, binId: val } : r)))
                    }
                    endpoint="/warehouse-bins"
                    placeholder="Pilih Bin..."
                    searchPlaceholder="Cari kode bin / gudang..."
                    required
                    mapOption={(b) => ({
                      value: b.id,
                      label: `${b.warehouse.code} / ${b.code}`,
                      sublabel: b.name ?? b.warehouse.name,
                    })}
                  />
                </div>
                <div className="sm:col-span-2">
                  <Label className="text-[11px]">Batch (Jika BATCH)</Label>
                  <Input
                    value={row.batchNo}
                    onChange={(e) =>
                      setRows((prev) =>
                        prev.map((r) => (r.key === row.key ? { ...r, batchNo: e.target.value } : r)),
                      )
                    }
                    placeholder="Opsional"
                    className="h-9 text-xs"
                  />
                </div>
                <div className="sm:col-span-1">
                  <Label className="text-[11px]">Qty *</Label>
                  <Input
                    type="number"
                    min="0.001"
                    step="any"
                    value={row.qty}
                    onChange={(e) =>
                      setRows((prev) =>
                        prev.map((r) => (r.key === row.key ? { ...r, qty: Number(e.target.value) } : r)),
                      )
                    }
                    className="h-9 text-xs"
                    required
                  />
                </div>
                <div className="flex items-end gap-1.5 sm:col-span-2">
                  <div className="flex-1">
                    <Label className="text-[11px]">Catatan</Label>
                    <Input
                      value={row.notes}
                      onChange={(e) =>
                        setRows((prev) =>
                          prev.map((r) => (r.key === row.key ? { ...r, notes: e.target.value } : r)),
                        )
                      }
                      placeholder="Opsional"
                      className="h-9 text-xs"
                    />
                  </div>
                  {rows.length > 1 ? (
                    <button
                      type="button"
                      onClick={() => setRows((prev) => prev.filter((_, i) => i !== idx))}
                      className="mb-1 p-1.5 text-slate-400 hover:text-rose-600 cursor-pointer"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  ) : null}
                </div>
              </div>
            ))}
          </div>

          <div className="flex justify-end gap-2 border-t border-slate-100 pt-4">
            <Link href="/inbound/list">
              <Button type="button" variant="outline">
                Batal
              </Button>
            </Link>
            <Button type="submit" disabled={submitMutation.isPending}>
              {submitMutation.isPending ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <ArrowDownToLine className="h-4 w-4" />
              )}
              Simpan Barang Masuk
            </Button>
          </div>
        </div>
      </form>
    </div>
  );
}
