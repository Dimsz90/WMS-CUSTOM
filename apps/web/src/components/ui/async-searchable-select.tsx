'use client';

import * as React from 'react';
import { useQuery } from '@tanstack/react-query';
import { Check, ChevronDown, Loader2, Search, X } from 'lucide-react';
import { apiClient } from '@/lib/api-client';
import { cn, formatNumberID } from '@/lib/utils';

export interface AsyncSelectOption<T = unknown> {
  value: string;
  label: string;
  sublabel?: string;
  raw: T;
}

export interface AsyncSearchableSelectProps<T> {
  value: string;
  onChange: (value: string, item?: T | null) => void;
  endpoint: string;
  extraParams?: Record<string, string | number | boolean | undefined>;
  mapOption: (item: T) => { value: string; label: string; sublabel?: string };
  filterItems?: (items: T[]) => T[];
  sortItems?: (items: T[]) => T[];
  initialLabel?: string;
  placeholder?: string;
  searchPlaceholder?: string;
  emptyMessage?: string;
  disabled?: boolean;
  required?: boolean;
  limit?: number;
  className?: string;
}

export function AsyncSearchableSelect<T>({
  value,
  onChange,
  endpoint,
  extraParams,
  mapOption,
  filterItems,
  sortItems,
  initialLabel,
  placeholder = 'Cari & pilih data...',
  searchPlaceholder = 'Ketik kata kunci (SKU, nama, kode)...',
  emptyMessage = 'Data tidak ditemukan.',
  disabled = false,
  required = false,
  limit = 25,
  className,
}: AsyncSearchableSelectProps<T>) {
  const containerRef = React.useRef<HTMLDivElement>(null);
  const searchInputRef = React.useRef<HTMLInputElement>(null);
  const fieldId = React.useId();
  const [open, setOpen] = React.useState(false);
  const [query, setQuery] = React.useState('');
  const [debouncedQuery, setDebouncedQuery] = React.useState('');
  const [cachedLabels, setCachedLabels] = React.useState<Record<string, string>>({});

  // Debounce search input so server queries stay fast even with 4,000+ SKUs
  React.useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedQuery(query.trim());
    }, 250);
    return () => clearTimeout(timer);
  }, [query]);

  const paramsKey = JSON.stringify(extraParams ?? {});

  const listQuery = useQuery({
    queryKey: ['async-select', endpoint, paramsKey, debouncedQuery, limit],
    queryFn: () =>
      apiClient.getPaginated<T>(endpoint, {
        page: 1,
        limit,
        ...(debouncedQuery ? { search: debouncedQuery } : {}),
        ...(extraParams ?? {}),
      }),
    enabled: open || (Boolean(value) && !cachedLabels[value] && !initialLabel),
    staleTime: 30 * 1000,
    placeholderData: (prev) => prev,
  });

  const options = React.useMemo<AsyncSelectOption<T>[]>(() => {
    let rawList = listQuery.data?.data ?? [];
    if (filterItems) rawList = filterItems(rawList);
    if (sortItems) rawList = sortItems([...rawList]);
    return rawList.map((item) => {
      const mapped = mapOption(item);
      return { ...mapped, raw: item };
    });
  }, [listQuery.data, filterItems, sortItems, mapOption]);

  // Cache labels of fetched options so selected label persists after closing/filtering
  React.useEffect(() => {
    if (options.length === 0) return;
    setCachedLabels((prev) => {
      let changed = false;
      const next = { ...prev };
      for (const opt of options) {
        if (next[opt.value] !== opt.label) {
          next[opt.value] = opt.label;
          changed = true;
        }
      }
      return changed ? next : prev;
    });
  }, [options]);

  const selectedLabel = React.useMemo(() => {
    if (!value) return '';
    const live = options.find((o) => o.value === value);
    if (live) return live.label;
    if (cachedLabels[value]) return cachedLabels[value];
    if (initialLabel) return initialLabel;
    return value;
  }, [value, options, cachedLabels, initialLabel]);

  React.useEffect(() => {
    if (!open) return;
    requestAnimationFrame(() => {
      searchInputRef.current?.focus();
    });

    const handleClickOutside = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setOpen(false);
      }
    };

    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [open]);

  const totalCount = listQuery.data?.meta?.total ?? options.length;

  return (
    <div ref={containerRef} className={cn('relative w-full', className)}>
      {required ? (
        <input
          id={`${fieldId}-req`}
          tabIndex={-1}
          value={value}
          onChange={() => {}}
          required
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 h-full w-full opacity-0"
        />
      ) : null}

      <button
        type="button"
        disabled={disabled}
        onClick={() => {
          if (disabled) return;
          setOpen((prev) => !prev);
        }}
        className={cn(
          'flex h-9 w-full items-center justify-between gap-2 rounded-xl border border-slate-200/90 bg-white px-3 py-1.5 text-left text-sm text-slate-950 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600/20 focus-visible:border-blue-600 disabled:cursor-not-allowed disabled:bg-slate-100 disabled:text-slate-500 cursor-pointer',
          open && 'border-blue-600 ring-2 ring-blue-600/20',
        )}
      >
        <span className={cn('truncate', !value && 'text-slate-400')}>
          {value ? selectedLabel : placeholder}
        </span>
        <div className="flex shrink-0 items-center gap-1">
          {value && !required && !disabled ? (
            <span
              role="button"
              tabIndex={-1}
              onClick={(e) => {
                e.stopPropagation();
                onChange('', null);
              }}
              className="rounded p-0.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              aria-label="Hapus pilihan"
            >
              <X className="h-3.5 w-3.5" />
            </span>
          ) : null}
          <ChevronDown
            className={cn('h-4 w-4 text-slate-400 transition-transform', open && 'rotate-180 text-blue-600')}
          />
        </div>
      </button>

      {open ? (
        <div className="absolute left-0 top-full z-50 mt-1 w-full min-w-[260px] overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xl shadow-slate-900/10">
          <div className="flex items-center gap-2 border-b border-slate-100 bg-slate-50/80 px-3 py-2">
            {listQuery.isFetching ? (
              <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin text-blue-600" />
            ) : (
              <Search className="h-3.5 w-3.5 shrink-0 text-slate-400" />
            )}
            <input
              ref={searchInputRef}
              id={`${fieldId}-search`}
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={searchPlaceholder}
              className="w-full bg-transparent text-xs text-slate-950 placeholder:text-slate-400 focus:outline-none"
            />
            {query ? (
              <button
                type="button"
                onClick={() => setQuery('')}
                className="text-slate-400 hover:text-slate-700 cursor-pointer"
                aria-label="Bersihkan pencarian"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            ) : null}
          </div>

          <div className="max-h-60 overflow-y-auto p-1">
            {listQuery.isLoading && options.length === 0 ? (
              <p className="px-3 py-5 text-center text-xs text-slate-400">Memuat data...</p>
            ) : options.length === 0 ? (
              <p className="px-3 py-5 text-center text-xs text-slate-400">{emptyMessage}</p>
            ) : (
              options.map((opt) => {
                const isSelected = opt.value === value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => {
                      setCachedLabels((prev) => ({ ...prev, [opt.value]: opt.label }));
                      onChange(opt.value, opt.raw);
                      setOpen(false);
                    }}
                    className={cn(
                      'flex w-full items-center justify-between gap-2 rounded-xl px-2.5 py-2 text-left text-xs transition-colors cursor-pointer',
                      isSelected
                        ? 'bg-blue-50 font-semibold text-blue-800'
                        : 'text-slate-800 hover:bg-slate-50',
                    )}
                  >
                    <div className="min-w-0">
                      <p className="truncate">{opt.label}</p>
                      {opt.sublabel ? (
                        <p className="truncate text-[11px] text-slate-500">{opt.sublabel}</p>
                      ) : null}
                    </div>
                    {isSelected ? <Check className="h-3.5 w-3.5 shrink-0 text-blue-600" /> : null}
                  </button>
                );
              })
            )}
          </div>

          {totalCount > options.length ? (
            <div className="border-t border-slate-100 bg-blue-50/40 px-3 py-1.5 text-[10px] font-medium text-slate-500">
              Menampilkan {formatNumberID(options.length)} dari{' '}
              <span className="font-bold text-slate-700">{formatNumberID(totalCount)}</span> data — ketik untuk mencari lebih spesifik.
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
