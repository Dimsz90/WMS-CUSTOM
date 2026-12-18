'use client';

import * as React from 'react';
import Link from 'next/link';
import {
  ArrowDown,
  ArrowRight,
  ArrowUp,
  Boxes,
  Building2,
  Car,
  Check,
  ChevronRight,
  ClipboardCheck,
  ClipboardList,
  FileText,
  Loader2,
  Package,
  Pencil,
  ReceiptText,
  RotateCcw,
  ShoppingCart,
  Truck,
  Wrench,
  type LucideIcon,
} from 'lucide-react';
import { ReferenceLink } from '@/components/shared/reference-link';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { cn, formatCurrencyIDR } from '@/lib/utils';

export interface ShortcutCatalogItem {
  id: string;
  label: string;
  href: string;
  icon: LucideIcon;
  iconBgClass: string;
  permissions?: string[];
  barrackAllowed?: boolean;
}

export const SHORTCUT_CATALOG: ShortcutCatalogItem[] = [
  {
    id: 'work_order',
    label: 'Work Order',
    href: '/workshop',
    icon: Wrench,
    iconBgClass: 'bg-blue-600',
    permissions: ['workshop:read'],
    barrackAllowed: true,
  },
  {
    id: 'purchase_order',
    label: 'Purchase Order',
    href: '/purchasing',
    icon: ShoppingCart,
    iconBgClass: 'bg-emerald-600',
    permissions: ['purchasing:read'],
  },
  {
    id: 'goods_receipt',
    label: 'Penerimaan Barang (GRN)',
    href: '/receiving',
    icon: ClipboardCheck,
    iconBgClass: 'bg-violet-600',
    permissions: ['receiving:read'],
  },
  {
    id: 'master_item',
    label: 'Item & Sparepart',
    href: '/master/items',
    icon: Package,
    iconBgClass: 'bg-orange-500',
    permissions: ['master.item:read'],
  },
  {
    id: 'master_customer',
    label: 'Lokasi / Site & Vendor',
    href: '/master/partners',
    icon: Building2,
    iconBgClass: 'bg-purple-600',
    permissions: ['master.vendor:read', 'master.customer:create'],
  },
  {
    id: 'supplier_invoice',
    label: 'Invoice Supplier',
    href: '/finance/invoices',
    icon: ReceiptText,
    iconBgClass: 'bg-sky-600',
    permissions: ['finance.invoice:read'],
  },
  {
    id: 'sales_order',
    label: 'Sales Order',
    href: '/outbound',
    icon: FileText,
    iconBgClass: 'bg-indigo-600',
    permissions: ['outbound:read'],
  },
  {
    id: 'outbound_create',
    label: 'Pengeluaran Barang',
    href: '/outbound/create',
    icon: Truck,
    iconBgClass: 'bg-teal-600',
    permissions: ['outbound:create'],
  },
  {
    id: 'inbound_return',
    label: 'Retur Barang Masuk',
    href: '/inbound/return',
    icon: RotateCcw,
    iconBgClass: 'bg-rose-500',
    permissions: ['receiving:create'],
  },
  {
    id: 'master_unit',
    label: 'Unit CBU (Plat / VIN)',
    href: '/master/units',
    icon: Car,
    iconBgClass: 'bg-amber-600',
    permissions: ['master.item:read'],
    barrackAllowed: true,
  },
  {
    id: 'inventory_stock',
    label: 'Kartu Stok Gudang',
    href: '/inventory',
    icon: Boxes,
    iconBgClass: 'bg-cyan-600',
    permissions: ['inventory:read'],
  },
  {
    id: 'stocktake',
    label: 'Stocktake / Cycle Count',
    href: '/stocktake',
    icon: ClipboardList,
    iconBgClass: 'bg-slate-700',
    permissions: ['stocktake:read'],
  },
];

const DEFAULT_SHORTCUT_IDS = [
  'supplier_invoice',
  'purchase_order',
  'work_order',
  'master_item',
  'master_customer',
];

export function resolveAvailableShortcuts(
  hasPermission: (perm: string) => boolean,
  isBarrackPic: boolean,
): ShortcutCatalogItem[] {
  if (isBarrackPic) {
    return SHORTCUT_CATALOG.filter((s) => s.barrackAllowed);
  }
  return SHORTCUT_CATALOG.filter(
    (s) => !s.permissions || s.permissions.some((p) => hasPermission(p)),
  );
}

export function resolveActiveShortcuts(
  available: ShortcutCatalogItem[],
  savedIds?: string[],
): ShortcutCatalogItem[] {
  const byId = new Map(available.map((s) => [s.id, s]));
  if (Array.isArray(savedIds) && savedIds.length > 0) {
    const picked = savedIds
      .map((id) => byId.get(id))
      .filter((x): x is ShortcutCatalogItem => Boolean(x));
    if (picked.length > 0) return picked;
  }

  const defaults = DEFAULT_SHORTCUT_IDS.map((id) => byId.get(id)).filter(
    (x): x is ShortcutCatalogItem => Boolean(x),
  );
  if (defaults.length >= 5) return defaults.slice(0, 5);

  const used = new Set(defaults.map((d) => d.id));
  for (const item of available) {
    if (defaults.length >= 5) break;
    if (!used.has(item.id)) {
      defaults.push(item);
      used.add(item.id);
    }
  }
  return defaults;
}

export function DashboardShortcutsCard({
  availableShortcuts,
  savedShortcutIds,
  isSaving,
  onSaveShortcuts,
}: {
  availableShortcuts: ShortcutCatalogItem[];
  savedShortcutIds?: string[];
  isSaving?: boolean;
  onSaveShortcuts?: (nextIds: string[]) => void;
}) {
  const activeShortcuts = React.useMemo(
    () => resolveActiveShortcuts(availableShortcuts, savedShortcutIds),
    [availableShortcuts, savedShortcutIds],
  );

  const [dialogOpen, setDialogOpen] = React.useState(false);
  const [draftIds, setDraftIds] = React.useState<string[]>([]);

  const openCustomize = () => {
    setDraftIds(activeShortcuts.map((s) => s.id));
    setDialogOpen(true);
  };

  const toggleDraftId = (id: string) => {
    setDraftIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id],
    );
  };

  const moveDraftId = (idx: number, delta: -1 | 1) => {
    setDraftIds((prev) => {
      const target = idx + delta;
      if (target < 0 || target >= prev.length) return prev;
      const copy = [...prev];
      const [moved] = copy.splice(idx, 1);
      copy.splice(target, 0, moved);
      return copy;
    });
  };

  const resetDefaultShortcuts = () => {
    const defaults = resolveActiveShortcuts(availableShortcuts, undefined);
    setDraftIds(defaults.map((d) => d.id));
  };

  const canCustomize = Boolean(onSaveShortcuts) && availableShortcuts.length > 2;

  return (
    <>
      <div className="flex h-full flex-col justify-between rounded-2xl border border-slate-200/80 bg-white p-5 shadow-[0_1px_6px_rgba(15,23,42,0.03)]">
        <div>
          <h3 className="text-sm font-bold text-slate-900">Pintasan</h3>

          <div className="mt-3 divide-y divide-slate-100">
            {activeShortcuts.map((item) => {
              const Icon = item.icon;
              return (
                <Link
                  key={item.id}
                  href={item.href}
                  className="group flex items-center justify-between gap-3 py-3 transition-colors hover:bg-slate-50/70 -mx-2 px-2 rounded-lg"
                >
                  <div className="flex min-w-0 items-center gap-3">
                    <span
                      className={cn(
                        'flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-white shadow-xs transition-transform group-hover:scale-105',
                        item.iconBgClass,
                      )}
                    >
                      <Icon className="h-4 w-4" />
                    </span>
                    <span className="truncate text-sm font-medium text-slate-800 transition-colors group-hover:text-orange-600">
                      {item.label}
                    </span>
                  </div>
                  <ChevronRight className="h-4 w-4 shrink-0 text-slate-400 transition-transform group-hover:translate-x-0.5 group-hover:text-slate-700" />
                </Link>
              );
            })}
          </div>
        </div>

        {canCustomize ? (
          <div className="mt-2 border-t border-slate-100 pt-3.5">
            <button
              type="button"
              onClick={openCustomize}
              className="flex w-full items-center justify-center gap-2 rounded-lg py-1.5 text-xs font-semibold text-blue-600 transition-colors hover:bg-blue-50/60 hover:text-blue-700 cursor-pointer"
            >
              <span>Atur Pintasan</span>
              <Pencil className="h-3.5 w-3.5 text-slate-500" />
            </button>
          </div>
        ) : null}
      </div>

      {canCustomize ? (
        <Dialog
          open={dialogOpen}
          onOpenChange={setDialogOpen}
          title="Atur Pintasan Dasbor"
          description="Pilih dan urutkan menu pintasan cepat yang ingin ditampilkan pada dasbor akun Anda."
          maxWidthClassName="max-w-lg"
        >
          <div className="space-y-4">
            {/* Selected Order */}
            {draftIds.length > 0 ? (
              <div className="space-y-1.5">
                <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                  Urutan Aktif ({draftIds.length})
                </p>
                <div className="divide-y divide-slate-100 rounded-xl border border-slate-200 bg-slate-50/50 px-3">
                  {draftIds.map((id, idx) => {
                    const item = availableShortcuts.find((s) => s.id === id);
                    if (!item) return null;
                    const Icon = item.icon;
                    return (
                      <div key={id} className="flex items-center justify-between gap-2 py-2">
                        <div className="flex items-center gap-2.5">
                          <span
                            className={cn(
                              'flex h-7 w-7 items-center justify-center rounded-lg text-white',
                              item.iconBgClass,
                            )}
                          >
                            <Icon className="h-3.5 w-3.5" />
                          </span>
                          <span className="text-xs font-semibold text-slate-800">{item.label}</span>
                        </div>
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            disabled={idx === 0}
                            onClick={() => moveDraftId(idx, -1)}
                            className="rounded p-1 text-slate-500 hover:bg-slate-200/70 disabled:opacity-30 cursor-pointer"
                            title="Geser naik"
                          >
                            <ArrowUp className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            disabled={idx === draftIds.length - 1}
                            onClick={() => moveDraftId(idx, 1)}
                            className="rounded p-1 text-slate-500 hover:bg-slate-200/70 disabled:opacity-30 cursor-pointer"
                            title="Geser turun"
                          >
                            <ArrowDown className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            ) : null}

            {/* Available Catalog Checkboxes */}
            <div className="space-y-1.5">
              <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                Daftar Menu Tersedia
              </p>
              <div className="grid max-h-60 grid-cols-1 gap-2 overflow-y-auto pr-1 sm:grid-cols-2">
                {availableShortcuts.map((item) => {
                  const Icon = item.icon;
                  const checked = draftIds.includes(item.id);
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => toggleDraftId(item.id)}
                      className={cn(
                        'flex items-center justify-between gap-2 rounded-xl border p-2.5 text-left transition-colors cursor-pointer',
                        checked
                          ? 'border-orange-300 bg-orange-50/60'
                          : 'border-slate-200 bg-white hover:bg-slate-50',
                      )}
                    >
                      <div className="flex min-w-0 items-center gap-2">
                        <span
                          className={cn(
                            'flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-white',
                            item.iconBgClass,
                          )}
                        >
                          <Icon className="h-3.5 w-3.5" />
                        </span>
                        <span className="truncate text-xs font-semibold text-slate-800">
                          {item.label}
                        </span>
                      </div>
                      <span
                        className={cn(
                          'flex h-4 w-4 shrink-0 items-center justify-center rounded border text-[10px]',
                          checked
                            ? 'border-orange-500 bg-orange-500 text-white'
                            : 'border-slate-300 bg-white',
                        )}
                      >
                        {checked ? <Check className="h-3 w-3 stroke-[3]" /> : null}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3">
              <Button type="button" variant="ghost" size="sm" onClick={resetDefaultShortcuts}>
                <RotateCcw className="h-3.5 w-3.5" />
                Reset Default
              </Button>
              <div className="flex items-center gap-2">
                <Button type="button" variant="outline" size="sm" onClick={() => setDialogOpen(false)}>
                  Batal
                </Button>
                <Button
                  type="button"
                  size="sm"
                  disabled={draftIds.length === 0 || isSaving}
                  onClick={() => {
                    onSaveShortcuts?.(draftIds);
                    setDialogOpen(false);
                  }}
                >
                  {isSaving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : null}
                  Simpan Pintasan
                </Button>
              </div>
            </div>
          </div>
        </Dialog>
      ) : null}
    </>
  );
}

export interface DashboardRecentActivityRow {
  id: string;
  targetId: string;
  referenceType: 'WORK_ORDER' | 'PURCHASE' | 'GOODS_RECEIPT' | 'SALES_ORDER' | 'INVOICE';
  typeLabel: string;
  docNumber: string;
  partyName: string;
  date: string;
  amount: number | null;
  qtyLabel: string | null;
  statusLabel: string;
  statusTone: 'success' | 'info' | 'warning' | 'danger' | 'neutral';
}

const TYPE_ICON_META: Record<
  DashboardRecentActivityRow['referenceType'],
  { icon: LucideIcon; bgClass: string }
> = {
  INVOICE: { icon: ReceiptText, bgClass: 'bg-blue-600' },
  PURCHASE: { icon: ShoppingCart, bgClass: 'bg-emerald-600' },
  GOODS_RECEIPT: { icon: ClipboardCheck, bgClass: 'bg-violet-600' },
  WORK_ORDER: { icon: Wrench, bgClass: 'bg-orange-500' },
  SALES_ORDER: { icon: FileText, bgClass: 'bg-sky-600' },
};

const TONE_PILL_CLASS: Record<DashboardRecentActivityRow['statusTone'], string> = {
  success: 'bg-emerald-50 text-emerald-700 ring-emerald-200/70',
  info: 'bg-blue-50 text-blue-700 ring-blue-200/70',
  warning: 'bg-amber-50 text-amber-700 ring-amber-200/70',
  danger: 'bg-rose-50 text-rose-700 ring-rose-200/70',
  neutral: 'bg-slate-100 text-slate-700 ring-slate-200/80',
};

function formatShortDateID(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '-';
  return new Intl.DateTimeFormat('id-ID', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  }).format(d);
}

export function DashboardRecentActivityCard({
  rows,
  loading,
  viewAllHref,
}: {
  rows: DashboardRecentActivityRow[];
  loading: boolean;
  viewAllHref: string;
}) {
  return (
    <div className="flex h-full flex-col justify-between rounded-2xl border border-slate-200/80 bg-white p-5 shadow-[0_1px_6px_rgba(15,23,42,0.03)]">
      <div>
        <h3 className="text-sm font-bold text-slate-900">Aktivitas Terbaru</h3>

        <div className="mt-3 overflow-x-auto">
          <table className="w-full min-w-[600px] text-left text-xs">
            <thead>
              <tr className="border-b border-slate-100 text-[11px] font-medium text-slate-400">
                <th className="pb-2.5 pr-3 font-medium">Tipe</th>
                <th className="pb-2.5 pr-3 font-medium">ID</th>
                <th className="pb-2.5 pr-3 font-medium">Lokasi / Supplier</th>
                <th className="pb-2.5 pr-3 font-medium">Tanggal</th>
                <th className="pb-2.5 pr-3 text-right font-medium">Nilai / Qty</th>
                <th className="pb-2.5 text-right font-medium">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td colSpan={6} className="py-10 text-center text-xs text-slate-400">
                    Memuat aktivitas dokumen terbaru...
                  </td>
                </tr>
              ) : rows.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-10 text-center text-xs text-slate-400">
                    Belum ada aktivitas dokumen tercatat.
                  </td>
                </tr>
              ) : (
                rows.map((row) => {
                  const meta = TYPE_ICON_META[row.referenceType] ?? TYPE_ICON_META.WORK_ORDER;
                  const Icon = meta.icon;
                  return (
                    <tr
                      key={row.id}
                      className="transition-colors hover:bg-slate-50/70"
                    >
                      <td className="py-3 pr-3">
                        <div className="flex items-center gap-2.5">
                          <span
                            className={cn(
                              'flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-white shadow-xs',
                              meta.bgClass,
                            )}
                          >
                            <Icon className="h-4 w-4" />
                          </span>
                          <span className="font-medium text-slate-800 whitespace-nowrap">
                            {row.typeLabel}
                          </span>
                        </div>
                      </td>
                      <td className="py-3 pr-3 whitespace-nowrap">
                        <ReferenceLink
                          referenceId={row.docNumber}
                          referenceType={row.referenceType}
                          targetId={row.targetId}
                          className="text-xs font-semibold"
                        />
                      </td>
                      <td className="py-3 pr-3 max-w-[190px] truncate font-medium text-slate-700">
                        {row.partyName}
                      </td>
                      <td className="py-3 pr-3 whitespace-nowrap text-slate-600">
                        {formatShortDateID(row.date)}
                      </td>
                      <td className="py-3 pr-3 text-right font-mono font-semibold text-slate-800 whitespace-nowrap">
                        {row.amount !== null
                          ? formatCurrencyIDR(row.amount)
                          : (row.qtyLabel ?? '-')}
                      </td>
                      <td className="py-3 text-right whitespace-nowrap">
                        <span
                          className={cn(
                            'inline-flex items-center rounded-md px-2.5 py-1 text-[11px] font-semibold ring-1 ring-inset',
                            TONE_PILL_CLASS[row.statusTone],
                          )}
                        >
                          {row.statusLabel}
                        </span>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      <div className="mt-3 border-t border-slate-100 pt-3">
        <Link
          href={viewAllHref}
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-blue-600 transition-colors hover:text-orange-600"
        >
          <span>Lihat semua aktivitas</span>
          <ArrowRight className="h-3.5 w-3.5" />
        </Link>
      </div>
    </div>
  );
}
