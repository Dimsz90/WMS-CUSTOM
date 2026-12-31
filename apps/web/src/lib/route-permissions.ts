export interface RoutePermissionRule {
  path: string;
  permissions: string[];
}

/**
 * Single source of truth for route-level RBAC protection in the dashboard.
 * Any user whose role lacks at least one permission in `permissions`
 * will NOT see the menu item and will be blocked on direct URL access.
 */
export const ROUTE_PERMISSION_RULES: RoutePermissionRule[] = [
  { path: '/settings/audit-logs', permissions: ['rbac:read'] },
  { path: '/settings/approval-matrices', permissions: ['approval_matrix:read'] },
  { path: '/settings/roles', permissions: ['rbac:read'] },
  { path: '/settings/users', permissions: ['rbac:read'] },
  { path: '/master/import', permissions: ['master.item:create'] },
  { path: '/master/units', permissions: ['master.item:read'] },
  { path: '/master/partners', permissions: ['master.vendor:read', 'master.customer:create'] },
  { path: '/master/warehouses', permissions: ['master.warehouse:create', 'master.warehouse:update'] },
  { path: '/master/items', permissions: ['master.item:read'] },
  { path: '/reports', permissions: ['inventory:read'] },
  { path: '/finance/invoices', permissions: ['finance.invoice:read'] },
  { path: '/workshop/kitting', permissions: ['inventory:read', 'master.item:read'] },
  { path: '/workshop', permissions: ['workshop:read'] },
  { path: '/outbound/picking', permissions: ['workshop:read', 'outbound:read', 'inventory:read'] },
  { path: '/outbound/create', permissions: ['outbound:create'] },
  { path: '/outbound/return', permissions: ['outbound:create'] },
  { path: '/outbound/list', permissions: ['outbound:read'] },
  { path: '/outbound', permissions: ['outbound:read'] },
  { path: '/stocktake', permissions: ['stocktake:read'] },
  { path: '/handheld', permissions: ['inventory:read', 'receiving:read', 'stocktake:read', 'workshop:read'] },
  { path: '/inbound/asn', permissions: ['receiving:read'] },
  { path: '/inbound/return', permissions: ['receiving:create'] },
  { path: '/inbound/list', permissions: ['receiving:read'] },
  { path: '/receiving', permissions: ['receiving:read'] },
  { path: '/purchasing/replenishment', permissions: ['purchasing:read'] },
  { path: '/purchasing/rma', permissions: ['purchasing:read'] },
  { path: '/purchasing', permissions: ['purchasing:read'] },
  { path: '/inventory', permissions: ['inventory:read'] },
  { path: '/', permissions: [] },
];

export function getRequiredPermissionsForPath(pathname: string): string[] {
  const normalized = pathname === '/' ? '/' : pathname.replace(/\/+$/, '');
  const matched = ROUTE_PERMISSION_RULES.find((rule) =>
    rule.path === '/'
      ? normalized === '/'
      : normalized === rule.path || normalized.startsWith(`${rule.path}/`),
  );

  // Fail-closed for any unknown dashboard route: require explicit SUPER_ADMIN / wildcard check
  if (!matched) {
    return ['__forbidden__'];
  }

  return matched.permissions;
}

export function canAccessPath(
  pathname: string,
  hasAnyPermission: (codes: string[]) => boolean,
): boolean {
  const required = getRequiredPermissionsForPath(pathname);
  if (required.length === 0) return true;
  return hasAnyPermission(required);
}

/**
 * Operational roles that land on `/handheld` by default on phone/small-tablet viewports (< 1024px).
 */
export const MOBILE_HANDHELD_DEFAULT_ROLES = ['WAREHOUSE_STAFF', 'MECHANIC'] as const;

export function isHandheldDefaultRole(roleCode?: string | null): boolean {
  if (!roleCode) return false;
  return (MOBILE_HANDHELD_DEFAULT_ROLES as readonly string[]).includes(roleCode);
}

export function shouldDefaultToHandheld(roleCode?: string | null): boolean {
  if (!isHandheldDefaultRole(roleCode)) return false;
  if (typeof window === 'undefined') return false;
  return window.matchMedia('(max-width: 1023px)').matches;
}
