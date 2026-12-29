'use client';

import * as React from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import {
  ArrowRight,
  ArrowUpRight,
  BookOpen,
  Check,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  Eye,
  Loader2,
  RotateCcw,
  ShoppingCart,
  SlidersHorizontal,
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
import {
  DashboardRecentActivityCard,
  DashboardShortcutsCard,
  resolveAvailableShortcuts,
  type DashboardRecentActivityRow,
} from '@/components/dashboard/shortcuts-and-activity';
import { PageHeader } from '@/components/shared/page-header';
import { ReferenceLink } from '@/components/shared/reference-link';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { useAuth } from '@/hooks/use-auth';
import { apiClient } from '@/lib/api-client';
import { shouldDefaultToHandheld } from '@/lib/route-permissions';
import { formatDateTimeID, formatNumberID } from '@/lib/utils';

type PeriodPreset = 'today' | 'this_week' | 'this_month' | 'last_month' | 'custom';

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
  recentActivities?: DashboardRecentActivityRow[];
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
  { key: 'today', label: 'Hari Ini' },
  { key: 'this_week', label: 'Minggu Ini' },
  { key: 'this_month', label: 'Bulan Ini' },
  { key: 'last_month', label: 'Bulan Lalu' },
  { key: 'custom', label: 'Manual' },
];

const WIDGET_LABELS: Record<DashboardWidgetId, string> = {
  shortcuts: 'Pintasan',
  recent_activity: 'Aktivitas Terbaru',
  activity_kpi: 'Posisi Stok & Dokumen',
  warehouse_donut: 'Okupansi Gudang',
  fsn_alerts: 'Perputaran Stok (FSN) & Restock',
  ops_ledger: 'Operasional & Mutasi',
  top_sales_sku: 'Top 5 Barang Keluar',
  top_purchase_sku: 'Top 5 Barang Masuk',
  sales_chart: 'Tren Barang Keluar',
  purchase_chart: 'Tren Barang Masuk',
};

function formatPeriodDate(isoDate?: string): string {
  if (!isoDate) return '—';
  const parts = isoDate.split('-');
  if (parts.length !== 3) return isoDate;
  const d = new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]));
  if (Number.isNaN(d.getTime())) return isoDate;
  return new Intl.DateTimeFormat('id-ID', {
    year: 'numeric',
    month: 'short',
    day: '2-digit',
  }).format(d);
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
  const maxQty = React.useMemo(
    () => rows.reduce((m, r) => (r.qty > m ? r.qty : m), 0),
    [rows],
  );

  return (
    <div className="flex h-full flex-col rounded-lg border border-slate-200 bg-white p-4">
      <h3 className="mb-3 text-sm font-semibold text-slate-900">{title}</h3>

      <div className="flex-1">
        {loading ? (
          <p className="py-10 text-center text-xs text-slate-500">Memuat…</p>
        ) : rows.length === 0 ? (
          <p className="py-10 text-center text-xs text-slate-500">{emptyText}</p>
        ) : (
          <div className="divide-y divide-slate-100">
            {rows.map((row) => {
              const pct = maxQty > 0 ? Math.max(6, Math.round((row.qty / maxQty) * 100)) : 0;
              return (
                <Link
                  key={row.itemId}
                  href={`/master/items/detail?id=${row.itemId}`}
                  className="group -mx-2 block rounded-md px-2 py-2.5 transition-colors hover:bg-slate-50"
                >
                  <div className="flex items-center justify-between gap-3">
                    <div className="flex min-w-0 items-center gap-2.5">
                      <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-slate-100 text-xs font-medium tabular-nums text-slate-600">
                        {row.rank}
                      </span>
                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium text-slate-900 group-hover:text-blue-600">
                          {row.name}
                        </p>
                        <p className="font-mono text-xs text-slate-500">{row.sku}</p>
                      </div>
                    </div>

                    <div className="shrink-0 text-right">
                      <span className="text-sm font-semibold tabular-nums text-slate-900">
                        {formatNumberID(row.qty)}
                      </span>
                      <span className="ml-1 text-xs text-slate-500">{row.uomCode}</span>
                    </div>
                  </div>

                  <div className="mt-2 h-1 w-full overflow-hidden rounded-full bg-slate-100">
                    <div
                      className="h-full rounded-full bg-blue-600 transition-all"
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </Link>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}

export default function DashboardHomePage() {
  const router = useRouter();
  const { user, hasPermission } = useAuth();
  const queryClient = useQueryClient();

  React.useEffect(() => {
    if (!user?.role?.code) return;
    if (typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    if (params.get('desktop') === '1') return;
    if (shouldDefaultToHandheld(user.role.code)) {
      router.replace('/handheld');
    }
  }, [user?.role?.code, router]);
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

  const storageKey = user?.id ? `wms_mti_dashboard_layout_v3_${user.id}` : null;
  const [layout, setLayout] = React.useState<DashboardLayoutConfig>(DEFAULT_DASHBOARD_LAYOUT);
  const [draftLayout, setDraftLayout] =
    React.useState<DashboardLayoutConfig>(DEFAULT_DASHBOARD_LAYOUT);
  const [isEditingLayout, setIsEditingLayout] = React.useState(false);
  const [showWoGuide, setShowWoGuide] = React.useState(false);

  React.useEffect(() => {
    try {
      const saved = window.localStorage.getItem('wms_dashboard_wo_guide_v2');
      if (saved === 'visible') setShowWoGuide(true);
    } catch {
      // ignore storage errors
    }
  }, []);

  const toggleWoGuide = () => {
    setShowWoGuide((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem('wms_dashboard_wo_guide_v2', next ? 'visible' : 'hidden');
      } catch {
        // ignore storage errors
      }
      return next;
    });
  };

  React.useEffect(() => {
    if (!storageKey || typeof window === 'undefined') return;
    try {
      const raw = window.localStorage.getItem(storageKey);
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<DashboardLayoutConfig>;
        if (Array.isArray(parsed.order) && parsed.order.length > 0) {
          setLayout({
            order: parsed.order as DashboardWidgetId[],
            hidden: Array.isArray(parsed.hidden)
              ? (parsed.hidden as DashboardWidgetId[])
              : DEFAULT_DASHBOARD_LAYOUT.hidden,
            wide: Array.isArray(parsed.wide) ? (parsed.wide as DashboardWidgetId[]) : [],
            ...(Array.isArray(parsed.shortcuts) ? { shortcuts: parsed.shortcuts } : {}),
            layoutVersion: parsed.layoutVersion ?? 3,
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
      ...(Array.isArray(serverLayout.shortcuts) ? { shortcuts: serverLayout.shortcuts } : {}),
      layoutVersion: serverLayout.layoutVersion ?? 3,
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
        ...(Array.isArray(saved.shortcuts) ? { shortcuts: saved.shortcuts } : {}),
        layoutVersion: saved.layoutVersion ?? 3,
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
      toast.success('Tata letak disimpan.');
    },
    onError: () => {
      toast.error('Gagal menyimpan tata letak.');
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
    setDraftLayout((prev) => ({
      ...DEFAULT_DASHBOARD_LAYOUT,
      ...(prev.shortcuts ? { shortcuts: prev.shortcuts } : {}),
    }));
  };

  const handleSaveShortcuts = (nextShortcutIds: string[]) => {
    const base = isEditingLayout ? draftLayout : layout;
    const nextConfig: DashboardLayoutConfig = {
      ...base,
      shortcuts: nextShortcutIds,
    };
    if (isEditingLayout) {
      setDraftLayout(nextConfig);
    }
    saveLayoutMutation.mutate(nextConfig);
  };

  const canInventory = hasPermission('inventory:read');
  const canPurchasing = hasPermission('purchasing:read');
  const canOutbound = hasPermission('outbound:read');
  const isBarrackPic = user?.role?.code === 'BARRACK_PIC';
  const canWorkshop = hasPermission('workshop:read');
  const canFinance = hasPermission('finance.invoice:read');
  const canStocktake = hasPermission('stocktake:read');
  const canAudit = hasPermission('rbac:read');

  const availableShortcuts = React.useMemo(
    () => resolveAvailableShortcuts(hasPermission, isBarrackPic),
    [hasPermission, isBarrackPic],
  );
  const viewAllActivityHref = isBarrackPic
    ? '/workshop'
    : canAudit
      ? '/settings/audit-logs'
      : canInventory
        ? '/inventory'
        : canWorkshop
          ? '/workshop'
          : '/purchasing';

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

  const myTasksQuery = useQuery({
    queryKey: ['my-tasks', user?.id],
    queryFn: () =>
      apiClient.get<{
        totalPending: number;
        badges: { workshop: number; receiving: number; purchasing: number; finance: number };
        tasks: Array<{
          id: string;
          module: 'WORKSHOP' | 'RECEIVING' | 'PURCHASING' | 'FINANCE';
          docNumber: string;
          title: string;
          subtitle: string;
          stageLabel: string;
          actionLabel: string;
          urgency: 'high' | 'medium' | 'info';
          href: string;
          createdAt: string;
        }>;
      }>('/my-tasks'),
    enabled: Boolean(user?.id) && !isBarrackPic,
    staleTime: 30 * 1000,
  });
  const myTasks = myTasksQuery.data?.tasks ?? [];

  const data = summaryQuery.data;
  const loading = summaryQuery.isLoading;

  if (isBarrackPic) {
    return (
      <div className="space-y-5 pb-6">
        <PageHeader
          title={`Portal Lokasi · ${user?.customer?.name ?? user?.fullName}`}
          actions={
            <>
              <Link href="/master/units">
                <Button variant="outline" size="sm">
                  Unit CBU
                </Button>
              </Link>
              <Link href="/workshop">
                <Button size="sm">
                  <Wrench className="h-4 w-4" />
                  Work Order
                </Button>
              </Link>
            </>
          }
        />

        <div className="grid gap-4 sm:grid-cols-2">
          <Link
            href="/workshop"
            className="rounded-lg border border-slate-200 bg-white p-4 transition-colors hover:border-slate-300"
          >
            <p className="text-xs text-slate-500">Work Order Aktif</p>
            <p className="mt-1 text-xl font-semibold tabular-nums text-slate-900">
              {loading ? '—' : formatNumberID(data?.operationalHealth.workshopOpen ?? 0)}
            </p>
          </Link>
          <Link
            href="/workshop"
            className="rounded-lg border border-slate-200 bg-white p-4 transition-colors hover:border-slate-300"
          >
            <p className="text-xs text-slate-500">Menunggu Part</p>
            <p className="mt-1 text-xl font-semibold tabular-nums text-amber-700">
              {loading ? '—' : formatNumberID(data?.operationalHealth.workshopWaitingParts ?? 0)}
            </p>
          </Link>
        </div>

        <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
          <div className="lg:col-span-4">
            <DashboardShortcutsCard availableShortcuts={availableShortcuts} />
          </div>
          <div className="lg:col-span-8">
            <DashboardRecentActivityCard
              rows={data?.recentActivities ?? []}
              loading={loading}
              viewAllHref={viewAllActivityHref}
            />
          </div>
        </div>
      </div>
    );
  }

  const woOpenCount = data?.operationalHealth.workshopOpen ?? 0;
  const woWaitingCount = data?.operationalHealth.workshopWaitingParts ?? 0;
  const grnPendingCount = data?.purchasingActivity.grnPending ?? 0;
  const activePoCount =
    (data?.purchasingActivity.approved ?? 0) + (data?.purchasingActivity.partialReceived ?? 0);
  const depletionAlerts = fsnQuery.data?.stockDepletionAlerts ?? [];
  const activeSoCount =
    (data?.salesActivity.open ?? 0) +
    (data?.salesActivity.reserved ?? 0) +
    (data?.salesActivity.picking ?? 0) +
    (data?.salesActivity.packed ?? 0);

  const fastSku = fsnQuery.data?.velocitySummary?.fastMoving ?? 0;
  const slowSku = fsnQuery.data?.velocitySummary?.slowMoving ?? 0;
  const nonSku = fsnQuery.data?.velocitySummary?.nonMoving ?? 0;
  const totalFsnSku = fastSku + slowSku + nonSku;

  return (
    <div className="space-y-4 pb-8">
      <PageHeader
        title="Dashboard"
        meta={
          <span className="text-xs text-slate-500">
            {formatPeriodDate(data?.period.startDate)} – {formatPeriodDate(data?.period.endDate)}
          </span>
        }
        actions={
          <>
            <div className="relative inline-flex items-center">
              <Warehouse className="pointer-events-none absolute left-2.5 h-3.5 w-3.5 text-slate-400" />
              <select
                value={warehouseId}
                onChange={(e) => setWarehouseId(e.target.value)}
                aria-label="Filter Gudang"
                className="h-8 cursor-pointer appearance-none rounded-md border border-slate-300 bg-white pl-8 pr-7 text-xs font-medium text-slate-800 transition-colors hover:bg-slate-50 focus:border-blue-500 focus:outline-none"
              >
                <option value="">Semua Gudang ({data?.warehouses.length ?? 0})</option>
                {(data?.warehouses ?? []).map((wh) => (
                  <option key={wh.id} value={wh.id}>
                    {wh.name} ({wh.code})
                  </option>
                ))}
              </select>
              <ChevronDown className="pointer-events-none absolute right-2 h-3.5 w-3.5 text-slate-400" />
            </div>

            <div className="no-scrollbar flex max-w-full items-center gap-0.5 overflow-x-auto rounded-md border border-slate-200 bg-slate-100 p-0.5">
              {PERIOD_OPTIONS.map((opt) => {
                const isActive = period === opt.key;
                return (
                  <button
                    key={opt.key}
                    type="button"
                    onClick={() => setPeriod(opt.key)}
                    className={`shrink-0 cursor-pointer whitespace-nowrap rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
                      isActive
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>

            {canWorkshop ? (
              <Button variant="outline" size="sm" onClick={toggleWoGuide}>
                <BookOpen className="h-3.5 w-3.5 text-slate-500" />
                Alur WO
                {showWoGuide ? (
                  <ChevronUp className="h-3.5 w-3.5 text-slate-400" />
                ) : (
                  <ChevronDown className="h-3.5 w-3.5 text-slate-400" />
                )}
              </Button>
            ) : null}

            {!isEditingLayout ? (
              <Button variant="outline" size="sm" onClick={startEditingLayout}>
                <SlidersHorizontal className="h-3.5 w-3.5 text-slate-500" />
                Tata Letak
                {layout.hidden.length > 0 ? (
                  <span className="rounded-full bg-slate-100 px-1.5 py-0.5 text-[11px] tabular-nums text-slate-600">
                    +{layout.hidden.length}
                  </span>
                ) : null}
              </Button>
            ) : null}

            {canWorkshop ? (
              <Link href="/workshop">
                <Button size="sm">
                  <Wrench className="h-3.5 w-3.5" />
                  Work Order
                </Button>
              </Link>
            ) : null}
          </>
        }
      />

      {period === 'custom' ? (
        <div className="flex flex-wrap items-center gap-2.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2.5">
          <span className="text-xs font-medium text-slate-600">Rentang tanggal</span>
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <input
              type="date"
              value={customStart}
              onChange={(e) => setCustomStart(e.target.value)}
              className="rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs text-slate-900 focus:border-blue-500 focus:outline-none"
            />
            <span className="text-slate-400">–</span>
            <input
              type="date"
              value={customEnd}
              onChange={(e) => setCustomEnd(e.target.value)}
              className="rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs text-slate-900 focus:border-blue-500 focus:outline-none"
            />
          </div>
        </div>
      ) : null}

      {canWorkshop && showWoGuide ? (
        <div className="rounded-lg border border-slate-200 bg-white p-4">
          <div className="mb-3 flex items-center justify-between gap-2">
            <h2 className="text-sm font-semibold text-slate-900">Alur Work Order</h2>
            <div className="flex items-center gap-1.5">
              <Link href="/workshop">
                <Button size="sm" variant="outline">
                  Buka WO
                  <ArrowRight className="h-3.5 w-3.5" />
                </Button>
              </Link>
              <Button
                variant="ghost"
                size="icon"
                onClick={toggleWoGuide}
                title="Tutup"
                aria-label="Tutup"
              >
                <X className="h-4 w-4" />
              </Button>
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {[
              {
                step: '1',
                title: 'Pengajuan',
                owner: 'PIC Lokasi',
                desc: 'Pilih unit, isi keluhan atau usulan part.',
              },
              {
                step: '2',
                title: 'Permintaan Part',
                owner: 'Mekanik → Gudang',
                desc: 'Mekanik ajukan kebutuhan part ke gudang.',
              },
              {
                step: '3',
                title: 'Serah Terima',
                owner: 'Gudang → Mekanik',
                desc: 'Gudang keluarkan stok dari bin untuk dipasang.',
              },
              {
                step: '4',
                title: 'BAST & Foto',
                owner: 'Mekanik + PIC',
                desc: 'Foto sebelum/sesudah dan tanda tangan serah terima.',
              },
            ].map((item) => (
              <div key={item.step} className="rounded-md border border-slate-200 p-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex h-5 w-5 items-center justify-center rounded-full bg-slate-900 text-xs font-medium tabular-nums text-white">
                    {item.step}
                  </span>
                  <Badge variant="secondary">{item.owner}</Badge>
                </div>
                <p className="mt-2 text-xs font-semibold text-slate-900">{item.title}</p>
                <p className="mt-0.5 text-xs text-slate-500">{item.desc}</p>
              </div>
            ))}
          </div>
        </div>
      ) : null}

      {isEditingLayout ? (
        <div className="space-y-3 rounded-lg border border-slate-200 bg-white p-3.5">
          <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-sm font-semibold text-slate-900">Atur Tata Letak</p>

            <div className="flex flex-wrap items-center gap-2">
              <Button
                variant="outline"
                size="sm"
                onClick={resetDraftLayout}
                disabled={saveLayoutMutation.isPending}
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Reset
              </Button>
              <Button
                variant="ghost"
                size="sm"
                onClick={cancelEditingLayout}
                disabled={saveLayoutMutation.isPending}
              >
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
                Simpan
              </Button>
            </div>
          </div>

          {draftLayout.hidden.length > 0 ? (
            <div className="flex flex-wrap items-center gap-2 border-t border-slate-200 pt-3">
              <span className="text-xs text-slate-500">Tersembunyi:</span>
              {draftLayout.hidden.map((hid) => (
                <button
                  key={hid}
                  type="button"
                  onClick={() =>
                    setDraftLayout((prev) => ({
                      ...prev,
                      hidden: prev.hidden.filter((x) => x !== hid),
                    }))
                  }
                  className="inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50"
                >
                  <Eye className="h-3.5 w-3.5 text-slate-400" />
                  {WIDGET_LABELS[hid]}
                </button>
              ))}
            </div>
          ) : null}
        </div>
      ) : null}

      <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 xl:grid-cols-4">
        {canWorkshop ? (
          <Link
            href="/workshop"
            className="rounded-lg border border-slate-200 bg-white p-4 transition-colors hover:border-slate-300"
          >
            <p className="text-xs text-slate-500">Work Order Aktif</p>
            <p className="mt-1 text-xl font-semibold tabular-nums text-slate-900">
              {loading ? '—' : formatNumberID(woOpenCount)}
            </p>
            {woWaitingCount > 0 ? (
              <p className="mt-1 text-xs text-amber-700">
                {formatNumberID(woWaitingCount)} menunggu part
              </p>
            ) : null}
          </Link>
        ) : null}

        {canPurchasing ? (
          <Link
            href="/receiving"
            className="rounded-lg border border-slate-200 bg-white p-4 transition-colors hover:border-slate-300"
          >
            <p className="text-xs text-slate-500">Menunggu QC (GRN)</p>
            <p className="mt-1 text-xl font-semibold tabular-nums text-slate-900">
              {loading ? '—' : formatNumberID(grnPendingCount)}
            </p>
            <p className="mt-1 text-xs text-slate-500">{formatNumberID(activePoCount)} PO aktif</p>
          </Link>
        ) : null}

        {canInventory ? (
          <Link
            href="/reports"
            className="rounded-lg border border-slate-200 bg-white p-4 transition-colors hover:border-slate-300"
          >
            <p className="text-xs text-slate-500">Stok Kritis</p>
            <p
              className={`mt-1 text-xl font-semibold tabular-nums ${
                depletionAlerts.length > 0 ? 'text-rose-600' : 'text-slate-900'
              }`}
            >
              {fsnQuery.isLoading ? '—' : formatNumberID(depletionAlerts.length)}
            </p>
            {depletionAlerts.length > 0 ? (
              <p className="mt-1 text-xs text-rose-600">Perlu restock</p>
            ) : null}
          </Link>
        ) : null}

        {canOutbound ? (
          <Link
            href="/outbound"
            className="rounded-lg border border-slate-200 bg-white p-4 transition-colors hover:border-slate-300"
          >
            <p className="text-xs text-slate-500">Antrean SO</p>
            <p className="mt-1 text-xl font-semibold tabular-nums text-slate-900">
              {loading ? '—' : formatNumberID(activeSoCount)}
            </p>
            <p className="mt-1 text-xs text-slate-500">
              {formatNumberID(data?.salesActivity.shipped ?? 0)} terkirim
            </p>
          </Link>
        ) : null}
      </div>

      {myTasks.length > 0 ? (
        <div className="overflow-hidden rounded-lg border border-slate-200 bg-white">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 px-4 py-3">
            <div className="flex items-center gap-2">
              <h2 className="text-sm font-semibold text-slate-900">Menunggu Tindakan</h2>
              <span className="inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-blue-600 px-1.5 text-xs font-medium tabular-nums text-white">
                {myTasksQuery.data?.totalPending ?? myTasks.length}
              </span>
            </div>
            <Link
              href="/workshop"
              className="inline-flex items-center gap-1 text-xs font-medium text-blue-600 hover:text-blue-700"
            >
              Semua WO
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>
          <div className="divide-y divide-slate-100">
            {myTasks.slice(0, 5).map((task) => (
              <div
                key={task.id}
                className="flex flex-col gap-2 px-4 py-3 transition-colors hover:bg-slate-50 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-xs font-semibold text-slate-900">
                      {task.docNumber}
                    </span>
                    <Badge
                      variant={
                        task.urgency === 'high'
                          ? 'warning'
                          : task.urgency === 'medium'
                            ? 'secondary'
                            : 'outline'
                      }
                    >
                      {task.stageLabel}
                    </Badge>
                    <span className="text-sm text-slate-800">{task.title}</span>
                  </div>
                  {task.subtitle ? (
                    <p className="mt-0.5 truncate text-xs text-slate-500">{task.subtitle}</p>
                  ) : null}
                </div>
                <Link href={task.href} className="shrink-0">
                  <Button size="sm" variant={task.urgency === 'high' ? 'default' : 'outline'}>
                    {task.actionLabel}
                    <ArrowRight className="h-3.5 w-3.5" />
                  </Button>
                </Link>
              </div>
            ))}
          </div>
        </div>
      ) : null}

      <SortableWidgetGrid
        isEditing={isEditingLayout}
        layout={isEditingLayout ? draftLayout : layout}
        onChangeLayout={setDraftLayout}
        widgets={
          [
            {
              id: 'shortcuts',
              label: WIDGET_LABELS.shortcuts,
              defaultColSpanClass: 'lg:col-span-4',
              visible: availableShortcuts.length > 0,
              render: () => (
                <DashboardShortcutsCard
                  availableShortcuts={availableShortcuts}
                  savedShortcutIds={(isEditingLayout ? draftLayout : layout).shortcuts}
                  isSaving={saveLayoutMutation.isPending}
                  onSaveShortcuts={handleSaveShortcuts}
                />
              ),
            },
            {
              id: 'recent_activity',
              label: WIDGET_LABELS.recent_activity,
              defaultColSpanClass: 'lg:col-span-8',
              visible: true,
              render: () => (
                <DashboardRecentActivityCard
                  rows={data?.recentActivities ?? []}
                  loading={loading}
                  viewAllHref={viewAllActivityHref}
                />
              ),
            },
            {
              id: 'activity_kpi',
              label: WIDGET_LABELS.activity_kpi,
              defaultColSpanClass: 'lg:col-span-7',
              visible: true,
              render: () => (
                <div className="flex h-full flex-col justify-between gap-4 rounded-lg border border-slate-200 bg-white p-4">
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="text-sm font-semibold text-slate-900">
                        Posisi Stok &amp; Dokumen
                      </h3>
                      <Link
                        href="/inventory"
                        className="inline-flex items-center gap-1 text-xs font-medium text-blue-600 hover:text-blue-700"
                      >
                        Kartu Stok
                        <ChevronRight className="h-3.5 w-3.5" />
                      </Link>
                    </div>

                    <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
                      <Link
                        href="/inventory"
                        className="rounded-lg border border-slate-200 bg-white p-3 transition-colors hover:border-slate-300"
                      >
                        <p className="text-xs text-slate-500">Siap Pakai</p>
                        <p className="mt-1 text-xl font-semibold tabular-nums text-slate-900">
                          {loading ? '—' : formatNumberID(data?.inventoryKpis.available ?? 0)}
                        </p>
                      </Link>

                      <Link
                        href="/inventory"
                        className="rounded-lg border border-slate-200 bg-white p-3 transition-colors hover:border-slate-300"
                      >
                        <p className="text-xs text-slate-500">Total Fisik</p>
                        <p className="mt-1 text-xl font-semibold tabular-nums text-slate-900">
                          {loading ? '—' : formatNumberID(data?.inventoryKpis.onHand ?? 0)}
                        </p>
                      </Link>

                      <Link
                        href="/inventory"
                        className="rounded-lg border border-slate-200 bg-white p-3 transition-colors hover:border-slate-300"
                      >
                        <p className="text-xs text-slate-500">Dialokasikan</p>
                        <p className="mt-1 text-xl font-semibold tabular-nums text-slate-900">
                          {loading ? '—' : formatNumberID(data?.inventoryKpis.allocated ?? 0)}
                        </p>
                      </Link>

                      <Link
                        href="/master/items"
                        className="rounded-lg border border-slate-200 bg-white p-3 transition-colors hover:border-slate-300"
                      >
                        <p className="text-xs text-slate-500">SKU Aktif</p>
                        <p className="mt-1 text-xl font-semibold tabular-nums text-slate-900">
                          {loading ? '—' : formatNumberID(data?.inventoryKpis.storedSkus ?? 0)}
                        </p>
                      </Link>
                    </div>

                    <div className="mt-3 grid grid-cols-2 gap-3 border-t border-slate-200 pt-3 sm:grid-cols-4">
                      <Link href="/purchasing" className="flex items-center justify-between gap-2 sm:block">
                        <span className="text-xs text-slate-500">Dipesan (PO)</span>
                        <span className="text-sm font-semibold tabular-nums text-slate-900 sm:mt-0.5 sm:block">
                          {loading ? '—' : formatNumberID(data?.inventoryKpis.onOrder ?? 0)}
                        </span>
                      </Link>
                      <Link href="/receiving" className="flex items-center justify-between gap-2 sm:block">
                        <span className="text-xs text-slate-500">In-Transit</span>
                        <span className="text-sm font-semibold tabular-nums text-slate-900 sm:mt-0.5 sm:block">
                          {loading ? '—' : formatNumberID(data?.inventoryKpis.inTransit ?? 0)}
                        </span>
                      </Link>
                      <Link href="/receiving" className="flex items-center justify-between gap-2 sm:block">
                        <span className="text-xs text-slate-500">Reject</span>
                        <span className="text-sm font-semibold tabular-nums text-rose-600 sm:mt-0.5 sm:block">
                          {loading ? '—' : formatNumberID(data?.inventoryKpis.rejected ?? 0)}
                        </span>
                      </Link>
                      <Link href="/outbound" className="flex items-center justify-between gap-2 sm:block">
                        <span className="text-xs text-slate-500">Surat Jalan (DO)</span>
                        <span className="text-sm font-semibold tabular-nums text-slate-900 sm:mt-0.5 sm:block">
                          {loading ? '—' : formatNumberID(data?.inventoryKpis.deliveries ?? 0)}
                        </span>
                      </Link>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 gap-3 border-t border-slate-200 pt-4 sm:grid-cols-2">
                    <Link
                      href="/purchasing"
                      className="rounded-lg border border-slate-200 bg-white p-3 transition-colors hover:border-slate-300"
                    >
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-semibold text-slate-900">Pembelian (PO)</span>
                        <span className="text-xs font-semibold tabular-nums text-slate-700">
                          {loading ? '—' : formatNumberID(data?.purchasingActivity.total ?? 0)} dok
                        </span>
                      </div>
                      <div className="mt-2.5 grid grid-cols-4 gap-2 border-t border-slate-100 pt-2.5 text-center">
                        <div>
                          <p className="text-sm font-semibold tabular-nums text-slate-900">
                            {loading ? '—' : formatNumberID(data?.purchasingActivity.draft ?? 0)}
                          </p>
                          <p className="text-xs text-slate-500">Draft</p>
                        </div>
                        <div>
                          <p className="text-sm font-semibold tabular-nums text-slate-900">
                            {loading ? '—' : formatNumberID(data?.purchasingActivity.approved ?? 0)}
                          </p>
                          <p className="text-xs text-slate-500">Disetujui</p>
                        </div>
                        <div>
                          <p className="text-sm font-semibold tabular-nums text-slate-900">
                            {loading
                              ? '—'
                              : formatNumberID(data?.purchasingActivity.partialReceived ?? 0)}
                          </p>
                          <p className="text-xs text-slate-500">Parsial</p>
                        </div>
                        <div>
                          <p className="text-sm font-semibold tabular-nums text-emerald-700">
                            {loading
                              ? '—'
                              : formatNumberID(data?.purchasingActivity.completed ?? 0)}
                          </p>
                          <p className="text-xs text-slate-500">Selesai</p>
                        </div>
                      </div>
                    </Link>

                    <Link
                      href="/outbound"
                      className="rounded-lg border border-slate-200 bg-white p-3 transition-colors hover:border-slate-300"
                    >
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-semibold text-slate-900">
                          Barang Keluar (SO)
                        </span>
                        <span className="text-xs font-semibold tabular-nums text-slate-700">
                          {loading ? '—' : formatNumberID(data?.salesActivity.total ?? 0)} dok
                        </span>
                      </div>
                      <div className="mt-2.5 grid grid-cols-4 gap-2 border-t border-slate-100 pt-2.5 text-center">
                        <div>
                          <p className="text-sm font-semibold tabular-nums text-slate-900">
                            {loading ? '—' : formatNumberID(data?.salesActivity.open ?? 0)}
                          </p>
                          <p className="text-xs text-slate-500">Baru</p>
                        </div>
                        <div>
                          <p className="text-sm font-semibold tabular-nums text-slate-900">
                            {loading ? '—' : formatNumberID(data?.salesActivity.reserved ?? 0)}
                          </p>
                          <p className="text-xs text-slate-500">Reservasi</p>
                        </div>
                        <div>
                          <p className="text-sm font-semibold tabular-nums text-slate-900">
                            {loading
                              ? '—'
                              : formatNumberID(
                                  (data?.salesActivity.picking ?? 0) +
                                    (data?.salesActivity.packed ?? 0),
                                )}
                          </p>
                          <p className="text-xs text-slate-500">Packing</p>
                        </div>
                        <div>
                          <p className="text-sm font-semibold tabular-nums text-emerald-700">
                            {loading ? '—' : formatNumberID(data?.salesActivity.shipped ?? 0)}
                          </p>
                          <p className="text-xs text-slate-500">Terkirim</p>
                        </div>
                      </div>
                    </Link>
                  </div>
                </div>
              ),
            },
            {
              id: 'warehouse_donut',
              label: WIDGET_LABELS.warehouse_donut,
              defaultColSpanClass: 'lg:col-span-5',
              visible: true,
              render: () => (
                <WarehouseDonutChart
                  title={
                    data?.warehouseDistribution.mode === 'category'
                      ? 'Distribusi Kategori'
                      : 'Okupansi Gudang'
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
              id: 'fsn_alerts',
              label: WIDGET_LABELS.fsn_alerts,
              defaultColSpanClass: 'lg:col-span-7',
              visible: canInventory,
              render: () => (
                <div className="flex h-full flex-col gap-4">
                  <div className="rounded-lg border border-slate-200 bg-white p-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h3 className="text-sm font-semibold text-slate-900">
                        Perputaran Stok (FSN · 90 Hari)
                      </h3>
                      <Link
                        href="/reports"
                        className="inline-flex items-center gap-1 text-xs font-medium text-blue-600 hover:text-blue-700"
                      >
                        Laporan FSN
                        <ArrowUpRight className="h-3.5 w-3.5" />
                      </Link>
                    </div>

                    {totalFsnSku > 0 ? (
                      <div className="mt-3 flex h-2 w-full overflow-hidden rounded-full bg-slate-100">
                        <div
                          className="bg-emerald-500 transition-all"
                          style={{ width: `${(fastSku / totalFsnSku) * 100}%` }}
                          title={`Cepat: ${fastSku} SKU`}
                        />
                        <div
                          className="bg-amber-400 transition-all"
                          style={{ width: `${(slowSku / totalFsnSku) * 100}%` }}
                          title={`Lambat: ${slowSku} SKU`}
                        />
                        <div
                          className="bg-rose-400 transition-all"
                          style={{ width: `${(nonSku / totalFsnSku) * 100}%` }}
                          title={`Mengendap: ${nonSku} SKU`}
                        />
                      </div>
                    ) : null}

                    <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-3">
                      <div className="rounded-lg border border-slate-200 bg-white p-3">
                        <div className="flex items-center justify-between text-xs text-slate-500">
                          <span className="flex items-center gap-1.5">
                            <span className="h-2 w-2 rounded-full bg-emerald-500" />
                            Cepat
                          </span>
                          <span className="tabular-nums">{formatNumberID(fastSku)} SKU</span>
                        </div>
                        <p className="mt-1.5 text-lg font-semibold tabular-nums text-slate-900">
                          {fsnQuery.isLoading
                            ? '—'
                            : formatNumberID(fsnQuery.data?.velocitySummary?.fastMovingQty ?? 0)}
                          <span className="ml-1 text-xs font-normal text-slate-500">unit</span>
                        </p>
                      </div>

                      <div className="rounded-lg border border-slate-200 bg-white p-3">
                        <div className="flex items-center justify-between text-xs text-slate-500">
                          <span className="flex items-center gap-1.5">
                            <span className="h-2 w-2 rounded-full bg-amber-400" />
                            Lambat
                          </span>
                          <span className="tabular-nums">{formatNumberID(slowSku)} SKU</span>
                        </div>
                        <p className="mt-1.5 text-lg font-semibold tabular-nums text-slate-900">
                          {fsnQuery.isLoading
                            ? '—'
                            : formatNumberID(fsnQuery.data?.velocitySummary?.slowMovingQty ?? 0)}
                          <span className="ml-1 text-xs font-normal text-slate-500">unit</span>
                        </p>
                      </div>

                      <div className="rounded-lg border border-slate-200 bg-white p-3">
                        <div className="flex items-center justify-between text-xs text-slate-500">
                          <span className="flex items-center gap-1.5">
                            <span className="h-2 w-2 rounded-full bg-rose-400" />
                            Mengendap
                          </span>
                          <span className="tabular-nums">{formatNumberID(nonSku)} SKU</span>
                        </div>
                        <p className="mt-1.5 text-lg font-semibold tabular-nums text-slate-900">
                          {fsnQuery.isLoading
                            ? '—'
                            : formatNumberID(fsnQuery.data?.velocitySummary?.nonMovingQty ?? 0)}
                          <span className="ml-1 text-xs font-normal text-slate-500">unit</span>
                        </p>
                      </div>
                    </div>
                  </div>

                  <div className="flex-1 overflow-hidden rounded-lg border border-slate-200 bg-white">
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 px-4 py-3">
                      <h3 className="text-sm font-semibold text-slate-900">
                        Perlu Restock ({depletionAlerts.length})
                      </h3>
                      {canPurchasing && hasPermission('purchasing:create') ? (
                        <Link href="/purchasing">
                          <Button size="sm">
                            <ShoppingCart className="h-3.5 w-3.5" />
                            Buat PO
                          </Button>
                        </Link>
                      ) : null}
                    </div>

                    {depletionAlerts.length === 0 ? (
                      <div className="px-4 py-8 text-center text-xs text-slate-500">
                        Stok aman.
                      </div>
                    ) : (
                      <div className="divide-y divide-slate-100">
                        {depletionAlerts.slice(0, 5).map((alert) => {
                          const isCritical =
                            alert.available <= 0 ||
                            (alert.estimatedWeeksLeft !== null && alert.estimatedWeeksLeft <= 2);
                          const weeksLabel =
                            alert.available <= 0
                              ? 'Habis'
                              : alert.estimatedWeeksLeft === null
                                ? '≤ Min'
                                : alert.estimatedWeeksLeft < 1
                                  ? '< 1 mgg'
                                  : `±${alert.estimatedWeeksLeft} mgg`;
                          return (
                            <div
                              key={alert.id}
                              className="flex items-center justify-between gap-3 px-4 py-2.5 transition-colors hover:bg-slate-50"
                            >
                              <div className="min-w-0">
                                <Link
                                  href={`/master/items/detail?id=${alert.id}`}
                                  className="block truncate text-sm font-medium text-slate-900 hover:text-blue-600 hover:underline"
                                >
                                  {alert.name}
                                </Link>
                                <p className="mt-0.5 font-mono text-xs text-slate-500">
                                  {alert.sku} · Min {formatNumberID(alert.minStock)} {alert.uomCode}
                                </p>
                              </div>

                              <div className="flex shrink-0 items-center gap-2.5">
                                <span className="text-xs font-semibold tabular-nums text-slate-900">
                                  {formatNumberID(alert.available)} {alert.uomCode}
                                </span>
                                <Badge variant={isCritical ? 'destructive' : 'warning'}>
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
              label: WIDGET_LABELS.ops_ledger,
              defaultColSpanClass: canInventory ? 'lg:col-span-5' : 'lg:col-span-12',
              visible: true,
              render: () => (
                <div className="flex h-full flex-col gap-4">
                  {canStocktake || canFinance ? (
                    <div className="grid grid-cols-2 gap-3">
                      {canStocktake ? (
                        <Link
                          href="/stocktake"
                          className="rounded-lg border border-slate-200 bg-white p-3.5 transition-colors hover:border-slate-300"
                        >
                          <p className="text-xs text-slate-500">Stocktake Aktif</p>
                          <p className="mt-1 text-xl font-semibold tabular-nums text-slate-900">
                            {loading
                              ? '—'
                              : formatNumberID(data?.operationalHealth.activeStocktakes ?? 0)}
                          </p>
                        </Link>
                      ) : null}

                      {canFinance ? (
                        <Link
                          href="/finance/invoices"
                          className="rounded-lg border border-slate-200 bg-white p-3.5 transition-colors hover:border-slate-300"
                        >
                          <p className="text-xs text-slate-500">Invoice Selisih</p>
                          <p className="mt-1 text-xl font-semibold tabular-nums text-slate-900">
                            {loading
                              ? '—'
                              : formatNumberID(data?.operationalHealth.invoiceDiscrepancy ?? 0)}
                          </p>
                        </Link>
                      ) : null}
                    </div>
                  ) : null}

                  {canInventory ? (
                    <div className="flex-1 overflow-hidden rounded-lg border border-slate-200 bg-white">
                      <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3">
                        <h3 className="text-sm font-semibold text-slate-900">Mutasi Terakhir</h3>
                        <Link
                          href="/inventory"
                          className="inline-flex items-center gap-1 text-xs font-medium text-blue-600 hover:text-blue-700"
                        >
                          Semua
                          <ArrowUpRight className="h-3.5 w-3.5" />
                        </Link>
                      </div>

                      <div className="divide-y divide-slate-100">
                        {loading ? (
                          <div className="px-4 py-8 text-center text-xs text-slate-500">
                            Memuat…
                          </div>
                        ) : (data?.recentLedger ?? []).length === 0 ? (
                          <div className="px-4 py-8 text-center text-xs text-slate-500">
                            Belum ada mutasi.
                          </div>
                        ) : (
                          (data?.recentLedger ?? []).map((row) => {
                            const delta = Number(row.qtyDelta);
                            return (
                              <div
                                key={row.id}
                                className="flex items-center justify-between gap-3 px-4 py-2.5 transition-colors hover:bg-slate-50"
                              >
                                <div className="min-w-0">
                                  <Link
                                    href={`/master/items/detail?id=${row.item.id}`}
                                    className="block truncate text-sm font-medium text-slate-900 hover:text-blue-600 hover:underline"
                                  >
                                    {row.item.name}
                                  </Link>
                                  <div className="mt-0.5 flex flex-wrap items-center gap-1 text-xs text-slate-500">
                                    <span className="font-mono">{row.item.sku}</span>
                                    <span>·</span>
                                    <span>
                                      {row.bin.warehouse.code}/{row.bin.code}
                                    </span>
                                    <span>·</span>
                                    <ReferenceLink
                                      referenceId={row.referenceId}
                                      referenceType={row.referenceType}
                                      className="text-xs"
                                    />
                                  </div>
                                </div>
                                <div className="shrink-0 text-right">
                                  <Badge
                                    variant={
                                      delta > 0
                                        ? 'success'
                                        : delta < 0
                                          ? 'destructive'
                                          : 'secondary'
                                    }
                                    className="tabular-nums"
                                  >
                                    {delta > 0 ? `+${formatNumberID(delta)}` : formatNumberID(delta)}
                                  </Badge>
                                  <p className="mt-1 text-[11px] text-slate-500">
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
            {
              id: 'top_sales_sku',
              label: WIDGET_LABELS.top_sales_sku,
              defaultColSpanClass: 'lg:col-span-6',
              visible: canOutbound || canInventory,
              render: () => (
                <TopSkuCard
                  title="Top 5 Barang Keluar"
                  rows={data?.topOutboundSkus ?? []}
                  loading={loading}
                  emptyText="Belum ada barang keluar."
                />
              ),
            },
            {
              id: 'top_purchase_sku',
              label: WIDGET_LABELS.top_purchase_sku,
              defaultColSpanClass: 'lg:col-span-6',
              visible: canPurchasing || canInventory,
              render: () => (
                <TopSkuCard
                  title="Top 5 Barang Masuk"
                  rows={data?.topInboundSkus ?? []}
                  loading={loading}
                  emptyText="Belum ada barang masuk."
                />
              ),
            },
            {
              id: 'sales_chart',
              label: WIDGET_LABELS.sales_chart,
              defaultColSpanClass: 'lg:col-span-6',
              visible: canOutbound || canInventory,
              render: () => (
                <SmoothAreaChart
                  title="Tren Barang Keluar"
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
              id: 'purchase_chart',
              label: WIDGET_LABELS.purchase_chart,
              defaultColSpanClass: 'lg:col-span-6',
              visible: canPurchasing || canInventory,
              render: () => (
                <SmoothAreaChart
                  title="Tren Barang Masuk"
                  data={data?.inboundTrend ?? []}
                  variant="blue"
                  valueLabel="Qty Masuk"
                  orderLabel="Purchase Order"
                  loading={loading}
                  csvFilename={`tren-pembelian-${data?.period.startDate ?? 'periode'}.csv`}
                />
              ),
            },
          ] satisfies DashboardWidgetDefinition[]
        }
      />
    </div>
  );
}
