'use client';

import * as React from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Loader2, RefreshCw, ShoppingCart } from 'lucide-react';
import { toast } from 'sonner';
import { PageHeader } from '@/components/shared/page-header';
import { AsyncSearchableSelect } from '@/components/ui/async-searchable-select';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { useAuth } from '@/hooks/use-auth';
import { apiClient, ApiError } from '@/lib/api-client';
import { formatCurrencyIDR, formatNumberID } from '@/lib/utils';

interface ReplenishmentRow {
  itemId: string;
  sku: string;
  name: string;
  uomCode: string;
  minStock: number;
  maxStock: number;
  targetStock: number;
  onHand: number;
  reserved: number;
  available: number;
  onOrder: number;
  projectedStock: number;
  suggestedQty: number;
  estimatedCost: number;
  preferredSupplierId: string | null;
  preferredSupplierName: string | null;
}

export default function ReplenishmentPage() {
  const queryClient = useQueryClient();
  const { hasPermission } = useAuth();
  const canCreate = hasPermission('purchasing:create');

  const [selected, setSelected] = React.useState<Record<string, boolean>>({});
  const [qtyEdits, setQtyEdits] = React.useState<Record<string, number>>({});
  const [supplierEdits, setSupplierEdits] = React.useState<Record<string, string>>({});

  const suggestionsQuery = useQuery({
    queryKey: ['replenishment-suggestions'],
    queryFn: () => apiClient.get<ReplenishmentRow[]>('/replenishment/suggestions'),
  });

  const rows = suggestionsQuery.data ?? [];

  const createPoMutation = useMutation({
    mutationFn: () => {
      const items = rows
        .filter((r) => selected[r.itemId])
        .map((r) => ({
          itemId: r.itemId,
          supplierId: supplierEdits[r.itemId] || r.preferredSupplierId || '',
          qtyOrdered: qtyEdits[r.itemId] ?? r.suggestedQty,
          unitPrice: r.suggestedQty > 0 ? Math.round(r.estimatedCost / r.suggestedQty) : 0,
        }));
      if (items.length === 0) throw new Error('Pilih minimal 1 item.');
      if (items.some((i) => !i.supplierId)) throw new Error('Setiap item terpilih wajib memiliki supplier.');
      return apiClient.post('/replenishment/create-po', { poType: 'LOCAL', items });
    },
    onSuccess: () => {
      toast.success('Draft PO dibuat.');
      setSelected({});
      queryClient.invalidateQueries({ queryKey: ['replenishment-suggestions'] });
      queryClient.invalidateQueries({ queryKey: ['purchases'] });
    },
    onError: (err) =>
      toast.error(err instanceof ApiError ? err.message : err instanceof Error ? err.message : 'Gagal membuat PO.'),
  });

  const selectedCount = Object.values(selected).filter(Boolean).length;

  return (
    <div className="space-y-4">
      <PageHeader
        title="Replenishment (Min/Max)"
        actions={
          <>
            <Button variant="outline" size="sm" onClick={() => suggestionsQuery.refetch()}>
              <RefreshCw className="h-3.5 w-3.5" />
              Muat Ulang
            </Button>
            {canCreate ? (
              <Button
                size="sm"
                onClick={() => createPoMutation.mutate()}
                disabled={selectedCount === 0 || createPoMutation.isPending}
              >
                {createPoMutation.isPending ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <ShoppingCart className="h-4 w-4" />
                )}
                Buat Draft PO ({selectedCount})
              </Button>
            ) : null}
          </>
        }
      />

      <div className="overflow-hidden rounded-lg border border-slate-200 bg-white">
        {suggestionsQuery.isLoading ? (
          <div className="flex justify-center py-10">
            <Loader2 className="h-5 w-5 animate-spin text-slate-400" />
          </div>
        ) : rows.length === 0 ? (
          <p className="py-10 text-center text-sm text-slate-500">
            Tidak ada item di bawah batas stok minimum.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 bg-slate-50 font-medium text-slate-600">
                <tr>
                  <th className="w-10 px-3 py-2.5" />
                  <th className="px-3 py-2.5">Item</th>
                  <th className="px-3 py-2.5 text-right">Tersedia</th>
                  <th className="px-3 py-2.5 text-right">On Order</th>
                  <th className="px-3 py-2.5 text-right">Min / Target</th>
                  <th className="px-3 py-2.5 text-right">Qty Order</th>
                  <th className="px-3 py-2.5">Supplier</th>
                  <th className="px-3 py-2.5 text-right">Estimasi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {rows.map((r) => {
                  const qty = qtyEdits[r.itemId] ?? r.suggestedQty;
                  const supId = supplierEdits[r.itemId] ?? r.preferredSupplierId ?? '';
                  return (
                    <tr key={r.itemId} className="hover:bg-slate-50">
                      <td className="px-3 py-2.5">
                        <input
                          type="checkbox"
                          checked={Boolean(selected[r.itemId])}
                          onChange={(e) =>
                            setSelected((p) => ({ ...p, [r.itemId]: e.target.checked }))
                          }
                          className="h-4 w-4 rounded border-slate-300"
                        />
                      </td>
                      <td className="px-3 py-2.5">
                        <p className="font-mono font-semibold text-slate-900">{r.sku}</p>
                        <p className="text-slate-600">{r.name}</p>
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono tabular-nums text-rose-700">
                        {formatNumberID(r.available)} {r.uomCode}
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono tabular-nums text-slate-600">
                        {formatNumberID(r.onOrder)}
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono tabular-nums text-slate-600">
                        {formatNumberID(r.minStock)} / {formatNumberID(r.targetStock)}
                      </td>
                      <td className="px-3 py-2.5 text-right">
                        <Input
                          type="number"
                          min="1"
                          value={qty}
                          onChange={(e) =>
                            setQtyEdits((p) => ({ ...p, [r.itemId]: Number(e.target.value) }))
                          }
                          className="ml-auto h-8 w-24 text-right text-xs"
                        />
                      </td>
                      <td className="min-w-[200px] px-3 py-2.5">
                        <AsyncSearchableSelect<{ id: string; code: string; name: string }>
                          value={supId}
                          initialLabel={r.preferredSupplierName ?? undefined}
                          onChange={(v) => setSupplierEdits((p) => ({ ...p, [r.itemId]: v }))}
                          endpoint="/vendors"
                          placeholder="Pilih supplier..."
                          mapOption={(v) => ({ value: v.id, label: `${v.code} — ${v.name}` })}
                        />
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono tabular-nums text-slate-800">
                        {formatCurrencyIDR(r.estimatedCost)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
