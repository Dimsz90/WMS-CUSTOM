'use client';

import * as React from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { ColumnDef } from '@tanstack/react-table';
import { Check, Loader2, Plus, ReceiptText, Trash2, Truck } from 'lucide-react';
import { toast } from 'sonner';
import { VendorRmaStatusEnum, type VendorRmaStatusValue } from '@wms/shared';
import { DataTable } from '@/components/shared/data-table';
import { PageHeader } from '@/components/shared/page-header';
import { AsyncSearchableSelect } from '@/components/ui/async-searchable-select';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select } from '@/components/ui/select';
import { useAuth } from '@/hooks/use-auth';
import { apiClient, ApiError } from '@/lib/api-client';
import { formatCurrencyIDR, formatDateTimeID, formatNumberID } from '@/lib/utils';

interface VendorRmaRecord {
  id: string;
  rmaNumber: string;
  status: VendorRmaStatusValue;
  reason: string;
  creditNoteNumber: string | null;
  creditAmount: string | number | null;
  createdAt: string;
  vendor: { id: string; code: string; name: string };
  items: Array<{
    id: string;
    qty: string | number;
    unitCost: string | number;
    batchNo: string;
    item: { sku: string; name: string };
    bin: { code: string; warehouse: { code: string } };
  }>;
}

const RMA_BADGE: Record<VendorRmaStatusValue, 'secondary' | 'default' | 'warning' | 'success' | 'destructive'> = {
  DRAFT: 'secondary',
  APPROVED: 'default',
  SHIPPED: 'warning',
  CREDITED: 'success',
  CANCELLED: 'destructive',
};

export default function VendorRmaPage() {
  const queryClient = useQueryClient();
  const { hasPermission } = useAuth();
  const canCreate = hasPermission('purchasing:create');
  const canUpdate = hasPermission('purchasing:update');

  const [page, setPage] = React.useState(1);
  const [search, setSearch] = React.useState('');
  const [statusFilter, setStatusFilter] = React.useState('');

  const [createOpen, setCreateOpen] = React.useState(false);
  const [vendorId, setVendorId] = React.useState('');
  const [reason, setReason] = React.useState('');
  const [lines, setLines] = React.useState<Array<{ key: string; itemId: string; binId: string; batchNo: string; qty: number }>>([
    { key: '1', itemId: '', binId: '', batchNo: '', qty: 1 },
  ]);

  const [creditRma, setCreditRma] = React.useState<VendorRmaRecord | null>(null);
  const [creditNoteNumber, setCreditNoteNumber] = React.useState('');
  const [creditAmount, setCreditAmount] = React.useState('');

  const listQuery = useQuery({
    queryKey: ['vendor-rmas', { page, search, statusFilter }],
    queryFn: () =>
      apiClient.getPaginated<VendorRmaRecord>('/vendor-rmas', {
        page,
        limit: 20,
        search: search || undefined,
        status: statusFilter || undefined,
      }),
  });

  const createMutation = useMutation({
    mutationFn: () =>
      apiClient.post('/vendor-rmas', {
        vendorId,
        reason,
        items: lines
          .filter((l) => l.itemId && l.binId && l.qty > 0)
          .map(({ itemId, binId, batchNo, qty }) => ({ itemId, binId, batchNo, qty })),
      }),
    onSuccess: () => {
      toast.success('RMA dibuat.');
      queryClient.invalidateQueries({ queryKey: ['vendor-rmas'] });
      setCreateOpen(false);
      setVendorId('');
      setReason('');
      setLines([{ key: String(Date.now()), itemId: '', binId: '', batchNo: '', qty: 1 }]);
    },
    onError: (err) => toast.error(err instanceof ApiError ? err.message : 'Gagal membuat RMA.'),
  });

  const approveMutation = useMutation({
    mutationFn: (id: string) => apiClient.post(`/vendor-rmas/${id}/approve`),
    onSuccess: () => {
      toast.success('RMA disetujui.');
      queryClient.invalidateQueries({ queryKey: ['vendor-rmas'] });
    },
    onError: (err) => toast.error(err instanceof ApiError ? err.message : 'Gagal menyetujui RMA.'),
  });

  const shipMutation = useMutation({
    mutationFn: (id: string) => apiClient.post(`/vendor-rmas/${id}/ship`),
    onSuccess: () => {
      toast.success('RMA dikirim & stok dipotong.');
      queryClient.invalidateQueries({ queryKey: ['vendor-rmas'] });
      queryClient.invalidateQueries({ queryKey: ['stock-balances'] });
    },
    onError: (err) => toast.error(err instanceof ApiError ? err.message : 'Gagal mengirim RMA.'),
  });

  const creditMutation = useMutation({
    mutationFn: () =>
      apiClient.post(`/vendor-rmas/${creditRma!.id}/credit`, {
        creditNoteNumber,
        creditAmount: Number(creditAmount) || 0,
      }),
    onSuccess: () => {
      toast.success('Nota kredit dicatat.');
      queryClient.invalidateQueries({ queryKey: ['vendor-rmas'] });
      setCreditRma(null);
      setCreditNoteNumber('');
      setCreditAmount('');
    },
    onError: (err) => toast.error(err instanceof ApiError ? err.message : 'Gagal mencatat kredit.'),
  });

  const columns: ColumnDef<VendorRmaRecord>[] = [
    {
      accessorKey: 'rmaNumber',
      header: 'No. RMA',
      cell: ({ row }) => (
        <div>
          <p className="font-mono font-semibold text-slate-900">{row.original.rmaNumber}</p>
          <p className="text-xs text-slate-500">{formatDateTimeID(row.original.createdAt)}</p>
        </div>
      ),
    },
    {
      id: 'vendor',
      header: 'Vendor',
      cell: ({ row }) => (
        <div className="text-xs">
          <p className="font-medium text-slate-900">{row.original.vendor.name}</p>
          <p className="truncate text-slate-500">{row.original.reason}</p>
        </div>
      ),
    },
    {
      id: 'qty',
      header: 'Item',
      cell: ({ row }) => (
        <span className="font-mono text-xs tabular-nums">
          {row.original.items.length} item (
          {formatNumberID(row.original.items.reduce((s, i) => s + Number(i.qty), 0))} qty)
        </span>
      ),
    },
    {
      id: 'credit',
      header: 'Nota Kredit',
      cell: ({ row }) =>
        row.original.creditNoteNumber ? (
          <div className="font-mono text-xs">
            <p className="font-medium text-slate-900">{row.original.creditNoteNumber}</p>
            <p className="text-emerald-700">{formatCurrencyIDR(row.original.creditAmount ?? 0)}</p>
          </div>
        ) : (
          <span className="text-xs text-slate-400">—</span>
        ),
    },
    {
      accessorKey: 'status',
      header: 'Status',
      cell: ({ row }) => <Badge variant={RMA_BADGE[row.original.status]}>{row.original.status}</Badge>,
    },
    {
      id: 'actions',
      header: 'Aksi',
      cell: ({ row }) => (
        <div className="flex items-center gap-1.5">
          {canUpdate && row.original.status === 'DRAFT' ? (
            <Button size="sm" variant="outline" onClick={() => approveMutation.mutate(row.original.id)}>
              <Check className="h-3.5 w-3.5" />
              Setujui
            </Button>
          ) : null}
          {canUpdate && row.original.status === 'APPROVED' ? (
            <Button size="sm" onClick={() => shipMutation.mutate(row.original.id)}>
              <Truck className="h-3.5 w-3.5" />
              Kirim
            </Button>
          ) : null}
          {canUpdate && row.original.status === 'SHIPPED' ? (
            <Button
              size="sm"
              variant="outline"
              onClick={() => {
                const est = row.original.items.reduce(
                  (s, i) => s + Number(i.qty) * Number(i.unitCost),
                  0,
                );
                setCreditRma(row.original);
                setCreditAmount(String(Math.round(est)));
              }}
            >
              <ReceiptText className="h-3.5 w-3.5" />
              Nota Kredit
            </Button>
          ) : null}
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-4">
      <PageHeader
        title="RMA Vendor"
        actions={
          canCreate ? (
            <Button size="sm" onClick={() => setCreateOpen(true)}>
              <Plus className="h-4 w-4" />
              Buat RMA
            </Button>
          ) : null
        }
      />

      <DataTable
        columns={columns}
        data={listQuery.data?.data ?? []}
        meta={listQuery.data?.meta}
        isLoading={listQuery.isLoading}
        isError={listQuery.isError}
        onRetry={() => listQuery.refetch()}
        search={search}
        onSearchChange={(v) => {
          setSearch(v);
          setPage(1);
        }}
        searchPlaceholder="Cari No. RMA, vendor, nota kredit..."
        page={page}
        onPageChange={setPage}
        filters={
          <Select
            value={statusFilter}
            onChange={(e) => {
              setStatusFilter(e.target.value);
              setPage(1);
            }}
            className="w-36"
          >
            <option value="">Semua Status</option>
            {VendorRmaStatusEnum.options.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </Select>
        }
      />

      <Dialog open={createOpen} onOpenChange={setCreateOpen} title="Buat RMA Vendor" maxWidthClassName="max-w-2xl">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            createMutation.mutate();
          }}
          className="space-y-4"
        >
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <Label>Vendor *</Label>
              <AsyncSearchableSelect<{ id: string; code: string; name: string }>
                value={vendorId}
                onChange={(v) => setVendorId(v)}
                endpoint="/vendors"
                placeholder="Pilih vendor..."
                required
                mapOption={(v) => ({ value: v.id, label: `${v.code} — ${v.name}` })}
              />
            </div>
            <div>
              <Label>Alasan Retur *</Label>
              <Input value={reason} onChange={(e) => setReason(e.target.value)} required placeholder="Barang cacat / salah kirim" />
            </div>
          </div>

          <div className="space-y-2 border-t border-slate-200 pt-3">
            <div className="flex items-center justify-between">
              <p className="text-sm font-medium text-slate-900">Item Retur</p>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() =>
                  setLines((p) => [...p, { key: String(Date.now()), itemId: '', binId: '', batchNo: '', qty: 1 }])
                }
              >
                <Plus className="h-3.5 w-3.5" />
                Baris
              </Button>
            </div>
            {lines.map((line, idx) => (
              <div key={line.key} className="grid gap-2 sm:grid-cols-12 sm:items-end">
                <div className="sm:col-span-4">
                  <Label>Item *</Label>
                  <AsyncSearchableSelect<{ id: string; sku: string; name: string }>
                    value={line.itemId}
                    onChange={(v) =>
                      setLines((p) => p.map((r) => (r.key === line.key ? { ...r, itemId: v } : r)))
                    }
                    endpoint="/items"
                    placeholder="Pilih item..."
                    required
                    mapOption={(i) => ({ value: i.id, label: `${i.sku} — ${i.name}` })}
                  />
                </div>
                <div className="sm:col-span-4">
                  <Label>Bin Asal *</Label>
                  <AsyncSearchableSelect<{ id: string; code: string; warehouse: { code: string } }>
                    value={line.binId}
                    onChange={(v) =>
                      setLines((p) => p.map((r) => (r.key === line.key ? { ...r, binId: v } : r)))
                    }
                    endpoint="/warehouse-bins"
                    placeholder="Pilih bin..."
                    required
                    mapOption={(b) => ({ value: b.id, label: `${b.warehouse.code}/${b.code}` })}
                  />
                </div>
                <div className="sm:col-span-2">
                  <Label>Batch</Label>
                  <Input
                    value={line.batchNo}
                    onChange={(e) =>
                      setLines((p) => p.map((r) => (r.key === line.key ? { ...r, batchNo: e.target.value } : r)))
                    }
                  />
                </div>
                <div className="flex items-end gap-1 sm:col-span-2">
                  <div className="flex-1">
                    <Label>Qty *</Label>
                    <Input
                      type="number"
                      min="0.001"
                      step="any"
                      value={line.qty}
                      onChange={(e) =>
                        setLines((p) => p.map((r) => (r.key === line.key ? { ...r, qty: Number(e.target.value) } : r)))
                      }
                      required
                    />
                  </div>
                  {lines.length > 1 ? (
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      onClick={() => setLines((p) => p.filter((_, i) => i !== idx))}
                    >
                      <Trash2 className="h-3.5 w-3.5 text-slate-400" />
                    </Button>
                  ) : null}
                </div>
              </div>
            ))}
          </div>

          <div className="flex justify-end gap-2 border-t border-slate-200 pt-3">
            <Button type="button" variant="outline" onClick={() => setCreateOpen(false)}>
              Batal
            </Button>
            <Button type="submit" disabled={createMutation.isPending}>
              {createMutation.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
              Simpan
            </Button>
          </div>
        </form>
      </Dialog>

      <Dialog
        open={Boolean(creditRma)}
        onOpenChange={(open) => {
          if (!open) setCreditRma(null);
        }}
        title={`Nota Kredit · ${creditRma?.rmaNumber ?? ''}`}
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            creditMutation.mutate();
          }}
          className="space-y-4"
        >
          <div>
            <Label>No. Nota Kredit *</Label>
            <Input
              value={creditNoteNumber}
              onChange={(e) => setCreditNoteNumber(e.target.value)}
              placeholder="CN-2026-001"
              required
            />
          </div>
          <div>
            <Label>Nominal Kredit (IDR) *</Label>
            <Input
              type="number"
              min="0"
              value={creditAmount}
              onChange={(e) => setCreditAmount(e.target.value)}
              required
            />
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setCreditRma(null)}>
              Batal
            </Button>
            <Button type="submit" disabled={creditMutation.isPending}>
              {creditMutation.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
              Simpan
            </Button>
          </div>
        </form>
      </Dialog>
    </div>
  );
}
