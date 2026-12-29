'use client';

import * as React from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { ColumnDef } from '@tanstack/react-table';
import { Edit2, Loader2, Plus, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import {
  CreateApprovalMatrixSchema,
  UpdateApprovalMatrixSchema,
  type CreateApprovalMatrixInput,
  type UpdateApprovalMatrixInput,
} from '@wms/shared';
import { DataTable } from '@/components/shared/data-table';
import { PageHeader } from '@/components/shared/page-header';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select } from '@/components/ui/select';
import { useAuth } from '@/hooks/use-auth';
import { apiClient, ApiError } from '@/lib/api-client';
import { formatCurrencyIDR } from '@/lib/utils';

interface RoleOption {
  id: string;
  code: string;
  name: string;
}

interface ApprovalMatrixRecord {
  id: string;
  moduleName: string;
  minAmount: string | number;
  maxAmount: string | number | null;
  requiredRoleId: string;
  isActive: boolean;
  requiredRole: RoleOption;
}

const MODULE_OPTIONS = ['PURCHASE_ORDER', 'STOCK_ADJUSTMENT', 'INVOICE_OVERRIDE', 'OUTBOUND_DO'];

export default function ApprovalMatricesPage() {
  const queryClient = useQueryClient();
  const { hasPermission } = useAuth();

  const [page, setPage] = React.useState(1);
  const [search, setSearch] = React.useState('');
  const [sortBy, setSortBy] = React.useState('moduleName');
  const [sortOrder, setSortOrder] = React.useState<'asc' | 'desc'>('asc');

  const [dialogOpen, setDialogOpen] = React.useState(false);
  const [editingRule, setEditingRule] = React.useState<ApprovalMatrixRecord | null>(null);

  const canCreate = hasPermission('approval_matrix:create');
  const canUpdate = hasPermission('approval_matrix:update');
  const canDelete = hasPermission('approval_matrix:delete');

  const matricesQuery = useQuery({
    queryKey: ['approval-matrices', { page, search, sortBy, sortOrder }],
    queryFn: () =>
      apiClient.getPaginated<ApprovalMatrixRecord>('/approval-matrices', {
        page,
        limit: 15,
        search,
        sortBy,
        sortOrder,
      }),
    enabled: hasPermission('approval_matrix:read'),
  });

  const rolesQuery = useQuery({
    queryKey: ['roles', 'options'],
    queryFn: () => apiClient.getPaginated<RoleOption>('/roles', { page: 1, limit: 100 }),
    enabled: hasPermission('approval_matrix:read'),
  });

  const form = useForm<CreateApprovalMatrixInput>({
    resolver: zodResolver(CreateApprovalMatrixSchema),
    defaultValues: {
      moduleName: 'PURCHASE_ORDER',
      minAmount: 0,
      maxAmount: null,
      requiredRoleId: '',
      isActive: true,
    },
  });

  const createMutation = useMutation({
    mutationFn: (payload: CreateApprovalMatrixInput) =>
      apiClient.post<ApprovalMatrixRecord>('/approval-matrices', payload),
    onSuccess: () => {
      toast.success('Aturan ditambahkan.');
      queryClient.invalidateQueries({ queryKey: ['approval-matrices'] });
      setDialogOpen(false);
    },
    onError: (err) => {
      toast.error(err instanceof ApiError ? err.message : 'Gagal menyimpan aturan.');
    },
  });

  const updateMutation = useMutation({
    mutationFn: ({ id, payload }: { id: string; payload: UpdateApprovalMatrixInput }) =>
      apiClient.put<ApprovalMatrixRecord>(`/approval-matrices/${id}`, payload),
    onSuccess: () => {
      toast.success('Aturan disimpan.');
      queryClient.invalidateQueries({ queryKey: ['approval-matrices'] });
      setDialogOpen(false);
      setEditingRule(null);
    },
    onError: (err) => {
      toast.error(err instanceof ApiError ? err.message : 'Gagal memperbarui aturan.');
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => apiClient.delete(`/approval-matrices/${id}`),
    onSuccess: () => {
      toast.success('Aturan dihapus.');
      queryClient.invalidateQueries({ queryKey: ['approval-matrices'] });
    },
    onError: (err) => {
      toast.error(err instanceof ApiError ? err.message : 'Gagal menghapus aturan.');
    },
  });

  const openCreateDialog = () => {
    setEditingRule(null);
    form.reset({
      moduleName: 'PURCHASE_ORDER',
      minAmount: 0,
      maxAmount: null,
      requiredRoleId: rolesQuery.data?.data[0]?.id ?? '',
      isActive: true,
    });
    setDialogOpen(true);
  };

  const openEditDialog = (rule: ApprovalMatrixRecord) => {
    setEditingRule(rule);
    form.reset({
      moduleName: rule.moduleName,
      minAmount: Number(rule.minAmount),
      maxAmount: rule.maxAmount !== null ? Number(rule.maxAmount) : null,
      requiredRoleId: rule.requiredRoleId,
      isActive: rule.isActive,
    });
    setDialogOpen(true);
  };

  const onSubmit = (values: CreateApprovalMatrixInput) => {
    const normalized: CreateApprovalMatrixInput = {
      ...values,
      maxAmount:
        values.maxAmount === undefined || values.maxAmount === null || Number.isNaN(values.maxAmount)
          ? null
          : Number(values.maxAmount),
    };
    if (editingRule) {
      const parsedUpdate = UpdateApprovalMatrixSchema.safeParse(normalized);
      if (!parsedUpdate.success) {
        toast.error(parsedUpdate.error.errors[0]?.message || 'Input tidak valid.');
        return;
      }
      updateMutation.mutate({ id: editingRule.id, payload: parsedUpdate.data });
    } else {
      createMutation.mutate(normalized);
    }
  };

  const columns: ColumnDef<ApprovalMatrixRecord, unknown>[] = [
    {
      accessorKey: 'moduleName',
      header: 'Modul',
      cell: ({ row }) => <span className="font-mono text-xs font-medium">{row.original.moduleName}</span>,
    },
    {
      accessorKey: 'minAmount',
      header: 'Rentang Nominal',
      cell: ({ row }) => (
        <span className="text-sm font-medium tabular-nums text-slate-900">
          {formatCurrencyIDR(row.original.minAmount)} &ndash;{' '}
          {row.original.maxAmount !== null ? formatCurrencyIDR(row.original.maxAmount) : 'Tanpa batas'}
        </span>
      ),
    },
    {
      id: 'requiredRole',
      header: 'Penyetuju',
      enableSorting: false,
      cell: ({ row }) => <Badge variant="outline">{row.original.requiredRole?.name}</Badge>,
    },
    {
      accessorKey: 'isActive',
      header: 'Status',
      cell: ({ row }) =>
        row.original.isActive ? (
          <Badge variant="success">Aktif</Badge>
        ) : (
          <Badge variant="destructive">Nonaktif</Badge>
        ),
    },
    {
      id: 'actions',
      header: 'Aksi',
      enableSorting: false,
      cell: ({ row }) => (
        <div className="flex items-center gap-1.5">
          {canUpdate ? (
            <Button variant="outline" size="sm" onClick={() => openEditDialog(row.original)}>
              <Edit2 className="h-3.5 w-3.5" />
              Ubah
            </Button>
          ) : null}
          {canDelete ? (
            <Button
              variant="ghost"
              size="sm"
              className="text-red-600 hover:bg-red-50 hover:text-red-700"
              disabled={deleteMutation.isPending}
              onClick={() => {
                if (window.confirm(`Hapus aturan approval untuk modul ${row.original.moduleName}?`)) {
                  deleteMutation.mutate(row.original.id);
                }
              }}
            >
              <Trash2 className="h-3.5 w-3.5" />
            </Button>
          ) : null}
        </div>
      ),
    },
  ];

  if (!hasPermission('approval_matrix:read')) {
    return (
      <div className="rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800">
        Anda tidak memiliki akses ke halaman ini.
      </div>
    );
  }

  const isSubmitting = createMutation.isPending || updateMutation.isPending;

  return (
    <div className="space-y-5">
      <PageHeader
        title="Matriks Persetujuan"
        actions={
          canCreate ? (
            <Button onClick={openCreateDialog}>
              <Plus className="h-4 w-4" />
              Tambah Aturan
            </Button>
          ) : null
        }
      />

      <DataTable
        columns={columns}
        data={matricesQuery.data?.data ?? []}
        meta={matricesQuery.data?.meta}
        isLoading={matricesQuery.isLoading}
        isFetching={matricesQuery.isFetching}
        isError={matricesQuery.isError}
        errorMessage={matricesQuery.error instanceof ApiError ? matricesQuery.error.message : undefined}
        onRetry={() => matricesQuery.refetch()}
        search={search}
        onSearchChange={(val) => {
          setSearch(val);
          setPage(1);
        }}
        searchPlaceholder="Cari modul…"
        page={page}
        onPageChange={setPage}
        sortBy={sortBy}
        sortOrder={sortOrder}
        onSortChange={(col, order) => {
          setSortBy(col);
          setSortOrder(order);
          setPage(1);
        }}
        emptyTitle="Belum ada aturan persetujuan."
      />

      <Dialog
        open={dialogOpen}
        onOpenChange={(open) => {
          setDialogOpen(open);
          if (!open) setEditingRule(null);
        }}
        title={editingRule ? 'Ubah Aturan' : 'Tambah Aturan'}
      >
        <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
          <div>
            <Label htmlFor="moduleName">Modul</Label>
            <Select id="moduleName" {...form.register('moduleName')}>
              {MODULE_OPTIONS.map((mod) => (
                <option key={mod} value={mod}>
                  {mod}
                </option>
              ))}
            </Select>
            {form.formState.errors.moduleName ? (
              <p className="mt-1 text-xs text-red-600">{form.formState.errors.moduleName.message}</p>
            ) : null}
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <Label htmlFor="minAmount">Minimum (IDR)</Label>
              <Input
                id="minAmount"
                type="number"
                min={0}
                step="1000"
                value={form.watch('minAmount') ?? 0}
                onChange={(e) =>
                  form.setValue('minAmount', e.target.value === '' ? 0 : Number(e.target.value), {
                    shouldValidate: true,
                    shouldDirty: true,
                  })
                }
              />
              {form.formState.errors.minAmount ? (
                <p className="mt-1 text-xs text-red-600">{form.formState.errors.minAmount.message}</p>
              ) : null}
            </div>
            <div>
              <Label htmlFor="maxAmount">Maksimum (IDR)</Label>
              <Input
                id="maxAmount"
                type="number"
                min={0}
                step="1000"
                placeholder="Tanpa batas"
                value={form.watch('maxAmount') ?? ''}
                onChange={(e) =>
                  form.setValue('maxAmount', e.target.value === '' ? null : Number(e.target.value), {
                    shouldValidate: true,
                    shouldDirty: true,
                  })
                }
              />
              {form.formState.errors.maxAmount ? (
                <p className="mt-1 text-xs text-red-600">{form.formState.errors.maxAmount.message}</p>
              ) : null}
            </div>
          </div>

          <div>
            <Label htmlFor="requiredRoleId">Role Penyetuju</Label>
            <Select id="requiredRoleId" {...form.register('requiredRoleId')}>
              <option value="">Pilih role</option>
              {(rolesQuery.data?.data ?? []).map((role) => (
                <option key={role.id} value={role.id}>
                  {role.name} ({role.code})
                </option>
              ))}
            </Select>
            {form.formState.errors.requiredRoleId ? (
              <p className="mt-1 text-xs text-red-600">{form.formState.errors.requiredRoleId.message}</p>
            ) : null}
          </div>

          <label className="flex items-center gap-2 text-sm text-slate-700 cursor-pointer">
            <input type="checkbox" className="h-4 w-4 rounded border-slate-300" {...form.register('isActive')} />
            Aktif
          </label>

          <div className="flex justify-end gap-2 pt-2">
            <Button variant="outline" onClick={() => setDialogOpen(false)}>
              Batal
            </Button>
            <Button type="submit" disabled={isSubmitting}>
              {isSubmitting ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
              Simpan
            </Button>
          </div>
        </form>
      </Dialog>
    </div>
  );
}
