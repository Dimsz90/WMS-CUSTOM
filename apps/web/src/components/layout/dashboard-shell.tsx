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
import { canAccessPath, isHandheldDefaultRole } from '@/lib/route-permissions';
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
  href?: string;
  permissions?: string[];
  children?: NavItem[];
}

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
        label: 'Item & SKU',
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
        label: 'Gudang & Bin',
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
        label: 'Import Master',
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
        label: 'Pembelian (PO)',
        href: '/purchasing',
        icon: ShoppingCart,
        permissions: ['purchasing:read'],
      },
      {
        label: 'Replenishment',
        href: '/purchasing/replenishment',
        icon: RotateCw,
        permissions: ['purchasing:read'],
      },
      {
        label: 'RMA Vendor',
        href: '/purchasing/rma',
        icon: RotateCcw,
        permissions: ['purchasing:read'],
      },
      {
        label: 'ASN & Dock',
        href: '/inbound/asn',
        icon: Truck,
        permissions: ['receiving:read'],
      },
      {
        label: 'Penerimaan (GRN)',
        href: '/receiving',
        icon: PackageCheck,
        permissions: ['receiving:read'],
      },
      {
        label: 'Retur Masuk',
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
    label: 'Persediaan',
    icon: Boxes,
    children: [
      {
        label: 'Saldo & Kartu Stok',
        href: '/inventory',
        icon: Boxes,
        permissions: ['inventory:read'],
      },
      {
        label: 'Stocktake',
        href: '/stocktake',
        icon: ClipboardList,
        permissions: ['stocktake:read'],
      },
      {
        label: 'Handheld',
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
        label: 'Work Order',
        href: '/workshop',
        icon: Wrench,
        permissions: ['workshop:read'],
      },
      {
        label: 'Kitting / BOM',
        href: '/workshop/kitting',
        icon: Package,
        permissions: ['inventory:read', 'master.item:read'],
      },
      {
        label: 'Pick & Pack',
        href: '/outbound/picking',
        icon: ClipboardCheck,
        permissions: ['workshop:read', 'outbound:read', 'inventory:read'],
      },
      {
        label: 'Daftar Keluar',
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
        label: 'Invoice (3-Way Match)',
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
        label: 'Pengguna',
        href: '/settings/users',
        icon: Users,
        permissions: ['rbac:read'],
      },
      {
        label: 'Role & Akses',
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
    if (list.length === 0) return 'Semua gudang';
    if (list.length === 1) return list[0].name;
    return `${list[0].name} (+${list.length - 1})`;
  }, [warehousesQuery.data]);

  React.useEffect(() => {
    setMobileOpen(false);
  }, [pathname]);

  const isBarrackPic = user?.role?.code === 'BARRACK_PIC';
  const isHandheldRole = isHandheldDefaultRole(user?.role?.code);
  const mobileHomeHref = isHandheldRole ? '/handheld' : '/';

  const visibleSections = React.useMemo(() => {
    if (isBarrackPic) {
      return [
        { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard, href: '/' },
        { id: 'barrack-units', label: 'Unit CBU', icon: Car, href: '/master/units' },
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
        <div
          className={cn(
            'flex h-14 shrink-0 items-center border-b border-slate-200 px-3.5',
            collapsed ? 'justify-center px-2' : 'justify-between',
          )}
        >
          <div className="flex items-center gap-2.5">
            {!isMobileDrawer ? (
              <button
                type="button"
                onClick={() => setSidebarCollapsed((prev) => !prev)}
                className="flex h-8 w-8 items-center justify-center rounded-md text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900 cursor-pointer"
                aria-label={collapsed ? 'Perluas sidebar' : 'Ciutkan sidebar'}
              >
                <Menu className="h-[18px] w-[18px]" />
              </button>
            ) : null}

            {!collapsed ? (
              <Link href="/" className="flex items-center gap-2.5">
                <span className="flex h-7 w-7 items-center justify-center rounded-md bg-blue-600 text-[10px] font-semibold text-white">
                  MTI
                </span>
                <span className="text-[15px] font-semibold tracking-tight text-slate-900">
                  WMS MTI
                </span>
              </Link>
            ) : null}
          </div>

          {isMobileDrawer ? (
            <button
              type="button"
              onClick={() => setMobileOpen(false)}
              className="rounded-md p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 cursor-pointer"
              aria-label="Tutup menu"
            >
              <X className="h-4 w-4" />
            </button>
          ) : null}
        </div>

        {!collapsed ? (
          <div className="px-3 pt-3">
            <Link
              href={
                hasAnyPermission(['master.warehouse:create', 'master.warehouse:update'])
                  ? '/master/warehouses'
                  : '/inventory'
              }
              className="flex items-center gap-2.5 rounded-md border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-700 transition-colors hover:bg-slate-100"
            >
              <Warehouse className="h-4 w-4 shrink-0 text-slate-500" />
              <span className="min-w-0 flex-1 truncate font-medium">{warehouseSummaryLabel}</span>
            </Link>
          </div>
        ) : null}

        <nav className="flex-1 space-y-1 overflow-y-auto px-3 py-3">
          {visibleSections.map((section) => {
            const Icon = section.icon;

            if (section.href) {
              const isActive =
                section.href === '/' ? pathname === '/' : pathname.startsWith(section.href);
              const targetHref =
                section.href === '/' && isHandheldRole && isMobileDrawer ? '/?desktop=1' : section.href;
              return (
                <Link
                  key={section.id}
                  href={targetHref}
                  title={collapsed ? section.label : undefined}
                  className={cn(
                    'flex h-10 items-center rounded-md px-3 text-sm transition-colors',
                    collapsed ? 'justify-center px-0' : 'gap-2.5',
                    isActive
                      ? 'bg-blue-50 font-semibold text-blue-700'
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

            const children = section.children ?? [];
            const hasActiveChild = children.some((c) => pathname.startsWith(c.href));
            const isExpanded = !collapsed && Boolean(expandedGroups[section.id]);
            const groupBadgeCount = children.reduce((sum, c) => sum + getBadgeForHref(c.href), 0);

            return (
              <div key={section.id}>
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
                    'relative flex h-10 w-full items-center rounded-md px-3 text-sm transition-colors cursor-pointer',
                    collapsed ? 'justify-center px-0' : 'justify-between',
                    hasActiveChild
                      ? 'font-semibold text-slate-900 hover:bg-slate-100'
                      : 'font-medium text-slate-700 hover:bg-slate-100 hover:text-slate-900',
                  )}
                >
                  <span className={cn('flex min-w-0 items-center', collapsed ? '' : 'gap-2.5')}>
                    <Icon
                      className={cn(
                        'h-[18px] w-[18px] shrink-0',
                        hasActiveChild ? 'text-slate-800' : 'text-slate-500',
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
                        <span className="inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-rose-600 px-1.5 font-mono text-[10px] font-medium text-white">
                          {groupBadgeCount > 99 ? '99+' : groupBadgeCount}
                        </span>
                      ) : null}
                      <ChevronDown
                        className={cn(
                          'h-4 w-4 shrink-0 text-slate-400 transition-transform duration-150',
                          isExpanded && 'rotate-180 text-slate-600',
                        )}
                      />
                    </span>
                  ) : null}
                </button>

                {isExpanded ? (
                  <div className="ml-5 mt-0.5 space-y-0.5 border-l border-slate-200 pl-3">
                    {children.map((child) => {
                      const isActive = pathname.startsWith(child.href);
                      const childBadge = getBadgeForHref(child.href);
                      return (
                        <Link
                          key={child.href}
                          href={child.href}
                          className={cn(
                            'flex h-9 items-center justify-between gap-2 rounded-md px-2.5 text-[14px] transition-colors',
                            isActive
                              ? 'bg-blue-50 font-medium text-blue-700'
                              : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900',
                          )}
                        >
                          <span className="truncate">{child.label}</span>
                          {childBadge > 0 ? (
                            <span
                              className={cn(
                                'inline-flex h-4.5 min-w-4.5 shrink-0 items-center justify-center rounded-full px-1.5 font-mono text-[10px] font-medium',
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

        <div className="shrink-0 border-t border-slate-200 p-3">
          {!collapsed ? (
            <div className="flex items-center justify-between gap-2 px-1 py-0.5">
              <div className="flex min-w-0 items-center gap-2.5">
                <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-slate-200 text-xs font-semibold uppercase text-slate-700">
                  {userInitials}
                </div>
                <div className="min-w-0">
                  <p className="truncate text-[13px] font-medium text-slate-900">
                    {user?.fullName || '—'}
                  </p>
                  <p className="truncate text-xs text-slate-500">
                    {user?.role?.name || user?.role?.code || 'User'}
                  </p>
                </div>
              </div>
              {isMobileDrawer ? (
                <Button variant="ghost" size="icon" onClick={logout} aria-label="Keluar" title="Keluar">
                  <LogOut className="h-4 w-4" />
                </Button>
              ) : null}
            </div>
          ) : (
            <div className="flex justify-center">
              <div
                title={user?.fullName || 'User'}
                className="flex h-8 w-8 items-center justify-center rounded-full bg-slate-200 text-xs font-semibold uppercase text-slate-700"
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
    <div className="flex h-dvh w-full overflow-hidden bg-slate-50">
      <aside
        className={cn(
          'hidden h-full shrink-0 transition-[width] duration-150 lg:block',
          sidebarCollapsed ? 'w-[72px]' : 'w-[264px]',
        )}
      >
        {renderSidebarContent(false)}
      </aside>

      {mobileOpen ? (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-slate-950/40"
            onClick={() => setMobileOpen(false)}
          />
          <aside className="relative z-10 h-full w-72 max-w-[85vw] shadow-lg">
            {renderSidebarContent(true)}
          </aside>
        </div>
      ) : null}

      <div className="flex h-full min-w-0 flex-1 flex-col overflow-hidden">
        <header className="z-30 flex h-13 shrink-0 items-center justify-between border-b border-slate-200 bg-white px-4 lg:h-14 lg:px-6">
          <div className="flex min-w-0 items-center gap-2 lg:hidden">
            <Link href="/" className="flex h-6 w-6 shrink-0 items-center justify-center rounded bg-blue-600 text-[10px] font-semibold text-white">
              MTI
            </Link>
            <span className="truncate text-sm font-semibold text-slate-900">
              {activeNavLabel.label}
            </span>
          </div>

          <div className="hidden items-center gap-1.5 text-xs lg:flex">
            {pathname === '/' ? (
              <span className="font-medium text-slate-900">Dashboard</span>
            ) : (
              <>
                <Link href="/" className="text-slate-500 hover:text-slate-900">
                  Dashboard
                </Link>
                {activeNavLabel.group !== activeNavLabel.label ? (
                  <>
                    <span className="text-slate-300">/</span>
                    <span className="text-slate-500">{activeNavLabel.group}</span>
                  </>
                ) : null}
                <span className="text-slate-300">/</span>
                <span className="font-medium text-slate-900">{activeNavLabel.label}</span>
              </>
            )}
          </div>

          <div className="flex items-center gap-2">
            {hasAnyPermission(['inventory:read']) ? (
              <Button
                variant="outline"
                size="sm"
                onClick={() => setQuickScanOpen(true)}
                className="hidden lg:inline-flex"
              >
                <ScanBarcode className="h-3.5 w-3.5" />
                <span>Scan</span>
              </Button>
            ) : null}

            <div className="relative">
              <Button
                variant="outline"
                size="icon"
                className="relative"
                onClick={() => setNotifOpen((prev) => !prev)}
                aria-label="Notifikasi"
              >
                <Bell className="h-4 w-4 text-slate-600" />
                {notifications.length > 0 ? (
                  <span className="absolute -right-1 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-rose-600 px-1 text-[10px] font-medium text-white ring-2 ring-white">
                    {notifications.length}
                  </span>
                ) : null}
              </Button>

              {notifOpen ? (
                <div className="fixed left-3 right-3 top-14 z-50 overflow-hidden rounded-lg border border-slate-200 bg-white shadow-lg sm:absolute sm:left-auto sm:right-0 sm:top-10 sm:w-80">
                  <div className="flex items-center justify-between border-b border-slate-200 px-3.5 py-2.5">
                    <span className="text-xs font-semibold text-slate-900">Notifikasi</span>
                    <button
                      type="button"
                      onClick={() => setNotifOpen(false)}
                      className="text-xs text-slate-500 hover:text-slate-900 cursor-pointer"
                    >
                      Tutup
                    </button>
                  </div>
                  <div className="max-h-72 divide-y divide-slate-100 overflow-y-auto">
                    {notifications.length === 0 ? (
                      <p className="px-3.5 py-5 text-center text-xs text-slate-500">
                        Tidak ada notifikasi.
                      </p>
                    ) : (
                      notifications.map((n) => (
                        <Link
                          key={n.id}
                          href={n.href}
                          onClick={() => setNotifOpen(false)}
                          className="block px-3.5 py-2.5 transition-colors hover:bg-slate-50"
                        >
                          <p
                            className={cn(
                              'text-xs font-medium',
                              n.severity === 'danger'
                                ? 'text-rose-700'
                                : n.severity === 'warning'
                                  ? 'text-amber-700'
                                  : 'text-slate-900',
                            )}
                          >
                            {n.title}
                          </p>
                          <p className="mt-0.5 text-xs text-slate-500">{n.description}</p>
                        </Link>
                      ))
                    )}
                  </div>
                </div>
              ) : null}
            </div>

            <Button
              variant="ghost"
              size="sm"
              onClick={logout}
              className="hidden lg:inline-flex"
            >
              <LogOut className="h-3.5 w-3.5" />
              <span>Keluar</span>
            </Button>
          </div>
        </header>

        <main className="flex-1 overflow-y-auto px-4 pb-24 pt-4 lg:px-6 lg:py-5">
          {isRouteAuthorized ? (
            <div className="mx-auto max-w-[1400px]">{children}</div>
          ) : (
            <div className="mx-auto mt-12 max-w-sm rounded-lg border border-slate-200 bg-white p-6 text-center">
              <ShieldAlert className="mx-auto h-6 w-6 text-rose-600" />
              <h2 className="mt-2.5 text-sm font-semibold text-slate-900">Akses ditolak (403)</h2>
              <p className="mt-1 text-xs text-slate-500">
                Role <span className="font-medium text-slate-800">{user?.role?.name}</span> tidak memiliki izin ke{' '}
                <span className="font-mono text-slate-800">{pathname}</span>.
              </p>
              <div className="mt-4">
                <Link href="/">
                  <Button size="sm" variant="outline">Ke Dashboard</Button>
                </Link>
              </div>
            </div>
          )}
        </main>

        <nav
          aria-label="Navigasi mobile"
          className="fixed inset-x-0 bottom-0 z-40 grid grid-cols-5 items-center border-t border-slate-200 bg-white px-2 pb-[max(0.4rem,env(safe-area-inset-bottom))] pt-1.5 lg:hidden"
        >
          <Link
            href={mobileHomeHref}
            className={cn(
              'flex flex-col items-center justify-center gap-0.5 py-1 text-[11px] font-medium',
              pathname === mobileHomeHref || (!isHandheldRole && pathname === '/')
                ? 'text-blue-600'
                : 'text-slate-500',
            )}
          >
            {isHandheldRole ? (
              <Smartphone className="h-4.5 w-4.5" />
            ) : (
              <LayoutDashboard className="h-4.5 w-4.5" />
            )}
            <span>{isHandheldRole ? 'Handheld' : 'Home'}</span>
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
              'flex flex-col items-center justify-center gap-0.5 py-1 text-[11px] font-medium',
              pathname.startsWith('/inventory') ||
                pathname.startsWith('/master/items') ||
                pathname.startsWith('/master/units')
                ? 'text-blue-600'
                : 'text-slate-500',
            )}
          >
            {isBarrackPic ? <Car className="h-4.5 w-4.5" /> : <Boxes className="h-4.5 w-4.5" />}
            <span>{isBarrackPic ? 'Unit' : 'Stok'}</span>
          </Link>

          <div className="flex flex-col items-center justify-center">
            {hasAnyPermission(['inventory:read']) && !isBarrackPic ? (
              <button
                type="button"
                onClick={() => setQuickScanOpen(true)}
                aria-label="Scan Barcode"
                className="flex h-10 w-10 items-center justify-center rounded-full bg-blue-600 text-white active:bg-blue-700 cursor-pointer"
              >
                <ScanBarcode className="h-5 w-5" />
              </button>
            ) : (
              <Link
                href="/workshop"
                aria-label="Work Order"
                className="flex h-10 w-10 items-center justify-center rounded-full bg-blue-600 text-white active:bg-blue-700"
              >
                <Wrench className="h-5 w-5" />
              </Link>
            )}
          </div>

          {user?.role?.code === 'MECHANIC' || isBarrackPic || !hasAnyPermission(['receiving:read']) ? (
            <Link
              href={hasAnyPermission(['workshop:read']) ? '/workshop' : '/purchasing'}
              className={cn(
                'relative flex flex-col items-center justify-center gap-0.5 py-1 text-[11px] font-medium',
                pathname.startsWith('/workshop') || pathname.startsWith('/purchasing')
                  ? 'text-blue-600'
                  : 'text-slate-500',
              )}
            >
              <span className="relative">
                {hasAnyPermission(['workshop:read']) ? (
                  <Wrench className="h-4.5 w-4.5" />
                ) : (
                  <ShoppingCart className="h-4.5 w-4.5" />
                )}
                {taskBadges.workshop > 0 && hasAnyPermission(['workshop:read']) ? (
                  <span className="absolute -right-2 -top-1 flex h-3.5 min-w-3.5 items-center justify-center rounded-full bg-rose-600 px-1 text-[9px] font-medium text-white">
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
                'relative flex flex-col items-center justify-center gap-0.5 py-1 text-[11px] font-medium',
                pathname.startsWith('/receiving') ? 'text-blue-600' : 'text-slate-500',
              )}
            >
              <span className="relative">
                <PackageCheck className="h-4.5 w-4.5" />
                {taskBadges.receiving > 0 ? (
                  <span className="absolute -right-2 -top-1 flex h-3.5 min-w-3.5 items-center justify-center rounded-full bg-rose-600 px-1 text-[9px] font-medium text-white">
                    {taskBadges.receiving}
                  </span>
                ) : null}
              </span>
              <span>GRN</span>
            </Link>
          )}

          <button
            type="button"
            onClick={() => setMobileOpen(true)}
            className="relative flex flex-col items-center justify-center gap-0.5 py-1 text-[11px] font-medium text-slate-500 cursor-pointer"
          >
            <span className="relative">
              <Menu className="h-4.5 w-4.5" />
              {(myTasksQuery.data?.totalPending ?? 0) > 0 ? (
                <span className="absolute -right-1 -top-0.5 h-2 w-2 rounded-full bg-rose-600" />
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
