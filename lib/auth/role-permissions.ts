import { BUILTIN_ROLES, PERMISSIONS, type BuiltinRoleCode, type PermissionCode } from './permission-codes'

export const BUILTIN_ROLE_PERMISSION_MATRIX: Record<BuiltinRoleCode, readonly PermissionCode[]> = {
  SUPER_ADMIN: Object.values(PERMISSIONS),
  ADMIN: [
    PERMISSIONS.dashboardView,
    PERMISSIONS.posView,
    PERMISSIONS.posSearch,
    PERMISSIONS.ordersView,
    PERMISSIONS.ordersSearch,
    PERMISSIONS.productsView,
    PERMISSIONS.productsCreate,
    PERMISSIONS.productsUpdate,
    PERMISSIONS.productsDelete,
    PERMISSIONS.inventoryView,
    PERMISSIONS.inventoryAdjust,
    PERMISSIONS.transfersView,
    PERMISSIONS.transfersCreate,
    PERMISSIONS.transfersDispatch,
    PERMISSIONS.transfersReceive,
    PERMISSIONS.transfersCancel,
    PERMISSIONS.catalogView,
    PERMISSIONS.catalogCreate,
    PERMISSIONS.catalogUpdate,
    PERMISSIONS.catalogDelete,
    PERMISSIONS.purchasingView,
    PERMISSIONS.purchasingCreate,
    PERMISSIONS.purchasingUpdate,
    PERMISSIONS.purchasingApprove,
    PERMISSIONS.purchasingReceive,
    PERMISSIONS.reportsView,
  ],
  CASHIER: [
    PERMISSIONS.dashboardView,
    PERMISSIONS.posView,
    PERMISSIONS.posSearch,
    PERMISSIONS.posCheckout,
    PERMISSIONS.posCancel,
    PERMISSIONS.ordersView,
    PERMISSIONS.productsView,
    PERMISSIONS.inventoryView,
    PERMISSIONS.transfersView,
    PERMISSIONS.catalogView,
    PERMISSIONS.reportsView,
  ],
  BARISTA: [
    PERMISSIONS.ordersView,
    PERMISSIONS.ordersSearch,
    PERMISSIONS.ordersUpdate,
  ],
  MANAGER: [
    PERMISSIONS.dashboardView,
    PERMISSIONS.posView,
    PERMISSIONS.posSearch,
    PERMISSIONS.ordersView,
    PERMISSIONS.productsView,
    PERMISSIONS.inventoryView,
    PERMISSIONS.transfersView,
    PERMISSIONS.purchasingView,
    PERMISSIONS.reportsView,
  ],
}

function getBuiltinRoleCode(role: string): BuiltinRoleCode | null {
  const normalizedRole = role.trim().toLocaleLowerCase('id-ID')
  return (Object.entries(BUILTIN_ROLES) as [BuiltinRoleCode, string][]).find(([code, name]) =>
    code.toLocaleLowerCase('id-ID') === normalizedRole || name.toLocaleLowerCase('id-ID') === normalizedRole,
  )?.[0] ?? null
}

export function isSuperAdminRole(role: string): boolean {
  return getBuiltinRoleCode(role) === 'SUPER_ADMIN'
}

export function roleHasPermission(role: string, permission: PermissionCode): boolean {
  const roleCode = getBuiltinRoleCode(role)
  if (!roleCode) return false
  return BUILTIN_ROLE_PERMISSION_MATRIX[roleCode].includes(permission)
}

function getRoutePermissions(pathname: string): readonly PermissionCode[] | null {
  if (pathname === '/dashboard' || pathname.startsWith('/dashboard/')) return [PERMISSIONS.dashboardView]
  if (pathname === '/pos' || pathname.startsWith('/pos/')) return [PERMISSIONS.posView]
  if (pathname === '/orders' || pathname.startsWith('/orders/')) return [PERMISSIONS.ordersView]
  if (pathname === '/products' || pathname.startsWith('/products/')) {
    return [PERMISSIONS.productsView, PERMISSIONS.inventoryView]
  }
  if (pathname === '/inventory/transfers') {
    return [PERMISSIONS.productsView, PERMISSIONS.inventoryView, PERMISSIONS.transfersView]
  }
  if (pathname === '/inventory' || pathname.startsWith('/inventory/')) {
    return [PERMISSIONS.productsView, PERMISSIONS.inventoryView]
  }
  if (pathname === '/catalog' || pathname.startsWith('/catalog/')) return [PERMISSIONS.catalogView]
  if (pathname === '/purchases' || pathname.startsWith('/purchases/')) return [PERMISSIONS.purchasingView]
  if (pathname === '/reports' || pathname.startsWith('/reports/')) return [PERMISSIONS.reportsView]
  if (pathname === '/users' || pathname.startsWith('/users/')) return [PERMISSIONS.usersView]
  return null
}

export function roleCanAccessRoute(role: string, pathname: string): boolean {
  if (getBuiltinRoleCode(role) === 'SUPER_ADMIN') return true
  const requiredPermissions = getRoutePermissions(pathname)
  return Boolean(requiredPermissions?.every(permission => roleHasPermission(role, permission)))
}

export function getRoleHomePath(role: string): string {
  const candidates = ['/dashboard', '/orders', '/pos', '/inventory', '/catalog', '/purchases', '/reports', '/users']
  return candidates.find(pathname => roleCanAccessRoute(role, pathname)) ?? '/login'
}
