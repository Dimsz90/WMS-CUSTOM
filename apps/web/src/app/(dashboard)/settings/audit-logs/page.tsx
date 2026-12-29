'use client';

import * as React from 'react';
import { useQuery } from '@tanstack/react-query';
import type { ColumnDef } from '@tanstack/react-table';
import { Eye } from 'lucide-react';
import { AuditActionEnum, type AuditActionValue } from '@wms/shared';
import { DataTable } from '@/components/shared/data-table';
import { PageHeader } from '@/components/shared/page-header';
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
        <span className="font-mono text-xs tabular-nums text-slate-600">
          {formatDateTimeID(row.original.createdAt)}
        </span>
      ),
    },
    {
      id: 'actor',
      header: 'Pengguna',
      cell: ({ row }) => (
        <div>
          <p className="font-medium text-slate-900">{row.original.user?.fullName ?? 'Sistem'}</p>
          <p className="font-mono text-[11px] text-slate-500">{row.original.user?.username ?? '—'}</p>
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
      header: 'Tabel & ID',
      cell: ({ row }) => (
        <div>
          <p className="font-mono text-xs font-medium text-slate-900">{row.original.tableName}</p>
          <p className="max-w-[200px] truncate font-mono text-[11px] text-slate-500">{row.original.recordId}</p>
        </div>
      ),
    },
    {
      id: 'actions',
      header: 'Detail',
      cell: ({ row }) => (
        <Button variant="outline" size="sm" onClick={() => setSelectedLog(row.original)}>
          <Eye className="h-3.5 w-3.5" />
          Diff
        </Button>
      ),
    },
  ];

  return (
    <div className="space-y-5">
      <PageHeader title="Log Audit" />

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
        searchPlaceholder="Cari tabel, ID, username…"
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
        emptyTitle="Belum ada log audit."
      />

      <Dialog
        open={Boolean(selectedLog)}
        onOpenChange={(open) => {
          if (!open) setSelectedLog(null);
        }}
        title={selectedLog ? `Diff · ${selectedLog.tableName}` : 'Detail Audit'}
        maxWidthClassName="max-w-3xl"
      >
        {selectedLog ? (
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <p className="mb-1.5 text-xs font-medium text-slate-600">Sebelum</p>
              <pre className="max-h-80 overflow-auto rounded-md border border-slate-200 bg-slate-50 p-3 font-mono text-xs text-slate-800">
                {JSON.stringify(selectedLog.oldValues, null, 2)}
              </pre>
            </div>
            <div>
              <p className="mb-1.5 text-xs font-medium text-slate-600">Sesudah</p>
              <pre className="max-h-80 overflow-auto rounded-md border border-slate-200 bg-slate-50 p-3 font-mono text-xs text-slate-800">
                {JSON.stringify(selectedLog.newValues, null, 2)}
              </pre>
            </div>
          </div>
        ) : null}
      </Dialog>
    </div>
  );
}
