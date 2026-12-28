'use client';

import * as React from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import {
  ArrowLeftToLine,
  ArrowRightToLine,
  ArrowUpFromLine,
  BarChart3,
  Bell,
  Boxes,
  Building2,
  Car,
  ChevronDown,
  ClipboardCheck,
  ClipboardList,
  Database,
  FileSpreadsheet,
  History,
  LayoutDashboard,
  ListChecks,
  LogOut,
  Menu,
  Package,
  PackageCheck,
  ReceiptText,
  RotateCcw,
  RotateCw,
  ScanBarcode,
  Settings,
  ShieldAlert,
  ShieldCheck,
  ShoppingCart,
  Smartphone,
  Truck,
  Users,
  Warehouse,
  Wrench,
  X,
  type LucideIcon,
} from 'lucide-react';
import { QuickScanModal } from '@/components/shared/quick-scan-modal';
import { Button } from '@/components/ui/button';
import { useAuth } from '@/hooks/use-auth';
import { apiClient } from '@/lib/api-client';
import { canAccessPath } from '@/lib/route-permissions';
import { cn } from '@/lib/utils';

interface NavItem {
  label: string;
  href: string;
  icon: LucideIcon;
  permissions?: string[];
}

interface NavSection {
  id: string;
  label: string;
  icon: LucideIcon;
  href?: string; // Standalone link if provided
  permissions?: string[];
  children?: NavItem[]; // Collapsible accordion children
}

// Mologiz-style collapsible accordion sidebar tree
const NAV_SECTIONS: NavSection[] = [
  {
    id: 'dashboard',
    label: 'Dashboard',
    icon: LayoutDashboard,
    href: '/',
  },
  {
    id: 'master',
    label: 'Master',
    icon: Database,
    children: [
      {
        label: 'Master Item & SKU',
        href: '/master/items',
        icon: Package,
        permissions: ['master.item:read'],
      },
      {
        label: 'Unit CBU (VIN)',
        href: '/master/units',
        icon: Car,
        permissions: ['master.item:read'],
      },
      {
        label: 'Gudang & Rak/Bin',
        href: '/master/warehouses',
        icon: Warehouse,
        permissions: ['master.warehouse:create', 'master.warehouse:update'],
      },
      {
        label: 'Vendor & Customer',
        href: '/master/partners',
        icon: Building2,
        permissions: ['master.vendor:read', 'master.customer:create'],
      },
      {
        label: 'Import Data Master',
        href: '/master/import',
        icon: FileSpreadsheet,
        permissions: ['master.item:create'],
      },
    ],
  },
  {
    id: 'inbound',
    label: 'Barang Masuk',
    icon: ArrowRightToLine,
    children: [
      {
        label: 'Pembelian (PO & Bea Cukai)',
        href: '/purchasing',
        icon: ShoppingCart,
        permissions: ['purchasing:read'],
      },
      {
        label: 'Penerimaan Barang (GRN)',
        href: '/receiving',
        icon: PackageCheck,
        permissions: ['receiving:read'],
      },
      {
        label: 'Daftar Retur Masuk',
        href: '/inbound/list',
        icon: ListChecks,
        permissions: ['receiving:read'],
      },
      {
        label: 'Buat Retur Masuk',
        href: '/inbound/return',
        icon: RotateCcw,
        permissions: ['receiving:create'],
      },
    ],
  },
  {
    id: 'inventory-mgmt',
    label: 'Pengelolaan Barang',
    icon: Boxes,
    children: [
      {
        label: 'Saldo & Kartu Stok',
        href: '/inventory',
        icon: Boxes,
        permissions: ['inventory:read'],
      },
      {
        label: 'Stocktake (Audit Fisik)',
        href: '/stocktake',
        icon: ClipboardList,
        permissions: ['stocktake:read'],
      },
      {
        label: 'Mode Handheld',
        href: '/handheld',
        icon: Smartphone,
        permissions: ['inventory:read', 'receiving:read', 'stocktake:read', 'workshop:read'],
      },
    ],
  },
  {
    id: 'outbound',
    label: 'Barang Keluar',
    icon: ArrowLeftToLine,
    children: [
      {
        label: 'Workshop & Work Order',
        href: '/workshop',
        icon: Wrench,
        permissions: ['workshop:read'],
      },
      {
        label: 'Daftar Barang Keluar',
        href: '/outbound/list',
        icon: ListChecks,
        permissions: ['outbound:read'],
      },
      {
        label: 'Buat Barang Keluar',
        href: '/outbound/create',
        icon: ArrowUpFromLine,
        permissions: ['outbound:create'],
      },
      {
        label: 'Buat Retur Keluar',
        href: '/outbound/return',
        icon: RotateCw,
        permissions: ['outbound:create'],
      },
      {
        label: 'Penjualan (SO & DO)',
        href: '/outbound',
        icon: Truck,
        permissions: ['outbound:read'],
      },
      {
        label: '3-Way Match Invoice',
        href: '/finance/invoices',
        icon: ReceiptText,
        permissions: ['finance.invoice:read'],
      },
    ],
  },
  {
    id: 'reports',
    label: 'Laporan',
    icon: BarChart3,
    href: '/reports',
    permissions: ['inventory:read'],
  },
  {
    id: 'settings',
    label: 'Pengaturan',
    icon: Settings,
    children: [
      {
        label: 'Manajemen Pengguna',
        href: '/settings/users',
        icon: Users,
        permissions: ['rbac:read'],
      },
      {
        label: 'Role & Hak Akses',
        href: '/settings/roles',
        icon: ShieldCheck,
        permissions: ['rbac:read'],
      },
      {
        label: 'Matriks Persetujuan',
        href: '/settings/approval-matrices',
        icon: ClipboardCheck,
        permissions: ['approval_matrix:read'],
      },
      {
        label: 'Audit Trail',
        href: '/settings/audit-logs',
        icon: History,
        permissions: ['rbac:read'],
      },
    ],
  },
];

export function DashboardShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const { user, logout, hasAnyPermission } = useAuth();
  const [mobileOpen, setMobileOpen] = React.useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = React.useState(false);
  const [quickScanOpen, setQuickScanOpen] = React.useState(false);
  const [notifOpen, setNotifOpen] = React.useState(false);
  const [expandedGroups, setExpandedGroups] = React.useState<Record<string, boolean>>({});

  const notificationsQuery = useQuery({
    queryKey: ['in-app-notifications'],
    queryFn: () =>
      apiClient.get<
        Array<{
          id: string;
          severity: 'info' | 'warning' | 'danger';
          title: string;
          description: string;
          href: string;
        }>
      >('/notifications'),
    staleTime: 60 * 1000,
  });
  const notifications = notificationsQuery.data ?? [];

  const myTasksQuery = useQuery({
    queryKey: ['my-tasks', user?.id],
    queryFn: () =>
      apiClient.get<{
        totalPending: number;
        badges: { workshop: number; receiving: number; purchasing: number; finance: number };
      }>('/my-tasks'),
    enabled: Boolean(user?.id) && user?.role?.code !== 'BARRACK_PIC',
    staleTime: 30 * 1000,
    refetchInterval: 45 * 1000,
  });

  const taskBadges = myTasksQuery.data?.badges ?? {
    workshop: 0,
    receiving: 0,
    purchasing: 0,
    finance: 0,
  };

  const getBadgeForHref = (href: string): number => {
    if (href === '/workshop') return taskBadges.workshop;
    if (href === '/receiving') return taskBadges.receiving;
    if (href === '/purchasing') return taskBadges.purchasing;
    if (href === '/finance/invoices') return taskBadges.finance;
    return 0;
  };

  const warehousesQuery = useQuery({
    queryKey: ['shell-warehouses-list'],
    queryFn: () =>
      apiClient.getPaginated<{ id: string; code: string; name: string }>('/warehouses', {
        page: 1,
        limit: 5,
      }),
    staleTime: 5 * 60 * 1000,
    enabled: hasAnyPermission(['master.warehouse:read', 'inventory:read']),
  });
  const warehouseSummaryLabel = React.useMemo(() => {
    const list = warehousesQuery.data?.data ?? [];
    if (list.length === 0) return 'SEMUA GUDANG';
    if (list.length === 1) return list[0].name;
    return `${list[0].name} (+${list.length - 1})`;
  }, [warehousesQuery.data]);

  React.useEffect(() => {
    setMobileOpen(false);
  }, [pathname]);

  const isBarrackPic = user?.role?.code === 'BARRACK_PIC';

  const visibleSections = React.useMemo(() => {
    if (isBarrackPic) {
      return [
        { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard, href: '/' },
        { id: 'barrack-units', label: 'Unit CBU Lokasi', icon: Car, href: '/master/units' },
        { id: 'barrack-wo', label: 'Work Order', icon: Wrench, href: '/workshop' },
      ];
    }
    return NAV_SECTIONS.map((section) => {
      if (section.children) {
        const visibleChildren = section.children.filter((item) =>
          item.permissions ? hasAnyPermission(item.permissions) : true,
        );
        if (visibleChildren.length === 0) return null;
        return { ...section, children: visibleChildren };
      }
      if (section.permissions && !hasAnyPermission(section.permissions)) return null;
      return section;
    }).filter((s): s is NavSection => s !== null);
  }, [hasAnyPermission, isBarrackPic]);

  const activeNavLabel = React.useMemo(() => {
    for (const section of NAV_SECTIONS) {
      if (section.href) {
        const match = section.href === '/' ? pathname === '/' : pathname.startsWith(section.href);
        if (match) return { group: section.label, label: section.label };
      }
      if (section.children) {
        const found = section.children.find((item) => pathname.startsWith(item.href));
        if (found) return { group: section.label, label: found.label };
      }
    }
    return { group: 'WMS MTI', label: 'Modul' };
  }, [pathname]);

  // Auto-expand the section matching the current active route
  React.useEffect(() => {
    for (const section of NAV_SECTIONS) {
      if (section.children?.some((c) => pathname.startsWith(c.href))) {
        setExpandedGroups((prev) => ({ ...prev, [section.id]: true }));
        break;
      }
    }
  }, [pathname]);

  const toggleGroup = (id: string) => {
    setExpandedGroups((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const isRouteAuthorized = React.useMemo(
    () => canAccessPath(pathname, hasAnyPermission),
    [pathname, hasAnyPermission],
  );

  const userInitials = React.useMemo(() => {
    const name = user?.fullName?.trim();
    if (!name) return 'OP';
    const parts = name.split(/\s+/);
    return (parts[0]?.[0] ?? '') + (parts[1]?.[0] ?? parts[0]?.[1] ?? '');
  }, [user?.fullName]);

  const renderSidebarContent = (isMobileDrawer = false) => {
    const collapsed = !isMobileDrawer && sidebarCollapsed;

    return (
      <div className="flex h-full flex-col border-r border-slate-200 bg-white text-slate-800">
        {/* Top Brand Header (Clean Stripe / Linear style) */}
        <div
          className={cn(
            'flex h-16 shrink-0 items-center border-b border-slate-100 px-4',
            collapsed ? 'justify-center' : 'justify-between',
          )}
        >
          <div className="flex items-center gap-2.5">
            {!isMobileDrawer ? (
              <button
                type="button"
                onClick={() => setSidebarCollapsed((prev) => !prev)}
                className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900 cursor-pointer"
                aria-label={collapsed ? 'Perluas sidebar' : 'Ciutkan sidebar'}
              >
                <Menu className="h-4 w-4" />
              </button>
            ) : null}

            {!collapsed ? (
              <Link href="/" className="flex items-center gap-2">
                <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-gradient-to-br from-blue-600 to-blue-700 text-[10px] font-black tracking-wider text-white shadow-xs shadow-blue-600/20">
                  MTI
                </span>
                <span className="text-[15px] font-extrabold tracking-tight text-slate-900">
                  WMS <span className="text-blue-600">MTI</span>
                </span>
              </Link>
            ) : null}
          </div>

          {isMobileDrawer ? (
            <button
              type="button"
              onClick={() => setMobileOpen(false)}
              className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 cursor-pointer"
              aria-label="Tutup menu"
            >
              <X className="h-4 w-4" />
            </button>
          ) : null}
        </div>

        {/* Clean Slate Warehouse Context Card */}
        {!collapsed ? (
          <div className="px-3 pb-2 pt-3">
            <Link
              href={
                hasAnyPermission(['master.warehouse:create', 'master.warehouse:update'])
                  ? '/master/warehouses'
                  : '/inventory'
              }
              className="group flex items-center gap-2.5 rounded-xl border border-slate-200/80 bg-slate-50/75 px-3 py-2 transition-colors hover:border-blue-200 hover:bg-blue-50/40"
            >
              <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-slate-200/80 bg-white text-blue-600 shadow-2xs">
                <Warehouse className="h-3.5 w-3.5" />
              </span>
              <div className="min-w-0 flex-1 leading-tight">
                <p className="text-[10px] font-medium text-slate-400">Gudang Aktif</p>
                <p className="mt-0.5 truncate text-[11px] font-bold uppercase tracking-wide text-slate-800">
                  {warehouseSummaryLabel}
                </p>
              </div>
              <ChevronDown className="h-3.5 w-3.5 shrink-0 text-slate-400 transition-transform group-hover:translate-y-0.5 group-hover:text-blue-600" />
            </Link>
          </div>
        ) : null}

        {/* Clean Light Navigation with Left Blue Accent Bar & Submenu Tree Line */}
        <nav className="flex-1 space-y-0.5 overflow-y-auto px-3 py-2">
          {visibleSections.map((section) => {
            const Icon = section.icon;

            // Standalone Item (Dashboard, Laporan)
            if (section.href) {
              const isActive =
                section.href === '/' ? pathname === '/' : pathname.startsWith(section.href);
              return (
                <Link
                  key={section.id}
                  href={section.href}
                  title={collapsed ? section.label : undefined}
                  className={cn(
                    'relative flex min-h-[40px] items-center rounded-lg px-3 py-2 text-[13.5px] transition-colors',
                    collapsed ? 'justify-center px-2' : 'gap-2.5',
                    isActive
                      ? 'bg-blue-50 font-semibold text-blue-700 before:absolute before:bottom-1.5 before:left-0 before:top-1.5 before:w-[3px] before:rounded-r-full before:bg-blue-600'
                      : 'font-medium text-slate-700 hover:bg-slate-100 hover:text-slate-900',
                  )}
                >
                  <Icon
                    className={cn(
                      'h-[18px] w-[18px] shrink-0',
                      isActive ? 'text-blue-600' : 'text-slate-500',
                    )}
                  />
                  {!collapsed ? <span className="truncate">{section.label}</span> : null}
                </Link>
              );
            }

            // Collapsible Accordion Group
            const children = section.children ?? [];
            const hasActiveChild = children.some((c) => pathname.startsWith(c.href));
            const isExpanded = !collapsed && Boolean(expandedGroups[section.id]);
            const groupBadgeCount = children.reduce((sum, c) => sum + getBadgeForHref(c.href), 0);

            return (
              <div key={section.id} className="pt-0.5">
                <button
                  type="button"
                  title={collapsed ? section.label : undefined}
                  onClick={() => {
                    if (collapsed) {
                      setSidebarCollapsed(false);
                      setExpandedGroups((prev) => ({ ...prev, [section.id]: true }));
                    } else {
                      toggleGroup(section.id);
                    }
                  }}
                  className={cn(
                    'relative flex min-h-[38px] w-full items-center rounded-lg px-3 py-2 text-[13px] transition-colors cursor-pointer',
                    collapsed ? 'justify-center px-2' : 'justify-between',
                    hasActiveChild
                      ? 'font-semibold text-slate-900 hover:bg-slate-100/70'
                      : 'font-medium text-slate-600 hover:bg-slate-100/70 hover:text-slate-900',
                  )}
                >
                  <span className={cn('flex min-w-0 items-center', collapsed ? '' : 'gap-2.5')}>
                    <Icon
                      className={cn(
                        'h-4 w-4 shrink-0',
                        hasActiveChild ? 'text-blue-600' : 'text-slate-400',
                      )}
                    />
                    {!collapsed ? <span className="truncate">{section.label}</span> : null}
                  </span>
                  {collapsed && groupBadgeCount > 0 ? (
                    <span className="absolute right-1.5 top-1.5 h-2 w-2 rounded-full bg-rose-500 ring-2 ring-white" />
                  ) : null}
                  {!collapsed ? (
                    <span className="flex shrink-0 items-center gap-1.5">
                      {groupBadgeCount > 0 ? (
                        <span className="inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-rose-600 px-1.5 font-mono text-[10px] font-bold text-white">
                          {groupBadgeCount > 99 ? '99+' : groupBadgeCount}
                        </span>
                      ) : null}
                      <ChevronDown
                        className={cn(
                          'h-3.5 w-3.5 shrink-0 text-slate-400 transition-transform duration-200',
                          isExpanded && 'rotate-180 text-slate-600',
                        )}
                      />
                    </span>
                  ) : null}
                </button>

                {/* Indented Tree-Line Submenu */}
                {isExpanded ? (
                  <div className="ml-[19px] mt-0.5 space-y-0.5 border-l border-slate-200/90 py-0.5 pl-3">
                    {children.map((child) => {
                      const ChildIcon = child.icon;
                      const isActive = pathname.startsWith(child.href);
                      const childBadge = getBadgeForHref(child.href);
                      return (
                        <Link
                          key={child.href}
                          href={child.href}
                          className={cn(
                            'relative flex items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-[12.5px] transition-colors',
                            isActive
                              ? 'bg-blue-50/90 font-semibold text-blue-700 before:absolute before:bottom-1 before:-left-[13px] before:top-1 before:w-[2px] before:rounded-full before:bg-blue-600'
                              : 'font-medium text-slate-500 hover:bg-slate-100/70 hover:text-slate-900',
                          )}
                        >
                          <span className="flex min-w-0 items-center gap-2">
                            <ChildIcon
                              className={cn(
                                'h-3.5 w-3.5 shrink-0',
                                isActive ? 'text-blue-600' : 'text-slate-400',
                              )}
                            />
                            <span className="truncate">{child.label}</span>
                          </span>
                          {childBadge > 0 ? (
                            <span
                              className={cn(
                                'inline-flex h-4 min-w-4 shrink-0 items-center justify-center rounded-full px-1.5 font-mono text-[10px] font-bold',
                                isActive
                                  ? 'bg-blue-600 text-white'
                                  : 'bg-rose-100 text-rose-700',
                              )}
                            >
                              {childBadge > 99 ? '99+' : childBadge}
                            </span>
                          ) : null}
                        </Link>
                      );
                    })}
                  </div>
                ) : null}
              </div>
            );
          })}
        </nav>

        {/* Minimal Clean Footer */}
        <div className="shrink-0 border-t border-slate-100 bg-slate-50/40 p-3">
          {!collapsed ? (
            <div className="rounded-xl border border-slate-200/70 bg-white p-2.5">
              <div className="flex items-center gap-2.5">
                <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-blue-600 text-[11px] font-bold uppercase text-white">
                  {userInitials}
                </div>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-xs font-bold text-slate-900">
                    {user?.fullName || '-'}
                  </p>
                  <p className="truncate text-[10px] font-medium text-slate-500">
                    {user?.role?.name || user?.role?.code || 'User'}
                  </p>
                </div>
              </div>
              {isMobileDrawer ? (
                <button
                  type="button"
                  onClick={logout}
                  className="mt-2.5 flex w-full items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white py-1.5 text-xs font-semibold text-slate-700 hover:bg-rose-50 hover:border-rose-200 hover:text-rose-700 cursor-pointer"
                >
                  <LogOut className="h-3.5 w-3.5" />
                  Keluar
                </button>
              ) : null}
            </div>
          ) : (
            <div className="flex justify-center">
              <div
                title={user?.fullName || 'User'}
                className="flex h-8 w-8 items-center justify-center rounded-full bg-blue-600 text-[11px] font-bold uppercase text-white"
              >
                {userInitials}
              </div>
            </div>
          )}
        </div>
      </div>
    );
  };

  return (
    <div className="flex h-dvh w-full overflow-hidden bg-[#f1f5f9]">
      {/* Desktop Docked Sidebar (Collapsible) */}
      <aside
        className={cn(
          'hidden h-full shrink-0 transition-[width] duration-200 lg:block',
          sidebarCollapsed ? 'w-[72px]' : 'w-64',
        )}
      >
        {renderSidebarContent(false)}
      </aside>

      {/* Mobile / Tablet Drawer */}
      {mobileOpen ? (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-slate-900/40 backdrop-blur-[2px]"
            onClick={() => setMobileOpen(false)}
          />
          <aside className="relative z-10 h-full w-72 max-w-[85vw] shadow-2xl">
            {renderSidebarContent(true)}
          </aside>
        </div>
      ) : null}

      {/* Right Column: Fixed Topbar + Independently Scrollable Main */}
      <div className="flex h-full min-w-0 flex-1 flex-col overflow-hidden">
        <header className="z-30 flex h-14 shrink-0 items-center justify-between border-b border-slate-200 bg-white px-3.5 shadow-[0_1px_2px_rgba(15,23,42,0.03)] lg:h-16 lg:px-7">
          {/* Mobile Brand + Active Title */}
          <div className="flex min-w-0 items-center gap-2.5 lg:hidden">
            <Link href="/" className="flex shrink-0 items-center gap-2">
              <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-gradient-to-br from-blue-600 to-indigo-700 text-[10px] font-extrabold tracking-wider text-white shadow-sm">
                MTI
              </div>
            </Link>
            <div className="min-w-0 leading-tight">
              <p className="truncate text-[13px] font-bold tracking-tight text-slate-900">
                {activeNavLabel.label}
              </p>
              <p className="truncate text-[10px] font-medium text-blue-600">
                {activeNavLabel.group === activeNavLabel.label ? 'WMS MTI' : activeNavLabel.group}
              </p>
            </div>
          </div>

          {/* Desktop Breadcrumb */}
          <div className="hidden items-center gap-3 lg:flex">
            <div className="flex items-center gap-2 text-sm">
              {pathname === '/' ? (
                <span className="font-bold tracking-tight text-slate-900">Dashboard</span>
              ) : (
                <>
                  <Link
                    href="/"
                    className="font-semibold text-blue-600 transition-colors hover:text-blue-700"
                  >
                    Dashboard
                  </Link>
                  {activeNavLabel.group !== activeNavLabel.label ? (
                    <>
                      <span className="text-slate-300">&rsaquo;</span>
                      <span className="font-medium text-slate-400">
                        {activeNavLabel.group}
                      </span>
                    </>
                  ) : null}
                  <span className="text-slate-300">&rsaquo;</span>
                  <span className="font-bold tracking-tight text-slate-900">
                    {activeNavLabel.label}
                  </span>
                </>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2 lg:gap-2.5">
            {hasAnyPermission(['inventory:read']) ? (
              <Button
                variant="outline"
                size="sm"
                onClick={() => setQuickScanOpen(true)}
                className="hidden rounded-xl border-slate-200 bg-slate-50/80 text-slate-700 hover:border-blue-200 hover:bg-blue-50 hover:text-blue-700 lg:inline-flex"
              >
                <ScanBarcode className="h-4 w-4 text-blue-600" />
                <span>Quick Scan</span>
              </Button>
            ) : null}

            <div className="relative">
              <Button
                variant="outline"
                size="icon"
                className="relative h-9 w-9 rounded-xl border-slate-200 bg-white hover:bg-slate-50"
                onClick={() => setNotifOpen((prev) => !prev)}
                aria-label="Notifikasi"
              >
                <Bell className="h-4 w-4 text-slate-600" />
                {notifications.length > 0 ? (
                  <span className="absolute -right-1 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-rose-600 px-1 text-[10px] font-bold text-white ring-2 ring-white">
                    {notifications.length}
                  </span>
                ) : null}
              </Button>

              {notifOpen ? (
                <div className="fixed left-3 right-3 top-15 z-50 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xl shadow-slate-900/10 sm:absolute sm:left-auto sm:right-0 sm:top-11 sm:w-80">
                  <div className="flex items-center justify-between border-b border-slate-100 bg-slate-50/70 px-4 py-3">
                    <span className="text-xs font-bold text-slate-900">Notifikasi Operasional</span>
                    <button
                      type="button"
                      onClick={() => setNotifOpen(false)}
                      className="text-xs font-medium text-slate-500 hover:text-slate-900 cursor-pointer"
                    >
                      Tutup
                    </button>
                  </div>
                  <div className="max-h-72 divide-y divide-slate-100 overflow-y-auto">
                    {notifications.length === 0 ? (
                      <p className="px-4 py-6 text-center text-xs text-slate-500">
                        Tidak ada notifikasi tertunda.
                      </p>
                    ) : (
                      notifications.map((n) => (
                        <Link
                          key={n.id}
                          href={n.href}
                          onClick={() => setNotifOpen(false)}
                          className="block px-4 py-3 transition-colors hover:bg-blue-50/50"
                        >
                          <p
                            className={`text-xs font-semibold ${
                              n.severity === 'danger'
                                ? 'text-rose-700'
                                : n.severity === 'warning'
                                  ? 'text-amber-700'
                                  : 'text-blue-700'
                            }`}
                          >
                            {n.title}
                          </p>
                          <p className="mt-0.5 text-[11px] text-slate-600">{n.description}</p>
                        </Link>
                      ))
                    )}
                  </div>
                </div>
              ) : null}
            </div>

            <div className="hidden items-center gap-2.5 border-l border-slate-200 pl-3 sm:flex">
              <div className="flex h-8 w-8 items-center justify-center rounded-full bg-slate-100 text-xs font-bold uppercase text-slate-700 ring-1 ring-slate-200">
                {userInitials}
              </div>
              <div className="leading-tight">
                <p className="text-xs font-semibold text-slate-900">{user?.fullName}</p>
                <p className="text-[10px] font-medium text-slate-500">{user?.role?.code}</p>
              </div>
            </div>

            <Button
              variant="ghost"
              size="sm"
              onClick={logout}
              className="hidden rounded-xl text-slate-600 hover:bg-slate-100 hover:text-slate-900 lg:inline-flex"
            >
              <LogOut className="h-3.5 w-3.5" />
              <span>Keluar</span>
            </Button>
          </div>
        </header>

        <main className="flex-1 overflow-y-auto px-3.5 pb-24 pt-4 lg:p-7 lg:pb-7">
          {isRouteAuthorized ? (
            <div className="mx-auto max-w-[1440px]">{children}</div>
          ) : (
            <div className="mx-auto mt-14 max-w-md rounded-2xl border border-rose-200 bg-white p-8 text-center shadow-sm">
              <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-rose-50 text-rose-600">
                <ShieldAlert className="h-6 w-6" />
              </div>
              <h2 className="mt-4 text-lg font-bold text-slate-900">403 — Akses Ditolak</h2>
              <p className="mt-2 text-xs leading-relaxed text-slate-600">
                Role Anda (<span className="font-semibold text-slate-900">{user?.role?.name}</span>) tidak memiliki hak akses
                untuk membuka halaman <span className="font-mono font-semibold text-slate-900">{pathname}</span>.
              </p>
              <div className="mt-6">
                <Link href="/">
                  <Button size="sm">Kembali ke Ringkasan Gudang</Button>
                </Link>
              </div>
            </div>
          )}
        </main>

        {/* Dedicated Mobile / Handheld Bottom App Navigation Bar (hidden on PC) */}
        <nav
          aria-label="Navigasi bawah mobile"
          className="fixed inset-x-0 bottom-0 z-40 grid grid-cols-5 items-end border-t border-slate-200/90 bg-white/95 px-2 pb-[max(0.5rem,env(safe-area-inset-bottom))] pt-1.5 backdrop-blur-md shadow-[0_-4px_20px_rgba(15,23,42,0.06)] lg:hidden"
        >
          <Link
            href="/"
            className={cn(
              'flex flex-col items-center justify-center gap-0.5 py-1 text-[10px] font-semibold transition-colors',
              pathname === '/' ? 'text-blue-600' : 'text-slate-500',
            )}
          >
            <LayoutDashboard className="h-5 w-5" />
            <span>Dashboard</span>
          </Link>

          <Link
            href={
              isBarrackPic
                ? '/master/units'
                : hasAnyPermission(['inventory:read'])
                  ? '/inventory'
                  : '/master/items'
            }
            className={cn(
              'flex flex-col items-center justify-center gap-0.5 py-1 text-[10px] font-semibold transition-colors',
              pathname.startsWith('/inventory') ||
                pathname.startsWith('/master/items') ||
                pathname.startsWith('/master/units')
                ? 'text-blue-600'
                : 'text-slate-500',
            )}
          >
            {isBarrackPic ? <Car className="h-5 w-5" /> : <Boxes className="h-5 w-5" />}
            <span>{isBarrackPic ? 'Unit' : 'Stok'}</span>
          </Link>

          {/* Floating Center Scan / Action FAB */}
          <div className="flex flex-col items-center justify-center">
            {hasAnyPermission(['inventory:read']) && !isBarrackPic ? (
              <>
                <button
                  type="button"
                  onClick={() => setQuickScanOpen(true)}
                  aria-label="Quick Scan Barcode"
                  className="-mt-6 flex h-13 w-13 items-center justify-center rounded-full bg-gradient-to-br from-blue-600 to-indigo-700 text-white shadow-lg shadow-blue-600/35 ring-4 ring-white active:scale-95 transition-transform cursor-pointer"
                >
                  <ScanBarcode className="h-6 w-6" />
                </button>
                <span className="mt-0.5 text-[10px] font-bold text-blue-600">Scan</span>
              </>
            ) : (
              <>
                <Link
                  href="/workshop"
                  aria-label="Work Order"
                  className="-mt-6 flex h-13 w-13 items-center justify-center rounded-full bg-gradient-to-br from-blue-600 to-indigo-700 text-white shadow-lg shadow-blue-600/35 ring-4 ring-white active:scale-95 transition-transform"
                >
                  <Wrench className="h-6 w-6" />
                </Link>
                <span className="mt-0.5 text-[10px] font-bold text-blue-600">WO</span>
              </>
            )}
          </div>

          {user?.role?.code === 'MECHANIC' || isBarrackPic || !hasAnyPermission(['receiving:read']) ? (
            <Link
              href={hasAnyPermission(['workshop:read']) ? '/workshop' : '/purchasing'}
              className={cn(
                'relative flex flex-col items-center justify-center gap-0.5 py-1 text-[10px] font-semibold transition-colors',
                pathname.startsWith('/workshop') || pathname.startsWith('/purchasing')
                  ? 'text-blue-600'
                  : 'text-slate-500',
              )}
            >
              <span className="relative">
                {hasAnyPermission(['workshop:read']) ? (
                  <Wrench className="h-5 w-5" />
                ) : (
                  <ShoppingCart className="h-5 w-5" />
                )}
                {taskBadges.workshop > 0 && hasAnyPermission(['workshop:read']) ? (
                  <span className="absolute -right-2 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-rose-600 px-1 text-[9px] font-bold text-white ring-2 ring-white">
                    {taskBadges.workshop}
                  </span>
                ) : null}
              </span>
              <span>{hasAnyPermission(['workshop:read']) ? 'WO' : 'PO'}</span>
            </Link>
          ) : (
            <Link
              href="/receiving"
              className={cn(
                'relative flex flex-col items-center justify-center gap-0.5 py-1 text-[10px] font-semibold transition-colors',
                pathname.startsWith('/receiving') ? 'text-blue-600' : 'text-slate-500',
              )}
            >
              <span className="relative">
                <PackageCheck className="h-5 w-5" />
                {taskBadges.receiving > 0 ? (
                  <span className="absolute -right-2 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-rose-600 px-1 text-[9px] font-bold text-white ring-2 ring-white">
                    {taskBadges.receiving}
                  </span>
                ) : null}
              </span>
              <span>Masuk</span>
            </Link>
          )}

          <button
            type="button"
            onClick={() => setMobileOpen(true)}
            className="relative flex flex-col items-center justify-center gap-0.5 py-1 text-[10px] font-semibold text-slate-500 active:text-blue-600 cursor-pointer"
          >
            <span className="relative">
              <Menu className="h-5 w-5" />
              {(myTasksQuery.data?.totalPending ?? 0) > 0 ? (
                <span className="absolute -right-1.5 -top-0.5 h-2 w-2 rounded-full bg-rose-600 ring-2 ring-white" />
              ) : null}
            </span>
            <span>Menu</span>
          </button>
        </nav>
      </div>
      <QuickScanModal open={quickScanOpen} onOpenChange={setQuickScanOpen} />
    </div>
  );
}
