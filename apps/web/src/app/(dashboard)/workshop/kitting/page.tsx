'use client';

import * as React from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Hammer, Loader2, Plus, Save, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { PageHeader } from '@/components/shared/page-header';
import { AsyncSearchableSelect } from '@/components/ui/async-searchable-select';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useAuth } from '@/hooks/use-auth';
import { apiClient, ApiError } from '@/lib/api-client';
import { formatCurrencyIDR, formatDateTimeID, formatNumberID } from '@/lib/utils';

interface BomResponse {
  kit: { id: string; sku: string; name: string; avgCost: string | number };
  estimatedKitUnitCost: number;
  components: Array<{
    id: string;
    componentItemId: string;
    qtyPerKit: number;
    notes: string | null;
    componentItem: {
      id: string;
      sku: string;
      name: string;
      uomCode: string;
      avgCost: number;
      availableQty: number;
    };
  }>;
}

interface KitAssemblyRow {
  id: string;
  assemblyNumber: string;
  qtyAssembled: string | number;
  unitCost: string | number;
  createdAt: string;
  kitItem: { sku: string; name: string; uom: { code: string } };
  targetBin: { code: string; warehouse: { code: string } };
}

export default function KittingBomPage() {
  const queryClient = useQueryClient();
  const { hasPermission } = useAuth();
  const canEditBom = hasPermission('master.item:update');
  const canAssemble = hasPermission('inventory:create');

  const [kitItemId, setKitItemId] = React.useState('');
  const [bomRows, setBomRows] = React.useState<
    Array<{ key: string; componentItemId: string; label: string; qtyPerKit: number }>
  >([]);

  const [targetBinId, setTargetBinId] = React.useState('');
  const [qtyToAssemble, setQtyToAssemble] = React.useState('1');

  const bomQuery = useQuery({
    queryKey: ['kitting-bom', kitItemId],
    queryFn: () => apiClient.get<BomResponse>(`/kitting/boms/${kitItemId}`),
    enabled: Boolean(kitItemId),
  });

  React.useEffect(() => {
    if (!bomQuery.data) return;
    setBomRows(
      bomQuery.data.components.map((c) => ({
        key: c.id,
        componentItemId: c.componentItemId,
        label: `${c.componentItem.sku} — ${c.componentItem.name}`,
        qtyPerKit: c.qtyPerKit,
      })),
    );
  }, [bomQuery.data]);

  const assembliesQuery = useQuery({
    queryKey: ['kit-assemblies'],
    queryFn: () => apiClient.get<KitAssemblyRow[]>('/kitting/assemblies'),
  });

  const saveBomMutation = useMutation({
    mutationFn: () =>
      apiClient.put(`/kitting/boms/${kitItemId}`, {
        components: bomRows
          .filter((r) => r.componentItemId && r.qtyPerKit > 0)
          .map(({ componentItemId, qtyPerKit }) => ({ componentItemId, qtyPerKit })),
      }),
    onSuccess: () => {
      toast.success('BOM disimpan.');
      queryClient.invalidateQueries({ queryKey: ['kitting-bom', kitItemId] });
    },
    onError: (err) => toast.error(err instanceof ApiError ? err.message : 'Gagal menyimpan BOM.'),
  });

  const assembleMutation = useMutation({
    mutationFn: () =>
      apiClient.post('/kitting/assemble', {
        kitItemId,
        targetBinId,
        qtyToAssemble: Number(qtyToAssemble) || 1,
      }),
    onSuccess: () => {
      toast.success('Perakitan kit selesai.');
      queryClient.invalidateQueries({ queryKey: ['kit-assemblies'] });
      queryClient.invalidateQueries({ queryKey: ['kitting-bom', kitItemId] });
      queryClient.invalidateQueries({ queryKey: ['stock-balances'] });
    },
    onError: (err) => toast.error(err instanceof ApiError ? err.message : 'Gagal merakit kit.'),
  });

  return (
    <div className="space-y-4">
      <PageHeader title="Kitting / BOM" />

      <div className="grid gap-4 lg:grid-cols-12">
        <div className="space-y-4 rounded-lg border border-slate-200 bg-white p-4 lg:col-span-7">
          <div>
            <Label>Pilih Item Kit / Paket</Label>
            <AsyncSearchableSelect<{ id: string; sku: string; name: string }>
              value={kitItemId}
              onChange={(v) => setKitItemId(v)}
              endpoint="/items"
              placeholder="Cari item kit..."
              mapOption={(i) => ({ value: i.id, label: `${i.sku} — ${i.name}` })}
            />
          </div>

          {kitItemId ? (
            <>
              <div className="flex items-center justify-between border-t border-slate-200 pt-3">
                <div>
                  <p className="text-sm font-semibold text-slate-900">Komponen BOM</p>
                  {bomQuery.data ? (
                    <p className="text-xs text-slate-500">
                      Estimasi HPP kit: {formatCurrencyIDR(bomQuery.data.estimatedKitUnitCost)}
                    </p>
                  ) : null}
                </div>
                {canEditBom ? (
                  <div className="flex gap-1.5">
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() =>
                        setBomRows((p) => [
                          ...p,
                          { key: String(Date.now()), componentItemId: '', label: '', qtyPerKit: 1 },
                        ])
                      }
                    >
                      <Plus className="h-3.5 w-3.5" />
                      Komponen
                    </Button>
                    <Button
                      size="sm"
                      onClick={() => saveBomMutation.mutate()}
                      disabled={saveBomMutation.isPending}
                    >
                      {saveBomMutation.isPending ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Save className="h-3.5 w-3.5" />
                      )}
                      Simpan BOM
                    </Button>
                  </div>
                ) : null}
              </div>

              <div className="space-y-2">
                {bomRows.length === 0 ? (
                  <p className="py-4 text-center text-xs text-slate-500">Belum ada komponen.</p>
                ) : (
                  bomRows.map((row, idx) => (
                    <div key={row.key} className="grid gap-2 sm:grid-cols-12 sm:items-end">
                      <div className="sm:col-span-8">
                        <Label>Komponen</Label>
                        <AsyncSearchableSelect<{ id: string; sku: string; name: string }>
                          value={row.componentItemId}
                          initialLabel={row.label || undefined}
                          onChange={(v, it) =>
                            setBomRows((p) =>
                              p.map((r) =>
                                r.key === row.key
                                  ? { ...r, componentItemId: v, label: it ? `${it.sku} — ${it.name}` : '' }
                                  : r,
                              ),
                            )
                          }
                          endpoint="/items"
                          placeholder="Pilih komponen..."
                          mapOption={(i) => ({ value: i.id, label: `${i.sku} — ${i.name}` })}
                        />
                      </div>
                      <div className="flex items-end gap-1 sm:col-span-4">
                        <div className="flex-1">
                          <Label>Qty / Kit</Label>
                          <Input
                            type="number"
                            min="0.001"
                            step="any"
                            value={row.qtyPerKit}
                            onChange={(e) =>
                              setBomRows((p) =>
                                p.map((r) =>
                                  r.key === row.key ? { ...r, qtyPerKit: Number(e.target.value) } : r,
                                ),
                              )
                            }
                          />
                        </div>
                        {canEditBom ? (
                          <Button
                            variant="ghost"
                            size="icon"
                            onClick={() => setBomRows((p) => p.filter((_, i) => i !== idx))}
                          >
                            <Trash2 className="h-3.5 w-3.5 text-slate-400" />
                          </Button>
                        ) : null}
                      </div>
                    </div>
                  ))
                )}
              </div>

              {canAssemble && (bomQuery.data?.components.length ?? 0) > 0 ? (
                <div className="space-y-3 border-t border-slate-200 pt-3">
                  <p className="text-sm font-semibold text-slate-900">Rakit Kit</p>
                  <div className="grid gap-3 sm:grid-cols-3 sm:items-end">
                    <div>
                      <Label>Bin Tujuan Kit *</Label>
                      <AsyncSearchableSelect<{ id: string; code: string; warehouse: { code: string } }>
                        value={targetBinId}
                        onChange={(v) => setTargetBinId(v)}
                        endpoint="/warehouse-bins"
                        placeholder="Pilih bin..."
                        mapOption={(b) => ({ value: b.id, label: `${b.warehouse.code}/${b.code}` })}
                      />
                    </div>
                    <div>
                      <Label>Jumlah Kit *</Label>
                      <Input
                        type="number"
                        min="1"
                        value={qtyToAssemble}
                        onChange={(e) => setQtyToAssemble(e.target.value)}
                      />
                    </div>
                    <Button
                      onClick={() => assembleMutation.mutate()}
                      disabled={!targetBinId || assembleMutation.isPending}
                    >
                      {assembleMutation.isPending ? (
                        <Loader2 className="h-4 w-4 animate-spin" />
                      ) : (
                        <Hammer className="h-4 w-4" />
                      )}
                      Rakit
                    </Button>
                  </div>
                </div>
              ) : null}
            </>
          ) : null}
        </div>

        <div className="rounded-lg border border-slate-200 bg-white p-4 lg:col-span-5">
          <h2 className="mb-3 text-sm font-semibold text-slate-900">Riwayat Perakitan</h2>
          {(assembliesQuery.data ?? []).length === 0 ? (
            <p className="py-6 text-center text-xs text-slate-500">Belum ada perakitan.</p>
          ) : (
            <div className="divide-y divide-slate-200">
              {(assembliesQuery.data ?? []).map((a) => (
                <div key={a.id} className="py-2.5 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono font-semibold text-slate-900">{a.assemblyNumber}</span>
                    <span className="text-slate-500">{formatDateTimeID(a.createdAt)}</span>
                  </div>
                  <p className="mt-0.5 text-slate-700">
                    {a.kitItem.sku} — {a.kitItem.name}
                  </p>
                  <p className="mt-0.5 font-mono text-slate-500">
                    {formatNumberID(a.qtyAssembled)} {a.kitItem.uom.code} · {a.targetBin.warehouse.code}/{a.targetBin.code} ·{' '}
                    {formatCurrencyIDR(a.unitCost)}/unit
                  </p>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
