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
  ClipboardCheck,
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
import {
  DashboardRecentActivityCard,
  DashboardShortcutsCard,
  resolveAvailableShortcuts,
  type DashboardRecentActivityRow,
} from '@/components/dashboard/shortcuts-and-activity';
import { ReferenceLink } from '@/components/shared/reference-link';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { useAuth } from '@/hooks/use-auth';
import { apiClient } from '@/lib/api-client';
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
  shortcuts: 'Pintasan Cepat (Shortcuts)',
  recent_activity: 'Aktivitas Dokumen Terbaru',
  activity_kpi: 'Posisi Stok & Pipeline',
  warehouse_donut: 'Okupansi & Persebaran Gudang',
  fsn_alerts: 'Kesehatan Stok (FSN) & Peringatan Habis',
  ops_ledger: 'Operasional & Mutasi Terakhir',
  top_sales_sku: 'Top 5 Barang Keluar (SKU)',
  top_purchase_sku: 'Top 5 Barang Masuk (SKU)',
  sales_chart: 'Grafik Tren Barang Keluar / Penjualan',
  purchase_chart: 'Grafik Tren Barang Masuk / Pembelian',
};

function formatPeriodDate(isoDate?: string): string {
  if (!isoDate) return '-';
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
  subtitle,
  rows,
  loading,
  emptyText,
  accent = 'orange',
}: {
  title: string;
  subtitle: string;
  rows: TopSkuRow[];
  loading: boolean;
  emptyText: string;
  accent?: 'orange' | 'blue';
}) {
  const maxQty = React.useMemo(
    () => rows.reduce((m, r) => (r.qty > m ? r.qty : m), 0),
    [rows],
  );

  const barColor = accent === 'blue' ? 'bg-blue-500/80' : 'bg-blue-600/85';
  const rankTopBg =
    accent === 'blue'
      ? 'bg-blue-600 text-white'
      : 'bg-gradient-to-br from-blue-600 to-indigo-700 text-white';

  return (
    <div className="flex h-full flex-col rounded-2xl border border-slate-200/80 bg-white p-5 shadow-[0_1px_6px_rgba(15,23,42,0.03)]">
      <div className="mb-4 flex items-start justify-between gap-2">
        <div>
          <h3 className="text-sm font-bold text-slate-900">{title}</h3>
          <p className="mt-0.5 text-xs text-slate-500">{subtitle}</p>
        </div>
        <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-semibold text-slate-600">
          Top 5
        </span>
      </div>

      <div className="flex-1">
        {loading ? (
          <p className="py-10 text-center text-xs text-slate-400">Memuat data SKU teratas...</p>
        ) : rows.length === 0 ? (
          <p className="py-10 text-center text-xs text-slate-400">{emptyText}</p>
        ) : (
          <div className="space-y-3">
            {rows.map((row) => {
              const isTop = row.rank === 1;
              const pct = maxQty > 0 ? Math.max(6, Math.round((row.qty / maxQty) * 100)) : 0;
              return (
                <Link
                  key={row.itemId}
                  href={`/master/items/detail?id=${row.itemId}`}
                  className="group block rounded-xl border border-slate-100 bg-slate-50/50 p-3 transition-colors hover:border-blue-200 hover:bg-blue-50/30"
                >
                  <div className="flex items-center justify-between gap-3">
                    <div className="flex min-w-0 items-center gap-2.5">
                      <span
                        className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full font-mono text-[11px] font-bold ${
                          isTop ? rankTopBg : 'bg-white text-slate-600 ring-1 ring-slate-200'
                        }`}
                      >
                        {row.rank}
                      </span>
                      <div className="min-w-0">
                        <p className="truncate text-xs font-bold text-slate-900 group-hover:text-blue-600">
                          {row.name}
                        </p>
                        <p className="font-mono text-[11px] text-slate-500">{row.sku}</p>
                      </div>
                    </div>

                    <div className="shrink-0 text-right">
                      <span className="font-mono text-sm font-extrabold text-slate-900">
                        {formatNumberID(row.qty)}
                      </span>
                      <span className="ml-1 text-[11px] text-slate-500">{row.uomCode}</span>
                    </div>
                  </div>

                  <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-slate-200/70">
                    <div
                      className={`h-full rounded-full transition-all ${barColor}`}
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

  // Per-user customizable dashboard layout state (v3 includes Shortcuts + Recent Activity & hides charts by default)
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
      toast.success('Tata letak dashboard berhasil disimpan untuk akun Anda.');
    },
    onError: () => {
      toast.error('Gagal menyimpan tata letak dashboard.');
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
      <div className="space-y-6 pb-6">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h1 className="text-2xl font-extrabold tracking-tight text-slate-900">
              Portal Lokasi · {user?.customer?.name ?? user?.fullName}
            </h1>
            <p className="text-sm text-slate-500">
              Ajukan permintaan perbaikan &amp; sparepart melalui Work Order, serta pantau progres unit di lokasi Anda.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Link href="/master/units">
              <Button variant="outline">Unit CBU Lokasi Saya</Button>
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
            className="rounded-2xl border border-slate-200/80 bg-white p-5 transition-colors hover:border-blue-200"
          >
            <p className="text-xs font-semibold text-slate-500">Work Order Aktif (Lokasi Saya)</p>
            <p className="mt-2 font-mono text-3xl font-extrabold text-slate-900">
              {loading ? '...' : formatNumberID(data?.operationalHealth.workshopOpen ?? 0)}
            </p>
            <p className="mt-1 text-xs font-medium text-blue-600">
              Klik untuk melihat progres &amp; detail →
            </p>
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

        <div className="overflow-hidden rounded-2xl border border-blue-200/70 bg-white">
          <div className="border-b border-blue-100/80 bg-[#EFF6FF]/65 px-5 py-3.5">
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
                owner: 'PIC Lokasi / Admin',
                desc: 'Pilih Nomor Plat unit lokasi, tulis keluhan dan/atau usulan sparepart.',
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
                owner: 'Mekanik + PIC Lokasi',
                desc: 'Mekanik ambil Foto BEFORE & AFTER via kamera + tanda tangan BAST bersama PIC Lokasi.',
              },
            ].map((item) => (
              <div key={item.step} className="rounded-xl border border-slate-200/70 bg-slate-50/50 p-3.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-slate-900 font-mono text-xs font-bold text-white">
                    {item.step}
                  </span>
                  <span className="rounded-full bg-blue-50 px-2 py-0.5 text-[10px] font-bold text-blue-700">
                    {item.owner}
                  </span>
                </div>
                <p className="mt-2.5 text-xs font-bold text-slate-900">{item.title}</p>
                <p className="mt-1 text-[11px] leading-relaxed text-slate-600">{item.desc}</p>
              </div>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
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
    <div className="space-y-5 pb-8">
      {/* 1. Clean Top Header */}
      <div className="flex flex-col gap-3 xl:flex-row xl:items-center xl:justify-between">
        <div className="space-y-0.5">
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="text-2xl font-extrabold tracking-tight text-slate-900">
              Dashboard
            </h1>

            <div className="relative inline-flex items-center">
              <Warehouse className="pointer-events-none absolute left-3 h-3.5 w-3.5 text-blue-600" />
              <select
                value={warehouseId}
                onChange={(e) => setWarehouseId(e.target.value)}
                aria-label="Filter Gudang"
                className="h-8 appearance-none rounded-lg border border-blue-200/80 bg-blue-50/80 pl-8 pr-7 text-xs font-semibold text-slate-800 transition-colors hover:bg-blue-100/70 focus:border-blue-500 focus:outline-none cursor-pointer"
              >
                <option value="">Semua Gudang ({data?.warehouses.length ?? 0})</option>
                {(data?.warehouses ?? []).map((wh) => (
                  <option key={wh.id} value={wh.id}>
                    {wh.name} ({wh.code})
                  </option>
                ))}
              </select>
              <span className="pointer-events-none absolute right-2.5 text-[10px] text-blue-600">
                ▾
              </span>
            </div>
          </div>

          <p className="text-xs text-slate-500">
            Periode aktif:{' '}
            <span className="font-semibold text-slate-700">
              {formatPeriodDate(data?.period.startDate)} – {formatPeriodDate(data?.period.endDate)}
            </span>
          </p>
        </div>

        {/* Grouped Controls: Segmented Period + Action Buttons */}
        <div className="flex flex-wrap items-center gap-2">
          {/* Segmented Period Selector */}
          <div className="no-scrollbar flex max-w-full items-center gap-0.5 overflow-x-auto rounded-full border border-slate-200/90 bg-white p-1">
            {PERIOD_OPTIONS.map((opt) => {
              const isActive = period === opt.key;
              return (
                <button
                  key={opt.key}
                  type="button"
                  onClick={() => setPeriod(opt.key)}
                  className={`shrink-0 whitespace-nowrap rounded-full px-3 py-1 text-xs font-semibold transition-all cursor-pointer ${
                    isActive
                      ? 'bg-slate-900 text-white shadow-xs'
                      : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>

          {canWorkshop ? (
            <button
              type="button"
              onClick={toggleWoGuide}
              className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-white px-3.5 py-1.5 text-xs font-semibold text-slate-700 transition-colors hover:border-blue-200 hover:bg-blue-50/50 hover:text-blue-700 cursor-pointer"
            >
              <BookOpen className="h-3.5 w-3.5 text-blue-600" />
              Alur WO
              {showWoGuide ? <ChevronUp className="h-3 w-3" /> : <ChevronDown className="h-3 w-3" />}
            </button>
          ) : null}

          {!isEditingLayout ? (
            <button
              type="button"
              onClick={startEditingLayout}
              className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-white px-3.5 py-1.5 text-xs font-semibold text-slate-700 transition-colors hover:border-blue-200 hover:bg-blue-50/50 hover:text-blue-700 cursor-pointer"
            >
              <SlidersHorizontal className="h-3.5 w-3.5 text-blue-600" />
              Atur Dashboard
              {layout.hidden.length > 0 ? (
                <span className="rounded-full bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] text-slate-600">
                  +{layout.hidden.length}
                </span>
              ) : null}
            </button>
          ) : null}

          {canWorkshop ? (
            <Link
              href="/workshop"
              className="inline-flex items-center gap-1.5 rounded-full bg-gradient-to-r from-blue-600 to-blue-700 px-4 py-1.5 text-xs font-bold text-white shadow-sm shadow-blue-600/25 transition-all hover:from-blue-700 hover:to-blue-800"
            >
              <Wrench className="h-3.5 w-3.5" />
              Work Order
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          ) : null}
        </div>
      </div>

      {/* Inline Custom Date Range Picker */}
      {period === 'custom' ? (
        <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-blue-200/70 bg-blue-50/40 px-4 py-3">
          <div className="flex items-center gap-2 text-xs font-semibold text-blue-800">
            <Calendar className="h-4 w-4 text-blue-600" />
            Rentang Tanggal Manual:
          </div>
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <input
              type="date"
              value={customStart}
              onChange={(e) => setCustomStart(e.target.value)}
              className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-800 focus:border-blue-500 focus:outline-none"
            />
            <span className="text-slate-400">s/d</span>
            <input
              type="date"
              value={customEnd}
              onChange={(e) => setCustomEnd(e.target.value)}
              className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-800 focus:border-blue-500 focus:outline-none"
            />
          </div>
        </div>
      ) : null}

      {/* Collapsible 4-Step Work Order Workflow Guide */}
      {canWorkshop && showWoGuide ? (
        <div className="overflow-hidden rounded-2xl border border-blue-200/70 bg-white shadow-[0_2px_10px_rgba(15,23,42,0.03)]">
          <div className="flex flex-col gap-3 border-b border-blue-100/80 bg-[#EFF6FF]/65 px-5 py-3.5 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-2.5">
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-blue-600 text-white">
                <Wrench className="h-4 w-4" />
              </div>
              <div>
                <h2 className="text-sm font-bold text-slate-900">
                  Panduan Alur Kerja Work Order (WO) &amp; Distribusi Sparepart
                </h2>
                <p className="mt-0.5 text-xs text-slate-600">
                   Urutan proses dan penanggung jawab dari pengajuan hingga serah terima di lokasi.
                </p>
              </div>
            </div>

            <div className="flex shrink-0 items-center gap-2">
              <Link href="/workshop">
                <Button size="sm">
                  Buka Work Order
                  <ArrowRight className="h-3.5 w-3.5" />
                </Button>
              </Link>
              <button
                type="button"
                onClick={toggleWoGuide}
                title="Sembunyikan panduan"
                className="rounded-lg p-1.5 text-slate-400 transition-colors hover:bg-blue-100/70 hover:text-slate-700 cursor-pointer"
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
                owner: 'PIC Lokasi / Admin',
                ownerClass: 'bg-blue-50 text-blue-700 border-blue-200/80',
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
                owner: 'Mekanik + PIC Lokasi',
                ownerClass: 'bg-emerald-50 text-emerald-700 border-emerald-200/80',
                desc: 'Ambil Foto BEFORE & AFTER lewat kamera langsung (stempel No. WO & jam) + TTD Mekanik & PIC Lokasi.',
              },
            ].map((item) => (
              <div
                key={item.step}
                className="rounded-xl border border-slate-200/70 bg-slate-50/50 p-3.5"
              >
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
                  {item.title} <span className="font-normal text-slate-400">· {item.status}</span>
                </p>
                <p className="mt-1 text-[11px] leading-relaxed text-slate-600">{item.desc}</p>
              </div>
            ))}
          </div>
        </div>
      ) : null}

      {/* Customize Layout Action Banner */}
      {isEditingLayout ? (
        <div className="space-y-3 rounded-2xl border border-blue-200 bg-gradient-to-r from-[#EFF6FF] to-sky-50/80 p-4 shadow-sm">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-2.5">
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-blue-600 text-white shadow-xs">
                <SlidersHorizontal className="h-4 w-4" />
              </div>
              <div>
                <p className="text-xs font-bold text-slate-900">
                  Mode Atur Tata Letak Dashboard ({user?.fullName})
                </p>
                <p className="mt-0.5 text-[11px] text-slate-600">
                  Seret kartu untuk mengubah urutan, atau tampilkan/sembunyikan widget (termasuk Grafik Penjualan &amp; Pembelian).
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
            <div className="flex flex-wrap items-center gap-2 border-t border-blue-200/70 pt-3">
              <span className="text-[11px] font-semibold text-slate-600">
                Widget Tersembunyi (Klik untuk menampilkan):
              </span>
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
                  className="inline-flex items-center gap-1.5 rounded-full border border-blue-200 bg-white px-3 py-1 text-[11px] font-semibold text-blue-700 transition-colors hover:bg-blue-600 hover:text-white cursor-pointer"
                >
                  <Eye className="h-3 w-3" />
                  Tampilkan {WIDGET_LABELS[hid]}
                </button>
              ))}
            </div>
          ) : null}
        </div>
      ) : null}

      {/* 2. Top Priority Operational Strip ("Fokus Hari Ini — Mudah Dibaca Sekilas") */}
      <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 xl:grid-cols-4">
        {canWorkshop ? (
          <Link
            href="/workshop"
            className="group flex items-start justify-between rounded-2xl border border-slate-200/80 bg-white p-4 shadow-[0_1px_6px_rgba(15,23,42,0.03)] transition-all hover:border-blue-300 hover:shadow-sm"
          >
            <div>
              <p className="text-xs font-semibold text-slate-500">Work Order Bengkel</p>
              <div className="mt-1.5 flex items-baseline gap-2">
                <span className="font-mono text-2xl font-extrabold text-slate-900">
                  {loading ? '...' : formatNumberID(woOpenCount)}
                </span>
                <span className="text-xs text-slate-500">aktif</span>
              </div>
              <p
                className={`mt-1.5 text-xs font-medium ${
                  woWaitingCount > 0 ? 'text-amber-700' : 'text-slate-400'
                }`}
              >
                {woWaitingCount > 0
                  ? `${formatNumberID(woWaitingCount)} menunggu part gudang`
                  : 'Tidak ada antrean part tertunda'}
              </p>
            </div>
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-blue-50 text-blue-600 transition-colors group-hover:bg-blue-600 group-hover:text-white">
              <Wrench className="h-5 w-5" />
            </span>
          </Link>
        ) : null}

        {canPurchasing ? (
          <Link
            href="/receiving"
            className="group flex items-start justify-between rounded-2xl border border-slate-200/80 bg-white p-4 shadow-[0_1px_6px_rgba(15,23,42,0.03)] transition-all hover:border-blue-300 hover:shadow-sm"
          >
            <div>
              <p className="text-xs font-semibold text-slate-500">Inspeksi Penerimaan (GRN)</p>
              <div className="mt-1.5 flex items-baseline gap-2">
                <span className="font-mono text-2xl font-extrabold text-slate-900">
                  {loading ? '...' : formatNumberID(grnPendingCount)}
                </span>
                <span className="text-xs text-slate-500">menunggu QC</span>
              </div>
              <p className="mt-1.5 text-xs text-slate-500">
                {formatNumberID(activePoCount)} PO berjalan siap diterima
              </p>
            </div>
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-blue-50 text-blue-600 transition-colors group-hover:bg-blue-600 group-hover:text-white">
              <ClipboardCheck className="h-5 w-5" />
            </span>
          </Link>
        ) : null}

        {canInventory ? (
          <Link
            href="/reports"
            className="group flex items-start justify-between rounded-2xl border border-slate-200/80 bg-white p-4 shadow-[0_1px_6px_rgba(15,23,42,0.03)] transition-all hover:border-rose-300 hover:shadow-sm"
          >
            <div>
              <p className="text-xs font-semibold text-slate-500">Peringatan Stok Kritis</p>
              <div className="mt-1.5 flex items-baseline gap-2">
                <span
                  className={`font-mono text-2xl font-extrabold ${
                    depletionAlerts.length > 0 ? 'text-rose-600' : 'text-emerald-600'
                  }`}
                >
                  {fsnQuery.isLoading ? '...' : formatNumberID(depletionAlerts.length)}
                </span>
                <span className="text-xs text-slate-500">SKU</span>
              </div>
              <p className="mt-1.5 text-xs text-slate-500">
                {depletionAlerts.length > 0
                  ? 'Di bawah min. stok / habis ≤ 4 mgg'
                  : 'Seluruh stok berada di level aman'}
              </p>
            </div>
            <span
              className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl transition-colors ${
                depletionAlerts.length > 0
                  ? 'bg-rose-50 text-rose-600 group-hover:bg-rose-600 group-hover:text-white'
                  : 'bg-emerald-50 text-emerald-600 group-hover:bg-emerald-600 group-hover:text-white'
              }`}
            >
              <AlertTriangle className="h-5 w-5" />
            </span>
          </Link>
        ) : null}

        {canOutbound ? (
          <Link
            href="/outbound"
            className="group flex items-start justify-between rounded-2xl border border-slate-200/80 bg-white p-4 shadow-[0_1px_6px_rgba(15,23,42,0.03)] transition-all hover:border-emerald-300 hover:shadow-sm"
          >
            <div>
              <p className="text-xs font-semibold text-slate-500">Antrean Barang Keluar (SO)</p>
              <div className="mt-1.5 flex items-baseline gap-2">
                <span className="font-mono text-2xl font-extrabold text-slate-900">
                  {loading ? '...' : formatNumberID(activeSoCount)}
                </span>
                <span className="text-xs text-slate-500">diproses</span>
              </div>
              <p className="mt-1.5 text-xs text-slate-500">
                {formatNumberID(data?.salesActivity.shipped ?? 0)} pengiriman selesai periode ini
              </p>
            </div>
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600 transition-colors group-hover:bg-emerald-600 group-hover:text-white">
              <Truck className="h-5 w-5" />
            </span>
          </Link>
        ) : null}
      </div>

      {/* 2b. Role-Based Action Queue ("Tugas Menunggu Tindakan Anda") */}
      {myTasks.length > 0 ? (
        <div className="overflow-hidden rounded-2xl border border-blue-200/80 bg-white shadow-[0_1px_6px_rgba(15,23,42,0.03)]">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-blue-100/80 bg-[#EFF6FF]/70 px-5 py-3">
            <div className="flex items-center gap-2">
              <span className="inline-flex h-6 min-w-6 items-center justify-center rounded-full bg-blue-600 px-2 font-mono text-xs font-bold text-white">
                {myTasksQuery.data?.totalPending ?? myTasks.length}
              </span>
              <div>
                <h2 className="text-sm font-bold text-slate-900">
                  Tugas Menunggu Tindakan Anda
                </h2>
                <p className="text-[11px] text-slate-500">
                  Daftar pekerjaan yang membutuhkan tindak lanjut sesuai peran Anda ({user?.role?.name})
                </p>
              </div>
            </div>
            <Link
              href="/workshop"
              className="inline-flex items-center gap-1 text-xs font-semibold text-blue-600 hover:text-blue-700"
            >
              Lihat Semua WO
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>
          <div className="divide-y divide-slate-100">
            {myTasks.slice(0, 5).map((task) => (
              <div
                key={task.id}
                className="flex flex-col gap-2 px-5 py-3 transition-colors hover:bg-blue-50/35 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-xs font-bold text-slate-900">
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
                    <span className="text-xs font-semibold text-slate-800">{task.title}</span>
                  </div>
                  <p className="mt-0.5 truncate text-[11px] text-slate-500">{task.subtitle}</p>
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

      {/* 3. Customizable FLIP-Animated Dashboard Widget Grid (saved per-user) */}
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
                <div className="flex h-full flex-col justify-between gap-4 rounded-2xl border border-slate-200/80 bg-white p-5 shadow-[0_1px_6px_rgba(15,23,42,0.03)]">
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <div>
                        <h3 className="text-sm font-bold text-slate-900">
                          Posisi Stok Gudang &amp; Alur Dokumen
                        </h3>
                        <p className="mt-0.5 text-xs text-slate-500">
                          Ringkasan ketersediaan stok fisik serta progres dokumen masuk &amp; keluar
                        </p>
                      </div>
                      <Link
                        href="/inventory"
                        className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-3 py-1 text-xs font-semibold text-slate-700 transition-colors hover:bg-blue-50 hover:text-blue-700"
                      >
                        Kartu Stok
                        <ChevronRight className="h-3.5 w-3.5" />
                      </Link>
                    </div>

                    {/* 4 Primary Stock Numbers — High Readability */}
                    <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
                      <Link
                        href="/inventory"
                        className="rounded-xl border border-blue-200/80 bg-[#EFF6FF]/70 p-3.5 transition-colors hover:border-blue-300"
                      >
                        <div className="flex items-center gap-1.5 text-xs font-semibold text-blue-800">
                          <CheckCircle2 className="h-3.5 w-3.5 text-blue-600" />
                          Siap Pakai
                        </div>
                        <p className="mt-2 font-mono text-xl font-extrabold text-slate-900">
                          {loading ? '...' : formatNumberID(data?.inventoryKpis.available ?? 0)}
                        </p>
                        <p className="mt-0.5 text-[11px] text-slate-500">Unit bebas alokasi</p>
                      </Link>

                      <Link
                        href="/inventory"
                        className="rounded-xl border border-slate-200/80 bg-slate-50/60 p-3.5 transition-colors hover:border-slate-300"
                      >
                        <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-700">
                          <Boxes className="h-3.5 w-3.5 text-slate-500" />
                          Total Fisik
                        </div>
                        <p className="mt-2 font-mono text-xl font-extrabold text-slate-900">
                          {loading ? '...' : formatNumberID(data?.inventoryKpis.onHand ?? 0)}
                        </p>
                        <p className="mt-0.5 text-[11px] text-slate-500">Unit on-hand di rak</p>
                      </Link>

                      <Link
                        href="/inventory"
                        className="rounded-xl border border-slate-200/80 bg-slate-50/60 p-3.5 transition-colors hover:border-slate-300"
                      >
                        <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-700">
                          <Lock className="h-3.5 w-3.5 text-slate-500" />
                          Dialokasikan
                        </div>
                        <p className="mt-2 font-mono text-xl font-extrabold text-slate-900">
                          {loading ? '...' : formatNumberID(data?.inventoryKpis.allocated ?? 0)}
                        </p>
                        <p className="mt-0.5 text-[11px] text-slate-500">Terkunci untuk SO</p>
                      </Link>

                      <Link
                        href="/master/items"
                        className="rounded-xl border border-slate-200/80 bg-slate-50/60 p-3.5 transition-colors hover:border-slate-300"
                      >
                        <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-700">
                          <Archive className="h-3.5 w-3.5 text-slate-500" />
                          SKU Aktif
                        </div>
                        <p className="mt-2 font-mono text-xl font-extrabold text-slate-900">
                          {loading ? '...' : formatNumberID(data?.inventoryKpis.storedSkus ?? 0)}
                        </p>
                        <p className="mt-0.5 text-[11px] text-slate-500">Jenis item berstok</p>
                      </Link>
                    </div>

                    {/* Secondary Pipeline Metrics Strip */}
                    <div className="mt-3 grid grid-cols-2 gap-2 rounded-xl border border-slate-100 bg-slate-50/80 px-3.5 py-2.5 text-xs sm:grid-cols-4">
                      <Link href="/purchasing" className="flex items-center justify-between gap-2 sm:block">
                        <span className="flex items-center gap-1 text-[11px] text-slate-500">
                          <ShoppingCart className="h-3 w-3 text-slate-400" />
                          Dipesan (PO)
                        </span>
                        <span className="font-mono font-bold text-slate-800 sm:mt-0.5 sm:block">
                          {loading ? '-' : formatNumberID(data?.inventoryKpis.onOrder ?? 0)}
                        </span>
                      </Link>
                      <Link href="/receiving" className="flex items-center justify-between gap-2 sm:block">
                        <span className="flex items-center gap-1 text-[11px] text-slate-500">
                          <Layers className="h-3 w-3 text-slate-400" />
                          In-Transit
                        </span>
                        <span className="font-mono font-bold text-slate-800 sm:mt-0.5 sm:block">
                          {loading ? '-' : formatNumberID(data?.inventoryKpis.inTransit ?? 0)}
                        </span>
                      </Link>
                      <Link href="/receiving" className="flex items-center justify-between gap-2 sm:block">
                        <span className="flex items-center gap-1 text-[11px] text-slate-500">
                          <PackageX className="h-3 w-3 text-rose-400" />
                          Reject / Rusak
                        </span>
                        <span className="font-mono font-bold text-rose-600 sm:mt-0.5 sm:block">
                          {loading ? '-' : formatNumberID(data?.inventoryKpis.rejected ?? 0)}
                        </span>
                      </Link>
                      <Link href="/outbound" className="flex items-center justify-between gap-2 sm:block">
                        <span className="flex items-center gap-1 text-[11px] text-slate-500">
                          <Truck className="h-3 w-3 text-slate-400" />
                          Surat Jalan (DO)
                        </span>
                        <span className="font-mono font-bold text-slate-800 sm:mt-0.5 sm:block">
                          {loading ? '-' : formatNumberID(data?.inventoryKpis.deliveries ?? 0)}
                        </span>
                      </Link>
                    </div>
                  </div>

                  {/* Clean Horizontal Document Pipelines: Inbound PO vs Outbound SO */}
                  <div className="grid grid-cols-1 gap-3 border-t border-slate-100 pt-4 sm:grid-cols-2">
                    <Link
                      href="/purchasing"
                      className="rounded-xl border border-blue-100 bg-blue-50/40 p-3.5 transition-colors hover:border-blue-200"
                    >
                      <div className="flex items-center justify-between">
                        <span className="flex items-center gap-1.5 text-xs font-bold text-slate-800">
                          <ShoppingBag className="h-3.5 w-3.5 text-blue-600" />
                          Pembelian (PO)
                        </span>
                        <span className="font-mono text-sm font-extrabold text-blue-700">
                          {loading ? '...' : formatNumberID(data?.purchasingActivity.total ?? 0)} dok
                        </span>
                      </div>
                      <div className="mt-2.5 grid grid-cols-4 gap-1.5 text-center">
                        <div className="rounded-lg bg-white/90 px-1.5 py-1.5">
                          <p className="font-mono text-xs font-bold text-slate-800">
                            {loading ? '-' : formatNumberID(data?.purchasingActivity.draft ?? 0)}
                          </p>
                          <p className="text-[10px] text-slate-500">Draft</p>
                        </div>
                        <div className="rounded-lg bg-white/90 px-1.5 py-1.5">
                          <p className="font-mono text-xs font-bold text-slate-800">
                            {loading ? '-' : formatNumberID(data?.purchasingActivity.approved ?? 0)}
                          </p>
                          <p className="text-[10px] text-slate-500">Approved</p>
                        </div>
                        <div className="rounded-lg bg-white/90 px-1.5 py-1.5">
                          <p className="font-mono text-xs font-bold text-slate-800">
                            {loading
                              ? '-'
                              : formatNumberID(data?.purchasingActivity.partialReceived ?? 0)}
                          </p>
                          <p className="text-[10px] text-slate-500">Parsial</p>
                        </div>
                        <div className="rounded-lg bg-white/90 px-1.5 py-1.5">
                          <p className="font-mono text-xs font-bold text-emerald-700">
                            {loading ? '-' : formatNumberID(data?.purchasingActivity.completed ?? 0)}
                          </p>
                          <p className="text-[10px] text-slate-500">Selesai</p>
                        </div>
                      </div>
                    </Link>

                    <Link
                      href="/outbound"
                      className="rounded-xl border border-blue-100 bg-blue-50/40 p-3.5 transition-colors hover:border-blue-200"
                    >
                      <div className="flex items-center justify-between">
                        <span className="flex items-center gap-1.5 text-xs font-bold text-slate-800">
                          <Truck className="h-3.5 w-3.5 text-blue-600" />
                          Barang Keluar (SO)
                        </span>
                        <span className="font-mono text-sm font-extrabold text-blue-700">
                          {loading ? '...' : formatNumberID(data?.salesActivity.total ?? 0)} dok
                        </span>
                      </div>
                      <div className="mt-2.5 grid grid-cols-4 gap-1.5 text-center">
                        <div className="rounded-lg bg-white/90 px-1.5 py-1.5">
                          <p className="font-mono text-xs font-bold text-slate-800">
                            {loading ? '-' : formatNumberID(data?.salesActivity.open ?? 0)}
                          </p>
                          <p className="text-[10px] text-slate-500">Open</p>
                        </div>
                        <div className="rounded-lg bg-white/90 px-1.5 py-1.5">
                          <p className="font-mono text-xs font-bold text-slate-800">
                            {loading ? '-' : formatNumberID(data?.salesActivity.reserved ?? 0)}
                          </p>
                          <p className="text-[10px] text-slate-500">Reservasi</p>
                        </div>
                        <div className="rounded-lg bg-white/90 px-1.5 py-1.5">
                          <p className="font-mono text-xs font-bold text-slate-800">
                            {loading
                              ? '-'
                              : formatNumberID(
                                  (data?.salesActivity.picking ?? 0) +
                                    (data?.salesActivity.packed ?? 0),
                                )}
                          </p>
                          <p className="text-[10px] text-slate-500">Pick/Pack</p>
                        </div>
                        <div className="rounded-lg bg-white/90 px-1.5 py-1.5">
                          <p className="font-mono text-xs font-bold text-emerald-700">
                            {loading ? '-' : formatNumberID(data?.salesActivity.shipped ?? 0)}
                          </p>
                          <p className="text-[10px] text-slate-500">Terkirim</p>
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
                      ? 'Persebaran Kategori di Gudang'
                      : 'Okupansi & Persebaran Stok Gudang'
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
                  {/* FSN Health Card with Visual Proportional Bar */}
                  <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-[0_1px_6px_rgba(15,23,42,0.03)]">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <h3 className="text-sm font-bold text-slate-900">
                          Kesehatan Perputaran Stok (FSN · 90 Hari)
                        </h3>
                        <p className="mt-0.5 text-xs text-slate-500">
                          Proporsi barang cepat keluar vs mengendap di gudang
                        </p>
                      </div>
                      <Link
                        href="/reports"
                        className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-3 py-1 text-xs font-semibold text-slate-700 transition-colors hover:bg-blue-50 hover:text-blue-700"
                      >
                        Laporan FSN
                        <ArrowUpRight className="h-3.5 w-3.5" />
                      </Link>
                    </div>

                    {/* Proportional Stacked Bar */}
                    {totalFsnSku > 0 ? (
                      <div className="mt-3.5 flex h-2.5 w-full overflow-hidden rounded-full bg-slate-100">
                        <div
                          className="bg-emerald-500 transition-all"
                          style={{ width: `${(fastSku / totalFsnSku) * 100}%` }}
                          title={`Fast Moving: ${fastSku} SKU`}
                        />
                        <div
                          className="bg-amber-400 transition-all"
                          style={{ width: `${(slowSku / totalFsnSku) * 100}%` }}
                          title={`Slow Moving: ${slowSku} SKU`}
                        />
                        <div
                          className="bg-rose-400 transition-all"
                          style={{ width: `${(nonSku / totalFsnSku) * 100}%` }}
                          title={`Non-Moving: ${nonSku} SKU`}
                        />
                      </div>
                    ) : null}

                    <div className="mt-3.5 grid grid-cols-1 gap-3 sm:grid-cols-3">
                      <div className="rounded-xl border border-emerald-100 bg-emerald-50/45 p-3.5">
                        <div className="flex items-center justify-between">
                          <span className="text-xs font-bold text-emerald-900">Fast Moving</span>
                          <span className="font-mono text-xs font-bold text-emerald-700">
                            {formatNumberID(fastSku)} SKU
                          </span>
                        </div>
                        <p className="mt-1.5 font-mono text-lg font-extrabold text-slate-900">
                          {fsnQuery.isLoading
                            ? '...'
                            : formatNumberID(fsnQuery.data?.velocitySummary?.fastMovingQty ?? 0)}
                          <span className="ml-1 font-sans text-xs font-normal text-slate-500">
                            unit
                          </span>
                        </p>
                      </div>

                      <div className="rounded-xl border border-amber-100 bg-amber-50/45 p-3.5">
                        <div className="flex items-center justify-between">
                          <span className="text-xs font-bold text-amber-900">Slow Moving</span>
                          <span className="font-mono text-xs font-bold text-amber-700">
                            {formatNumberID(slowSku)} SKU
                          </span>
                        </div>
                        <p className="mt-1.5 font-mono text-lg font-extrabold text-slate-900">
                          {fsnQuery.isLoading
                            ? '...'
                            : formatNumberID(fsnQuery.data?.velocitySummary?.slowMovingQty ?? 0)}
                          <span className="ml-1 font-sans text-xs font-normal text-slate-500">
                            unit
                          </span>
                        </p>
                      </div>

                      <div className="rounded-xl border border-rose-100 bg-rose-50/45 p-3.5">
                        <div className="flex items-center justify-between">
                          <span className="text-xs font-bold text-rose-900">Non-Moving</span>
                          <span className="font-mono text-xs font-bold text-rose-700">
                            {formatNumberID(nonSku)} SKU
                          </span>
                        </div>
                        <p className="mt-1.5 font-mono text-lg font-extrabold text-slate-900">
                          {fsnQuery.isLoading
                            ? '...'
                            : formatNumberID(fsnQuery.data?.velocitySummary?.nonMovingQty ?? 0)}
                          <span className="ml-1 font-sans text-xs font-normal text-slate-500">
                            unit
                          </span>
                        </p>
                      </div>
                    </div>
                  </div>

                  {/* Stock Depletion Alerts */}
                  <div className="flex-1 overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-[0_1px_6px_rgba(15,23,42,0.03)]">
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-5 py-3.5">
                      <div>
                        <h3 className="text-sm font-bold text-slate-900">
                          Daftar Barang Perlu Restock ({depletionAlerts.length})
                        </h3>
                        <p className="text-xs text-slate-500">
                          Item yang menyentuh batas minimum atau estimasi habis &le; 4 minggu
                        </p>
                      </div>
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
                      <div className="px-5 py-8 text-center text-xs text-slate-400">
                        Seluruh stok berada di atas batas minimum dan aman untuk &gt; 4 minggu ke depan.
                      </div>
                    ) : (
                      <div className="divide-y divide-slate-100">
                        {depletionAlerts.slice(0, 5).map((alert) => {
                          const isCritical =
                            alert.available <= 0 ||
                            (alert.estimatedWeeksLeft !== null && alert.estimatedWeeksLeft <= 2);
                          const weeksLabel =
                            alert.available <= 0
                              ? 'HABIS'
                              : alert.estimatedWeeksLeft === null
                                ? '≤ Min. Stok'
                                : alert.estimatedWeeksLeft < 1
                                  ? '< 1 minggu'
                                  : `±${alert.estimatedWeeksLeft} minggu`;
                          return (
                            <div
                              key={alert.id}
                              className="flex items-center justify-between gap-3 px-5 py-3 transition-colors hover:bg-blue-50/30"
                            >
                              <div className="min-w-0">
                                <Link
                                  href={`/master/items/detail?id=${alert.id}`}
                                  className="block truncate text-xs font-bold text-slate-900 hover:text-blue-600 hover:underline"
                                >
                                  {alert.name}
                                </Link>
                                <p className="mt-0.5 font-mono text-[11px] text-slate-500">
                                  {alert.sku} · Min: {formatNumberID(alert.minStock)} {alert.uomCode}
                                </p>
                              </div>

                              <div className="flex shrink-0 items-center gap-3">
                                <div className="text-right">
                                  <p className="font-mono text-xs font-extrabold text-slate-900">
                                    Sisa {formatNumberID(alert.available)} {alert.uomCode}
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
              label: WIDGET_LABELS.ops_ledger,
              defaultColSpanClass: canInventory ? 'lg:col-span-5' : 'lg:col-span-12',
              visible: true,
              render: () => (
                <div className="flex h-full flex-col gap-4">
                  {/* Compact 2-Tile Audit & Finance Counters (WO Aktif already in top strip) */}
                  {(canStocktake || canFinance) ? (
                    <div className="grid grid-cols-2 gap-3">
                      {canStocktake ? (
                        <Link
                          href="/stocktake"
                          className="rounded-xl border border-slate-200/80 bg-white p-3.5 transition-colors hover:border-blue-300"
                        >
                          <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
                            <span>Stocktake Aktif</span>
                            <ClipboardList className="h-3.5 w-3.5 text-blue-600" />
                          </div>
                          <p className="mt-2 font-mono text-xl font-extrabold text-slate-900">
                            {loading
                              ? '...'
                              : formatNumberID(data?.operationalHealth.activeStocktakes ?? 0)}
                          </p>
                        </Link>
                      ) : null}

                      {canFinance ? (
                        <Link
                          href="/finance/invoices"
                          className="rounded-xl border border-slate-200/80 bg-white p-3.5 transition-colors hover:border-rose-300"
                        >
                          <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
                            <span>Invoice Selisih</span>
                            <ReceiptText className="h-3.5 w-3.5 text-rose-500" />
                          </div>
                          <p className="mt-2 font-mono text-xl font-extrabold text-slate-900">
                            {loading
                              ? '...'
                              : formatNumberID(data?.operationalHealth.invoiceDiscrepancy ?? 0)}
                          </p>
                        </Link>
                      ) : null}
                    </div>
                  ) : null}

                  {/* Recent Stock Ledger */}
                  {canInventory ? (
                    <div className="flex-1 overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-[0_1px_6px_rgba(15,23,42,0.03)]">
                      <div className="flex items-center justify-between border-b border-slate-100 px-5 py-3.5">
                        <div>
                          <h3 className="text-sm font-bold text-slate-900">Mutasi Stok Terakhir</h3>
                          <p className="text-xs text-slate-500">Pergerakan masuk &amp; keluar terbaru</p>
                        </div>
                        <Link
                          href="/inventory"
                          className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-3 py-1 text-xs font-semibold text-slate-700 transition-colors hover:bg-blue-50 hover:text-blue-700"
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
                                className="flex items-center justify-between gap-3 px-5 py-3 transition-colors hover:bg-slate-50/70"
                              >
                                <div className="min-w-0">
                                  <Link
                                    href={`/master/items/detail?id=${row.item.id}`}
                                    className="block truncate text-xs font-bold text-slate-900 hover:text-blue-600 hover:underline"
                                  >
                                    {row.item.name}
                                  </Link>
                                  <div className="mt-0.5 flex flex-wrap items-center gap-1 text-[11px] text-slate-500">
                                    <span className="font-mono text-slate-600">{row.item.sku}</span>
                                    <span>·</span>
                                    <span>
                                      {row.bin.warehouse.code}/{row.bin.code}
                                    </span>
                                    <span>·</span>
                                    <ReferenceLink
                                      referenceId={row.referenceId}
                                      referenceType={row.referenceType}
                                      className="text-[11px]"
                                    />
                                  </div>
                                </div>
                                <div className="shrink-0 text-right">
                                  <span
                                    className={`inline-block rounded-md px-2 py-0.5 font-mono text-xs font-bold ${
                                      delta > 0
                                        ? 'bg-emerald-50 text-emerald-700'
                                        : delta < 0
                                          ? 'bg-rose-50 text-rose-700'
                                          : 'bg-slate-100 text-slate-700'
                                    }`}
                                  >
                                    {delta > 0 ? `+${formatNumberID(delta)}` : formatNumberID(delta)}
                                  </span>
                                  <p className="mt-1 text-[10px] text-slate-400">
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
                  title="Top 5 Barang Keluar (SKU)"
                  subtitle="Item paling banyak didistribusikan pada periode terpilih"
                  rows={data?.topOutboundSkus ?? []}
                  loading={loading}
                  emptyText="Belum ada transaksi barang keluar pada periode ini."
                  accent="orange"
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
                  title="Top 5 Barang Masuk (SKU)"
                  subtitle="Item paling banyak diterima ke gudang pada periode terpilih"
                  rows={data?.topInboundSkus ?? []}
                  loading={loading}
                  emptyText="Belum ada transaksi barang masuk pada periode ini."
                  accent="blue"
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
                  title="Tren Barang Keluar / Penjualan"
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
                  title="Tren Barang Masuk / Pembelian"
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
