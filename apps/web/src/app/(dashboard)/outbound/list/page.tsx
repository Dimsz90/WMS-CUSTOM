'use client';

import * as React from 'react';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import type { ColumnDef } from '@tanstack/react-table';
import { ArrowUpFromLine, Eye, RotateCw } from 'lucide-react';
import { DataTable } from '@/components/shared/data-table';
import { ReferenceLink } from '@/components/shared/reference-link';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { Select } from '@/components/ui/select';
import { useAuth } from '@/hooks/use-auth';
import { apiClient } from '@/lib/api-client';
import { formatDateTimeID, formatNumberID } from '@/lib/utils';

interface OutboundMovementLine {
  id: string;
  itemId: string;
  binId: string;
  batchNo: string;
  qty: number;
  reason: string | null;
  notes: string | null;
  item: { id: string; sku: string; name: string; itemType: string; uomCode: string } | null;
  bin: { id: string; code: string; warehouse: { id: string; code: string; name: string } } | null;
}

interface OutboundMovementRecord {
  id: string;
  movementNumber: string;
  movementKind: 'DIRECT_OUTBOUND' | 'RETURN';
  destinationType: string;
  destinationRef: string | null;
  shippedDate: string;
  notes: string | null;
  createdAt: string;
  createdByName: string;
  vendor: { id: string; code: string; name: string } | null;
  customer: { id: string; code: string; name: string } | null;
  itemCount: number;
  totalQty: number;
  items: OutboundMovementLine[];
}

const DEST_LABELS: Record<string, string> = {
  BARRACK: 'Barak / Customer',
  VENDOR: 'Vendor / Supplier',
  KEMENHAN: 'Kemenhan / Principal',
  OTHER: 'Lainnya',
};

export default function ListOutboundMovementsPage() {
  const { hasPermission } = useAuth();
  const canCreate = hasPermission('outbound:create');

  const [page, setPage] = React.useState(1);
  const [search, setSearch] = React.useState('');
  const [kindFilter, setKindFilter] = React.useState('');
  const [detailRow, setDetailRow] = React.useState<OutboundMovementRecord | null>(null);

  React.useEffect(() => {
    const q = new URLSearchParams(window.location.search).get('search');
    if (q) setSearch(q);
  }, []);

  const listQuery = useQuery({
    queryKey: ['outbound-movements', { page, search, kindFilter }],
    queryFn: () =>
      apiClient.getPaginated<OutboundMovementRecord>('/outbound-movements', {
        page,
        limit: 20,
        search: search || undefined,
        movementKind: kindFilter || undefined,
      }),
  });

  const columns: ColumnDef<OutboundMovementRecord>[] = [
    {
      accessorKey: 'movementNumber',
      header: 'No. Dokumen',
      cell: ({ row }) => (
        <div>
          <p className="font-mono font-bold text-slate-900">{row.original.movementNumber}</p>
          <p className="text-xs text-slate-500">{formatDateTimeID(row.original.shippedDate)}</p>
        </div>
      ),
    },
    {
      accessorKey: 'movementKind',
      header: 'Jenis',
      cell: ({ row }) =>
        row.original.movementKind === 'RETURN' ? (
          <Badge variant="destructive">Retur Keluar</Badge>
        ) : (
          <Badge variant="default">Barang Keluar</Badge>
        ),
    },
    {
      id: 'destination',
      header: 'Tujuan & Referensi',
      cell: ({ row }) => (
        <div className="text-xs">
          <p className="font-semibold text-slate-900">
            {DEST_LABELS[row.original.destinationType] ?? row.original.destinationType}
          </p>
          <div className="flex flex-wrap items-center gap-1 text-slate-500">
            {row.original.customer ? <span>{row.original.customer.name}</span> : null}
            {row.original.vendor ? <span>{row.original.vendor.name}</span> : null}
            {row.original.destinationRef ? (
              <>
                {row.original.customer || row.original.vendor ? <span>·</span> : null}
                <ReferenceLink referenceId={row.original.destinationRef} className="text-xs" />
              </>
            ) : null}
            {!row.original.customer && !row.original.vendor && !row.original.destinationRef ? '-' : null}
          </div>
        </div>
      ),
    },
    {
      id: 'summary',
      header: 'Jumlah Item',
      cell: ({ row }) => (
        <div className="font-mono text-xs">
          <p className="font-bold text-slate-900">{formatNumberID(row.original.totalQty)} qty</p>
          <p className="text-slate-500">{row.original.itemCount} baris SKU</p>
        </div>
      ),
    },
    {
      accessorKey: 'createdByName',
      header: 'Dicatat Oleh',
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
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Daftar Barang Keluar (Outbound Movements)</h1>
          <p className="text-sm text-slate-500">
            Riwayat pengeluaran barang langsung dan retur keluar ke Vendor / Kemenhan dari Gudang Pusat Kudus.
          </p>
        </div>
        {canCreate ? (
          <div className="flex flex-wrap items-center gap-2">
            <Link href="/outbound/return">
              <Button variant="outline">
                <RotateCw className="h-4 w-4" />
                Buat Retur Keluar
              </Button>
            </Link>
            <Link href="/outbound/create">
              <Button>
                <ArrowUpFromLine className="h-4 w-4" />
                Buat Barang Keluar
              </Button>
            </Link>
          </div>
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
        searchPlaceholder="Cari No. Dokumen (OUT / RTO), referensi, atau catatan..."
        page={page}
        onPageChange={setPage}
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
            <option value="DIRECT_OUTBOUND">Barang Keluar (OUT)</option>
            <option value="RETURN">Retur Keluar (RTO)</option>
          </Select>
        }
      />

      <Dialog
        open={Boolean(detailRow)}
        onOpenChange={(open) => {
          if (!open) setDetailRow(null);
        }}
        title={`Detail · ${detailRow?.movementNumber ?? ''}`}
        description={
          detailRow
            ? `${DEST_LABELS[detailRow.destinationType] ?? detailRow.destinationType}${detailRow.destinationRef ? ` · Ref: ${detailRow.destinationRef}` : ''}`
            : undefined
        }
        maxWidthClassName="max-w-3xl"
      >
        {detailRow ? (
          <div className="space-y-4">
            <div className="grid gap-3 rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 text-xs sm:grid-cols-3">
              <div>
                <p className="text-[11px] text-slate-400">Jenis</p>
                <p className="mt-0.5 font-bold text-slate-900">
                  {detailRow.movementKind === 'RETURN' ? 'Retur Keluar' : 'Barang Keluar Langsung'}
                </p>
              </div>
              <div>
                <p className="text-[11px] text-slate-400">Tanggal Keluar</p>
                <p className="mt-0.5 font-semibold text-slate-900">
                  {formatDateTimeID(detailRow.shippedDate)}
                </p>
              </div>
              <div>
                <p className="text-[11px] text-slate-400">Petugas</p>
                <p className="mt-0.5 font-semibold text-slate-900">{detailRow.createdByName}</p>
              </div>
              {detailRow.notes ? (
                <div className="sm:col-span-3 border-t border-slate-200/80 pt-2">
                  <p className="text-[11px] text-slate-400">Catatan</p>
                  <p className="mt-0.5 text-slate-700">{detailRow.notes}</p>
                </div>
              ) : null}
            </div>

            <div className="overflow-x-auto rounded-xl border border-slate-200">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold text-slate-500">
                  <tr>
                    <th className="px-3.5 py-2.5">SKU &amp; Nama Barang</th>
                    <th className="px-3.5 py-2.5">Bin Sumber</th>
                    <th className="px-3.5 py-2.5">Alasan / Catatan</th>
                    <th className="px-3.5 py-2.5 text-right">Qty</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {detailRow.items.map((line) => (
                    <tr key={line.id}>
                      <td className="px-3.5 py-2.5">
                        <p className="font-mono font-bold text-slate-900">{line.item?.sku ?? '-'}</p>
                        <p className="text-slate-600">{line.item?.name ?? '-'}</p>
                        {line.batchNo ? (
                          <p className="font-mono text-[10px] text-slate-400">Batch: {line.batchNo}</p>
                        ) : null}
                      </td>
                      <td className="px-3.5 py-2.5 font-mono text-slate-700">
                        {line.bin ? `${line.bin.warehouse.code} / ${line.bin.code}` : '-'}
                      </td>
                      <td className="px-3.5 py-2.5 text-slate-600">
                        {line.reason ? <Badge variant="outline">{line.reason}</Badge> : null}
                        {line.notes ? <p className="mt-0.5 text-[11px] text-slate-500">{line.notes}</p> : null}
                        {!line.reason && !line.notes ? '-' : null}
                      </td>
                      <td className="px-3.5 py-2.5 text-right font-mono font-bold text-slate-900">
                        {formatNumberID(line.qty)} {line.item?.uomCode ?? ''}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        ) : null}
      </Dialog>
    </div>
  );
}
