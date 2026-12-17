'use client';

import * as React from 'react';
import Link from 'next/link';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import {
  AlertTriangle,
  Archive,
  ArrowRight,
  ArrowUpRight,
  BookOpen,
  Boxes,
  Calendar,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  ClipboardList,
  Clock,
  Eye,
  Layers,
  Loader2,
  Lock,
  PackageX,
  ReceiptText,
  RotateCcw,
  ShoppingBag,
  ShoppingCart,
  SlidersHorizontal,
  Truck,
  Warehouse,
  Wrench,
  X,
} from 'lucide-react';
import { SmoothAreaChart, type TrendPoint } from '@/components/dashboard/smooth-area-chart';
import {
  DEFAULT_DASHBOARD_LAYOUT,
  SortableWidgetGrid,
  type DashboardLayoutConfig,
  type DashboardWidgetDefinition,
  type DashboardWidgetId,
} from '@/components/dashboard/sortable-widget-grid';
import {
  WarehouseDonutChart,
  type DistributionSlice,
} from '@/components/dashboard/warehouse-donut-chart';
import { ReferenceLink } from '@/components/shared/reference-link';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { useAuth } from '@/hooks/use-auth';
import { apiClient } from '@/lib/api-client';
import { formatDateTimeID, formatNumberID } from '@/lib/utils';

type PeriodPreset = 'last_month' | 'this_month' | 'this_week' | 'today' | 'custom';

interface TopSkuRow {
  rank: number;
  itemId: string;
  sku: string;
  name: string;
  uomCode: string;
  qty: number;
}

interface RecentLedgerRow {
  id: string;
  movementType: string;
  qtyDelta: string | number;
  referenceType: string;
  referenceId: string;
  createdAt: string;
  item: { id: string; sku: string; name: string };
  bin: { code: string; warehouse: { code: string } };
}

interface DashboardSummaryResponse {
  period: {
    preset: PeriodPreset;
    startDate: string;
    endDate: string;
  };
  selectedWarehouseId: string | null;
  warehouses: Array<{
    id: string;
    code: string;
    name: string;
    warehouseType: string;
  }>;
  purchasingActivity: {
    total: number;
    draft: number;
    approved: number;
    partialReceived: number;
    completed: number;
    grnPending: number;
  };
  salesActivity: {
    total: number;
    open: number;
    reserved: number;
    picking: number;
    packed: number;
    shipped: number;
    doCount: number;
  };
  inventoryKpis: {
    onHand: number;
    allocated: number;
    storedSkus: number;
    available: number;
    onOrder: number;
    inTransit: number;
    rejected: number;
    deliveries: number;
  };
  warehouseDistribution: {
    mode: 'warehouse' | 'category';
    occupancyPercent: number;
    occupiedBins: number;
    totalBins: number;
    slices: DistributionSlice[];
  };
  outboundTrend: TrendPoint[];
  topOutboundSkus: TopSkuRow[];
  inboundTrend: TrendPoint[];
  topInboundSkus: TopSkuRow[];
  operationalHealth: {
    workshopOpen: number;
    workshopWaitingParts: number;
    activeStocktakes: number;
    invoiceDiscrepancy: number;
    invoiceUnpaid: number;
  };
  recentLedger: RecentLedgerRow[];
}

interface DashboardVelocityAlert {
  id: string;
  sku: string;
  name: string;
  uomCode: string;
  minStock: number;
  totalOnHand: number;
  available: number;
  avgWeeklyOut: number;
  estimatedWeeksLeft: number | null;
  classification: 'FAST_MOVING' | 'SLOW_MOVING' | 'NON_MOVING' | 'NO_STOCK';
  stockAlertMessage: string | null;
}

interface DashboardOperationalSummary {
  velocitySummary?: {
    periodDays: number;
    fastMoving: number;
    fastMovingQty: number;
    slowMoving: number;
    slowMovingQty: number;
    nonMoving: number;
    nonMovingQty: number;
    noStock: number;
  };
  stockDepletionAlerts?: DashboardVelocityAlert[];
}

const PERIOD_OPTIONS: Array<{ key: PeriodPreset; label: string }> = [
  { key: 'last_month', label: 'Bulan Lalu' },
  { key: 'this_month', label: 'Bulan Ini' },
  { key: 'this_week', label: 'Minggu Ini' },
  { key: 'today', label: 'Hari Ini' },
  { key: 'custom', label: 'Manual' },
];

function formatPeriodDate(isoDate?: string): string {
  if (!isoDate) return '-';
  const parts = isoDate.split('-');
  if (parts.length !== 3) return isoDate;
  const d = new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]));
  if (Number.isNaN(d.getTime())) return isoDate;
  return new Intl.DateTimeFormat('id-ID', {
    year: 'numeric',
    month: 'long',
    day: '2-digit',
  }).format(d);
}

function OrangeChevronBadge() {
  return (
    <span className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-orange-500 to-orange-600 text-white shadow-xs transition-transform group-hover:translate-x-0.5">
      <ChevronRight className="h-3 w-3 stroke-[2.75]" />
    </span>
  );
}

function TopSkuCard({
  title,
  rows,
  loading,
  emptyText,
}: {
  title: string;
  rows: TopSkuRow[];
  loading: boolean;
  emptyText: string;
}) {
  return (
    <div className="flex h-full flex-col rounded-2xl border border-slate-100 bg-white p-5 shadow-[0_2px_12px_rgba(15,23,42,0.04)]">
      <div className="mb-3 flex items-center justify-between">
        <h3 className="text-[15px] font-bold tracking-tight text-slate-900">{title}</h3>
        <span className="text-[11px] font-medium text-slate-400">Top 5</span>
      </div>

      <div className="flex-1">
        {/* Desktop Table View */}
        <div className="hidden overflow-x-auto sm:block">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-100 text-[11px] font-semibold text-orange-500">
                <th className="pb-2.5 pr-2 font-semibold">No</th>
                <th className="pb-2.5 pr-3 font-semibold">SKU</th>
                <th className="pb-2.5 pr-3 font-semibold">Deskripsi Produk</th>
                <th className="pb-2.5 text-right font-semibold">Jumlah</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100/90">
              {loading ? (
                <tr>
                  <td colSpan={4} className="py-10 text-center text-slate-400">
                    Memuat data SKU teratas...
                  </td>
                </tr>
              ) : rows.length === 0 ? (
                <tr>
                  <td colSpan={4} className="py-10 text-center text-slate-400">
                    {emptyText}
                  </td>
                </tr>
              ) : (
                rows.map((row) => {
                  const isTop = row.rank === 1;
                  return (
                    <tr
                      key={row.itemId}
                      className="transition-colors hover:bg-orange-50/40"
                    >
                      <td
                        className={`py-3 pr-2 font-mono ${
                          isTop ? 'font-bold text-slate-900' : 'font-medium text-slate-600'
                        }`}
                      >
                        {row.rank}
                      </td>
                      <td className="py-3 pr-3">
                        <Link
                          href={`/master/items/detail?id=${row.itemId}`}
                          className={`font-mono hover:text-orange-600 hover:underline ${
                            isTop ? 'font-bold text-slate-900' : 'font-medium text-slate-700'
                          }`}
                        >
                          {row.sku}
                        </Link>
                      </td>
                      <td
                        className={`max-w-[240px] truncate py-3 pr-3 ${
                          isTop ? 'font-bold text-slate-900' : 'text-slate-600'
                        }`}
                        title={row.name}
                      >
                        {row.name}
                      </td>
                      <td
                        className={`py-3 text-right font-mono ${
                          isTop ? 'font-bold text-slate-900' : 'font-semibold text-slate-700'
                        }`}
                      >
                        {formatNumberID(row.qty)}
                        <span className="ml-1 font-sans text-[10px] font-normal text-slate-400">
                          {row.uomCode}
                        </span>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Mobile Compact Ranked List View */}
        <div className="divide-y divide-slate-100 sm:hidden">
          {loading ? (
            <p className="py-8 text-center text-xs text-slate-400">Memuat data SKU teratas...</p>
          ) : rows.length === 0 ? (
            <p className="py-8 text-center text-xs text-slate-400">{emptyText}</p>
          ) : (
            rows.map((row) => {
              const isTop = row.rank === 1;
              return (
                <Link
                  key={row.itemId}
                  href={`/master/items/detail?id=${row.itemId}`}
                  className="flex items-center gap-3 py-2.5 active:bg-orange-50/40"
                >
                  <span
                    className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full font-mono text-[11px] font-bold ${
                      isTop
                        ? 'bg-gradient-to-br from-orange-500 to-orange-600 text-white'
                        : 'bg-slate-100 text-slate-600'
                    }`}
                  >
                    {row.rank}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-mono text-xs font-bold text-slate-900">
                      {row.sku}
                    </p>
                    <p className="truncate text-[11px] text-slate-500">{row.name}</p>
                  </div>
                  <div className="shrink-0 text-right">
                    <p className="font-mono text-xs font-extrabold text-slate-900">
                      {formatNumberID(row.qty)}
                    </p>
                    <p className="text-[10px] text-slate-400">{row.uomCode}</p>
                  </div>
                </Link>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}

export default function DashboardHomePage() {
  const { user, hasPermission } = useAuth();
  const queryClient = useQueryClient();
  const [period, setPeriod] = React.useState<PeriodPreset>('this_month');
  const [warehouseId, setWarehouseId] = React.useState<string>('');
  const [customStart, setCustomStart] = React.useState<string>(() => {
    const now = new Date();
    const first = new Date(now.getFullYear(), now.getMonth(), 1);
    return first.toISOString().slice(0, 10);
  });
  const [customEnd, setCustomEnd] = React.useState<string>(() =>
    new Date().toISOString().slice(0, 10),
  );

  // Per-user customizable dashboard layout state
  const storageKey = user?.id ? `wms_mti_dashboard_layout_${user.id}` : null;
  const [layout, setLayout] = React.useState<DashboardLayoutConfig>(DEFAULT_DASHBOARD_LAYOUT);
  const [draftLayout, setDraftLayout] = React.useState<DashboardLayoutConfig>(DEFAULT_DASHBOARD_LAYOUT);
  const [isEditingLayout, setIsEditingLayout] = React.useState(false);
  const [showWoGuide, setShowWoGuide] = React.useState(true);

  React.useEffect(() => {
    try {
      const saved = window.localStorage.getItem('wms_dashboard_wo_guide');
      if (saved === 'hidden') setShowWoGuide(false);
    } catch {
      // ignore storage errors
    }
  }, []);

  const toggleWoGuide = () => {
    setShowWoGuide((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem('wms_dashboard_wo_guide', next ? 'visible' : 'hidden');
      } catch {
        // ignore storage errors
      }
      return next;
    });
  };

  // Hydrate immediately from per-user localStorage cache to avoid layout shift
  React.useEffect(() => {
    if (!storageKey || typeof window === 'undefined') return;
    try {
      const raw = window.localStorage.getItem(storageKey);
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<DashboardLayoutConfig>;
        if (Array.isArray(parsed.order) && parsed.order.length > 0) {
          setLayout({
            order: parsed.order as DashboardWidgetId[],
            hidden: Array.isArray(parsed.hidden) ? (parsed.hidden as DashboardWidgetId[]) : [],
            wide: Array.isArray(parsed.wide) ? (parsed.wide as DashboardWidgetId[]) : [],
          });
        }
      }
    } catch {
      // Ignore invalid cache
    }
  }, [storageKey]);

  const savedLayoutQuery = useQuery({
    queryKey: ['dashboard-layout', user?.id],
    queryFn: () => apiClient.get<DashboardLayoutConfig | null>('/dashboard/layout'),
    enabled: Boolean(user?.id),
    staleTime: 5 * 60 * 1000,
  });

  React.useEffect(() => {
    const serverLayout = savedLayoutQuery.data;
    if (!serverLayout || !Array.isArray(serverLayout.order) || serverLayout.order.length === 0) {
      return;
    }
    const normalized: DashboardLayoutConfig = {
      order: serverLayout.order,
      hidden: serverLayout.hidden ?? [],
      wide: serverLayout.wide ?? [],
    };
    setLayout(normalized);
    if (storageKey && typeof window !== 'undefined') {
      try {
        window.localStorage.setItem(storageKey, JSON.stringify(normalized));
      } catch {
        // ignore quota errors
      }
    }
  }, [savedLayoutQuery.data, storageKey]);

  const saveLayoutMutation = useMutation({
    mutationFn: (nextLayout: DashboardLayoutConfig) =>
      apiClient.put<DashboardLayoutConfig>('/dashboard/layout', nextLayout),
    onSuccess: (saved) => {
      const normalized: DashboardLayoutConfig = {
        order: saved.order,
        hidden: saved.hidden ?? [],
        wide: saved.wide ?? [],
      };
      setLayout(normalized);
      setIsEditingLayout(false);
      if (storageKey && typeof window !== 'undefined') {
        try {
          window.localStorage.setItem(storageKey, JSON.stringify(normalized));
        } catch {
          // ignore
        }
      }
      queryClient.setQueryData(['dashboard-layout', user?.id], normalized);
      toast.success('Tata letak dasbor berhasil disimpan untuk akun Anda.');
    },
    onError: () => {
      toast.error('Gagal menyimpan tata letak dasbor.');
    },
  });

  const startEditingLayout = () => {
    setDraftLayout(layout);
    setIsEditingLayout(true);
  };

  const cancelEditingLayout = () => {
    setDraftLayout(layout);
    setIsEditingLayout(false);
  };

  const resetDraftLayout = () => {
    setDraftLayout(DEFAULT_DASHBOARD_LAYOUT);
  };

  const canInventory = hasPermission('inventory:read');
  const canPurchasing = hasPermission('purchasing:read');
  const canOutbound = hasPermission('outbound:read');
  const isBarrackPic = user?.role?.code === 'BARRACK_PIC';
  const canWorkshop = hasPermission('workshop:read');
  const canFinance = hasPermission('finance.invoice:read');
  const canStocktake = hasPermission('stocktake:read');

  const summaryQuery = useQuery({
    queryKey: [
      'dashboard-summary',
      period,
      warehouseId,
      period === 'custom' ? customStart : null,
      period === 'custom' ? customEnd : null,
    ],
    queryFn: () =>
      apiClient.get<DashboardSummaryResponse>('/dashboard/summary', {
        period,
        ...(warehouseId ? { warehouseId } : {}),
        ...(period === 'custom' ? { startDate: customStart, endDate: customEnd } : {}),
      }),
  });

  const fsnQuery = useQuery({
    queryKey: ['dashboard-fsn-summary'],
    queryFn: () => apiClient.get<DashboardOperationalSummary>('/reports/operational', { days: 90 }),
    enabled: canInventory,
  });

  const data = summaryQuery.data;
  const loading = summaryQuery.isLoading;

  const kpiCards = [
    {
      label: 'On-hand',
      value: data?.inventoryKpis.onHand ?? 0,
      icon: Boxes,
      href: '/inventory',
    },
    {
      label: 'Alokasi',
      value: data?.inventoryKpis.allocated ?? 0,
      icon: Lock,
      href: '/inventory',
    },
    {
      label: 'Tersimpan',
      value: data?.inventoryKpis.storedSkus ?? 0,
      icon: Archive,
      href: '/master/items',
      suffix: 'SKU',
    },
    {
      label: 'Tersedia',
      value: data?.inventoryKpis.available ?? 0,
      icon: CheckCircle2,
      href: '/inventory',
    },
    {
      label: 'On-order',
      value: data?.inventoryKpis.onOrder ?? 0,
      icon: ShoppingCart,
      href: '/purchasing',
    },
    {
      label: 'In-transit',
      value: data?.inventoryKpis.inTransit ?? 0,
      icon: Layers,
      href: '/receiving',
    },
    {
      label: 'Rusak',
      value: data?.inventoryKpis.rejected ?? 0,
      icon: PackageX,
      href: '/receiving',
    },
    {
      label: 'Pengiriman',
      value: data?.inventoryKpis.deliveries ?? 0,
      icon: Truck,
      href: '/outbound',
    },
  ];

  if (isBarrackPic) {
    return (
      <div className="space-y-6 pb-6">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h1 className="text-2xl font-extrabold tracking-tight text-slate-900">
              Portal Barak · {user?.customer?.name ?? user?.fullName}
            </h1>
            <p className="text-sm text-slate-500">
              Ajukan permintaan perbaikan &amp; sparepart melalui Work Order, serta pantau progres unit barak Anda.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Link href="/master/units">
              <Button variant="outline">Unit CBU Barak Saya</Button>
            </Link>
            <Link href="/workshop">
              <Button>
                <Wrench className="h-4 w-4" />
                Buka / Ajukan Work Order
                <ArrowRight className="h-4 w-4" />
              </Button>
            </Link>
          </div>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <Link
            href="/workshop"
            className="rounded-2xl border border-slate-200/80 bg-white p-5 transition-colors hover:border-orange-200"
          >
            <p className="text-xs font-semibold text-slate-500">Work Order Aktif (Barak Saya)</p>
            <p className="mt-2 font-mono text-3xl font-extrabold text-slate-900">
              {loading ? '...' : formatNumberID(data?.operationalHealth.workshopOpen ?? 0)}
            </p>
            <p className="mt-1 text-xs text-orange-600 font-medium">Klik untuk melihat progres &amp; detail →</p>
          </Link>
          <Link
            href="/workshop"
            className="rounded-2xl border border-slate-200/80 bg-white p-5 transition-colors hover:border-amber-200"
          >
            <p className="text-xs font-semibold text-slate-500">Menunggu Penyiapan Part Gudang Kudus</p>
            <p className="mt-2 font-mono text-3xl font-extrabold text-amber-700">
              {loading ? '...' : formatNumberID(data?.operationalHealth.workshopWaitingParts ?? 0)}
            </p>
            <p className="mt-1 text-xs text-slate-500">Part sedang disiapkan oleh Staff Gudang Kudus</p>
          </Link>
        </div>

        <div className="overflow-hidden rounded-2xl border border-orange-200/70 bg-white">
          <div className="border-b border-orange-100/80 bg-[#FFF7ED]/65 px-5 py-3.5">
            <h2 className="text-sm font-bold text-slate-900">
              Alur Kerja Work Order (WO) &amp; Pemasangan Sparepart
            </h2>
            <p className="mt-0.5 text-xs text-slate-600">
              Ikuti 4 tahap berikut dari pengajuan hingga serah terima di lokasi.
            </p>
          </div>
          <div className="grid gap-3 p-4 sm:grid-cols-2 lg:grid-cols-4">
            {[
              {
                step: '1',
                title: 'Pengajuan WO',
                owner: 'PIC Barak / Admin',
                desc: 'Pilih Nomor Plat unit barak, tulis keluhan dan/atau usulan sparepart.',
              },
              {
                step: '2',
                title: 'Analisa & Request Part',
                owner: 'Mekanik → Gudang',
                desc: 'Mekanik meninjau keluhan lalu meminta sparepart resmi ke Gudang Kudus.',
              },
              {
                step: '3',
                title: 'Pengiriman & Pemasangan',
                owner: 'Staff Gudang → Mekanik',
                desc: 'Gudang Kudus menyerahkan part ke mekanik/kurir untuk dipasang langsung di unit.',
              },
              {
                step: '4',
                title: 'Foto Kamera & Dual TTD',
                owner: 'Mekanik + PIC Barak',
                desc: 'Mekanik ambil Foto BEFORE & AFTER via kamera + tanda tangan BAST bersama PIC Barak.',
              },
            ].map((item) => (
              <div key={item.step} className="rounded-xl border border-slate-200/70 bg-slate-50/50 p-3.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-slate-900 font-mono text-xs font-bold text-white">
                    {item.step}
                  </span>
                  <span className="rounded-full bg-orange-50 px-2 py-0.5 text-[10px] font-bold text-orange-700">
                    {item.owner}
                  </span>
                </div>
                <p className="mt-2.5 text-xs font-bold text-slate-900">{item.title}</p>
                <p className="mt-1 text-[11px] leading-relaxed text-slate-600">{item.desc}</p>
              </div>
            ))}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-5 pb-6">
      {/* Top Header: Title, Period Subtitle, Warehouse Filter & Period Pills */}
      <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="text-2xl font-extrabold tracking-tight text-slate-900">Dasbor</h1>

            {/* Warehouse Filter Pill (inspired by Mologiz top-left warehouse selector) */}
            <div className="relative inline-flex items-center">
              <Warehouse className="pointer-events-none absolute left-3 h-3.5 w-3.5 text-orange-600" />
              <select
                value={warehouseId}
                onChange={(e) => setWarehouseId(e.target.value)}
                aria-label="Filter Gudang"
                className="h-8 appearance-none rounded-lg border border-orange-200/70 bg-orange-50/80 pl-8 pr-7 text-xs font-semibold text-slate-800 transition-colors hover:bg-orange-100/70 focus:border-orange-400 focus:outline-none cursor-pointer"
              >
                <option value="">Semua Gudang ({data?.warehouses.length ?? 0})</option>
                {(data?.warehouses ?? []).map((wh) => (
                  <option key={wh.id} value={wh.id}>
                    {wh.name} ({wh.code})
                  </option>
                ))}
              </select>
              <span className="pointer-events-none absolute right-2.5 text-[10px] text-orange-600">
                ▾
              </span>
            </div>
          </div>

          <p className="text-xs font-medium text-slate-500">
            Periode{' '}
            <span className="text-slate-700">
              {formatPeriodDate(data?.period.startDate)} – {formatPeriodDate(data?.period.endDate)}
            </span>
          </p>
        </div>

        {/* Period Filter Pills + Work Order CTA + Atur Tata Letak Button */}
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
          <div className="no-scrollbar -mx-1 flex items-center gap-2 overflow-x-auto px-1 pb-0.5 lg:mx-0 lg:flex-wrap lg:overflow-visible lg:px-0 lg:pb-0">
            {canWorkshop ? (
              <Link
                href="/workshop"
                className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full bg-gradient-to-r from-orange-500 to-orange-600 px-4 py-1.5 text-xs font-bold text-white shadow-sm shadow-orange-500/30 transition-all hover:from-orange-600 hover:to-orange-700"
              >
                <Wrench className="h-3.5 w-3.5" />
                Work Order
                {(data?.operationalHealth.workshopOpen ?? 0) > 0 ? (
                  <span className="ml-0.5 rounded-full bg-white/20 px-1.5 py-0.5 font-mono text-[10px] leading-none">
                    {data?.operationalHealth.workshopOpen}
                  </span>
                ) : null}
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            ) : null}

            {canWorkshop ? (
              <button
                type="button"
                onClick={toggleWoGuide}
                className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border border-slate-200/90 bg-white px-3.5 py-1.5 text-xs font-semibold text-slate-700 transition-all hover:border-orange-200 hover:bg-orange-50/50 hover:text-orange-700 cursor-pointer"
              >
                <BookOpen className="h-3.5 w-3.5 text-orange-500" />
                Alur WO
                {showWoGuide ? <ChevronUp className="h-3 w-3" /> : <ChevronDown className="h-3 w-3" />}
              </button>
            ) : null}

            {PERIOD_OPTIONS.map((opt) => {
              const isActive = period === opt.key;
              return (
                <button
                  key={opt.key}
                  type="button"
                  onClick={() => setPeriod(opt.key)}
                  className={`shrink-0 whitespace-nowrap rounded-full px-3.5 py-1.5 text-xs font-semibold transition-all cursor-pointer ${
                    isActive
                      ? 'bg-gradient-to-r from-orange-500 to-orange-600 text-white shadow-sm shadow-orange-500/30'
                      : 'border border-slate-200/80 bg-white text-slate-600 hover:border-orange-200 hover:bg-orange-50/50 hover:text-orange-700'
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}

            {!isEditingLayout ? (
              <button
                type="button"
                onClick={startEditingLayout}
                className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border border-orange-200 bg-orange-50/80 px-3.5 py-1.5 text-xs font-semibold text-orange-700 transition-all hover:bg-orange-100 cursor-pointer"
              >
                <SlidersHorizontal className="h-3.5 w-3.5" />
                Atur Dasbor
              </button>
            ) : null}
          </div>
        </div>
      </div>

      {/* Panduan Singkat Alur Work Order & Akses Cepat */}
      {canWorkshop && showWoGuide ? (
        <div className="overflow-hidden rounded-2xl border border-orange-200/70 bg-white shadow-[0_2px_12px_rgba(15,23,42,0.04)]">
          <div className="flex flex-col gap-3 border-b border-orange-100/80 bg-[#FFF7ED]/65 px-5 py-3.5 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-2.5">
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-orange-500 text-white">
                <Wrench className="h-4 w-4" />
              </div>
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="text-sm font-bold text-slate-900">
                    Alur Kerja Work Order (WO) &amp; Distribusi Sparepart
                  </h2>
                  {(data?.operationalHealth.workshopWaitingParts ?? 0) > 0 ? (
                    <Badge variant="warning">
                      {data?.operationalHealth.workshopWaitingParts} Menunggu Part Gudang
                    </Badge>
                  ) : null}
                </div>
                <p className="mt-0.5 text-xs text-slate-600">
                  Setiap tahap memiliki penanggung jawab jelas agar sparepart terpasang di unit yang tepat dan terdokumentasi.
                </p>
              </div>
            </div>

            <div className="flex shrink-0 items-center gap-2">
              <Link href="/workshop">
                <Button size="sm">
                  Buka Halaman Work Order
                  <ArrowRight className="h-3.5 w-3.5" />
                </Button>
              </Link>
              <button
                type="button"
                onClick={toggleWoGuide}
                title="Sembunyikan panduan alur"
                className="rounded-lg p-1.5 text-slate-400 transition-colors hover:bg-orange-100/70 hover:text-slate-700 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>

          <div className="grid gap-3 p-4 sm:grid-cols-2 lg:grid-cols-4">
            {[
              {
                step: '1',
                title: 'Pengajuan WO',
                status: 'Dibuka',
                owner: 'PIC Barak / Admin',
                ownerClass: 'bg-orange-50 text-orange-700 border-orange-200/80',
                desc: 'Pilih Nomor Plat unit, tulis keluhan dan/atau usulan sparepart untuk dianalisa mekanik.',
              },
              {
                step: '2',
                title: 'Permintaan Part',
                status: 'Menunggu Part',
                owner: 'Mekanik → Gudang',
                ownerClass: 'bg-amber-50 text-amber-800 border-amber-200/80',
                desc: 'Mekanik mengecek keluhan lalu mengajukan daftar sparepart resmi ke Staff Gudang Kudus.',
              },
              {
                step: '3',
                title: 'Serah Terima & Pasang',
                status: 'Dikerjakan',
                owner: 'Staff Gudang → Mekanik',
                ownerClass: 'bg-blue-50 text-blue-700 border-blue-200/80',
                desc: 'Staff Gudang pilih bin & serahkan part (stok terpotong). Mekanik mengantar & memasang ke unit.',
              },
              {
                step: '4',
                title: 'Foto Kamera & Dual TTD',
                status: 'Selesai',
                owner: 'Mekanik + PIC Barak',
                ownerClass: 'bg-emerald-50 text-emerald-700 border-emerald-200/80',
                desc: 'Ambil Foto BEFORE & AFTER lewat kamera langsung (stempel No. WO & jam) + TTD Mekanik & PIC Barak.',
              },
            ].map((item) => (
              <div
                key={item.step}
                className="flex flex-col justify-between rounded-xl border border-slate-200/70 bg-slate-50/50 p-3.5"
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-slate-900 font-mono text-xs font-bold text-white">
                      {item.step}
                    </span>
                    <span
                      className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-bold ${item.ownerClass}`}
                    >
                      {item.owner}
                    </span>
                  </div>
                  <p className="mt-2.5 text-xs font-bold text-slate-900">
                    {item.title}{' '}
                    <span className="font-normal text-slate-400">· {item.status}</span>
                  </p>
                  <p className="mt-1 text-[11px] leading-relaxed text-slate-600">{item.desc}</p>
                </div>
              </div>
            ))}
          </div>
        </div>
      ) : null}

      {/* Customize Layout Floating Action Banner */}
      {isEditingLayout ? (
        <div className="space-y-3 rounded-2xl border border-orange-200 bg-gradient-to-r from-[#FFF7ED] to-amber-50/80 p-4 shadow-sm">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-2.5">
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-orange-500 text-white shadow-xs">
                <SlidersHorizontal className="h-4 w-4" />
              </div>
              <div>
                <p className="text-xs font-bold text-slate-900">
                  Mode Atur Tata Letak Dasbor ({user?.fullName})
                </p>
                <p className="mt-0.5 text-[11px] text-slate-600">
                  Seret kartu (drag &amp; drop) atau klik tombol panah untuk menggeser urutan. Pengaturan disimpan khusus untuk akun Anda.
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <Button
                variant="outline"
                size="sm"
                onClick={resetDraftLayout}
                disabled={saveLayoutMutation.isPending}
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Reset Default
              </Button>
              <Button
                variant="ghost"
                size="sm"
                onClick={cancelEditingLayout}
                disabled={saveLayoutMutation.isPending}
              >
                <X className="h-3.5 w-3.5" />
                Batal
              </Button>
              <Button
                size="sm"
                onClick={() => saveLayoutMutation.mutate(draftLayout)}
                disabled={saveLayoutMutation.isPending}
              >
                {saveLayoutMutation.isPending ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Check className="h-3.5 w-3.5" />
                )}
                Simpan Tata Letak
              </Button>
            </div>
          </div>

          {draftLayout.hidden.length > 0 ? (
            <div className="flex flex-wrap items-center gap-2 border-t border-orange-200/70 pt-3">
              <span className="text-[11px] font-semibold text-slate-600">Widget Tersembunyi:</span>
              {draftLayout.hidden.map((hid) => {
                const labelMap: Record<DashboardWidgetId, string> = {
                  activity_kpi: 'Aktivitas & 8 KPI Stok',
                  warehouse_donut: 'Persebaran Gudang',
                  sales_chart: 'Grafik Penjualan',
                  top_sales_sku: 'Penjualan Teratas (SKU)',
                  purchase_chart: 'Grafik Pembelian',
                  top_purchase_sku: 'Pembelian Teratas (SKU)',
                  fsn_alerts: 'Analitik FSN & Stok Min.',
                  ops_ledger: 'Operasional & Mutasi',
                };
                return (
                  <button
                    key={hid}
                    type="button"
                    onClick={() =>
                      setDraftLayout((prev) => ({
                        ...prev,
                        hidden: prev.hidden.filter((x) => x !== hid),
                      }))
                    }
                    className="inline-flex items-center gap-1.5 rounded-full border border-orange-200 bg-white px-3 py-1 text-[11px] font-semibold text-orange-700 hover:bg-orange-500 hover:text-white transition-colors cursor-pointer"
                  >
                    <Eye className="h-3 w-3" />
                    Tampilkan {labelMap[hid]}
                  </button>
                );
              })}
            </div>
          ) : null}
        </div>
      ) : null}

      {/* MOBILE-ONLY Quick Action Shortcuts (thumb-friendly warehouse tiles) */}
      <div className="grid grid-cols-4 gap-2.5 md:hidden">
        <Link
          href="/inventory"
          className="flex flex-col items-center gap-1.5 rounded-2xl border border-slate-100 bg-white p-3 text-center shadow-[0_2px_8px_rgba(15,23,42,0.03)] active:scale-95 transition-transform"
        >
          <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-orange-50 text-orange-600">
            <Boxes className="h-4 w-4" />
          </span>
          <span className="text-[11px] font-semibold text-slate-700">Stok</span>
        </Link>
        <Link
          href="/receiving"
          className="flex flex-col items-center gap-1.5 rounded-2xl border border-slate-100 bg-white p-3 text-center shadow-[0_2px_8px_rgba(15,23,42,0.03)] active:scale-95 transition-transform"
        >
          <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-blue-50 text-blue-600">
            <ShoppingBag className="h-4 w-4" />
          </span>
          <span className="text-[11px] font-semibold text-slate-700">GRN</span>
        </Link>
        <Link
          href="/outbound"
          className="flex flex-col items-center gap-1.5 rounded-2xl border border-slate-100 bg-white p-3 text-center shadow-[0_2px_8px_rgba(15,23,42,0.03)] active:scale-95 transition-transform"
        >
          <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600">
            <Truck className="h-4 w-4" />
          </span>
          <span className="text-[11px] font-semibold text-slate-700">Outbound</span>
        </Link>
        <Link
          href="/workshop"
          className="flex flex-col items-center gap-1.5 rounded-2xl border border-slate-100 bg-white p-3 text-center shadow-[0_2px_8px_rgba(15,23,42,0.03)] active:scale-95 transition-transform"
        >
          <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-amber-50 text-amber-600">
            <Wrench className="h-4 w-4" />
          </span>
          <span className="text-[11px] font-semibold text-slate-700">Bengkel</span>
        </Link>
      </div>

      {/* Inline Custom Date Range Picker when "Manual" is selected */}
      {period === 'custom' ? (
        <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-orange-200/70 bg-orange-50/40 px-4 py-3">
          <div className="flex items-center gap-2 text-xs font-semibold text-orange-800">
            <Calendar className="h-4 w-4 text-orange-500" />
            Rentang Tanggal Manual:
          </div>
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <input
              type="date"
              value={customStart}
              onChange={(e) => setCustomStart(e.target.value)}
              className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-800 focus:border-orange-400 focus:outline-none"
            />
            <span className="text-slate-400">s/d</span>
            <input
              type="date"
              value={customEnd}
              onChange={(e) => setCustomEnd(e.target.value)}
              className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-800 focus:border-orange-400 focus:outline-none"
            />
          </div>
        </div>
      ) : null}

      {/* Customizable FLIP-Animated Dashboard Widget Grid (saved per-user) */}
      <SortableWidgetGrid
        isEditing={isEditingLayout}
        layout={isEditingLayout ? draftLayout : layout}
        onChangeLayout={setDraftLayout}
        widgets={
          [
            {
              id: 'activity_kpi',
              label: 'Aktivitas & 8 KPI Stok',
              defaultColSpanClass: 'lg:col-span-7',
              visible: true,
              render: () => (
                <div className="space-y-4">
                  {/* Two Activity Cards: Pembelian (Soft Blue) & Penjualan (Soft Orange) */}
                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    {/* Aktivitas Pembelian */}
                    <Link
                      href="/purchasing"
                      className="group block rounded-2xl border border-blue-100/80 bg-[#EFF6FF] p-4 shadow-[0_2px_10px_rgba(37,99,235,0.04)] transition-all hover:border-blue-200 hover:shadow-md"
                    >
                      <div className="flex items-center gap-2 text-xs font-semibold text-slate-700">
                        <ShoppingBag className="h-3.5 w-3.5 text-blue-600" />
                        Aktivitas Pembelian
                      </div>

                      <div className="mt-2 flex items-center justify-between">
                        <span className="font-mono text-2xl font-extrabold tracking-tight text-slate-900">
                          {loading ? '...' : formatNumberID(data?.purchasingActivity.total ?? 0)}
                        </span>
                        <OrangeChevronBadge />
                      </div>

                      <div className="mt-3 space-y-1.5 border-t border-blue-200/50 pt-2.5 text-[11px]">
                        <div className="flex items-center justify-between text-slate-600">
                          <span>Draft</span>
                          <span className="font-mono font-semibold text-slate-800">
                            {loading ? '-' : formatNumberID(data?.purchasingActivity.draft ?? 0)}
                          </span>
                        </div>
                        <div className="flex items-center justify-between text-slate-600">
                          <span>Disetujui</span>
                          <span className="font-mono font-semibold text-slate-800">
                            {loading ? '-' : formatNumberID(data?.purchasingActivity.approved ?? 0)}
                          </span>
                        </div>
                        <div className="flex items-center justify-between text-slate-600">
                          <span>Parsial Diterima</span>
                          <span className="font-mono font-semibold text-slate-800">
                            {loading
                              ? '-'
                              : formatNumberID(data?.purchasingActivity.partialReceived ?? 0)}
                          </span>
                        </div>
                        <div className="flex items-center justify-between text-slate-600">
                          <span>Selesai</span>
                          <span className="font-mono font-semibold text-slate-800">
                            {loading ? '-' : formatNumberID(data?.purchasingActivity.completed ?? 0)}
                          </span>
                        </div>
                        <div className="flex items-center justify-between text-slate-600">
                          <span>GRN Menunggu QC</span>
                          <span className="font-mono font-semibold text-blue-700">
                            {loading
                              ? '-'
                              : formatNumberID(data?.purchasingActivity.grnPending ?? 0)}
                          </span>
                        </div>
                      </div>
                    </Link>

                    {/* Aktivitas Penjualan */}
                    <Link
                      href="/outbound"
                      className="group block rounded-2xl border border-orange-100/90 bg-[#FFF7ED] p-4 shadow-[0_2px_10px_rgba(234,88,12,0.04)] transition-all hover:border-orange-200 hover:shadow-md"
                    >
                      <div className="flex items-center gap-2 text-xs font-semibold text-slate-700">
                        <Truck className="h-3.5 w-3.5 text-orange-600" />
                        Aktivitas Penjualan
                      </div>

                      <div className="mt-2 flex items-center justify-between">
                        <span className="font-mono text-2xl font-extrabold tracking-tight text-slate-900">
                          {loading ? '...' : formatNumberID(data?.salesActivity.total ?? 0)}
                        </span>
                        <OrangeChevronBadge />
                      </div>

                      <div className="mt-3 space-y-1.5 border-t border-orange-200/50 pt-2.5 text-[11px]">
                        <div className="flex items-center justify-between text-slate-600">
                          <span>Dibuat (Open)</span>
                          <span className="font-mono font-semibold text-slate-800">
                            {loading ? '-' : formatNumberID(data?.salesActivity.open ?? 0)}
                          </span>
                        </div>
                        <div className="flex items-center justify-between text-slate-600">
                          <span>Reservasi</span>
                          <span className="font-mono font-semibold text-slate-800">
                            {loading ? '-' : formatNumberID(data?.salesActivity.reserved ?? 0)}
                          </span>
                        </div>
                        <div className="flex items-center justify-between text-slate-600">
                          <span>Picking</span>
                          <span className="font-mono font-semibold text-slate-800">
                            {loading ? '-' : formatNumberID(data?.salesActivity.picking ?? 0)}
                          </span>
                        </div>
                        <div className="flex items-center justify-between text-slate-600">
                          <span>Packed</span>
                          <span className="font-mono font-semibold text-slate-800">
                            {loading ? '-' : formatNumberID(data?.salesActivity.packed ?? 0)}
                          </span>
                        </div>
                        <div className="flex items-center justify-between text-slate-600">
                          <span>Terkirim</span>
                          <span className="font-mono font-semibold text-orange-700">
                            {loading ? '-' : formatNumberID(data?.salesActivity.shipped ?? 0)}
                          </span>
                        </div>
                      </div>
                    </Link>
                  </div>

                  {/* 8 Compact White KPI Cards (2 rows x 4 cols) */}
                  <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                    {kpiCards.map((card) => {
                      const Icon = card.icon;
                      return (
                        <Link
                          key={card.label}
                          href={card.href}
                          className="group flex flex-col justify-between rounded-xl border border-slate-100 bg-white p-3.5 shadow-[0_2px_10px_rgba(15,23,42,0.03)] transition-all hover:border-orange-200 hover:shadow-md"
                        >
                          <div className="flex items-center gap-1.5 text-[11px] font-medium text-slate-500">
                            <Icon className="h-3.5 w-3.5 shrink-0 text-slate-400 transition-colors group-hover:text-orange-500" />
                            <span className="truncate">{card.label}</span>
                          </div>
                          <div className="mt-3 flex items-center justify-between gap-1">
                            <div className="min-w-0">
                              <span className="font-mono text-lg font-extrabold tracking-tight text-slate-900">
                                {loading ? '...' : formatNumberID(card.value)}
                              </span>
                              {card.suffix ? (
                                <span className="ml-1 text-[10px] font-medium text-slate-400">
                                  {card.suffix}
                                </span>
                              ) : null}
                            </div>
                            <OrangeChevronBadge />
                          </div>
                        </Link>
                      );
                    })}
                  </div>
                </div>
              ),
            },
            {
              id: 'warehouse_donut',
              label: 'Persebaran Gudang',
              defaultColSpanClass: 'lg:col-span-5',
              visible: true,
              render: () => (
                <WarehouseDonutChart
                  title={
                    data?.warehouseDistribution.mode === 'category'
                      ? 'Persebaran Kategori Barang di Gudang'
                      : 'Persebaran Stok dalam Gudang'
                  }
                  occupancyPercent={data?.warehouseDistribution.occupancyPercent ?? 0}
                  occupiedBins={data?.warehouseDistribution.occupiedBins ?? 0}
                  totalBins={data?.warehouseDistribution.totalBins ?? 0}
                  slices={data?.warehouseDistribution.slices ?? []}
                  loading={loading}
                />
              ),
            },
            {
              id: 'sales_chart',
              label: 'Grafik Penjualan',
              defaultColSpanClass: 'lg:col-span-6',
              visible: canOutbound || canInventory,
              render: () => (
                <SmoothAreaChart
                  title="Penjualan"
                  data={data?.outboundTrend ?? []}
                  variant="orange"
                  valueLabel="Qty Keluar"
                  orderLabel="Sales Order"
                  loading={loading}
                  csvFilename={`tren-penjualan-${data?.period.startDate ?? 'periode'}.csv`}
                />
              ),
            },
            {
              id: 'top_sales_sku',
              label: 'Penjualan Teratas (SKU)',
              defaultColSpanClass: 'lg:col-span-6',
              visible: canOutbound || canInventory,
              render: () => (
                <TopSkuCard
                  title="Penjualan Teratas (SKU)"
                  rows={data?.topOutboundSkus ?? []}
                  loading={loading}
                  emptyText="Belum ada transaksi penjualan pada periode ini."
                />
              ),
            },
            {
              id: 'purchase_chart',
              label: 'Grafik Pembelian',
              defaultColSpanClass: 'lg:col-span-6',
              visible: canPurchasing || canInventory,
              render: () => (
                <SmoothAreaChart
                  title="Pembelian"
                  data={data?.inboundTrend ?? []}
                  variant="blue"
                  valueLabel="Qty Masuk"
                  orderLabel="Purchase Order"
                  loading={loading}
                  csvFilename={`tren-pembelian-${data?.period.startDate ?? 'periode'}.csv`}
                />
              ),
            },
            {
              id: 'top_purchase_sku',
              label: 'Pembelian Teratas (SKU)',
              defaultColSpanClass: 'lg:col-span-6',
              visible: canPurchasing || canInventory,
              render: () => (
                <TopSkuCard
                  title="Pembelian Teratas (SKU)"
                  rows={data?.topInboundSkus ?? []}
                  loading={loading}
                  emptyText="Belum ada transaksi pembelian pada periode ini."
                />
              ),
            },
            {
              id: 'fsn_alerts',
              label: 'Analitik FSN & Stok Min.',
              defaultColSpanClass: 'lg:col-span-7',
              visible: canInventory,
              render: () => (
                <div className="flex flex-col gap-4">
                  {/* Compact FSN Summary Strip */}
                  <div className="rounded-2xl border border-slate-100 bg-white p-5 shadow-[0_2px_12px_rgba(15,23,42,0.04)]">
                    <div className="mb-3.5 flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <h3 className="text-[14px] font-bold text-slate-900">
                          Analitik Perputaran Stok (FSN · 90 Hari)
                        </h3>
                        <p className="mt-0.5 text-[11px] text-slate-500">
                          Distribusi kecepatan perputaran barang aktif di gudang
                        </p>
                      </div>
                      <Link
                        href="/reports"
                        className="inline-flex items-center gap-1 rounded-full bg-orange-50 px-3 py-1 text-[11px] font-semibold text-orange-600 transition-colors hover:bg-orange-100"
                      >
                        Detail FSN
                        <ArrowUpRight className="h-3.5 w-3.5" />
                      </Link>
                    </div>

                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                      <div className="rounded-xl border border-emerald-100 bg-emerald-50/50 p-3.5">
                        <div className="flex items-center justify-between">
                          <span className="text-[11px] font-bold text-emerald-800">
                            Fast Moving
                          </span>
                          <Badge variant="success">Cepat</Badge>
                        </div>
                        <p className="mt-2 font-mono text-xl font-extrabold text-slate-900">
                          {fsnQuery.isLoading
                            ? '...'
                            : formatNumberID(fsnQuery.data?.velocitySummary?.fastMovingQty ?? 0)}
                          <span className="ml-1 font-sans text-[11px] font-medium text-slate-500">
                            unit
                          </span>
                        </p>
                        <p className="mt-0.5 text-[11px] text-slate-600">
                          {formatNumberID(fsnQuery.data?.velocitySummary?.fastMoving ?? 0)} SKU
                          aktif
                        </p>
                      </div>

                      <div className="rounded-xl border border-amber-100 bg-amber-50/50 p-3.5">
                        <div className="flex items-center justify-between">
                          <span className="text-[11px] font-bold text-amber-800">Slow Moving</span>
                          <Badge variant="warning">Lambat</Badge>
                        </div>
                        <p className="mt-2 font-mono text-xl font-extrabold text-slate-900">
                          {fsnQuery.isLoading
                            ? '...'
                            : formatNumberID(fsnQuery.data?.velocitySummary?.slowMovingQty ?? 0)}
                          <span className="ml-1 font-sans text-[11px] font-medium text-slate-500">
                            unit
                          </span>
                        </p>
                        <p className="mt-0.5 text-[11px] text-slate-600">
                          {formatNumberID(fsnQuery.data?.velocitySummary?.slowMoving ?? 0)} SKU
                          aktif
                        </p>
                      </div>

                      <div className="rounded-xl border border-rose-100 bg-rose-50/50 p-3.5">
                        <div className="flex items-center justify-between">
                          <span className="text-[11px] font-bold text-rose-800">Non-Moving</span>
                          <Badge variant="destructive">Mengendap</Badge>
                        </div>
                        <p className="mt-2 font-mono text-xl font-extrabold text-slate-900">
                          {fsnQuery.isLoading
                            ? '...'
                            : formatNumberID(fsnQuery.data?.velocitySummary?.nonMovingQty ?? 0)}
                          <span className="ml-1 font-sans text-[11px] font-medium text-slate-500">
                            unit
                          </span>
                        </p>
                        <p className="mt-0.5 text-[11px] text-slate-600">
                          {formatNumberID(fsnQuery.data?.velocitySummary?.nonMoving ?? 0)} SKU pasif
                        </p>
                      </div>
                    </div>
                  </div>

                  {/* Stock Depletion Alerts */}
                  <div className="overflow-hidden rounded-2xl border border-slate-100 bg-white shadow-[0_2px_12px_rgba(15,23,42,0.04)]">
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-5 py-3.5">
                      <div className="flex items-center gap-2.5">
                        <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-orange-50 text-orange-600">
                          <AlertTriangle className="h-4 w-4" />
                        </div>
                        <div>
                          <h3 className="text-[13.5px] font-bold text-slate-900">
                            Peringatan Stok Minimum &amp; Estimasi Habis (
                            {(fsnQuery.data?.stockDepletionAlerts ?? []).length})
                          </h3>
                          <p className="text-[11px] text-slate-500">
                            Prioritas restock untuk item kritis (&le; 4 minggu tersisa)
                          </p>
                        </div>
                      </div>
                      {canPurchasing && hasPermission('purchasing:create') ? (
                        <Link href="/purchasing">
                          <Button
                            size="sm"
                            className="rounded-full bg-gradient-to-r from-orange-500 to-orange-600 text-xs text-white hover:from-orange-600 hover:to-orange-700"
                          >
                            <ShoppingCart className="h-3.5 w-3.5" />
                            Buat PO Restock
                          </Button>
                        </Link>
                      ) : null}
                    </div>

                    {(fsnQuery.data?.stockDepletionAlerts ?? []).length === 0 ? (
                      <div className="px-5 py-6 text-center text-xs text-slate-400">
                        Seluruh stok berada di atas batas minimum dan aman untuk &gt; 4 minggu ke
                        depan.
                      </div>
                    ) : (
                      <div className="divide-y divide-slate-100">
                        {(fsnQuery.data?.stockDepletionAlerts ?? []).slice(0, 5).map((alert) => {
                          const isCritical =
                            alert.available <= 0 ||
                            (alert.estimatedWeeksLeft !== null && alert.estimatedWeeksLeft <= 2);
                          const weeksLabel =
                            alert.available <= 0
                              ? 'STOK HABIS'
                              : alert.estimatedWeeksLeft === null
                                ? '≤ Min. Stok'
                                : alert.estimatedWeeksLeft < 1
                                  ? 'Habis < 1 mgg'
                                  : `Habis ±${alert.estimatedWeeksLeft} mgg`;
                          return (
                            <div
                              key={alert.id}
                              className="flex flex-col gap-2 px-5 py-3 transition-colors hover:bg-orange-50/30 sm:flex-row sm:items-center sm:justify-between"
                            >
                              <div className="min-w-0">
                                <div className="flex flex-wrap items-center gap-2">
                                  <Link
                                    href={`/master/items/detail?id=${alert.id}`}
                                    className="font-mono text-xs font-bold text-slate-900 hover:text-orange-600 hover:underline"
                                  >
                                    {alert.sku}
                                  </Link>
                                  <span className="truncate text-xs text-slate-600">
                                    {alert.name}
                                  </span>
                                </div>
                                {alert.stockAlertMessage ? (
                                  <p className="mt-0.5 text-[11px] text-slate-500">
                                    {alert.stockAlertMessage}
                                  </p>
                                ) : null}
                              </div>
                              <div className="flex shrink-0 items-center gap-2.5">
                                <div className="text-right">
                                  <p className="font-mono text-xs font-bold text-slate-900">
                                    {formatNumberID(alert.available)} {alert.uomCode}
                                  </p>
                                  <p className="font-mono text-[10px] text-slate-400">
                                    Min. {formatNumberID(alert.minStock)}
                                  </p>
                                </div>
                                <Badge
                                  variant={isCritical ? 'destructive' : 'warning'}
                                  className="whitespace-nowrap"
                                >
                                  <Clock className="mr-1 h-3 w-3" />
                                  {weeksLabel}
                                </Badge>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                </div>
              ),
            },
            {
              id: 'ops_ledger',
              label: 'Operasional & Mutasi',
              defaultColSpanClass: canInventory ? 'lg:col-span-5' : 'lg:col-span-12',
              visible: true,
              render: () => (
                <div className="flex h-full flex-col gap-4">
                  {/* Quick Operational Modules Strip */}
                  <div className="grid grid-cols-3 gap-3">
                    {canWorkshop ? (
                      <Link
                        href="/workshop"
                        className="group rounded-xl border border-slate-100 bg-white p-3.5 shadow-[0_2px_10px_rgba(15,23,42,0.03)] transition-all hover:border-orange-200"
                      >
                        <div className="flex items-center justify-between">
                          <Wrench className="h-4 w-4 text-orange-500" />
                          <OrangeChevronBadge />
                        </div>
                        <p className="mt-2.5 font-mono text-lg font-extrabold text-slate-900">
                          {loading
                            ? '...'
                            : formatNumberID(data?.operationalHealth.workshopOpen ?? 0)}
                        </p>
                        <p className="text-[11px] font-medium text-slate-500">WO Aktif</p>
                      </Link>
                    ) : null}

                    {canStocktake ? (
                      <Link
                        href="/stocktake"
                        className="group rounded-xl border border-slate-100 bg-white p-3.5 shadow-[0_2px_10px_rgba(15,23,42,0.03)] transition-all hover:border-orange-200"
                      >
                        <div className="flex items-center justify-between">
                          <ClipboardList className="h-4 w-4 text-blue-600" />
                          <OrangeChevronBadge />
                        </div>
                        <p className="mt-2.5 font-mono text-lg font-extrabold text-slate-900">
                          {loading
                            ? '...'
                            : formatNumberID(data?.operationalHealth.activeStocktakes ?? 0)}
                        </p>
                        <p className="text-[11px] font-medium text-slate-500">Stocktake</p>
                      </Link>
                    ) : null}

                    {canFinance ? (
                      <Link
                        href="/finance/invoices"
                        className="group rounded-xl border border-slate-100 bg-white p-3.5 shadow-[0_2px_10px_rgba(15,23,42,0.03)] transition-all hover:border-orange-200"
                      >
                        <div className="flex items-center justify-between">
                          <ReceiptText className="h-4 w-4 text-rose-500" />
                          <OrangeChevronBadge />
                        </div>
                        <p className="mt-2.5 font-mono text-lg font-extrabold text-slate-900">
                          {loading
                            ? '...'
                            : formatNumberID(data?.operationalHealth.invoiceDiscrepancy ?? 0)}
                        </p>
                        <p className="text-[11px] font-medium text-slate-500">Inv. Selisih</p>
                      </Link>
                    ) : null}
                  </div>

                  {/* Recent Stock Ledger */}
                  {canInventory ? (
                    <div className="flex-1 overflow-hidden rounded-2xl border border-slate-100 bg-white shadow-[0_2px_12px_rgba(15,23,42,0.04)]">
                      <div className="flex items-center justify-between border-b border-slate-100 px-5 py-3.5">
                        <div>
                          <h3 className="text-[14px] font-bold text-slate-900">
                            Mutasi Stok Terakhir
                          </h3>
                          <p className="text-[11px] text-slate-500">
                            Aktivitas Stock Ledger terbaru
                          </p>
                        </div>
                        <Link
                          href="/inventory"
                          className="inline-flex items-center gap-1 rounded-full bg-orange-50 px-3 py-1 text-[11px] font-semibold text-orange-600 transition-colors hover:bg-orange-100"
                        >
                          Semua
                          <ArrowUpRight className="h-3.5 w-3.5" />
                        </Link>
                      </div>

                      <div className="divide-y divide-slate-100">
                        {loading ? (
                          <div className="px-5 py-8 text-center text-xs text-slate-400">
                            Memuat mutasi stok...
                          </div>
                        ) : (data?.recentLedger ?? []).length === 0 ? (
                          <div className="px-5 py-8 text-center text-xs text-slate-400">
                            Belum ada mutasi stok tercatat.
                          </div>
                        ) : (
                          (data?.recentLedger ?? []).map((row) => {
                            const delta = Number(row.qtyDelta);
                            return (
                              <div
                                key={row.id}
                                className="flex items-center justify-between gap-3 px-5 py-2.5 transition-colors hover:bg-slate-50/70"
                              >
                                <div className="min-w-0">
                                  <div className="flex items-center gap-2">
                                    <span className="font-mono text-xs font-bold text-slate-900">
                                      {row.item.sku}
                                    </span>
                                    <Badge variant="secondary" className="text-[10px]">
                                      {row.movementType}
                                    </Badge>
                                  </div>
                                  <div className="mt-0.5 flex flex-wrap items-center gap-1 text-[11px] text-slate-500">
                                    <span>
                                      {row.bin.warehouse.code}/{row.bin.code} ·
                                    </span>
                                    <ReferenceLink
                                      referenceId={row.referenceId}
                                      referenceType={row.referenceType}
                                      className="text-[11px]"
                                    />
                                  </div>
                                </div>
                                <div className="shrink-0 text-right">
                                  <p
                                    className={`font-mono text-xs font-bold ${
                                      delta > 0
                                        ? 'text-emerald-600'
                                        : delta < 0
                                          ? 'text-rose-600'
                                          : 'text-slate-700'
                                    }`}
                                  >
                                    {delta > 0 ? `+${formatNumberID(delta)}` : formatNumberID(delta)}
                                  </p>
                                  <p className="text-[10px] text-slate-400">
                                    {formatDateTimeID(row.createdAt)}
                                  </p>
                                </div>
                              </div>
                            );
                          })
                        )}
                      </div>
                    </div>
                  ) : null}
                </div>
              ),
            },
          ] satisfies DashboardWidgetDefinition[]
        }
      />
    </div>
  );
}
