'use client';

import * as React from 'react';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import type { ColumnDef } from '@tanstack/react-table';
import { Eye, PackageCheck, RotateCcw } from 'lucide-react';
import { DataTable } from '@/components/shared/data-table';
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
  VENDOR: 'Vendor / Principal',
  WORK_ORDER: 'Retur Work Order',
  DELIVERY_ORDER: 'Retur Delivery Order',
  BARRACK: 'Pengembalian Lokasi / Site',
  OTHER: 'Lainnya',
};

const CONDITION_BADGE: Record<string, { label: string; variant: 'success' | 'warning' | 'destructive' }> = {
  GOOD: { label: 'Layak Pakai', variant: 'success' },
  USED_CORE: { label: 'Part Bekas / Core', variant: 'warning' },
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
          <p className="font-mono font-bold text-slate-900">{row.original.movementNumber}</p>
          <p className="text-xs text-slate-500">{formatDateTimeID(row.original.receivedDate)}</p>
        </div>
      ),
    },
    {
      accessorKey: 'movementKind',
      header: 'Jenis',
      cell: ({ row }) =>
        row.original.movementKind === 'RETURN' ? (
          <Badge variant="warning">Retur Masuk</Badge>
        ) : (
          <Badge variant="success">Barang Masuk</Badge>
        ),
    },
    {
      id: 'source',
      header: 'Sumber & Referensi',
      cell: ({ row }) => (
        <div className="text-xs">
          <p className="font-semibold text-slate-900">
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
            {row.original.vendor ? <span>Vendor: {row.original.vendor.name}</span> : null}
            {row.original.customer ? <span>Lokasi: {row.original.customer.name}</span> : null}
            {row.original.sourceRef && row.original.sourceRef !== row.original.workOrder?.woNumber ? (
              <>
                <span>·</span>
                <ReferenceLink referenceId={row.original.sourceRef} className="text-xs" />
              </>
            ) : null}
            {!row.original.workOrder && !row.original.vendor && !row.original.customer && !row.original.sourceRef
              ? '-'
              : null}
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
          <h1 className="text-2xl font-bold text-slate-900">Daftar Retur Masuk (Inbound Returns)</h1>
          <p className="text-sm text-slate-500">
            Riwayat pengembalian sparepart sisa/batal pasang dan part bekas (core) dari Work Order / Lokasi ke Gudang Pusat.
          </p>
        </div>
        {canCreate ? (
          <div className="flex flex-wrap items-center gap-2">
            <Link href="/receiving">
              <Button variant="outline">
                <PackageCheck className="h-4 w-4" />
                Penerimaan Barang (GRN)
              </Button>
            </Link>
            <Link href="/inbound/return">
              <Button>
                <RotateCcw className="h-4 w-4" />
                Buat Retur Masuk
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
        searchPlaceholder="Cari No. Dokumen (INB / RTN), referensi, atau catatan..."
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
        title={`Detail · ${detailRow?.movementNumber ?? ''}`}
        description={
          detailRow
            ? `${SOURCE_LABELS[detailRow.sourceType] ?? detailRow.sourceType}${detailRow.sourceRef ? ` · Ref: ${detailRow.sourceRef}` : ''}`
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
                  {detailRow.movementKind === 'RETURN' ? 'Retur Masuk' : 'Barang Masuk Langsung'}
                </p>
              </div>
              <div>
                <p className="text-[11px] text-slate-400">Tanggal Terima</p>
                <p className="mt-0.5 font-semibold text-slate-900">
                  {formatDateTimeID(detailRow.receivedDate)}
                </p>
              </div>
              <div>
                <p className="text-[11px] text-slate-400">Petugas Penerima</p>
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
                    <th className="px-3 py-2.5">Bin Tujuan</th>
                    <th className="px-3 py-2.5">Kondisi</th>
                    <th className="px-3.5 py-2.5 text-right">Qty</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {detailRow.items.map((line) => {
                    const cond = CONDITION_BADGE[line.itemCondition] ?? CONDITION_BADGE.GOOD;
                    return (
                      <tr key={line.id}>
                        <td className="px-3.5 py-2.5">
                          <p className="font-mono font-bold text-slate-900">{line.item?.sku ?? '-'}</p>
                          <p className="text-slate-600">{line.item?.name ?? '-'}</p>
                          {line.batchNo ? (
                            <p className="font-mono text-[10px] text-slate-400">Batch: {line.batchNo}</p>
                          ) : null}
                          {line.notes ? (
                            <p className="text-[10px] text-slate-400">Catatan: {line.notes}</p>
                          ) : null}
                        </td>
                        <td className="px-3 py-2.5 font-mono text-slate-700">
                          {line.bin ? `${line.bin.warehouse.code} / ${line.bin.code}` : '-'}
                        </td>
                        <td className="px-3 py-2.5">
                          <Badge variant={cond.variant}>{cond.label}</Badge>
                        </td>
                        <td className="px-3.5 py-2.5 text-right font-mono font-bold text-slate-900">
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
