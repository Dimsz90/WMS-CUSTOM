'use client';

import * as React from 'react';
import { useQuery } from '@tanstack/react-query';
import type { ColumnDef } from '@tanstack/react-table';
import { Eye } from 'lucide-react';
import { AuditActionEnum, type AuditActionValue } from '@wms/shared';
import { DataTable } from '@/components/shared/data-table';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { Select } from '@/components/ui/select';
import { apiClient, ApiError } from '@/lib/api-client';
import { formatDateTimeID } from '@/lib/utils';

interface AuditLogRecord {
  id: string;
  tableName: string;
  recordId: string;
  action: AuditActionValue;
  oldValues: unknown;
  newValues: unknown;
  createdAt: string;
  user: { id: string; username: string; fullName: string } | null;
}

const ACTION_BADGE: Record<AuditActionValue, 'success' | 'warning' | 'destructive' | 'secondary'> = {
  CREATE: 'success',
  UPDATE: 'warning',
  DELETE: 'destructive',
  APPROVE: 'secondary',
};

export default function AuditLogsPage() {
  const [page, setPage] = React.useState(1);
  const [search, setSearch] = React.useState('');
  const [actionFilter, setActionFilter] = React.useState('');
  const [selectedLog, setSelectedLog] = React.useState<AuditLogRecord | null>(null);

  const logsQuery = useQuery({
    queryKey: ['audit-logs', { page, search, actionFilter }],
    queryFn: () =>
      apiClient.getPaginated<AuditLogRecord>('/audit-logs', {
        page,
        limit: 20,
        search: search || undefined,
        action: actionFilter || undefined,
      }),
  });

  const columns: ColumnDef<AuditLogRecord>[] = [
    {
      accessorKey: 'createdAt',
      header: 'Waktu',
      cell: ({ row }) => (
        <span className="font-mono text-xs text-zinc-700">{formatDateTimeID(row.original.createdAt)}</span>
      ),
    },
    {
      id: 'actor',
      header: 'Pengguna',
      cell: ({ row }) => (
        <div>
          <p className="font-semibold text-zinc-950">{row.original.user?.fullName ?? 'System'}</p>
          <p className="font-mono text-[11px] text-zinc-600">{row.original.user?.username ?? '-'}</p>
        </div>
      ),
    },
    {
      accessorKey: 'action',
      header: 'Aksi',
      cell: ({ row }) => <Badge variant={ACTION_BADGE[row.original.action]}>{row.original.action}</Badge>,
    },
    {
      accessorKey: 'tableName',
      header: 'Tabel & Record ID',
      cell: ({ row }) => (
        <div>
          <p className="font-mono font-bold text-zinc-950">{row.original.tableName}</p>
          <p className="max-w-[200px] truncate font-mono text-[11px] text-zinc-600">{row.original.recordId}</p>
        </div>
      ),
    },
    {
      id: 'actions',
      header: 'Detail',
      cell: ({ row }) => (
        <Button variant="outline" size="sm" onClick={() => setSelectedLog(row.original)}>
          <Eye className="h-3.5 w-3.5" />
          Lihat Diff
        </Button>
      ),
    },
  ];

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-xl font-bold text-zinc-950">Audit Trail (Append-Only)</h1>
        <p className="text-xs text-zinc-600">
          Jejak digital permanen seluruh perubahan data (siapa, kapan, nilai lama vs nilai baru).
        </p>
      </div>

      <DataTable
        columns={columns}
        data={logsQuery.data?.data ?? []}
        meta={logsQuery.data?.meta}
        isLoading={logsQuery.isLoading}
        isError={logsQuery.isError}
        errorMessage={logsQuery.error instanceof ApiError ? logsQuery.error.message : undefined}
        onRetry={() => logsQuery.refetch()}
        search={search}
        onSearchChange={(v) => {
          setSearch(v);
          setPage(1);
        }}
        searchPlaceholder="Cari nama tabel, record ID, atau username..."
        page={page}
        onPageChange={setPage}
        filters={
          <Select
            value={actionFilter}
            onChange={(e) => {
              setActionFilter(e.target.value);
              setPage(1);
            }}
            className="w-40"
          >
            <option value="">Semua Aksi</option>
            {AuditActionEnum.options.map((a) => (
              <option key={a} value={a}>
                {a}
              </option>
            ))}
          </Select>
        }
      />

      <Dialog
        open={Boolean(selectedLog)}
        onOpenChange={(open) => {
          if (!open) setSelectedLog(null);
        }}
        title={`Detail Audit — ${selectedLog?.tableName ?? ''}`}
        maxWidthClassName="max-w-3xl"
      >
        {selectedLog ? (
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <p className="mb-1 text-xs font-bold uppercase text-zinc-700">Old Values (Sebelum)</p>
              <pre className="max-h-80 overflow-auto rounded border border-zinc-200 bg-zinc-50 p-3 text-[11px] text-zinc-800">
                {JSON.stringify(selectedLog.oldValues, null, 2)}
              </pre>
            </div>
            <div>
              <p className="mb-1 text-xs font-bold uppercase text-zinc-700">New Values (Sesudah)</p>
              <pre className="max-h-80 overflow-auto rounded border border-zinc-200 bg-zinc-50 p-3 text-[11px] text-zinc-800">
                {JSON.stringify(selectedLog.newValues, null, 2)}
              </pre>
            </div>
          </div>
        ) : null}
      </Dialog>
    </div>
  );
}
