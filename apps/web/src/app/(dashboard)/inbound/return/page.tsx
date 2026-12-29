'use client';

import * as React from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, Loader2, Plus, RotateCcw, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { PageHeader } from '@/components/shared/page-header';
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
}

interface BinOption {
  id: string;
  code: string;
  name: string | null;
  warehouse: { id: string; code: string; name: string; warehouseType?: string };
}

interface CustomerOption {
  id: string;
  code: string;
  name: string;
}

interface WoOption {
  id: string;
  woNumber: string;
  customer: { id: string; name: string };
  items: Array<{
    itemId: string;
    qtyUsed: string | number;
    batchNo: string;
    item: { id: string; sku: string; name: string; itemType: string };
  }>;
}

interface ReturnRow {
  key: string;
  itemId: string;
  itemLabel: string;
  binId: string;
  batchNo: string;
  qty: number;
  itemCondition: 'GOOD' | 'USED_CORE' | 'DAMAGED';
  notes: string;
}

function createReturnRow(): ReturnRow {
  return {
    key: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    itemId: '',
    itemLabel: '',
    binId: '',
    batchNo: '',
    qty: 1,
    itemCondition: 'GOOD',
    notes: '',
  };
}

export default function CreateInboundReturnPage() {
  const router = useRouter();
  const queryClient = useQueryClient();

  const [sourceType, setSourceType] = React.useState<'WORK_ORDER' | 'BARRACK' | 'DELIVERY_ORDER' | 'OTHER'>(
    'WORK_ORDER',
  );
  const [woId, setWoId] = React.useState('');
  const [selectedWo, setSelectedWo] = React.useState<WoOption | null>(null);
  const [customerId, setCustomerId] = React.useState('');
  const [sourceRef, setSourceRef] = React.useState('');
  const [receivedDate, setReceivedDate] = React.useState(() => new Date().toISOString().slice(0, 10));
  const [notes, setNotes] = React.useState('');
  const [rows, setRows] = React.useState<ReturnRow[]>([createReturnRow()]);

  const submitMutation = useMutation({
    mutationFn: () => {
      const valid = rows.filter((r) => r.itemId && r.binId && r.qty > 0);
      if (valid.length === 0) {
        throw new Error('Lengkapi minimal 1 baris barang retur dan Bin tujuan.');
      }
      return apiClient.post('/inbound-movements', {
        movementKind: 'RETURN',
        sourceType,
        woId: sourceType === 'WORK_ORDER' ? woId || null : null,
        customerId: customerId || selectedWo?.customer?.id || null,
        sourceRef: sourceRef.trim() || selectedWo?.woNumber || null,
        receivedDate: receivedDate ? new Date(`${receivedDate}T08:00:00`).toISOString() : undefined,
        notes: notes.trim() || null,
        items: valid.map((r) => ({
          itemId: r.itemId,
          binId: r.binId,
          batchNo: r.batchNo.trim(),
          qty: r.qty,
          itemCondition: r.itemCondition,
          notes: r.notes.trim() || null,
        })),
      });
    },
    onSuccess: () => {
      toast.success('Retur masuk disimpan.');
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
            : 'Gagal menyimpan retur.',
      ),
  });

  const loadFromWorkOrder = () => {
    if (!selectedWo || selectedWo.items.length === 0) {
      toast.info('WO belum memiliki part terpakai.');
      return;
    }
    const physicalItems = selectedWo.items.filter((i) => i.item.itemType !== 'SERVICE_LTS');
    if (physicalItems.length === 0) {
      toast.info('Tidak ada part fisik pada WO ini.');
      return;
    }
    setRows(
      physicalItems.map((it, idx) => ({
        key: `wo-${it.itemId}-${idx}`,
        itemId: it.itemId,
        itemLabel: `${it.item.sku} — ${it.item.name}`,
        binId: '',
        batchNo: it.batchNo ?? '',
        qty: Number(it.qtyUsed) || 1,
        itemCondition: 'GOOD',
        notes: `Retur dari ${selectedWo.woNumber}`,
      })),
    );
    toast.success(`${physicalItems.length} part dimuat dari ${selectedWo.woNumber}.`);
  };

  return (
    <div className="space-y-4">
      <PageHeader
        back={
          <Link
            href="/inbound/list"
            className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 hover:text-slate-900"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Retur Masuk
          </Link>
        }
        title="Buat Retur Masuk"
      />

      <form
        onSubmit={(e) => {
          e.preventDefault();
          submitMutation.mutate();
        }}
        className="space-y-4"
      >
        <div className="grid gap-4 rounded-lg border border-slate-200 bg-white p-4 sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <Label>Asal Retur *</Label>
            <Select
              value={sourceType}
              onChange={(e) =>
                setSourceType(e.target.value as 'WORK_ORDER' | 'BARRACK' | 'DELIVERY_ORDER' | 'OTHER')
              }
            >
              <option value="WORK_ORDER">Work Order</option>
              <option value="BARRACK">Lokasi / Site</option>
              <option value="DELIVERY_ORDER">Delivery Order (DO)</option>
              <option value="OTHER">Lainnya</option>
            </Select>
          </div>

          {sourceType === 'WORK_ORDER' ? (
            <div>
              <Label>Work Order</Label>
              <div className="flex gap-1.5">
                <div className="flex-1">
                  <AsyncSearchableSelect<WoOption>
                    value={woId}
                    onChange={(val, chosen) => {
                      setWoId(val);
                      setSelectedWo(chosen ?? null);
                      if (chosen) setSourceRef(chosen.woNumber);
                    }}
                    endpoint="/work-orders"
                    placeholder="Pilih WO…"
                    searchPlaceholder="Cari No. WO atau lokasi…"
                    mapOption={(w) => ({
                      value: w.id,
                      label: w.woNumber,
                      sublabel: w.customer.name,
                    })}
                  />
                </div>
                {selectedWo ? (
                  <Button type="button" variant="outline" size="sm" onClick={loadFromWorkOrder}>
                    Muat Part
                  </Button>
                ) : null}
              </div>
            </div>
          ) : (
            <div>
              <Label>Lokasi / Site</Label>
              <AsyncSearchableSelect<CustomerOption>
                value={customerId}
                onChange={(val) => setCustomerId(val)}
                endpoint="/customers"
                placeholder="Pilih lokasi…"
                searchPlaceholder="Cari kode atau nama…"
                mapOption={(c) => ({ value: c.id, label: `${c.code} — ${c.name}` })}
              />
            </div>
          )}

          <div>
            <Label>No. Referensi</Label>
            <Input
              value={sourceRef}
              onChange={(e) => setSourceRef(e.target.value)}
              placeholder="Contoh: BA-001"
            />
          </div>

          <div>
            <Label>Tanggal Retur *</Label>
            <Input
              type="date"
              value={receivedDate}
              onChange={(e) => setReceivedDate(e.target.value)}
              required
            />
          </div>

          <div className="sm:col-span-2 lg:col-span-4">
            <Label>Catatan</Label>
            <Textarea
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
            />
          </div>
        </div>

        <div className="space-y-4 rounded-lg border border-slate-200 bg-white p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-semibold text-slate-900">Item Retur ({rows.length})</h2>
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

          <div className="divide-y divide-slate-200">
            {rows.map((row, idx) => (
              <div
                key={row.key}
                className="grid grid-cols-1 gap-2.5 py-3 first:pt-0 last:pb-0 sm:grid-cols-12 sm:items-end"
              >
                <div className="sm:col-span-4">
                  <Label className="text-xs">Item *</Label>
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
                    placeholder="Pilih item…"
                    searchPlaceholder="Cari SKU atau nama…"
                    required
                    mapOption={(it) => ({
                      value: it.id,
                      label: `${it.sku} — ${it.name}`,
                      sublabel: it.itemType,
                    })}
                  />
                </div>
                <div className="sm:col-span-2">
                  <Label className="text-xs">Kondisi *</Label>
                  <Select
                    value={row.itemCondition}
                    onChange={(e) =>
                      setRows((prev) =>
                        prev.map((r) =>
                          r.key === row.key
                            ? { ...r, itemCondition: e.target.value as 'GOOD' | 'USED_CORE' | 'DAMAGED' }
                            : r,
                        ),
                      )
                    }
                    className="h-9 text-xs"
                  >
                    <option value="GOOD">Layak</option>
                    <option value="USED_CORE">Bekas (Core)</option>
                    <option value="DAMAGED">Rusak</option>
                  </Select>
                </div>
                <div className="sm:col-span-3">
                  <Label className="text-xs">Bin Tujuan *</Label>
                  <AsyncSearchableSelect<BinOption>
                    value={row.binId}
                    onChange={(val) =>
                      setRows((prev) => prev.map((r) => (r.key === row.key ? { ...r, binId: val } : r)))
                    }
                    endpoint="/warehouse-bins"
                    placeholder="Pilih bin…"
                    searchPlaceholder="Cari gudang atau bin…"
                    required
                    mapOption={(b) => ({
                      value: b.id,
                      label: `${b.warehouse.code} / ${b.code}`,
                      sublabel: b.warehouse.warehouseType ?? b.warehouse.name,
                    })}
                  />
                </div>
                <div className="sm:col-span-1">
                  <Label className="text-xs">Qty *</Label>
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
                    className="h-9 text-xs tabular-nums"
                    required
                  />
                </div>
                <div className="flex items-end gap-1.5 sm:col-span-2">
                  <div className="flex-1">
                    <Label className="text-xs">Catatan</Label>
                    <Input
                      value={row.notes}
                      onChange={(e) =>
                        setRows((prev) =>
                          prev.map((r) => (r.key === row.key ? { ...r, notes: e.target.value } : r)),
                        )
                      }
                      className="h-9 text-xs"
                    />
                  </div>
                  {rows.length > 1 ? (
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      onClick={() => setRows((prev) => prev.filter((_, i) => i !== idx))}
                      title="Hapus baris"
                      aria-label="Hapus baris"
                    >
                      <Trash2 className="h-4 w-4 text-slate-400 hover:text-rose-600" />
                    </Button>
                  ) : null}
                </div>
              </div>
            ))}
          </div>

          <div className="flex justify-end gap-2 border-t border-slate-200 pt-4">
            <Link href="/inbound/list">
              <Button type="button" variant="outline">
                Batal
              </Button>
            </Link>
            <Button type="submit" disabled={submitMutation.isPending}>
              {submitMutation.isPending ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <RotateCcw className="h-4 w-4" />
              )}
              Simpan Retur
            </Button>
          </div>
        </div>
      </form>
    </div>
  );
}
