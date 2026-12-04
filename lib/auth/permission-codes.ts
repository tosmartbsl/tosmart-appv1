export const PERMISSIONS = {
  dashboardView: 'dashboard.view',
  posView: 'pos.view',
  posSearch: 'pos.search',
  posCheckout: 'pos.checkout',
  posCancel: 'pos.cancel',
  ordersView: 'orders.view',
  ordersSearch: 'orders.search',
  ordersUpdate: 'orders.update_fulfillment',
  productsView: 'products.view',
  productsCreate: 'products.create',
  productsUpdate: 'products.update',
  productsDelete: 'products.delete',
  inventoryView: 'inventory.view',
  inventoryAdjust: 'inventory.adjust',
  transfersView: 'transfers.view',
  transfersCreate: 'transfers.create',
  transfersDispatch: 'transfers.dispatch',
  transfersReceive: 'transfers.receive',
  transfersCancel: 'transfers.cancel',
  catalogView: 'catalog.view',
  catalogCreate: 'catalog.create',
  catalogUpdate: 'catalog.update',
  catalogDelete: 'catalog.delete',
  purchasingView: 'purchasing.view',
  purchasingCreate: 'purchasing.create',
  purchasingUpdate: 'purchasing.update',
  purchasingApprove: 'purchasing.approve',
  purchasingReceive: 'purchasing.receive',
  purchasingCancel: 'purchasing.cancel',
  reportsView: 'reports.view',
  usersView: 'users.view',
  usersCreate: 'users.create',
  usersUpdate: 'users.update',
  usersDeactivate: 'users.deactivate',
  customersView: 'customers.view',
  customersCreate: 'customers.create',
  customersUpdate: 'customers.update',
  cashSessionsView: 'cash_sessions.view',
  cashSessionsOpen: 'cash_sessions.open',
  cashSessionsClose: 'cash_sessions.close',
  expensesView: 'expenses.view',
  expensesCreate: 'expenses.create',
  expensesUpdate: 'expenses.update',
} as const

export type PermissionCode = (typeof PERMISSIONS)[keyof typeof PERMISSIONS]

export const BUILTIN_ROLES = {
  SUPER_ADMIN: 'Super Admin',
  ADMIN: 'Admin',
  CASHIER: 'Kasir',
  BARISTA: 'Barista',
  MANAGER: 'Manajer',
} as const

export type BuiltinRoleCode = keyof typeof BUILTIN_ROLES

export function isBuiltinRoleCode(value: string): value is BuiltinRoleCode {
  return Object.hasOwn(BUILTIN_ROLES, value)
}
