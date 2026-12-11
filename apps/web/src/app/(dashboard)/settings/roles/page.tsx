'use client';

import * as React from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { ColumnDef } from '@tanstack/react-table';
import { Edit2, KeyRound, Loader2, Plus, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import {
  AssignRolePermissionsSchema,
  CreateRoleSchema,
  UpdateRoleSchema,
  type AssignRolePermissionsInput,
  type CreateRoleInput,
  type UpdateRoleInput,
} from '@wms/shared';
import { DataTable } from '@/components/shared/data-table';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { useAuth } from '@/hooks/use-auth';
import { apiClient, ApiError } from '@/lib/api-client';

interface PermissionItem {
  id: string;
  module: string;
  action: string;
  description: string | null;
}

interface RoleRecord {
  id: string;
  code: string;
  name: string;
  description: string | null;
  isSystem: boolean;
  _count?: {
    users: number;
    rolePermissions: number;
  };
  rolePermissions?: Array<{
    permission: PermissionItem;
  }>;
}

export default function RolesSettingsPage() {
  const queryClient = useQueryClient();
  const { hasPermission } = useAuth();

  const [page, setPage] = React.useState(1);
  const [search, setSearch] = React.useState('');
  const [sortBy, setSortBy] = React.useState('code');
  const [sortOrder, setSortOrder] = React.useState<'asc' | 'desc'>('asc');

  const [roleDialogOpen, setRoleDialogOpen] = React.useState(false);
  const [editingRole, setEditingRole] = React.useState<RoleRecord | null>(null);

  const [permDialogOpen, setPermDialogOpen] = React.useState(false);
  const [permTargetRole, setPermTargetRole] = React.useState<RoleRecord | null>(null);
  const [selectedPermissionIds, setSelectedPermissionIds] = React.useState<string[]>([]);

  const canCreate = hasPermission('rbac:create');
  const canUpdate = hasPermission('rbac:update');
  const canDelete = hasPermission('rbac:delete');

  const rolesQuery = useQuery({
    queryKey: ['roles', { page, search, sortBy, sortOrder }],
    queryFn: () =>
      apiClient.getPaginated<RoleRecord>('/roles', {
        page,
        limit: 15,
        search,
        sortBy,
        sortOrder,
      }),
    enabled: hasPermission('rbac:read'),
  });

  const permissionsQuery = useQuery({
    queryKey: ['permissions'],
    queryFn: () => apiClient.get<PermissionItem[]>('/permissions'),
    enabled: hasPermission('rbac:read'),
  });

  const createForm = useForm<CreateRoleInput>({
    resolver: zodResolver(CreateRoleSchema),
    defaultValues: { code: '', name: '', description: '' },
  });

  const updateForm = useForm<UpdateRoleInput>({
    resolver: zodResolver(UpdateRoleSchema),
    defaultValues: { name: '', description: '' },
  });

  const createMutation = useMutation({
    mutationFn: (payload: CreateRoleInput) => apiClient.post<RoleRecord>('/roles', payload),
    onSuccess: () => {
      toast.success('Role baru berhasil dibuat.');
      queryClient.invalidateQueries({ queryKey: ['roles'] });
      setRoleDialogOpen(false);
    },
    onError: (err) => {
      toast.error(err instanceof ApiError ? err.message : 'Gagal membuat role.');
    },
  });

  const updateMutation = useMutation({
    mutationFn: ({ id, payload }: { id: string; payload: UpdateRoleInput }) =>
      apiClient.put<RoleRecord>(`/roles/${id}`, payload),
    onSuccess: () => {
      toast.success('Role berhasil diperbarui.');
      queryClient.invalidateQueries({ queryKey: ['roles'] });
      setRoleDialogOpen(false);
      setEditingRole(null);
    },
    onError: (err) => {
      toast.error(err instanceof ApiError ? err.message : 'Gagal memperbarui role.');
    },
  });

  const assignPermMutation = useMutation({
    mutationFn: ({ id, payload }: { id: string; payload: AssignRolePermissionsInput }) =>
      apiClient.put(`/roles/${id}/permissions`, payload),
    onSuccess: () => {
      toast.success('Hak akses (permissions) role berhasil diperbarui.');
      queryClient.invalidateQueries({ queryKey: ['roles'] });
      setPermDialogOpen(false);
      setPermTargetRole(null);
    },
    onError: (err) => {
      toast.error(err instanceof ApiError ? err.message : 'Gagal menyimpan hak akses role.');
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => apiClient.delete(`/roles/${id}`),
    onSuccess: () => {
      toast.success('Role berhasil dihapus.');
      queryClient.invalidateQueries({ queryKey: ['roles'] });
    },
    onError: (err) => {
      toast.error(err instanceof ApiError ? err.message : 'Gagal menghapus role.');
    },
  });

  const groupedPermissions = React.useMemo(() => {
    const list = permissionsQuery.data ?? [];
    const groups: Record<string, PermissionItem[]> = {};
    for (const perm of list) {
      if (!groups[perm.module]) groups[perm.module] = [];
      groups[perm.module].push(perm);
    }
    return Object.entries(groups).sort(([a], [b]) => a.localeCompare(b));
  }, [permissionsQuery.data]);

  const openPermDialog = (role: RoleRecord) => {
    setPermTargetRole(role);
    setSelectedPermissionIds((role.rolePermissions ?? []).map((rp) => rp.permission.id));
    setPermDialogOpen(true);
  };

  const togglePermission = (permId: string) => {
    setSelectedPermissionIds((prev) =>
      prev.includes(permId) ? prev.filter((id) => id !== permId) : [...prev, permId],
    );
  };

  const handleSavePermissions = () => {
    if (!permTargetRole) return;
    const parsed = AssignRolePermissionsSchema.safeParse({ permissionIds: selectedPermissionIds });
    if (!parsed.success) {
      toast.error(parsed.error.errors[0]?.message || 'Data permission tidak valid.');
      return;
    }
    assignPermMutation.mutate({ id: permTargetRole.id, payload: parsed.data });
  };

  const columns: ColumnDef<RoleRecord, unknown>[] = [
    {
      accessorKey: 'code',
      header: 'Kode Role',
      cell: ({ row }) => (
        <div className="flex items-center gap-2">
          <span className="font-mono text-xs font-semibold">{row.original.code}</span>
          {row.original.isSystem ? <Badge variant="secondary">Sistem</Badge> : null}
        </div>
      ),
    },
    {
      accessorKey: 'name',
      header: 'Nama Role',
      cell: ({ row }) => (
        <div>
          <p className="font-medium text-slate-900">{row.original.name}</p>
          {row.original.description ? (
            <p className="text-xs text-slate-500">{row.original.description}</p>
          ) : null}
        </div>
      ),
    },
    {
      id: 'counts',
      header: 'Pengguna & Izin',
      enableSorting: false,
      cell: ({ row }) => (
        <div className="flex flex-wrap gap-1.5">
          <Badge variant="outline">{row.original._count?.users ?? 0} Pengguna</Badge>
          <Badge variant="success">
            {row.original._count?.rolePermissions ?? row.original.rolePermissions?.length ?? 0} Izin
          </Badge>
        </div>
      ),
    },
    {
      id: 'actions',
      header: 'Aksi',
      enableSorting: false,
      cell: ({ row }) => (
        <div className="flex flex-wrap items-center gap-1.5">
          {canUpdate ? (
            <>
              <Button variant="outline" size="sm" onClick={() => openPermDialog(row.original)}>
                <KeyRound className="h-3.5 w-3.5" />
                Atur Izin
              </Button>
              <Button
                variant="outline"
                size="sm"
                onClick={() => {
                  setEditingRole(row.original);
                  updateForm.reset({
                    name: row.original.name,
                    description: row.original.description ?? '',
                  });
                  setRoleDialogOpen(true);
                }}
              >
                <Edit2 className="h-3.5 w-3.5" />
              </Button>
            </>
          ) : null}
          {canDelete && !row.original.isSystem ? (
            <Button
              variant="ghost"
              size="sm"
              className="text-red-600 hover:bg-red-50 hover:text-red-700"
              disabled={deleteMutation.isPending}
              onClick={() => {
                if (window.confirm(`Hapus role "${row.original.name}"?`)) {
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

  if (!hasPermission('rbac:read')) {
    return (
      <div className="rounded-xl border border-amber-200 bg-amber-50 p-6 text-sm text-amber-800">
        Anda tidak memiliki izin akses untuk melihat halaman Role & Hak Akses.
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl font-bold text-slate-900">Role & Hak Akses (RBAC)</h1>
          <p className="text-sm text-slate-600">
            Kelola peran pengguna dan tentukan izin akses per modul operasional.
          </p>
        </div>
        {canCreate ? (
          <Button
            onClick={() => {
              setEditingRole(null);
              createForm.reset({ code: '', name: '', description: '' });
              setRoleDialogOpen(true);
            }}
            className="min-h-[42px]"
          >
            <Plus className="h-4 w-4" />
            Tambah Role
          </Button>
        ) : null}
      </div>

      <DataTable
        columns={columns}
        data={rolesQuery.data?.data ?? []}
        meta={rolesQuery.data?.meta}
        isLoading={rolesQuery.isLoading}
        isFetching={rolesQuery.isFetching}
        isError={rolesQuery.isError}
        errorMessage={rolesQuery.error instanceof ApiError ? rolesQuery.error.message : undefined}
        onRetry={() => rolesQuery.refetch()}
        search={search}
        onSearchChange={(val) => {
          setSearch(val);
          setPage(1);
        }}
        searchPlaceholder="Cari kode atau nama role..."
        page={page}
        onPageChange={setPage}
        sortBy={sortBy}
        sortOrder={sortOrder}
        onSortChange={(col, order) => {
          setSortBy(col);
          setSortOrder(order);
          setPage(1);
        }}
        emptyTitle="Belum ada role"
      />

      <Dialog
        open={roleDialogOpen}
        onOpenChange={(open) => {
          setRoleDialogOpen(open);
          if (!open) setEditingRole(null);
        }}
        title={editingRole ? `Ubah Role: ${editingRole.code}` : 'Tambah Role Baru'}
      >
        {editingRole ? (
          <form
            onSubmit={updateForm.handleSubmit((values) =>
              updateMutation.mutate({ id: editingRole.id, payload: values }),
            )}
            className="space-y-4"
          >
            <div>
              <Label htmlFor="edit-role-name">Nama Role</Label>
              <Input id="edit-role-name" {...updateForm.register('name')} />
              {updateForm.formState.errors.name ? (
                <p className="mt-1 text-xs text-red-600">{updateForm.formState.errors.name.message}</p>
              ) : null}
            </div>
            <div>
              <Label htmlFor="edit-role-desc">Deskripsi</Label>
              <Textarea id="edit-role-desc" {...updateForm.register('description')} />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <Button variant="outline" onClick={() => setRoleDialogOpen(false)}>
                Batal
              </Button>
              <Button type="submit" disabled={updateMutation.isPending}>
                {updateMutation.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
                Simpan Perubahan
              </Button>
            </div>
          </form>
        ) : (
          <form
            onSubmit={createForm.handleSubmit((values) => createMutation.mutate(values))}
            className="space-y-4"
          >
            <div>
              <Label htmlFor="create-role-code">Kode Role (Huruf Kapital & Underscore)</Label>
              <Input
                id="create-role-code"
                placeholder="contoh: SUPERVISOR_GUDANG"
                {...createForm.register('code')}
              />
              {createForm.formState.errors.code ? (
                <p className="mt-1 text-xs text-red-600">{createForm.formState.errors.code.message}</p>
              ) : null}
            </div>
            <div>
              <Label htmlFor="create-role-name">Nama Role</Label>
              <Input id="create-role-name" placeholder="Supervisor Gudang" {...createForm.register('name')} />
              {createForm.formState.errors.name ? (
                <p className="mt-1 text-xs text-red-600">{createForm.formState.errors.name.message}</p>
              ) : null}
            </div>
            <div>
              <Label htmlFor="create-role-desc">Deskripsi</Label>
              <Textarea id="create-role-desc" {...createForm.register('description')} />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <Button variant="outline" onClick={() => setRoleDialogOpen(false)}>
                Batal
              </Button>
              <Button type="submit" disabled={createMutation.isPending}>
                {createMutation.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
                Simpan Role
              </Button>
            </div>
          </form>
        )}
      </Dialog>

      <Dialog
        open={permDialogOpen}
        onOpenChange={(open) => {
          setPermDialogOpen(open);
          if (!open) setPermTargetRole(null);
        }}
        title={`Atur Hak Akses: ${permTargetRole?.name ?? ''}`}
        description="Centang izin akses per modul yang diberikan untuk role ini."
        maxWidthClassName="max-w-2xl"
      >
        {permissionsQuery.isLoading ? (
          <div className="flex items-center justify-center py-8 text-sm text-slate-500">
            <Loader2 className="mr-2 h-4 w-4 animate-spin" /> Memuat daftar izin...
          </div>
        ) : (
          <div className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-2">
              {groupedPermissions.map(([moduleName, perms]) => (
                <div key={moduleName} className="rounded-lg border border-slate-200 p-3">
                  <p className="mb-2 text-xs font-bold uppercase tracking-wider text-slate-700">
                    {moduleName}
                  </p>
                  <div className="space-y-2">
                    {perms.map((perm) => (
                      <label
                        key={perm.id}
                        className="flex items-start gap-2 text-sm text-slate-700 cursor-pointer"
                      >
                        <input
                          type="checkbox"
                          className="mt-0.5 h-4 w-4 rounded border-slate-300"
                          checked={selectedPermissionIds.includes(perm.id)}
                          onChange={() => togglePermission(perm.id)}
                        />
                        <span>
                          <span className="font-mono text-xs font-semibold text-slate-900">
                            {perm.action}
                          </span>
                          {perm.description ? (
                            <span className="block text-xs text-slate-500">{perm.description}</span>
                          ) : null}
                        </span>
                      </label>
                    ))}
                  </div>
                </div>
              ))}
            </div>

            <div className="flex items-center justify-between border-t border-slate-200 pt-4">
              <p className="text-xs text-slate-500">
                Terpilih: <span className="font-semibold text-slate-900">{selectedPermissionIds.length}</span> izin
              </p>
              <div className="flex gap-2">
                <Button variant="outline" onClick={() => setPermDialogOpen(false)}>
                  Batal
                </Button>
                <Button onClick={handleSavePermissions} disabled={assignPermMutation.isPending}>
                  {assignPermMutation.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
                  Simpan Hak Akses
                </Button>
              </div>
            </div>
          </div>
        )}
      </Dialog>
    </div>
  );
}
