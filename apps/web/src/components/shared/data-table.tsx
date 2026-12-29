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
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
  Loader2,
  RefreshCw,
  Search,
  X,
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
  errorMessage = 'Gagal memuat data.',
  onRetry,
  search = '',
  onSearchChange,
  searchPlaceholder = 'Cari...',
  page = 1,
  onPageChange,
  sortBy,
  sortOrder = 'desc',
  onSortChange,
  filters,
  actions,
  emptyTitle = 'Tidak ada data.',
  emptyDescription,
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
    }, 300);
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

  const hasToolbar = Boolean(onSearchChange || filters || actions);

  return (
    <div className="space-y-3">
      {hasToolbar ? (
        <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-1 flex-wrap items-center gap-2">
            {onSearchChange ? (
              <div className="relative w-full sm:w-64">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                <Input
                  value={localSearch}
                  onChange={(e) => setLocalSearch(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      onSearchChange(localSearch);
                    }
                  }}
                  placeholder={searchPlaceholder}
                  className="pl-8.5 pr-7"
                  aria-label={searchPlaceholder}
                />
                {localSearch ? (
                  <button
                    type="button"
                    onClick={() => {
                      setLocalSearch('');
                      onSearchChange('');
                    }}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
                    aria-label="Hapus pencarian"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                ) : null}
              </div>
            ) : null}
            {filters}
          </div>
          {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
        </div>
      ) : null}

      <div className="overflow-hidden rounded-lg border border-slate-200 bg-white">
        <div className="relative">
          {isFetching && !isLoading ? (
            <div className="absolute right-3 top-2 z-10 flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-2 py-0.5 text-xs text-slate-600 shadow-xs">
              <Loader2 className="h-3 w-3 animate-spin text-slate-500" />
              Memuat
            </div>
          ) : null}

          {/* Desktop table */}
          <div className="hidden md:block">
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
                              className="inline-flex items-center gap-1 font-medium text-slate-600 hover:text-slate-900 cursor-pointer"
                            >
                              {flexRender(header.column.columnDef.header, header.getContext())}
                              {sorted === 'asc' ? (
                                <ArrowUp className="h-3.5 w-3.5 text-slate-900" />
                              ) : sorted === 'desc' ? (
                                <ArrowDown className="h-3.5 w-3.5 text-slate-900" />
                              ) : (
                                <ArrowUpDown className="h-3 w-3 text-slate-400" />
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
                          <div className="h-4 w-full animate-pulse rounded bg-slate-100" />
                        </TableCell>
                      ))}
                    </TableRow>
                  ))
                ) : isError ? (
                  <TableRow>
                    <TableCell colSpan={columns.length} className="py-10 text-center">
                      <p className="text-sm text-rose-700">{errorMessage}</p>
                      {onRetry ? (
                        <Button variant="outline" size="sm" onClick={onRetry} className="mt-2.5">
                          <RefreshCw className="h-3.5 w-3.5" />
                          Coba lagi
                        </Button>
                      ) : null}
                    </TableCell>
                  </TableRow>
                ) : table.getRowModel().rows.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={columns.length} className="py-10 text-center">
                      <p className="text-sm text-slate-500">{emptyTitle}</p>
                      {emptyDescription ? (
                        <p className="mt-0.5 text-xs text-slate-400">{emptyDescription}</p>
                      ) : null}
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

          {/* Mobile stacked list */}
          <div className="divide-y divide-slate-200 md:hidden">
            {isLoading ? (
              Array.from({ length: 4 }).map((_, idx) => (
                <div key={`m-skel-${idx}`} className="space-y-2 p-3.5">
                  <div className="h-4 w-2/3 animate-pulse rounded bg-slate-100" />
                  <div className="h-3.5 w-full animate-pulse rounded bg-slate-100" />
                </div>
              ))
            ) : isError ? (
              <div className="p-6 text-center">
                <p className="text-sm text-rose-700">{errorMessage}</p>
                {onRetry ? (
                  <Button variant="outline" size="sm" onClick={onRetry} className="mt-2.5">
                    <RefreshCw className="h-3.5 w-3.5" />
                    Coba lagi
                  </Button>
                ) : null}
              </div>
            ) : table.getRowModel().rows.length === 0 ? (
              <div className="p-8 text-center">
                <p className="text-sm text-slate-500">{emptyTitle}</p>
                {emptyDescription ? (
                  <p className="mt-0.5 text-xs text-slate-400">{emptyDescription}</p>
                ) : null}
              </div>
            ) : (
              table.getRowModel().rows.map((row) => {
                const cells = row.getVisibleCells();
                const primaryCell = cells[0];
                const lastCell = cells.length > 1 ? cells[cells.length - 1] : null;
                const detailCells = cells.length > 2 ? cells.slice(1, cells.length - 1) : cells.slice(1);
                const lastHeader = lastCell?.column.columnDef.header;
                const lastIsAction =
                  typeof lastHeader === 'string' && /aksi|action|opsi/i.test(lastHeader);

                return (
                  <div key={row.id} className="space-y-2 bg-white p-3.5">
                    {primaryCell ? (
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0 flex-1 text-sm font-medium text-slate-900">
                          {flexRender(primaryCell.column.columnDef.cell, primaryCell.getContext())}
                        </div>
                        {lastCell && lastIsAction ? (
                          <div className="shrink-0">
                            {flexRender(lastCell.column.columnDef.cell, lastCell.getContext())}
                          </div>
                        ) : null}
                      </div>
                    ) : null}

                    <div className="space-y-1 border-t border-slate-100 pt-2 text-xs">
                      {(lastCell && !lastIsAction ? [...detailCells, lastCell] : detailCells).map((cell) => {
                        const headerDef = cell.column.columnDef.header;
                        const label = typeof headerDef === 'string' ? headerDef : cell.column.id;
                        return (
                          <div
                            key={cell.id}
                            className="flex items-start justify-between gap-3"
                          >
                            <span className="shrink-0 text-slate-500">{label}</span>
                            <div className="min-w-0 text-right text-slate-800">
                              {flexRender(cell.column.columnDef.cell, cell.getContext())}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>

        {(onPageChange || totalItems > 0) ? (
          <div className="flex flex-col gap-2 border-t border-slate-200 bg-slate-50/50 px-4 py-2.5 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-xs text-slate-500">
              {data.length} dari {totalItems}
            </p>

            {onPageChange && totalPages > 1 ? (
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => onPageChange(1)}
                  disabled={currentPage <= 1 || isLoading}
                  className="flex h-7 w-7 items-center justify-center rounded-md text-slate-500 transition-colors hover:bg-slate-200/70 hover:text-slate-900 disabled:pointer-events-none disabled:opacity-35 cursor-pointer"
                  aria-label="Halaman pertama"
                >
                  <ChevronsLeft className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => onPageChange(Math.max(1, currentPage - 1))}
                  disabled={currentPage <= 1 || isLoading}
                  className="flex h-7 w-7 items-center justify-center rounded-md text-slate-500 transition-colors hover:bg-slate-200/70 hover:text-slate-900 disabled:pointer-events-none disabled:opacity-35 cursor-pointer"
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
                        'flex h-7 min-w-7 items-center justify-center rounded-md px-2 text-xs font-medium transition-colors cursor-pointer',
                        isActive
                          ? 'bg-slate-900 text-white'
                          : 'text-slate-600 hover:bg-slate-200/70 hover:text-slate-900',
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
                  className="flex h-7 w-7 items-center justify-center rounded-md text-slate-500 transition-colors hover:bg-slate-200/70 hover:text-slate-900 disabled:pointer-events-none disabled:opacity-35 cursor-pointer"
                  aria-label="Berikutnya"
                >
                  <ChevronRight className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => onPageChange(Math.max(1, totalPages))}
                  disabled={currentPage >= totalPages || totalPages === 0 || isLoading}
                  className="flex h-7 w-7 items-center justify-center rounded-md text-slate-500 transition-colors hover:bg-slate-200/70 hover:text-slate-900 disabled:pointer-events-none disabled:opacity-35 cursor-pointer"
                  aria-label="Halaman terakhir"
                >
                  <ChevronsRight className="h-3.5 w-3.5" />
                </button>
              </div>
            ) : null}
          </div>
        ) : null}
      </div>
    </div>
  );
}
