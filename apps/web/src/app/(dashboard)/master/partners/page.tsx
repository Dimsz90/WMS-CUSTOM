'use client';

import * as React from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { ColumnDef } from '@tanstack/react-table';
import { Edit2, Loader2, Plus, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import {
  CreateCustomerSchema,
  CreateVendorSchema,
  UpdateCustomerSchema,
  UpdateVendorSchema,
  type CreateCustomerInput,
  type CreateVendorInput,
  type UpdateCustomerInput,
  type UpdateVendorInput,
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
import { cn } from '@/lib/utils';

interface VendorRecord {
  id: string;
  code: string;
  name: string;
  taxId: string | null;
  phone: string | null;
  email: string | null;
  address: string | null;
  isImport: boolean;
  isActive: boolean;
}

interface CustomerRecord {
  id: string;
  code: string;
  name: string;
  taxId: string | null;
  phone: string | null;
  email: string | null;
  address: string | null;
  isActive: boolean;
}

export default function PartnersPage() {
  const queryClient = useQueryClient();
  const { hasPermission, hasAnyPermission } = useAuth();

  const canReadVendor = hasPermission('master.vendor:read');
  const canCreateVendor = hasPermission('master.vendor:create');
  const canUpdateVendor = hasPermission('master.vendor:update');
  const canDeleteVendor = hasPermission('master.vendor:delete');

  const canReadCustomer = hasPermission('master.customer:read');
  const canCreateCustomer = hasPermission('master.customer:create');
  const canUpdateCustomer = hasPermission('master.customer:update');
  const canDeleteCustomer = hasPermission('master.customer:delete');

  const [activeTab, setActiveTab] = React.useState<'vendors' | 'customers'>(
    canReadVendor ? 'vendors' : 'customers',
  );

  // Vendor state
  const [vPage, setVPage] = React.useState(1);
  const [vSearch, setVSearch] = React.useState('');
  const [vSortBy, setVSortBy] = React.useState('name');
  const [vSortOrder, setVSortOrder] = React.useState<'asc' | 'desc'>('asc');
  const [vDialogOpen, setVDialogOpen] = React.useState(false);
  const [editingVendor, setEditingVendor] = React.useState<VendorRecord | null>(null);

  // Customer state
  const [cPage, setCPage] = React.useState(1);
  const [cSearch, setCSearch] = React.useState('');
  const [cSortBy, setCSortBy] = React.useState('name');
  const [cSortOrder, setCSortOrder] = React.useState<'asc' | 'desc'>('asc');
  const [cDialogOpen, setCDialogOpen] = React.useState(false);
  const [editingCustomer, setEditingCustomer] = React.useState<CustomerRecord | null>(null);

  const vendorsQuery = useQuery({
    queryKey: ['vendors', { vPage, vSearch, vSortBy, vSortOrder }],
    queryFn: () =>
      apiClient.getPaginated<VendorRecord>('/vendors', {
        page: vPage,
        limit: 15,
        search: vSearch,
        sortBy: vSortBy,
        sortOrder: vSortOrder,
      }),
    enabled: canReadVendor && activeTab === 'vendors',
  });

  const customersQuery = useQuery({
    queryKey: ['customers', { cPage, cSearch, cSortBy, cSortOrder }],
    queryFn: () =>
      apiClient.getPaginated<CustomerRecord>('/customers', {
        page: cPage,
        limit: 15,
        search: cSearch,
        sortBy: cSortBy,
        sortOrder: cSortOrder,
      }),
    enabled: canReadCustomer && activeTab === 'customers',
  });

  const vendorForm = useForm<CreateVendorInput>({
    resolver: zodResolver(CreateVendorSchema),
    defaultValues: {
      code: '',
      name: '',
      taxId: '',
      phone: '',
      email: '',
      address: '',
      isImport: false,
      isActive: true,
    },
  });

  const customerForm = useForm<CreateCustomerInput>({
    resolver: zodResolver(CreateCustomerSchema),
    defaultValues: {
      code: '',
      name: '',
      taxId: '',
      phone: '',
      email: '',
      address: '',
      isActive: true,
    },
  });

  const createVendorMutation = useMutation({
    mutationFn: (payload: CreateVendorInput) => apiClient.post<VendorRecord>('/vendors', payload),
    onSuccess: () => {
      toast.success('Vendor baru berhasil ditambahkan.');
      queryClient.invalidateQueries({ queryKey: ['vendors'] });
      setVDialogOpen(false);
    },
    onError: (err) => toast.error(err instanceof ApiError ? err.message : 'Gagal menambah vendor.'),
  });

  const updateVendorMutation = useMutation({
    mutationFn: ({ id, payload }: { id: string; payload: UpdateVendorInput }) =>
      apiClient.put<VendorRecord>(`/vendors/${id}`, payload),
    onSuccess: () => {
      toast.success('Data vendor berhasil diperbarui.');
      queryClient.invalidateQueries({ queryKey: ['vendors'] });
      setVDialogOpen(false);
      setEditingVendor(null);
    },
    onError: (err) => toast.error(err instanceof ApiError ? err.message : 'Gagal memperbarui vendor.'),
  });

  const deleteVendorMutation = useMutation({
    mutationFn: (id: string) => apiClient.delete(`/vendors/${id}`),
    onSuccess: () => {
      toast.success('Vendor berhasil dinonaktifkan.');
      queryClient.invalidateQueries({ queryKey: ['vendors'] });
    },
    onError: (err) => toast.error(err instanceof ApiError ? err.message : 'Gagal menonaktifkan vendor.'),
  });

  const createCustomerMutation = useMutation({
    mutationFn: (payload: CreateCustomerInput) => apiClient.post<CustomerRecord>('/customers', payload),
    onSuccess: () => {
      toast.success('Customer baru berhasil ditambahkan.');
      queryClient.invalidateQueries({ queryKey: ['customers'] });
      setCDialogOpen(false);
    },
    onError: (err) => toast.error(err instanceof ApiError ? err.message : 'Gagal menambah customer.'),
  });

  const updateCustomerMutation = useMutation({
    mutationFn: ({ id, payload }: { id: string; payload: UpdateCustomerInput }) =>
      apiClient.put<CustomerRecord>(`/customers/${id}`, payload),
    onSuccess: () => {
      toast.success('Data customer berhasil diperbarui.');
      queryClient.invalidateQueries({ queryKey: ['customers'] });
      setCDialogOpen(false);
      setEditingCustomer(null);
    },
    onError: (err) => toast.error(err instanceof ApiError ? err.message : 'Gagal memperbarui customer.'),
  });

  const deleteCustomerMutation = useMutation({
    mutationFn: (id: string) => apiClient.delete(`/customers/${id}`),
    onSuccess: () => {
      toast.success('Customer berhasil dinonaktifkan.');
      queryClient.invalidateQueries({ queryKey: ['customers'] });
    },
    onError: (err) => toast.error(err instanceof ApiError ? err.message : 'Gagal menonaktifkan customer.'),
  });

  const vendorColumns: ColumnDef<VendorRecord, unknown>[] = [
    {
      accessorKey: 'code',
      header: 'Kode',
      cell: ({ row }) => <span className="font-mono text-xs font-bold">{row.original.code}</span>,
    },
    {
      accessorKey: 'name',
      header: 'Nama Vendor',
      cell: ({ row }) => (
        <div>
          <p className="font-medium text-slate-900">{row.original.name}</p>
          <p className="text-xs text-slate-500">
            {row.original.phone || '-'} &bull; {row.original.email || '-'}
          </p>
        </div>
      ),
    },
    {
      accessorKey: 'isImport',
      header: 'Kategori',
      cell: ({ row }) =>
        row.original.isImport ? (
          <Badge variant="warning">Vendor Impor</Badge>
        ) : (
          <Badge variant="secondary">Lokal</Badge>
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
      id: 'actions',
      header: 'Aksi',
      enableSorting: false,
      cell: ({ row }) => (
        <div className="flex items-center gap-1.5">
          {canUpdateVendor ? (
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                setEditingVendor(row.original);
                vendorForm.reset({
                  code: row.original.code,
                  name: row.original.name,
                  taxId: row.original.taxId ?? '',
                  phone: row.original.phone ?? '',
                  email: row.original.email ?? '',
                  address: row.original.address ?? '',
                  isImport: row.original.isImport,
                  isActive: row.original.isActive,
                });
                setVDialogOpen(true);
              }}
            >
              <Edit2 className="h-3.5 w-3.5" />
              Ubah
            </Button>
          ) : null}
          {canDeleteVendor && row.original.isActive ? (
            <Button
              variant="ghost"
              size="sm"
              className="text-red-600 hover:bg-red-50 hover:text-red-700"
              onClick={() => {
                if (window.confirm(`Nonaktifkan vendor "${row.original.name}"?`)) {
                  deleteVendorMutation.mutate(row.original.id);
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

  const customerColumns: ColumnDef<CustomerRecord, unknown>[] = [
    {
      accessorKey: 'code',
      header: 'Kode',
      cell: ({ row }) => <span className="font-mono text-xs font-bold">{row.original.code}</span>,
    },
    {
      accessorKey: 'name',
      header: 'Nama Customer',
      cell: ({ row }) => (
        <div>
          <p className="font-medium text-slate-900">{row.original.name}</p>
          <p className="text-xs text-slate-500">
            {row.original.phone || '-'} &bull; {row.original.email || '-'}
          </p>
        </div>
      ),
    },
    {
      accessorKey: 'taxId',
      header: 'NPWP / Tax ID',
      enableSorting: false,
      cell: ({ row }) => <span className="font-mono text-xs">{row.original.taxId || '-'}</span>,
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
          {canUpdateCustomer ? (
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                setEditingCustomer(row.original);
                customerForm.reset({
                  code: row.original.code,
                  name: row.original.name,
                  taxId: row.original.taxId ?? '',
                  phone: row.original.phone ?? '',
                  email: row.original.email ?? '',
                  address: row.original.address ?? '',
                  isActive: row.original.isActive,
                });
                setCDialogOpen(true);
              }}
            >
              <Edit2 className="h-3.5 w-3.5" />
              Ubah
            </Button>
          ) : null}
          {canDeleteCustomer && row.original.isActive ? (
            <Button
              variant="ghost"
              size="sm"
              className="text-red-600 hover:bg-red-50 hover:text-red-700"
              onClick={() => {
                if (window.confirm(`Nonaktifkan customer "${row.original.name}"?`)) {
                  deleteCustomerMutation.mutate(row.original.id);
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

  if (!hasAnyPermission(['master.vendor:read', 'master.customer:read'])) {
    return (
      <div className="rounded-xl border border-amber-200 bg-amber-50 p-6 text-sm text-amber-800">
        Anda tidak memiliki izin akses untuk melihat halaman Vendor & Customer.
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl font-bold text-slate-900">Vendor & Customer</h1>
          <p className="text-sm text-slate-600">
            Kelola data pemasok (lokal/impor) serta pelanggan untuk transaksi pembelian & pengiriman.
          </p>
        </div>

        {activeTab === 'vendors' && canCreateVendor ? (
          <Button
            onClick={() => {
              setEditingVendor(null);
              vendorForm.reset({
                code: '',
                name: '',
                taxId: '',
                phone: '',
                email: '',
                address: '',
                isImport: false,
                isActive: true,
              });
              setVDialogOpen(true);
            }}
            className="min-h-[42px]"
          >
            <Plus className="h-4 w-4" />
            Tambah Vendor
          </Button>
        ) : null}

        {activeTab === 'customers' && canCreateCustomer ? (
          <Button
            onClick={() => {
              setEditingCustomer(null);
              customerForm.reset({
                code: '',
                name: '',
                taxId: '',
                phone: '',
                email: '',
                address: '',
                isActive: true,
              });
              setCDialogOpen(true);
            }}
            className="min-h-[42px]"
          >
            <Plus className="h-4 w-4" />
            Tambah Customer
          </Button>
        ) : null}
      </div>

      <div className="flex gap-2 border-b border-slate-200">
        {canReadVendor ? (
          <button
            type="button"
            onClick={() => setActiveTab('vendors')}
            className={cn(
              'border-b-2 px-4 py-2.5 text-sm font-medium transition-colors cursor-pointer',
              activeTab === 'vendors'
                ? 'border-slate-900 text-slate-900'
                : 'border-transparent text-slate-500 hover:text-slate-800',
            )}
          >
            Vendor / Pemasok
          </button>
        ) : null}
        {canReadCustomer ? (
          <button
            type="button"
            onClick={() => setActiveTab('customers')}
            className={cn(
              'border-b-2 px-4 py-2.5 text-sm font-medium transition-colors cursor-pointer',
              activeTab === 'customers'
                ? 'border-slate-900 text-slate-900'
                : 'border-transparent text-slate-500 hover:text-slate-800',
            )}
          >
            Customer / Pelanggan
          </button>
        ) : null}
      </div>

      {activeTab === 'vendors' && canReadVendor ? (
        <DataTable
          columns={vendorColumns}
          data={vendorsQuery.data?.data ?? []}
          meta={vendorsQuery.data?.meta}
          isLoading={vendorsQuery.isLoading}
          isFetching={vendorsQuery.isFetching}
          isError={vendorsQuery.isError}
          errorMessage={vendorsQuery.error instanceof ApiError ? vendorsQuery.error.message : undefined}
          onRetry={() => vendorsQuery.refetch()}
          search={vSearch}
          onSearchChange={(val) => {
            setVSearch(val);
            setVPage(1);
          }}
          searchPlaceholder="Cari kode atau nama vendor..."
          page={vPage}
          onPageChange={setVPage}
          sortBy={vSortBy}
          sortOrder={vSortOrder}
          onSortChange={(col, order) => {
            setVSortBy(col);
            setVSortOrder(order);
            setVPage(1);
          }}
          emptyTitle="Belum ada data vendor"
        />
      ) : null}

      {activeTab === 'customers' && canReadCustomer ? (
        <DataTable
          columns={customerColumns}
          data={customersQuery.data?.data ?? []}
          meta={customersQuery.data?.meta}
          isLoading={customersQuery.isLoading}
          isFetching={customersQuery.isFetching}
          isError={customersQuery.isError}
          errorMessage={customersQuery.error instanceof ApiError ? customersQuery.error.message : undefined}
          onRetry={() => customersQuery.refetch()}
          search={cSearch}
          onSearchChange={(val) => {
            setCSearch(val);
            setCPage(1);
          }}
          searchPlaceholder="Cari kode atau nama customer..."
          page={cPage}
          onPageChange={setCPage}
          sortBy={cSortBy}
          sortOrder={cSortOrder}
          onSortChange={(col, order) => {
            setCSortBy(col);
            setCSortOrder(order);
            setCPage(1);
          }}
          emptyTitle="Belum ada data customer"
        />
      ) : null}

      {/* Dialog Vendor */}
      <Dialog
        open={vDialogOpen}
        onOpenChange={(open) => {
          setVDialogOpen(open);
          if (!open) setEditingVendor(null);
        }}
        title={editingVendor ? `Ubah Vendor: ${editingVendor.code}` : 'Tambah Vendor Baru'}
      >
        <form
          onSubmit={vendorForm.handleSubmit((vals) => {
            const payload: CreateVendorInput = {
              ...vals,
              taxId: vals.taxId ? vals.taxId : null,
              phone: vals.phone ? vals.phone : null,
              email: vals.email ? vals.email : null,
              address: vals.address ? vals.address : null,
            };
            if (editingVendor) {
              const parsed = UpdateVendorSchema.safeParse(payload);
              if (parsed.success) updateVendorMutation.mutate({ id: editingVendor.id, payload: parsed.data });
            } else {
              createVendorMutation.mutate(payload);
            }
          })}
          className="space-y-4"
        >
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <Label htmlFor="v-code">Kode Vendor</Label>
              <Input id="v-code" placeholder="VND-001" {...vendorForm.register('code')} />
              {vendorForm.formState.errors.code ? (
                <p className="mt-1 text-xs text-red-600">{vendorForm.formState.errors.code.message}</p>
              ) : null}
            </div>
            <div>
              <Label htmlFor="v-tax">NPWP / Tax ID</Label>
              <Input id="v-tax" {...vendorForm.register('taxId')} />
            </div>
          </div>
          <div>
            <Label htmlFor="v-name">Nama Vendor</Label>
            <Input id="v-name" placeholder="PT Pemasok Jaya" {...vendorForm.register('name')} />
            {vendorForm.formState.errors.name ? (
              <p className="mt-1 text-xs text-red-600">{vendorForm.formState.errors.name.message}</p>
            ) : null}
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <Label htmlFor="v-phone">Telepon</Label>
              <Input id="v-phone" {...vendorForm.register('phone')} />
            </div>
            <div>
              <Label htmlFor="v-email">Email</Label>
              <Input id="v-email" type="email" {...vendorForm.register('email')} />
              {vendorForm.formState.errors.email ? (
                <p className="mt-1 text-xs text-red-600">{vendorForm.formState.errors.email.message}</p>
              ) : null}
            </div>
          </div>
          <div>
            <Label htmlFor="v-address">Alamat</Label>
            <Textarea id="v-address" {...vendorForm.register('address')} />
          </div>
          <div className="flex flex-wrap gap-4">
            <label className="flex items-center gap-2 text-sm text-slate-700 cursor-pointer">
              <input type="checkbox" className="h-4 w-4 rounded border-slate-300" {...vendorForm.register('isImport')} />
              Vendor Impor (Bea Cukai)
            </label>
            <label className="flex items-center gap-2 text-sm text-slate-700 cursor-pointer">
              <input type="checkbox" className="h-4 w-4 rounded border-slate-300" {...vendorForm.register('isActive')} />
              Vendor Aktif
            </label>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="outline" onClick={() => setVDialogOpen(false)}>
              Batal
            </Button>
            <Button type="submit" disabled={createVendorMutation.isPending || updateVendorMutation.isPending}>
              {createVendorMutation.isPending || updateVendorMutation.isPending ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : null}
              Simpan
            </Button>
          </div>
        </form>
      </Dialog>

      {/* Dialog Customer */}
      <Dialog
        open={cDialogOpen}
        onOpenChange={(open) => {
          setCDialogOpen(open);
          if (!open) setEditingCustomer(null);
        }}
        title={editingCustomer ? `Ubah Customer: ${editingCustomer.code}` : 'Tambah Customer Baru'}
      >
        <form
          onSubmit={customerForm.handleSubmit((vals) => {
            const payload: CreateCustomerInput = {
              ...vals,
              taxId: vals.taxId ? vals.taxId : null,
              phone: vals.phone ? vals.phone : null,
              email: vals.email ? vals.email : null,
              address: vals.address ? vals.address : null,
            };
            if (editingCustomer) {
              const parsed = UpdateCustomerSchema.safeParse(payload);
              if (parsed.success) updateCustomerMutation.mutate({ id: editingCustomer.id, payload: parsed.data });
            } else {
              createCustomerMutation.mutate(payload);
            }
          })}
          className="space-y-4"
        >
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <Label htmlFor="c-code">Kode Customer</Label>
              <Input id="c-code" placeholder="CUST-001" {...customerForm.register('code')} />
              {customerForm.formState.errors.code ? (
                <p className="mt-1 text-xs text-red-600">{customerForm.formState.errors.code.message}</p>
              ) : null}
            </div>
            <div>
              <Label htmlFor="c-tax">NPWP / Tax ID</Label>
              <Input id="c-tax" {...customerForm.register('taxId')} />
            </div>
          </div>
          <div>
            <Label htmlFor="c-name">Nama Customer</Label>
            <Input id="c-name" placeholder="PT Pelanggan Sejahtera" {...customerForm.register('name')} />
            {customerForm.formState.errors.name ? (
              <p className="mt-1 text-xs text-red-600">{customerForm.formState.errors.name.message}</p>
            ) : null}
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <Label htmlFor="c-phone">Telepon</Label>
              <Input id="c-phone" {...customerForm.register('phone')} />
            </div>
            <div>
              <Label htmlFor="c-email">Email</Label>
              <Input id="c-email" type="email" {...customerForm.register('email')} />
              {customerForm.formState.errors.email ? (
                <p className="mt-1 text-xs text-red-600">{customerForm.formState.errors.email.message}</p>
              ) : null}
            </div>
          </div>
          <div>
            <Label htmlFor="c-address">Alamat</Label>
            <Textarea id="c-address" {...customerForm.register('address')} />
          </div>
          <label className="flex items-center gap-2 text-sm text-slate-700 cursor-pointer">
            <input type="checkbox" className="h-4 w-4 rounded border-slate-300" {...customerForm.register('isActive')} />
            Customer Aktif
          </label>
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="outline" onClick={() => setCDialogOpen(false)}>
              Batal
            </Button>
            <Button type="submit" disabled={createCustomerMutation.isPending || updateCustomerMutation.isPending}>
              {createCustomerMutation.isPending || updateCustomerMutation.isPending ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : null}
              Simpan
            </Button>
          </div>
        </form>
      </Dialog>
    </div>
  );
}
