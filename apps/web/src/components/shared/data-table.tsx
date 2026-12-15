'use client';

import * as React from 'react';
import {
  flexRender,
  getCoreRowModel,
  useReactTable,
  type ColumnDef,
  type SortingState,
} from '@tanstack/react-table';
import {
  AlertCircle,
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
  Inbox,
  Loader2,
  RefreshCw,
  Search,
} from 'lucide-react';
import type { PaginationMeta } from '@wms/shared';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { cn } from '@/lib/utils';

export interface DataTableProps<TData> {
  columns: ColumnDef<TData, unknown>[];
  data: TData[];
  meta?: PaginationMeta;
  isLoading?: boolean;
  isFetching?: boolean;
  isError?: boolean;
  errorMessage?: string;
  onRetry?: () => void;
  search?: string;
  onSearchChange?: (value: string) => void;
  searchPlaceholder?: string;
  page?: number;
  onPageChange?: (page: number) => void;
  sortBy?: string;
  sortOrder?: 'asc' | 'desc';
  onSortChange?: (sortBy: string, sortOrder: 'asc' | 'desc') => void;
  filters?: React.ReactNode;
  actions?: React.ReactNode;
  emptyTitle?: string;
  emptyDescription?: string;
}

export function DataTable<TData>({
  columns,
  data,
  meta,
  isLoading = false,
  isFetching = false,
  isError = false,
  errorMessage = 'Gagal memuat data dari server.',
  onRetry,
  search = '',
  onSearchChange,
  searchPlaceholder = 'Cari data...',
  page = 1,
  onPageChange,
  sortBy,
  sortOrder = 'desc',
  onSortChange,
  filters,
  actions,
  emptyTitle = 'Belum ada data',
  emptyDescription = 'Data yang Anda cari belum tersedia atau tidak cocok dengan filter.',
}: DataTableProps<TData>) {
  const [localSearch, setLocalSearch] = React.useState(search);

  React.useEffect(() => {
    setLocalSearch(search);
  }, [search]);

  React.useEffect(() => {
    if (!onSearchChange) return;
    const timer = setTimeout(() => {
      if (localSearch !== search) {
        onSearchChange(localSearch);
      }
    }, 350);
    return () => clearTimeout(timer);
  }, [localSearch, search, onSearchChange]);

  const sorting: SortingState = React.useMemo(() => {
    if (!sortBy) return [];
    return [{ id: sortBy, desc: sortOrder === 'desc' }];
  }, [sortBy, sortOrder]);

  const table = useReactTable({
    data,
    columns,
    state: { sorting },
    manualPagination: true,
    manualSorting: true,
    pageCount: meta?.totalPages ?? 1,
    getCoreRowModel: getCoreRowModel(),
    onSortingChange: (updater) => {
      if (!onSortChange) return;
      const nextSorting = typeof updater === 'function' ? updater(sorting) : updater;
      if (nextSorting.length > 0) {
        const first = nextSorting[0];
        onSortChange(first.id, first.desc ? 'desc' : 'asc');
      } else if (sortBy) {
        onSortChange(sortBy, sortOrder === 'asc' ? 'desc' : 'asc');
      }
    },
  });

  const currentPage = meta?.page ?? page;
  const totalPages = meta?.totalPages ?? 1;
  const totalItems = meta?.total ?? data.length;

  const pageNumbers = React.useMemo(() => {
    const maxButtons = 5;
    if (totalPages <= maxButtons) {
      return Array.from({ length: Math.max(1, totalPages) }, (_, i) => i + 1);
    }
    let start = Math.max(1, currentPage - 2);
    const end = Math.min(totalPages, start + maxButtons - 1);
    if (end - start < maxButtons - 1) {
      start = Math.max(1, end - maxButtons + 1);
    }
    return Array.from({ length: end - start + 1 }, (_, i) => start + i);
  }, [currentPage, totalPages]);

  return (
    <div className="space-y-4">
      {/* Warm Peach Filter Panel (matches Mologiz Pembelian / Penjualan reference) */}
      {filters ? (
        <div className="flex flex-wrap items-center gap-2.5 rounded-2xl border border-orange-100/90 bg-[#FFF7ED]/75 p-3.5 shadow-[0_1px_6px_rgba(234,88,12,0.03)]">
          {filters}
        </div>
      ) : null}

      {/* Search + Actions Toolbar */}
      {(onSearchChange || actions) && (
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-1 flex-wrap items-center gap-2">
            {onSearchChange ? (
              <div className="flex w-full items-center gap-2 sm:w-auto">
                <div className="relative flex-1 sm:w-72">
                  <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                  <Input
                    value={localSearch}
                    onChange={(e) => setLocalSearch(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        onSearchChange(localSearch);
                      }
                    }}
                    placeholder={searchPlaceholder}
                    className="rounded-full border-slate-200/80 bg-slate-100/80 pl-10 focus-visible:bg-white"
                    aria-label={searchPlaceholder}
                  />
                </div>
                <Button
                  type="button"
                  size="sm"
                  onClick={() => onSearchChange(localSearch)}
                  className="h-9 shrink-0 rounded-full px-4"
                >
                  Cari
                </Button>
              </div>
            ) : null}
          </div>
          {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
        </div>
      )}

      <div className="overflow-hidden rounded-2xl border border-slate-100 bg-white shadow-[0_2px_12px_rgba(15,23,42,0.04)]">
        <div className="relative">
          {isFetching && !isLoading ? (
            <div className="absolute right-3 top-2.5 z-10 flex items-center gap-1.5 rounded-full bg-orange-600/95 px-2.5 py-1 text-xs font-medium text-white shadow-sm">
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
              Memperbarui...
            </div>
          ) : null}

          <Table>
            <TableHeader>
              {table.getHeaderGroups().map((headerGroup) => (
                <TableRow key={headerGroup.id} className="hover:bg-transparent">
                  {headerGroup.headers.map((header) => {
                    const canSort = header.column.getCanSort() && Boolean(onSortChange);
                    const sorted = header.column.getIsSorted();
                    return (
                      <TableHead key={header.id}>
                        {header.isPlaceholder ? null : canSort ? (
                          <button
                            type="button"
                            onClick={header.column.getToggleSortingHandler()}
                            className="inline-flex items-center gap-1.5 font-semibold text-slate-600 hover:text-slate-900 cursor-pointer"
                          >
                            {flexRender(header.column.columnDef.header, header.getContext())}
                            {sorted === 'asc' ? (
                              <ArrowUp className="h-3.5 w-3.5 text-orange-600" />
                            ) : sorted === 'desc' ? (
                              <ArrowDown className="h-3.5 w-3.5 text-orange-600" />
                            ) : (
                              <ArrowUpDown className="h-3.5 w-3.5 text-slate-400" />
                            )}
                          </button>
                        ) : (
                          flexRender(header.column.columnDef.header, header.getContext())
                        )}
                      </TableHead>
                    );
                  })}
                </TableRow>
              ))}
            </TableHeader>

            <TableBody>
              {isLoading ? (
                Array.from({ length: 5 }).map((_, idx) => (
                  <TableRow key={`skeleton-${idx}`}>
                    {columns.map((_col, colIdx) => (
                      <TableCell key={`skeleton-cell-${idx}-${colIdx}`}>
                        <div className="h-4 w-full animate-pulse rounded bg-slate-200" />
                      </TableCell>
                    ))}
                  </TableRow>
                ))
              ) : isError ? (
                <TableRow>
                  <TableCell colSpan={columns.length} className="py-12 text-center">
                    <div className="mx-auto flex max-w-md flex-col items-center gap-3">
                      <div className="flex h-11 w-11 items-center justify-center rounded-full bg-red-50 text-red-600">
                        <AlertCircle className="h-6 w-6" />
                      </div>
                      <div>
                        <p className="font-medium text-slate-900">Terjadi Kesalahan</p>
                        <p className="mt-1 text-sm text-slate-500">{errorMessage}</p>
                      </div>
                      {onRetry ? (
                        <Button variant="outline" size="sm" onClick={onRetry}>
                          <RefreshCw className="h-4 w-4" />
                          Coba Lagi
                        </Button>
                      ) : null}
                    </div>
                  </TableCell>
                </TableRow>
              ) : table.getRowModel().rows.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={columns.length} className="py-12 text-center">
                    <div className="mx-auto flex max-w-md flex-col items-center gap-2.5">
                      <div className="flex h-11 w-11 items-center justify-center rounded-full bg-slate-100 text-slate-500">
                        <Inbox className="h-6 w-6" />
                      </div>
                      <div>
                        <p className="font-medium text-slate-900">{emptyTitle}</p>
                        <p className="mt-1 text-sm text-slate-500">{emptyDescription}</p>
                      </div>
                    </div>
                  </TableCell>
                </TableRow>
              ) : (
                table.getRowModel().rows.map((row) => (
                  <TableRow key={row.id}>
                    {row.getVisibleCells().map((cell) => (
                      <TableCell key={cell.id}>
                        {flexRender(cell.column.columnDef.cell, cell.getContext())}
                      </TableCell>
                    ))}
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        </div>

        <div className="flex flex-col gap-3 border-t border-slate-100 bg-white px-5 py-3.5 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-xs text-slate-500">
            Menampilkan <span className="font-semibold text-slate-900">{data.length}</span> dari{' '}
            <span className="font-semibold text-slate-900">{totalItems}</span> data
          </p>

          {onPageChange ? (
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => onPageChange(1)}
                disabled={currentPage <= 1 || isLoading}
                className="flex h-7 w-7 items-center justify-center rounded-full text-slate-500 transition-colors hover:bg-orange-50 hover:text-orange-600 disabled:pointer-events-none disabled:opacity-35 cursor-pointer"
                aria-label="Halaman pertama"
              >
                <ChevronsLeft className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() => onPageChange(Math.max(1, currentPage - 1))}
                disabled={currentPage <= 1 || isLoading}
                className="flex h-7 w-7 items-center justify-center rounded-full text-slate-500 transition-colors hover:bg-orange-50 hover:text-orange-600 disabled:pointer-events-none disabled:opacity-35 cursor-pointer"
                aria-label="Sebelumnya"
              >
                <ChevronLeft className="h-3.5 w-3.5" />
              </button>

              {pageNumbers.map((num) => {
                const isActive = num === currentPage;
                return (
                  <button
                    key={num}
                    type="button"
                    onClick={() => onPageChange(num)}
                    disabled={isLoading}
                    className={cn(
                      'flex h-7 min-w-7 items-center justify-center rounded-full px-2 text-xs font-semibold transition-all cursor-pointer',
                      isActive
                        ? 'bg-gradient-to-r from-orange-500 to-orange-600 text-white shadow-sm shadow-orange-500/30'
                        : 'text-slate-600 hover:bg-orange-50 hover:text-orange-600',
                    )}
                  >
                    {num}
                  </button>
                );
              })}

              <button
                type="button"
                onClick={() => onPageChange(Math.min(totalPages || 1, currentPage + 1))}
                disabled={currentPage >= totalPages || totalPages === 0 || isLoading}
                className="flex h-7 w-7 items-center justify-center rounded-full text-slate-500 transition-colors hover:bg-orange-50 hover:text-orange-600 disabled:pointer-events-none disabled:opacity-35 cursor-pointer"
                aria-label="Berikutnya"
              >
                <ChevronRight className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() => onPageChange(Math.max(1, totalPages))}
                disabled={currentPage >= totalPages || totalPages === 0 || isLoading}
                className="flex h-7 w-7 items-center justify-center rounded-full text-slate-500 transition-colors hover:bg-orange-50 hover:text-orange-600 disabled:pointer-events-none disabled:opacity-35 cursor-pointer"
                aria-label="Halaman terakhir"
              >
                <ChevronsRight className="h-3.5 w-3.5" />
              </button>
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}
