'use client';

import * as React from 'react';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import type { ColumnDef } from '@tanstack/react-table';
import { Eye, PackageCheck, RotateCcw } from 'lucide-react';
import { DataTable } from '@/components/shared/data-table';
import { PageHeader } from '@/components/shared/page-header';
import { ReferenceLink } from '@/components/shared/reference-link';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { Select } from '@/components/ui/select';
import { useAuth } from '@/hooks/use-auth';
import { apiClient } from '@/lib/api-client';
import { formatDateTimeID, formatNumberID } from '@/lib/utils';

interface InboundMovementLine {
  id: string;
  itemId: string;
  binId: string;
  batchNo: string;
  vinNo: string;
  qty: number;
  itemCondition: 'GOOD' | 'DAMAGED' | 'USED_CORE';
  notes: string | null;
  item: { id: string; sku: string; name: string; itemType: string; uomCode: string } | null;
  bin: { id: string; code: string; warehouse: { id: string; code: string; name: string } } | null;
}

interface InboundMovementRecord {
  id: string;
  movementNumber: string;
  movementKind: 'DIRECT_INBOUND' | 'RETURN';
  sourceType: string;
  sourceRef: string | null;
  receivedDate: string;
  notes: string | null;
  createdAt: string;
  createdByName: string;
  vendor: { id: string; code: string; name: string } | null;
  customer: { id: string; code: string; name: string } | null;
  workOrder: { id: string; woNumber: string } | null;
  itemCount: number;
  totalQty: number;
  items: InboundMovementLine[];
}

const SOURCE_LABELS: Record<string, string> = {
  KEMENHAN: 'Alokasi Kemenhan',
  VENDOR: 'Vendor',
  WORK_ORDER: 'Work Order',
  DELIVERY_ORDER: 'Delivery Order',
  BARRACK: 'Lokasi / Site',
  OTHER: 'Lainnya',
};

const CONDITION_BADGE: Record<string, { label: string; variant: 'success' | 'warning' | 'destructive' }> = {
  GOOD: { label: 'Layak', variant: 'success' },
  USED_CORE: { label: 'Bekas (Core)', variant: 'warning' },
  DAMAGED: { label: 'Rusak', variant: 'destructive' },
};

export default function ListInboundMovementsPage() {
  const { hasPermission } = useAuth();
  const canCreate = hasPermission('receiving:create');

  const [page, setPage] = React.useState(1);
  const [search, setSearch] = React.useState('');
  const [kindFilter, setKindFilter] = React.useState('');
  const [detailRow, setDetailRow] = React.useState<InboundMovementRecord | null>(null);

  React.useEffect(() => {
    const q = new URLSearchParams(window.location.search).get('search');
    if (q) setSearch(q);
  }, []);

  const listQuery = useQuery({
    queryKey: ['inbound-movements', { page, search, kindFilter }],
    queryFn: () =>
      apiClient.getPaginated<InboundMovementRecord>('/inbound-movements', {
        page,
        limit: 20,
        search: search || undefined,
        movementKind: kindFilter || undefined,
      }),
  });

  const columns: ColumnDef<InboundMovementRecord>[] = [
    {
      accessorKey: 'movementNumber',
      header: 'No. Dokumen',
      cell: ({ row }) => (
        <div>
          <p className="font-mono font-semibold text-slate-900">{row.original.movementNumber}</p>
          <p className="text-xs text-slate-500">{formatDateTimeID(row.original.receivedDate)}</p>
        </div>
      ),
    },
    {
      accessorKey: 'movementKind',
      header: 'Jenis',
      cell: ({ row }) =>
        row.original.movementKind === 'RETURN' ? (
          <Badge variant="warning">Retur</Badge>
        ) : (
          <Badge variant="success">Masuk</Badge>
        ),
    },
    {
      id: 'source',
      header: 'Sumber',
      cell: ({ row }) => (
        <div className="text-xs">
          <p className="font-medium text-slate-900">
            {SOURCE_LABELS[row.original.sourceType] ?? row.original.sourceType}
          </p>
          <div className="flex flex-wrap items-center gap-1 text-slate-500">
            {row.original.workOrder ? (
              <ReferenceLink
                referenceId={row.original.workOrder.woNumber}
                referenceType="WORK_ORDER"
                targetId={row.original.workOrder.id}
                className="text-xs"
              />
            ) : null}
            {row.original.vendor ? <span>{row.original.vendor.name}</span> : null}
            {row.original.customer ? <span>{row.original.customer.name}</span> : null}
            {row.original.sourceRef && row.original.sourceRef !== row.original.workOrder?.woNumber ? (
              <>
                {(row.original.workOrder || row.original.vendor || row.original.customer) ? <span>·</span> : null}
                <ReferenceLink referenceId={row.original.sourceRef} className="text-xs" />
              </>
            ) : null}
            {!row.original.workOrder && !row.original.vendor && !row.original.customer && !row.original.sourceRef
              ? '—'
              : null}
          </div>
        </div>
      ),
    },
    {
      id: 'summary',
      header: 'Item',
      cell: ({ row }) => (
        <div className="font-mono text-xs tabular-nums">
          <p className="font-semibold text-slate-900">{formatNumberID(row.original.totalQty)} qty</p>
          <p className="text-slate-500">{row.original.itemCount} SKU</p>
        </div>
      ),
    },
    {
      accessorKey: 'createdByName',
      header: 'Petugas',
      cell: ({ row }) => <span className="text-xs text-slate-700">{row.original.createdByName}</span>,
    },
    {
      id: 'actions',
      header: 'Aksi',
      cell: ({ row }) => (
        <Button variant="outline" size="sm" onClick={() => setDetailRow(row.original)}>
          <Eye className="h-3.5 w-3.5" />
          Detail
        </Button>
      ),
    },
  ];

  return (
    <div className="space-y-4">
      <PageHeader
        title="Retur Masuk"
        actions={
          canCreate ? (
            <>
              <Link href="/receiving">
                <Button variant="outline" size="sm">
                  <PackageCheck className="h-4 w-4" />
                  Penerimaan (GRN)
                </Button>
              </Link>
              <Link href="/inbound/return">
                <Button size="sm">
                  <RotateCcw className="h-4 w-4" />
                  Buat Retur
                </Button>
              </Link>
            </>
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
        searchPlaceholder="Cari nomor dokumen atau referensi…"
        page={page}
        onPageChange={setPage}
        emptyTitle="Belum ada retur masuk."
        filters={
          <Select
            value={kindFilter}
            onChange={(e) => {
              setKindFilter(e.target.value);
              setPage(1);
            }}
            className="w-48"
          >
            <option value="">Semua Jenis</option>
            <option value="DIRECT_INBOUND">Barang Masuk (INB)</option>
            <option value="RETURN">Retur Masuk (RTN)</option>
          </Select>
        }
      />

      <Dialog
        open={Boolean(detailRow)}
        onOpenChange={(open) => {
          if (!open) setDetailRow(null);
        }}
        title={detailRow?.movementNumber ?? 'Detail'}
        maxWidthClassName="max-w-3xl"
      >
        {detailRow ? (
          <div className="space-y-4">
            <div className="grid gap-3 border-b border-slate-200 pb-3 text-xs sm:grid-cols-4">
              <div>
                <p className="text-slate-500">Jenis</p>
                <p className="mt-0.5 font-medium text-slate-900">
                  {detailRow.movementKind === 'RETURN' ? 'Retur Masuk' : 'Barang Masuk'}
                </p>
              </div>
              <div>
                <p className="text-slate-500">Sumber</p>
                <p className="mt-0.5 font-medium text-slate-900">
                  {SOURCE_LABELS[detailRow.sourceType] ?? detailRow.sourceType}
                  {detailRow.sourceRef ? ` · ${detailRow.sourceRef}` : ''}
                </p>
              </div>
              <div>
                <p className="text-slate-500">Tanggal Terima</p>
                <p className="mt-0.5 font-medium text-slate-900">
                  {formatDateTimeID(detailRow.receivedDate)}
                </p>
              </div>
              <div>
                <p className="text-slate-500">Petugas</p>
                <p className="mt-0.5 font-medium text-slate-900">{detailRow.createdByName}</p>
              </div>
              {detailRow.notes ? (
                <div className="sm:col-span-4 border-t border-slate-200 pt-2">
                  <p className="text-slate-500">Catatan</p>
                  <p className="mt-0.5 text-slate-700">{detailRow.notes}</p>
                </div>
              ) : null}
            </div>

            <div className="overflow-x-auto rounded-lg border border-slate-200">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-200 bg-slate-50 font-medium text-slate-500">
                  <tr>
                    <th className="px-3.5 py-2.5">SKU / Item</th>
                    <th className="px-3 py-2.5">Bin Tujuan</th>
                    <th className="px-3 py-2.5">Kondisi</th>
                    <th className="px-3.5 py-2.5 text-right">Qty</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {detailRow.items.map((line) => {
                    const cond = CONDITION_BADGE[line.itemCondition] ?? CONDITION_BADGE.GOOD;
                    return (
                      <tr key={line.id}>
                        <td className="px-3.5 py-2.5">
                          <p className="font-mono font-semibold text-slate-900">{line.item?.sku ?? '—'}</p>
                          <p className="text-slate-600">{line.item?.name ?? '—'}</p>
                          {line.batchNo ? (
                            <p className="font-mono text-[11px] text-slate-500">{line.batchNo}</p>
                          ) : null}
                          {line.notes ? (
                            <p className="text-[11px] text-slate-500">{line.notes}</p>
                          ) : null}
                        </td>
                        <td className="px-3 py-2.5 font-mono text-slate-700">
                          {line.bin ? `${line.bin.warehouse.code} / ${line.bin.code}` : '—'}
                        </td>
                        <td className="px-3 py-2.5">
                          <Badge variant={cond.variant}>{cond.label}</Badge>
                        </td>
                        <td className="px-3.5 py-2.5 text-right font-mono font-semibold tabular-nums text-slate-900">
                          {formatNumberID(line.qty)} {line.item?.uomCode ?? ''}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        ) : null}
      </Dialog>
    </div>
  );
}
