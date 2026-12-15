'use client';

import * as React from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import {
  BarChart3,
  Bell,
  Boxes,
  Building2,
  Car,
  ClipboardCheck,
  ClipboardList,
  FileSpreadsheet,
  History,
  LayoutDashboard,
  LogOut,
  Menu,
  Package,
  PackageCheck,
  ReceiptText,
  ScanBarcode,
  ShieldAlert,
  ShieldCheck,
  ShoppingCart,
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

interface NavGroup {
  title: string;
  items: NavItem[];
}

const NAV_GROUPS: NavGroup[] = [
  {
    title: 'Utama',
    items: [
      {
        label: 'Ringkasan Gudang',
        href: '/',
        icon: LayoutDashboard,
      },
      {
        label: 'Saldo & Kartu Stok',
        href: '/inventory',
        icon: Boxes,
        permissions: ['inventory:read'],
      },
      {
        label: 'Laporan & Discrepancy',
        href: '/reports',
        icon: BarChart3,
        permissions: ['inventory:read'],
      },
    ],
  },
  {
    title: 'Operasional Gudang',
    items: [
      {
        label: 'Purchasing & Bea Cukai',
        href: '/purchasing',
        icon: ShoppingCart,
        permissions: ['purchasing:read'],
      },
      {
        label: 'Receiving & Inspeksi GRN',
        href: '/receiving',
        icon: PackageCheck,
        permissions: ['receiving:read'],
      },
      {
        label: 'Stocktake (Audit Fisik)',
        href: '/stocktake',
        icon: ClipboardList,
        permissions: ['stocktake:read'],
      },
      {
        label: 'Outbound (SO & DO)',
        href: '/outbound',
        icon: Truck,
        permissions: ['outbound:read'],
      },
      {
        label: 'Workshop & Work Order',
        href: '/workshop',
        icon: Wrench,
        permissions: ['workshop:read'],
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
    title: 'Master Data',
    items: [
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
    title: 'Pengaturan & RBAC',
    items: [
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
  const [quickScanOpen, setQuickScanOpen] = React.useState(false);
  const [notifOpen, setNotifOpen] = React.useState(false);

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

  React.useEffect(() => {
    setMobileOpen(false);
  }, [pathname]);

  const visibleGroups = React.useMemo(() => {
    return NAV_GROUPS.map((group) => ({
      ...group,
      items: group.items.filter((item) =>
        item.permissions ? hasAnyPermission(item.permissions) : true,
      ),
    })).filter((group) => group.items.length > 0);
  }, [hasAnyPermission]);

  const isRouteAuthorized = React.useMemo(
    () => canAccessPath(pathname, hasAnyPermission),
    [pathname, hasAnyPermission],
  );

  const activeNavLabel = React.useMemo(() => {
    for (const group of NAV_GROUPS) {
      const found = group.items.find((item) =>
        item.href === '/' ? pathname === '/' : pathname.startsWith(item.href),
      );
      if (found) return { group: group.title, label: found.label };
    }
    return { group: 'WMS MTI', label: 'Modul' };
  }, [pathname]);

  const userInitials = React.useMemo(() => {
    const name = user?.fullName?.trim();
    if (!name) return 'OP';
    const parts = name.split(/\s+/);
    return (parts[0]?.[0] ?? '') + (parts[1]?.[0] ?? parts[0]?.[1] ?? '');
  }, [user?.fullName]);

  const sidebarContent = (
    <div className="flex h-full flex-col border-r border-slate-200/90 bg-white text-slate-800">
      {/* Brand Header */}
      <div className="flex h-16 shrink-0 items-center justify-between border-b border-slate-100 px-5">
        <Link href="/" className="flex items-center gap-2.5">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-gradient-to-br from-orange-500 to-red-600 text-[11px] font-extrabold tracking-wider text-white shadow-sm">
            MTI
          </div>
          <div className="leading-tight">
            <p className="text-[14px] font-extrabold tracking-tight text-slate-900">WMS MTI</p>
            <p className="text-[10px] font-medium text-slate-500">Gudang &amp; Bengkel</p>
          </div>
        </Link>
        <button
          type="button"
          onClick={() => setMobileOpen(false)}
          className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 lg:hidden cursor-pointer"
          aria-label="Tutup menu"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {/* Scrollable Navigation (independent from main content) */}
      <nav className="flex-1 space-y-5 overflow-y-auto px-3.5 py-4">
        {visibleGroups.map((group) => (
          <div key={group.title}>
            <p className="mb-2 px-3 text-[10px] font-bold uppercase tracking-[0.08em] text-slate-400">
              {group.title}
            </p>
            <div className="space-y-1">
              {group.items.map((item) => {
                const Icon = item.icon;
                const isActive =
                  item.href === '/' ? pathname === '/' : pathname.startsWith(item.href);
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    className={cn(
                      'group flex min-h-[38px] items-center gap-3 rounded-xl px-3 py-2 text-[13px] transition-all',
                      isActive
                        ? 'bg-orange-50 font-semibold text-orange-600 shadow-[inset_0_0_0_1px_rgba(234,88,12,0.16)]'
                        : 'font-medium text-slate-600 hover:bg-slate-100/80 hover:text-slate-900',
                    )}
                  >
                    <Icon
                      className={cn(
                        'h-4 w-4 shrink-0 transition-colors',
                        isActive ? 'text-orange-500' : 'text-slate-400 group-hover:text-slate-700',
                      )}
                    />
                    <span className="truncate">{item.label}</span>
                  </Link>
                );
              })}
            </div>
          </div>
        ))}
      </nav>

      {/* Fixed Sidebar User Footer */}
      <div className="shrink-0 border-t border-slate-100 p-3.5">
        <div className="rounded-xl border border-slate-200/80 bg-slate-50/70 p-3">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-slate-900 text-[11px] font-semibold uppercase text-white">
              {userInitials}
            </div>
            <div className="min-w-0 flex-1">
              <p className="truncate text-xs font-semibold text-slate-900">
                {user?.fullName || '-'}
              </p>
              <p className="truncate text-[11px] text-slate-500">{user?.email || '-'}</p>
            </div>
          </div>
          <div className="mt-2.5 flex items-center justify-between gap-2 border-t border-slate-200/70 pt-2">
            <span className="inline-flex items-center rounded-full bg-orange-50 px-2 py-0.5 text-[10px] font-semibold text-orange-700 ring-1 ring-inset ring-orange-600/15">
              {user?.role?.name || user?.role?.code || 'User'}
            </span>
            <button
              type="button"
              onClick={logout}
              className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-medium text-slate-600 transition-colors hover:bg-slate-200/70 hover:text-slate-900 cursor-pointer"
            >
              <LogOut className="h-3 w-3" />
              Keluar
            </button>
          </div>
        </div>
      </div>
    </div>
  );

  return (
    <div className="flex h-screen w-full overflow-hidden bg-[#f8f9fa]">
      {/* Desktop Docked Sidebar (Independent Scroll) */}
      <aside className="hidden h-full w-64 shrink-0 lg:block">{sidebarContent}</aside>

      {/* Mobile / Tablet Drawer */}
      {mobileOpen ? (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-slate-900/40 backdrop-blur-[2px]"
            onClick={() => setMobileOpen(false)}
          />
          <aside className="relative z-10 h-full w-64 max-w-[85vw] shadow-2xl">
            {sidebarContent}
          </aside>
        </div>
      ) : null}

      {/* Right Column: Fixed Topbar + Independently Scrollable Main */}
      <div className="flex h-full min-w-0 flex-1 flex-col overflow-hidden">
        <header className="z-30 flex h-14 shrink-0 items-center justify-between border-b border-slate-200/80 bg-white/95 px-3.5 backdrop-blur-md lg:h-16 lg:px-7">
          {/* Mobile Brand + Active Title */}
          <div className="flex min-w-0 items-center gap-2.5 lg:hidden">
            <Link href="/" className="flex shrink-0 items-center gap-2">
              <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-gradient-to-br from-orange-500 to-red-600 text-[10px] font-extrabold tracking-wider text-white shadow-sm">
                MTI
              </div>
            </Link>
            <div className="min-w-0 leading-tight">
              <p className="truncate text-[13px] font-bold tracking-tight text-slate-900">
                {activeNavLabel.label}
              </p>
              <p className="truncate text-[10px] font-medium text-orange-600">
                {activeNavLabel.group}
              </p>
            </div>
          </div>

          {/* Desktop Breadcrumb */}
          <div className="hidden items-center gap-3 lg:flex">
            <div className="flex items-center gap-2 text-sm">
              <Link
                href="/"
                className="font-semibold text-orange-500 hover:text-orange-600"
              >
                Dasbor
              </Link>
              <span className="text-slate-300">&rsaquo;</span>
              <span className="font-medium text-slate-400">
                {activeNavLabel.group}
              </span>
              <span className="text-slate-300">&rsaquo;</span>
              <span className="font-bold tracking-tight text-slate-900">
                {activeNavLabel.label}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2 lg:gap-2.5">
            {hasAnyPermission(['inventory:read']) ? (
              <Button
                variant="outline"
                size="sm"
                onClick={() => setQuickScanOpen(true)}
                className="hidden rounded-xl border-slate-200 bg-slate-50/80 text-slate-700 hover:border-orange-200 hover:bg-orange-50 hover:text-orange-700 lg:inline-flex"
              >
                <ScanBarcode className="h-4 w-4 text-orange-500" />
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
                  <span className="absolute -right-1 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-gradient-to-r from-orange-500 to-red-500 px-1 text-[10px] font-bold text-white ring-2 ring-white">
                    {notifications.length}
                  </span>
                ) : null}
              </Button>

              {notifOpen ? (
                <div className="absolute right-0 top-11 z-50 w-80 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xl shadow-slate-900/10">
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
                          className="block px-4 py-3 transition-colors hover:bg-orange-50/50"
                        >
                          <p
                            className={`text-xs font-semibold ${
                              n.severity === 'danger'
                                ? 'text-rose-700'
                                : n.severity === 'warning'
                                  ? 'text-amber-700'
                                  : 'text-orange-700'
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

        {/* Dedicated Mobile Bottom App Navigation Bar (hidden on PC) */}
        <nav
          aria-label="Navigasi bawah mobile"
          className="fixed inset-x-0 bottom-0 z-40 grid grid-cols-5 items-end border-t border-slate-200/90 bg-white/95 px-2 pb-[max(0.5rem,env(safe-area-inset-bottom))] pt-1.5 backdrop-blur-md shadow-[0_-4px_20px_rgba(15,23,42,0.06)] lg:hidden"
        >
          <Link
            href="/"
            className={cn(
              'flex flex-col items-center justify-center gap-0.5 py-1 text-[10px] font-semibold transition-colors',
              pathname === '/' ? 'text-orange-600' : 'text-slate-500',
            )}
          >
            <LayoutDashboard className="h-5 w-5" />
            <span>Dasbor</span>
          </Link>

          <Link
            href={hasAnyPermission(['inventory:read']) ? '/inventory' : '/master/items'}
            className={cn(
              'flex flex-col items-center justify-center gap-0.5 py-1 text-[10px] font-semibold transition-colors',
              pathname.startsWith('/inventory') || pathname.startsWith('/master/items')
                ? 'text-orange-600'
                : 'text-slate-500',
            )}
          >
            <Boxes className="h-5 w-5" />
            <span>Stok</span>
          </Link>

          {/* Floating Center Scan FAB */}
          <div className="flex flex-col items-center justify-center">
            <button
              type="button"
              onClick={() => {
                if (hasAnyPermission(['inventory:read'])) {
                  setQuickScanOpen(true);
                } else {
                  setMobileOpen(true);
                }
              }}
              aria-label="Quick Scan Barcode"
              className="-mt-6 flex h-13 w-13 items-center justify-center rounded-full bg-gradient-to-br from-orange-500 to-red-500 text-white shadow-lg shadow-orange-500/35 ring-4 ring-white active:scale-95 transition-transform cursor-pointer"
            >
              <ScanBarcode className="h-6 w-6" />
            </button>
            <span className="mt-0.5 text-[10px] font-bold text-orange-600">Scan</span>
          </div>

          <Link
            href={hasAnyPermission(['receiving:read']) ? '/receiving' : '/purchasing'}
            className={cn(
              'flex flex-col items-center justify-center gap-0.5 py-1 text-[10px] font-semibold transition-colors',
              pathname.startsWith('/receiving') || pathname.startsWith('/purchasing')
                ? 'text-orange-600'
                : 'text-slate-500',
            )}
          >
            <PackageCheck className="h-5 w-5" />
            <span>Masuk</span>
          </Link>

          <button
            type="button"
            onClick={() => setMobileOpen(true)}
            className="flex flex-col items-center justify-center gap-0.5 py-1 text-[10px] font-semibold text-slate-500 active:text-orange-600 cursor-pointer"
          >
            <Menu className="h-5 w-5" />
            <span>Menu</span>
          </button>
        </nav>
      </div>
      <QuickScanModal open={quickScanOpen} onOpenChange={setQuickScanOpen} />
    </div>
  );
}
