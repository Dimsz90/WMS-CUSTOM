'use client';

import * as React from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { ColumnDef } from '@tanstack/react-table';
import { AlertTriangle, CheckCircle2, Loader2, Plus, ShieldAlert } from 'lucide-react';
import { toast } from 'sonner';
import {
  InvoiceMatchStatusEnum,
  type InvoiceMatchStatusValue,
  type PaymentStatusValue,
} from '@wms/shared';
import { DataTable } from '@/components/shared/data-table';
import { ReferenceLink } from '@/components/shared/reference-link';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { SearchableSelect } from '@/components/ui/searchable-select';
import { Select } from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { useAuth } from '@/hooks/use-auth';
import { apiClient, ApiError } from '@/lib/api-client';
import { formatCurrencyIDR, formatDateTimeID } from '@/lib/utils';

interface SupplierInvoiceRecord {
  id: string;
  invoiceNumber: string;
  invoiceAmount: string | number;
  matchStatus: InvoiceMatchStatusValue;
  paymentStatus: PaymentStatusValue;
  notes: string | null;
  createdAt: string;
  purchase: {
    id: string;
    poNumber: string;
    supplier: { code: string; name: string };
  };
  goodsReceipt: {
    id: string;
    grnNumber: string;
    inspectionStatus: string;
  };
}

const MATCH_BADGE: Record<InvoiceMatchStatusValue, 'success' | 'destructive' | 'warning'> = {
  MATCHED: 'success',
  DISCREPANCY: 'destructive',
  APPROVED_OVERRIDE: 'warning',
};

const PAY_BADGE: Record<PaymentStatusValue, 'default' | 'warning' | 'success'> = {
  UNPAID: 'default',
  PARTIAL: 'warning',
  PAID: 'success',
};

export default function SupplierInvoicesPage() {
  const queryClient = useQueryClient();
  const { hasPermission } = useAuth();
  const canCreate = hasPermission('finance.invoice:create');
  const canOverride = hasPermission('finance.invoice:update');

  const [page, setPage] = React.useState(1);
  const limit = 20;
  const [search, setSearch] = React.useState('');
  const [matchFilter, setMatchFilter] = React.useState('');

  React.useEffect(() => {
    const q = new URLSearchParams(window.location.search).get('search');
    if (q) setSearch(q);
  }, []);

  const [createOpen, setCreateOpen] = React.useState(false);
  const [invoiceNumber, setInvoiceNumber] = React.useState('');
  const [purchaseId, setPurchaseId] = React.useState('');
  const [grnId, setGrnId] = React.useState('');
  const [invoiceAmount, setInvoiceAmount] = React.useState(0);

  const [overrideInv, setOverrideInv] = React.useState<SupplierInvoiceRecord | null>(null);
  const [overrideNotes, setOverrideNotes] = React.useState('');

  const listQuery = useQuery({
    queryKey: ['supplier-invoices', { page, limit, search, matchFilter }],
    queryFn: () =>
      apiClient.getPaginated<SupplierInvoiceRecord>('/supplier-invoices', {
        page,
        limit,
        search: search || undefined,
        matchStatus: matchFilter || undefined,
      }),
  });

  const posQuery = useQuery({
    queryKey: ['purchases', 'for-invoice'],
    queryFn: () =>
      apiClient.getPaginated<{
        id: string;
        poNumber: string;
        supplier: { name: string };
        goodsReceipts?: Array<{ id: string; grnNumber: string; inspectionStatus: string }>;
      }>('/purchases', { page: 1, limit: 100 }),
    enabled: createOpen,
  });

  const selectedPoForInv = React.useMemo(
    () => (posQuery.data?.data ?? []).find((p) => p.id === purchaseId) ?? null,
    [posQuery.data, purchaseId],
  );

  const createMutation = useMutation({
    mutationFn: () =>
      apiClient.post<SupplierInvoiceRecord>('/supplier-invoices', {
        invoiceNumber,
        purchaseId,
        grnId,
        invoiceAmount,
      }),
    onSuccess: () => {
      toast.success('Supplier Invoice dicatat & hasil 3-Way Match dihitung oleh server.');
      queryClient.invalidateQueries({ queryKey: ['supplier-invoices'] });
      setCreateOpen(false);
    },
    onError: (err) => toast.error(err instanceof ApiError ? err.message : 'Gagal membuat invoice.'),
  });

  const overrideMutation = useMutation({
    mutationFn: () =>
      apiClient.post(`/supplier-invoices/${overrideInv!.id}/override`, {
        notes: overrideNotes,
      }),
    onSuccess: () => {
      toast.success('Discrepancy invoice berhasil di-override (APPROVED_OVERRIDE).');
      queryClient.invalidateQueries({ queryKey: ['supplier-invoices'] });
      setOverrideInv(null);
      setOverrideNotes('');
    },
    onError: (err) => toast.error(err instanceof ApiError ? err.message : 'Gagal melakukan override.'),
  });

  const markPaidMutation = useMutation({
    mutationFn: (id: string) => apiClient.patch(`/supplier-invoices/${id}/payment`, { paymentStatus: 'PAID' }),
    onSuccess: () => {
      toast.success('Status pembayaran diperbarui menjadi PAID.');
      queryClient.invalidateQueries({ queryKey: ['supplier-invoices'] });
    },
    onError: (err) => toast.error(err instanceof ApiError ? err.message : 'Gagal memperbarui pembayaran.'),
  });

  const columns: ColumnDef<SupplierInvoiceRecord>[] = [
    {
      accessorKey: 'invoiceNumber',
      header: 'No. Invoice',
      cell: ({ row }) => (
        <div>
          <p className="font-mono font-semibold text-slate-900">{row.original.invoiceNumber}</p>
          <p className="text-xs text-slate-500">{formatDateTimeID(row.original.createdAt)}</p>
        </div>
      ),
    },
    {
      id: 'refs',
      header: 'PO & GRN',
      cell: ({ row }) => (
        <div>
          <div className="flex flex-wrap items-center gap-1.5 text-xs">
            <ReferenceLink
              referenceId={row.original.purchase.poNumber}
              referenceType="PURCHASE"
              targetId={row.original.purchase.id}
              className="text-xs"
            />
            <span className="text-slate-400">/</span>
            <ReferenceLink
              referenceId={row.original.goodsReceipt.grnNumber}
              referenceType="GOODS_RECEIPT"
              targetId={row.original.goodsReceipt.id}
              className="text-xs"
            />
          </div>
          <p className="text-xs text-slate-500">{row.original.purchase.supplier.name}</p>
        </div>
      ),
    },
    {
      accessorKey: 'invoiceAmount',
      header: 'Nominal Invoice',
      cell: ({ row }) => (
        <span className="font-semibold text-slate-900">{formatCurrencyIDR(row.original.invoiceAmount)}</span>
      ),
    },
    {
      accessorKey: 'matchStatus',
      header: '3-Way Match',
      cell: ({ row }) => (
        <div className="space-y-1">
          <Badge variant={MATCH_BADGE[row.original.matchStatus]}>
            {row.original.matchStatus === 'DISCREPANCY' ? (
              <AlertTriangle className="mr-1 h-3 w-3" />
            ) : null}
            {row.original.matchStatus}
          </Badge>
          {row.original.notes ? <p className="max-w-xs truncate text-xs text-slate-500">{row.original.notes}</p> : null}
        </div>
      ),
    },
    {
      accessorKey: 'paymentStatus',
      header: 'Pembayaran',
      cell: ({ row }) => <Badge variant={PAY_BADGE[row.original.paymentStatus]}>{row.original.paymentStatus}</Badge>,
    },
    {
      id: 'actions',
      header: 'Aksi',
      cell: ({ row }) => (
        <div className="flex items-center gap-1.5">
          {canOverride && row.original.matchStatus === 'DISCREPANCY' ? (
            <Button size="sm" variant="outline" onClick={() => setOverrideInv(row.original)}>
              <ShieldAlert className="h-3.5 w-3.5 text-amber-600" />
              Override
            </Button>
          ) : null}
          {canOverride &&
          row.original.matchStatus !== 'DISCREPANCY' &&
          row.original.paymentStatus !== 'PAID' ? (
            <Button size="sm" onClick={() => markPaidMutation.mutate(row.original.id)}>
              <CheckCircle2 className="h-3.5 w-3.5" />
              Tandai Lunas
            </Button>
          ) : null}
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Three-Way Matching (Supplier Invoices)</h1>
          <p className="text-sm text-slate-500">
            Validasi otomatis kesesuaian PO vs GRN vs Invoice serta persetujuan override selisih oleh Finance.
          </p>
        </div>
        {canCreate ? (
          <Button onClick={() => setCreateOpen(true)}>
            <Plus className="h-4 w-4" />
            Catat Invoice Supplier
          </Button>
        ) : null}
      </div>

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
        searchPlaceholder="Cari No. Invoice, PO, atau GRN..."
        page={page}
        onPageChange={setPage}
        filters={
          <Select
            value={matchFilter}
            onChange={(e) => {
              setMatchFilter(e.target.value);
              setPage(1);
            }}
            className="w-48"
          >
            <option value="">Semua Status Match</option>
            {InvoiceMatchStatusEnum.options.map((m) => (
              <option key={m} value={m}>
                {m}
              </option>
            ))}
          </Select>
        }
      />

      {/* Modal Catat Invoice */}
      <Dialog open={createOpen} onOpenChange={setCreateOpen} title="Catat Supplier Invoice">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            createMutation.mutate();
          }}
          className="space-y-4"
        >
          <div>
            <Label>Nomor Invoice</Label>
            <Input value={invoiceNumber} onChange={(e) => setInvoiceNumber(e.target.value)} required />
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <Label>Purchase Order (PO)</Label>
              <SearchableSelect
                value={purchaseId}
                onChange={(val) => {
                  setPurchaseId(val);
                  setGrnId('');
                }}
                placeholder="Pilih PO..."
                searchPlaceholder="Cari No. PO atau vendor..."
                required
                options={(posQuery.data?.data ?? []).map((po) => ({
                  value: po.id,
                  label: `${po.poNumber} — ${po.supplier.name}`,
                }))}
              />
            </div>
            <div>
              <Label>Goods Receipt (GRN)</Label>
              <SearchableSelect
                value={grnId}
                onChange={setGrnId}
                placeholder="Pilih GRN..."
                searchPlaceholder="Cari No. GRN..."
                required
                options={(selectedPoForInv?.goodsReceipts ?? []).map((grn) => ({
                  value: grn.id,
                  label: grn.grnNumber,
                  sublabel: `Status: ${grn.inspectionStatus}`,
                }))}
              />
            </div>
          </div>
          <div>
            <Label>Nominal Tagihan Invoice (IDR)</Label>
            <Input
              type="number"
              min="1"
              step="any"
              value={invoiceAmount}
              onChange={(e) => setInvoiceAmount(Number(e.target.value))}
              required
            />
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setCreateOpen(false)}>
              Batal
            </Button>
            <Button type="submit" disabled={createMutation.isPending}>
              {createMutation.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
              Simpan & Cek 3-Way Match
            </Button>
          </div>
        </form>
      </Dialog>

      {/* Modal Override Discrepancy */}
      <Dialog
        open={Boolean(overrideInv)}
        onOpenChange={(open) => {
          if (!open) setOverrideInv(null);
        }}
        title={`Override Discrepancy — ${overrideInv?.invoiceNumber ?? ''}`}
        description="Hanya role Finance / Super Admin sesuai approval_matrices yang dapat menyetujui override."
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            overrideMutation.mutate();
          }}
          className="space-y-4"
        >
          <div>
            <Label>Alasan Persetujuan Override</Label>
            <Textarea
              value={overrideNotes}
              onChange={(e) => setOverrideNotes(e.target.value)}
              placeholder="Contoh: Selisih biaya kirim disetujui sesuai addendum..."
              required
            />
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setOverrideInv(null)}>
              Batal
            </Button>
            <Button type="submit" disabled={overrideMutation.isPending}>
              {overrideMutation.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
              Setujui Override
            </Button>
          </div>
        </form>
      </Dialog>
    </div>
  );
}
