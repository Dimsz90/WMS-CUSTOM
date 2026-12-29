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
import { Badge, type BadgeProps } from '@/components/ui/badge';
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
    iconBgClass: 'bg-slate-100',
    permissions: ['workshop:read'],
    barrackAllowed: true,
  },
  {
    id: 'purchase_order',
    label: 'Purchase Order',
    href: '/purchasing',
    icon: ShoppingCart,
    iconBgClass: 'bg-slate-100',
    permissions: ['purchasing:read'],
  },
  {
    id: 'goods_receipt',
    label: 'Penerimaan (GRN)',
    href: '/receiving',
    icon: ClipboardCheck,
    iconBgClass: 'bg-slate-100',
    permissions: ['receiving:read'],
  },
  {
    id: 'master_item',
    label: 'Item & Sparepart',
    href: '/master/items',
    icon: Package,
    iconBgClass: 'bg-slate-100',
    permissions: ['master.item:read'],
  },
  {
    id: 'master_customer',
    label: 'Lokasi & Vendor',
    href: '/master/partners',
    icon: Building2,
    iconBgClass: 'bg-slate-100',
    permissions: ['master.vendor:read', 'master.customer:create'],
  },
  {
    id: 'supplier_invoice',
    label: 'Invoice Supplier',
    href: '/finance/invoices',
    icon: ReceiptText,
    iconBgClass: 'bg-slate-100',
    permissions: ['finance.invoice:read'],
  },
  {
    id: 'sales_order',
    label: 'Sales Order',
    href: '/outbound',
    icon: FileText,
    iconBgClass: 'bg-slate-100',
    permissions: ['outbound:read'],
  },
  {
    id: 'outbound_create',
    label: 'Barang Keluar',
    href: '/outbound/create',
    icon: Truck,
    iconBgClass: 'bg-slate-100',
    permissions: ['outbound:create'],
  },
  {
    id: 'inbound_return',
    label: 'Retur Masuk',
    href: '/inbound/return',
    icon: RotateCcw,
    iconBgClass: 'bg-slate-100',
    permissions: ['receiving:create'],
  },
  {
    id: 'master_unit',
    label: 'Unit CBU',
    href: '/master/units',
    icon: Car,
    iconBgClass: 'bg-slate-100',
    permissions: ['master.item:read'],
    barrackAllowed: true,
  },
  {
    id: 'inventory_stock',
    label: 'Kartu Stok',
    href: '/inventory',
    icon: Boxes,
    iconBgClass: 'bg-slate-100',
    permissions: ['inventory:read'],
  },
  {
    id: 'stocktake',
    label: 'Stocktake',
    href: '/stocktake',
    icon: ClipboardList,
    iconBgClass: 'bg-slate-100',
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
      <div className="flex h-full flex-col justify-between rounded-lg border border-slate-200 bg-white p-4">
        <div>
          <h3 className="text-sm font-semibold text-slate-900">Pintasan</h3>

          <div className="mt-2 divide-y divide-slate-100">
            {activeShortcuts.map((item) => {
              const Icon = item.icon;
              return (
                <Link
                  key={item.id}
                  href={item.href}
                  className="group -mx-2 flex items-center justify-between gap-3 rounded-md px-2 py-2.5 transition-colors hover:bg-slate-50"
                >
                  <div className="flex min-w-0 items-center gap-2.5">
                    <Icon className="h-4 w-4 shrink-0 text-slate-400 transition-colors group-hover:text-slate-600" />
                    <span className="truncate text-sm text-slate-700 transition-colors group-hover:text-slate-900">
                      {item.label}
                    </span>
                  </div>
                  <ChevronRight className="h-4 w-4 shrink-0 text-slate-400 transition-colors group-hover:text-slate-700" />
                </Link>
              );
            })}
          </div>
        </div>

        {canCustomize ? (
          <div className="mt-2 border-t border-slate-200 pt-3">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="w-full text-slate-600"
              onClick={openCustomize}
            >
              <Pencil className="h-3.5 w-3.5 text-slate-400" />
              Atur Pintasan
            </Button>
          </div>
        ) : null}
      </div>

      {canCustomize ? (
        <Dialog
          open={dialogOpen}
          onOpenChange={setDialogOpen}
          title="Atur Pintasan"
          maxWidthClassName="max-w-lg"
        >
          <div className="space-y-4">
            {draftIds.length > 0 ? (
              <div className="space-y-1.5">
                <p className="text-sm font-medium text-slate-900">
                  Urutan aktif ({draftIds.length})
                </p>
                <div className="divide-y divide-slate-200 rounded-lg border border-slate-200 bg-white px-3">
                  {draftIds.map((id, idx) => {
                    const item = availableShortcuts.find((s) => s.id === id);
                    if (!item) return null;
                    const Icon = item.icon;
                    return (
                      <div key={id} className="flex items-center justify-between gap-2 py-2">
                        <div className="flex items-center gap-2.5">
                          <Icon className="h-4 w-4 shrink-0 text-slate-400" />
                          <span className="text-xs font-medium text-slate-800">{item.label}</span>
                        </div>
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            disabled={idx === 0}
                            onClick={() => moveDraftId(idx, -1)}
                            className="cursor-pointer rounded-md p-1 text-slate-500 hover:bg-slate-100 disabled:opacity-30"
                            title="Geser naik"
                            aria-label="Geser naik"
                          >
                            <ArrowUp className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            disabled={idx === draftIds.length - 1}
                            onClick={() => moveDraftId(idx, 1)}
                            className="cursor-pointer rounded-md p-1 text-slate-500 hover:bg-slate-100 disabled:opacity-30"
                            title="Geser turun"
                            aria-label="Geser turun"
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

            <div className="space-y-1.5">
              <p className="text-sm font-medium text-slate-900">Menu tersedia</p>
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
                        'flex cursor-pointer items-center justify-between gap-2 rounded-md border p-2.5 text-left transition-colors',
                        checked
                          ? 'border-blue-600 bg-white'
                          : 'border-slate-200 bg-white hover:bg-slate-50',
                      )}
                    >
                      <div className="flex min-w-0 items-center gap-2">
                        <Icon className="h-4 w-4 shrink-0 text-slate-400" />
                        <span className="truncate text-xs font-medium text-slate-800">
                          {item.label}
                        </span>
                      </div>
                      <span
                        className={cn(
                          'flex h-4 w-4 shrink-0 items-center justify-center rounded border',
                          checked
                            ? 'border-blue-600 bg-blue-600 text-white'
                            : 'border-slate-300 bg-white',
                        )}
                      >
                        {checked ? <Check className="h-3 w-3" /> : null}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 pt-3">
              <Button type="button" variant="ghost" size="sm" onClick={resetDefaultShortcuts}>
                <RotateCcw className="h-3.5 w-3.5" />
                Reset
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
                  Simpan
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

const TYPE_ICONS: Record<DashboardRecentActivityRow['referenceType'], LucideIcon> = {
  INVOICE: ReceiptText,
  PURCHASE: ShoppingCart,
  GOODS_RECEIPT: ClipboardCheck,
  WORK_ORDER: Wrench,
  SALES_ORDER: FileText,
};

const TONE_BADGE_VARIANT: Record<
  DashboardRecentActivityRow['statusTone'],
  NonNullable<BadgeProps['variant']>
> = {
  success: 'success',
  info: 'default',
  warning: 'warning',
  danger: 'destructive',
  neutral: 'secondary',
};

function formatShortDateID(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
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
    <div className="flex h-full flex-col justify-between rounded-lg border border-slate-200 bg-white p-4">
      <div>
        <h3 className="text-sm font-semibold text-slate-900">Aktivitas Terbaru</h3>

        <div className="mt-3 overflow-x-auto">
          <table className="w-full min-w-[580px] text-left text-sm">
            <thead>
              <tr className="border-b border-slate-200 text-xs font-medium text-slate-500">
                <th className="pb-2 pr-3 font-medium">Tipe</th>
                <th className="pb-2 pr-3 font-medium">Dokumen</th>
                <th className="pb-2 pr-3 font-medium">Pihak</th>
                <th className="pb-2 pr-3 font-medium">Tanggal</th>
                <th className="pb-2 pr-3 text-right font-medium">Nilai / Qty</th>
                <th className="pb-2 text-right font-medium">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td colSpan={6} className="py-8 text-center text-xs text-slate-500">
                    Memuat…
                  </td>
                </tr>
              ) : rows.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-8 text-center text-xs text-slate-500">
                    Belum ada aktivitas.
                  </td>
                </tr>
              ) : (
                rows.map((row) => {
                  const Icon = TYPE_ICONS[row.referenceType] ?? Wrench;
                  return (
                    <tr key={row.id} className="transition-colors hover:bg-slate-50">
                      <td className="py-2.5 pr-3">
                        <div className="flex items-center gap-2">
                          <Icon className="h-4 w-4 shrink-0 text-slate-400" />
                          <span className="whitespace-nowrap text-slate-700">
                            {row.typeLabel}
                          </span>
                        </div>
                      </td>
                      <td className="whitespace-nowrap py-2.5 pr-3">
                        <ReferenceLink
                          referenceId={row.docNumber}
                          referenceType={row.referenceType}
                          targetId={row.targetId}
                          className="text-xs font-medium"
                        />
                      </td>
                      <td className="max-w-[190px] truncate py-2.5 pr-3 text-slate-700">
                        {row.partyName || '—'}
                      </td>
                      <td className="whitespace-nowrap py-2.5 pr-3 text-xs text-slate-500">
                        {formatShortDateID(row.date)}
                      </td>
                      <td className="whitespace-nowrap py-2.5 pr-3 text-right font-mono text-xs font-medium tabular-nums text-slate-900">
                        {row.amount !== null
                          ? formatCurrencyIDR(row.amount)
                          : (row.qtyLabel ?? '—')}
                      </td>
                      <td className="whitespace-nowrap py-2.5 text-right">
                        <Badge variant={TONE_BADGE_VARIANT[row.statusTone]}>
                          {row.statusLabel}
                        </Badge>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      <div className="mt-3 border-t border-slate-200 pt-3">
        <Link
          href={viewAllHref}
          className="inline-flex items-center gap-1.5 text-xs font-medium text-blue-600 transition-colors hover:text-blue-700"
        >
          <span>Lihat semua</span>
          <ArrowRight className="h-3.5 w-3.5" />
        </Link>
      </div>
    </div>
  );
}
