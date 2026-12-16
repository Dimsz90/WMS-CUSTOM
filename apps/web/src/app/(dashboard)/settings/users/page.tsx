'use client';

import * as React from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { ColumnDef } from '@tanstack/react-table';
import { Building2, Edit2, Eye, EyeOff, Loader2, Plus, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import {
  CreateUserSchema,
  UpdateUserSchema,
  type CreateUserInput,
  type UpdateUserInput,
} from '@wms/shared';
import { DataTable } from '@/components/shared/data-table';
import { AsyncSearchableSelect } from '@/components/ui/async-searchable-select';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select } from '@/components/ui/select';
import { useAuth } from '@/hooks/use-auth';
import { apiClient, ApiError } from '@/lib/api-client';
import { formatDateTimeID } from '@/lib/utils';

interface RoleOption {
  id: string;
  code: string;
  name: string;
}

interface UserRecord {
  id: string;
  username: string;
  email: string;
  fullName: string;
  roleId: string;
  customerId?: string | null;
  customer?: { id: string; code: string; name: string } | null;
  isActive: boolean;
  lastLoginAt: string | null;
  createdAt: string;
  role: RoleOption;
}

export default function UsersSettingsPage() {
  const queryClient = useQueryClient();
  const { user: currentUser, hasPermission } = useAuth();
  const isSuperAdmin = currentUser?.role?.code === 'SUPER_ADMIN';

  const [page, setPage] = React.useState(1);
  const [search, setSearch] = React.useState('');
  const [sortBy, setSortBy] = React.useState('createdAt');
  const [sortOrder, setSortOrder] = React.useState<'asc' | 'desc'>('desc');

  const [dialogOpen, setDialogOpen] = React.useState(false);
  const [editingUser, setEditingUser] = React.useState<UserRecord | null>(null);

  const canCreate = hasPermission('rbac:create');
  const canUpdate = hasPermission('rbac:update');
  const canDelete = hasPermission('rbac:delete');

  const usersQuery = useQuery({
    queryKey: ['users', { page, search, sortBy, sortOrder }],
    queryFn: () =>
      apiClient.getPaginated<UserRecord>('/users', {
        page,
        limit: 15,
        search,
        sortBy,
        sortOrder,
      }),
    enabled: hasPermission('rbac:read'),
  });

  const rolesQuery = useQuery({
    queryKey: ['roles', 'options'],
    queryFn: () => apiClient.getPaginated<RoleOption>('/roles', { page: 1, limit: 100 }),
    enabled: hasPermission('rbac:read'),
  });

  const sysSettingsQuery = useQuery({
    queryKey: ['system-settings'],
    queryFn: () => apiClient.get<{ barrackShowPrice: boolean }>('/system/settings'),
    enabled: isSuperAdmin,
  });

  const toggleBarrackPriceMutation = useMutation({
    mutationFn: (barrackShowPrice: boolean) =>
      apiClient.put<{ barrackShowPrice: boolean }>('/system/settings', { barrackShowPrice }),
    onSuccess: (res) => {
      toast.success(
        res.barrackShowPrice
          ? 'Harga item kini DITAMPILKAN untuk PIC Barak.'
          : 'Harga item kini DISEMBUNYIKAN dari PIC Barak.',
      );
      queryClient.setQueryData(['system-settings'], res);
    },
    onError: (err) => toast.error(err instanceof ApiError ? err.message : 'Gagal menyimpan pengaturan.'),
  });

  const createForm = useForm<CreateUserInput>({
    resolver: zodResolver(CreateUserSchema),
    defaultValues: {
      username: '',
      email: '',
      password: '',
      fullName: '',
      roleId: '',
      isActive: true,
    },
  });

  const updateForm = useForm<UpdateUserInput>({
    resolver: zodResolver(UpdateUserSchema),
    defaultValues: {
      email: '',
      password: '',
      fullName: '',
      roleId: '',
      isActive: true,
    },
  });

  const createMutation = useMutation({
    mutationFn: (payload: CreateUserInput) => apiClient.post<UserRecord>('/users', payload),
    onSuccess: () => {
      toast.success('Pengguna baru berhasil ditambahkan.');
      queryClient.invalidateQueries({ queryKey: ['users'] });
      setDialogOpen(false);
    },
    onError: (err) => {
      toast.error(err instanceof ApiError ? err.message : 'Gagal menambahkan pengguna.');
    },
  });

  const updateMutation = useMutation({
    mutationFn: ({ id, payload }: { id: string; payload: UpdateUserInput }) =>
      apiClient.put<UserRecord>(`/users/${id}`, payload),
    onSuccess: () => {
      toast.success('Data pengguna berhasil diperbarui.');
      queryClient.invalidateQueries({ queryKey: ['users'] });
      setDialogOpen(false);
      setEditingUser(null);
    },
    onError: (err) => {
      toast.error(err instanceof ApiError ? err.message : 'Gagal memperbarui pengguna.');
    },
  });

  const deactivateMutation = useMutation({
    mutationFn: (id: string) => apiClient.delete(`/users/${id}`),
    onSuccess: () => {
      toast.success('Pengguna berhasil dinonaktifkan.');
      queryClient.invalidateQueries({ queryKey: ['users'] });
    },
    onError: (err) => {
      toast.error(err instanceof ApiError ? err.message : 'Gagal menonaktifkan pengguna.');
    },
  });

  const openCreateDialog = () => {
    setEditingUser(null);
    createForm.reset({
      username: '',
      email: '',
      password: '',
      fullName: '',
      roleId: rolesQuery.data?.data[0]?.id ?? '',
      customerId: null,
      isActive: true,
    });
    setDialogOpen(true);
  };

  const openEditDialog = (user: UserRecord) => {
    setEditingUser(user);
    updateForm.reset({
      email: user.email,
      password: '',
      fullName: user.fullName,
      roleId: user.roleId,
      customerId: user.customerId ?? null,
      isActive: user.isActive,
    });
    setDialogOpen(true);
  };

  const selectedCreateRole = (rolesQuery.data?.data ?? []).find(
    (r) => r.id === createForm.watch('roleId'),
  );
  const selectedEditRole = (rolesQuery.data?.data ?? []).find(
    (r) => r.id === updateForm.watch('roleId'),
  );

  const columns: ColumnDef<UserRecord, unknown>[] = [
    {
      accessorKey: 'username',
      header: 'Username',
      cell: ({ row }) => <span className="font-mono text-xs font-semibold">{row.original.username}</span>,
    },
    {
      accessorKey: 'fullName',
      header: 'Nama Lengkap',
      cell: ({ row }) => (
        <div>
          <p className="font-medium text-slate-900">{row.original.fullName}</p>
          <p className="text-xs text-slate-500">{row.original.email}</p>
        </div>
      ),
    },
    {
      accessorKey: 'role',
      header: 'Role & Barak',
      enableSorting: false,
      cell: ({ row }) => (
        <div className="space-y-0.5">
          <Badge variant="outline">{row.original.role?.name}</Badge>
          {row.original.customer ? (
            <p className="flex items-center gap-1 text-[11px] font-medium text-orange-700">
              <Building2 className="h-3 w-3 shrink-0" />
              {row.original.customer.name}
            </p>
          ) : null}
        </div>
      ),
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
      accessorKey: 'createdAt',
      header: 'Dibuat',
      cell: ({ row }) => <span className="text-xs text-slate-500">{formatDateTimeID(row.original.createdAt)}</span>,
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
          {canDelete && row.original.isActive ? (
            <Button
              variant="ghost"
              size="sm"
              className="text-red-600 hover:bg-red-50 hover:text-red-700"
              disabled={deactivateMutation.isPending}
              onClick={() => {
                if (window.confirm(`Nonaktifkan pengguna "${row.original.username}"?`)) {
                  deactivateMutation.mutate(row.original.id);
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
        Anda tidak memiliki izin akses untuk melihat halaman Manajemen Pengguna.
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl font-bold text-slate-900">Manajemen Pengguna</h1>
          <p className="text-sm text-slate-600">
            Kelola akun staf gudang, mekanik, purchasing, finance, dan penetapan role.
          </p>
        </div>
        {canCreate ? (
          <Button onClick={openCreateDialog} className="min-h-[42px]">
            <Plus className="h-4 w-4" />
            Tambah Pengguna
          </Button>
        ) : null}
      </div>

      {isSuperAdmin ? (
        <div className="flex flex-col gap-3 rounded-2xl border border-slate-200 bg-white p-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-3">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-orange-50 text-orange-600">
              {sysSettingsQuery.data?.barrackShowPrice ? (
                <Eye className="h-4 w-4" />
              ) : (
                <EyeOff className="h-4 w-4" />
              )}
            </div>
            <div>
              <p className="text-sm font-bold text-slate-900">
                Visibilitas Harga Item untuk PIC Barak
              </p>
              <p className="text-xs text-slate-500">
                Semua staf internal (Super Admin, Manager, Admin, Gudang, Mekanik) tetap melihat harga. Atur apakah akun <strong>PIC Barak</strong> diperbolehkan melihat harga sparepart/WO.
              </p>
            </div>
          </div>
          <Button
            type="button"
            variant={sysSettingsQuery.data?.barrackShowPrice ? 'default' : 'outline'}
            size="sm"
            disabled={sysSettingsQuery.isLoading || toggleBarrackPriceMutation.isPending}
            onClick={() =>
              toggleBarrackPriceMutation.mutate(!(sysSettingsQuery.data?.barrackShowPrice ?? false))
            }
          >
            {toggleBarrackPriceMutation.isPending ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : sysSettingsQuery.data?.barrackShowPrice ? (
              <Eye className="h-3.5 w-3.5" />
            ) : (
              <EyeOff className="h-3.5 w-3.5" />
            )}
            {sysSettingsQuery.data?.barrackShowPrice ? 'Harga Tampil di Barak (ON)' : 'Harga Disembunyikan (OFF)'}
          </Button>
        </div>
      ) : null}

      <DataTable
        columns={columns}
        data={usersQuery.data?.data ?? []}
        meta={usersQuery.data?.meta}
        isLoading={usersQuery.isLoading}
        isFetching={usersQuery.isFetching}
        isError={usersQuery.isError}
        errorMessage={usersQuery.error instanceof ApiError ? usersQuery.error.message : undefined}
        onRetry={() => usersQuery.refetch()}
        search={search}
        onSearchChange={(val) => {
          setSearch(val);
          setPage(1);
        }}
        searchPlaceholder="Cari username, nama, atau email..."
        page={page}
        onPageChange={setPage}
        sortBy={sortBy}
        sortOrder={sortOrder}
        onSortChange={(col, order) => {
          setSortBy(col);
          setSortOrder(order);
          setPage(1);
        }}
        emptyTitle="Belum ada data pengguna"
      />

      <Dialog
        open={dialogOpen}
        onOpenChange={(open) => {
          setDialogOpen(open);
          if (!open) setEditingUser(null);
        }}
        title={editingUser ? `Ubah Pengguna: ${editingUser.username}` : 'Tambah Pengguna Baru'}
        description={
          editingUser
            ? 'Perbarui profil, role, atau status aktif pengguna.'
            : 'Isi data akun pengguna baru sesuai standar akses RBAC.'
        }
      >
        {editingUser ? (
          <form
            onSubmit={updateForm.handleSubmit((values) => {
              const payload: UpdateUserInput = {
                ...values,
                password: values.password ? values.password : undefined,
              };
              updateMutation.mutate({ id: editingUser.id, payload });
            })}
            className="space-y-4"
          >
            <div>
              <Label htmlFor="edit-fullName">Nama Lengkap</Label>
              <Input id="edit-fullName" {...updateForm.register('fullName')} />
              {updateForm.formState.errors.fullName ? (
                <p className="mt-1 text-xs text-red-600">{updateForm.formState.errors.fullName.message}</p>
              ) : null}
            </div>

            <div>
              <Label htmlFor="edit-email">Email</Label>
              <Input id="edit-email" type="email" {...updateForm.register('email')} />
              {updateForm.formState.errors.email ? (
                <p className="mt-1 text-xs text-red-600">{updateForm.formState.errors.email.message}</p>
              ) : null}
            </div>

            <div>
              <Label htmlFor="edit-password">Kata Sandi Baru (Opsional)</Label>
              <Input
                id="edit-password"
                type="password"
                placeholder="Kosongkan jika tidak ingin mengganti"
                {...updateForm.register('password')}
              />
              {updateForm.formState.errors.password ? (
                <p className="mt-1 text-xs text-red-600">{updateForm.formState.errors.password.message}</p>
              ) : null}
            </div>

            <div>
              <Label htmlFor="edit-roleId">Role</Label>
              <Select id="edit-roleId" {...updateForm.register('roleId')}>
                <option value="">Pilih Role...</option>
                {(rolesQuery.data?.data ?? []).map((role) => (
                  <option key={role.id} value={role.id}>
                    {role.name} ({role.code})
                  </option>
                ))}
              </Select>
              {updateForm.formState.errors.roleId ? (
                <p className="mt-1 text-xs text-red-600">{updateForm.formState.errors.roleId.message}</p>
              ) : null}
            </div>

            {selectedEditRole?.code === 'BARRACK_PIC' ? (
              <div>
                <Label>Barak / Customer Terkait *</Label>
                <AsyncSearchableSelect<{ id: string; code: string; name: string }>
                  value={updateForm.watch('customerId') ?? ''}
                  initialLabel={
                    editingUser.customer
                      ? `${editingUser.customer.code} — ${editingUser.customer.name}`
                      : undefined
                  }
                  onChange={(val) => updateForm.setValue('customerId', val || null, { shouldDirty: true })}
                  endpoint="/customers"
                  placeholder="Pilih Barak / Customer..."
                  searchPlaceholder="Cari kode atau nama barak/customer..."
                  required
                  mapOption={(c) => ({ value: c.id, label: `${c.code} — ${c.name}` })}
                />
                <p className="mt-1 text-[11px] text-slate-500">
                  Akun PIC Barak hanya dapat melihat unit &amp; Work Order milik barak ini.
                </p>
              </div>
            ) : null}

            <label className="flex items-center gap-2 text-sm text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                className="h-4 w-4 rounded border-slate-300"
                {...updateForm.register('isActive')}
              />
              Akun Aktif
            </label>

            <div className="flex justify-end gap-2 pt-2">
              <Button variant="outline" onClick={() => setDialogOpen(false)}>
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
              <Label htmlFor="create-username">Username</Label>
              <Input id="create-username" placeholder="contoh: budi.gudang" {...createForm.register('username')} />
              {createForm.formState.errors.username ? (
                <p className="mt-1 text-xs text-red-600">{createForm.formState.errors.username.message}</p>
              ) : null}
            </div>

            <div>
              <Label htmlFor="create-fullName">Nama Lengkap</Label>
              <Input id="create-fullName" placeholder="Budi Santoso" {...createForm.register('fullName')} />
              {createForm.formState.errors.fullName ? (
                <p className="mt-1 text-xs text-red-600">{createForm.formState.errors.fullName.message}</p>
              ) : null}
            </div>

            <div>
              <Label htmlFor="create-email">Email</Label>
              <Input id="create-email" type="email" placeholder="budi@mti.co.id" {...createForm.register('email')} />
              {createForm.formState.errors.email ? (
                <p className="mt-1 text-xs text-red-600">{createForm.formState.errors.email.message}</p>
              ) : null}
            </div>

            <div>
              <Label htmlFor="create-password">Kata Sandi</Label>
              <Input id="create-password" type="password" placeholder="Minimal 6 karakter" {...createForm.register('password')} />
              {createForm.formState.errors.password ? (
                <p className="mt-1 text-xs text-red-600">{createForm.formState.errors.password.message}</p>
              ) : null}
            </div>

            <div>
              <Label htmlFor="create-roleId">Role</Label>
              <Select id="create-roleId" {...createForm.register('roleId')}>
                <option value="">Pilih Role...</option>
                {(rolesQuery.data?.data ?? []).map((role) => (
                  <option key={role.id} value={role.id}>
                    {role.name} ({role.code})
                  </option>
                ))}
              </Select>
              {createForm.formState.errors.roleId ? (
                <p className="mt-1 text-xs text-red-600">{createForm.formState.errors.roleId.message}</p>
              ) : null}
            </div>

            {selectedCreateRole?.code === 'BARRACK_PIC' ? (
              <div>
                <Label>Barak / Customer Terkait *</Label>
                <AsyncSearchableSelect<{ id: string; code: string; name: string }>
                  value={createForm.watch('customerId') ?? ''}
                  onChange={(val) => createForm.setValue('customerId', val || null, { shouldDirty: true })}
                  endpoint="/customers"
                  placeholder="Pilih Barak / Customer..."
                  searchPlaceholder="Cari kode atau nama barak/customer..."
                  required
                  mapOption={(c) => ({ value: c.id, label: `${c.code} — ${c.name}` })}
                />
                <p className="mt-1 text-[11px] text-slate-500">
                  Akun PIC Barak hanya dapat melihat unit &amp; Work Order milik barak ini.
                </p>
              </div>
            ) : null}

            <label className="flex items-center gap-2 text-sm text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                className="h-4 w-4 rounded border-slate-300"
                {...createForm.register('isActive')}
              />
              Aktifkan akun segera
            </label>

            <div className="flex justify-end gap-2 pt-2">
              <Button variant="outline" onClick={() => setDialogOpen(false)}>
                Batal
              </Button>
              <Button type="submit" disabled={createMutation.isPending}>
                {createMutation.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
                Simpan Pengguna
              </Button>
            </div>
          </form>
        )}
      </Dialog>
    </div>
  );
}
