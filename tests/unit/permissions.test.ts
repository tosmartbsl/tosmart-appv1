import assert from 'node:assert/strict'
import test from 'node:test'
import { BUILTIN_ROLES, PERMISSIONS, isBuiltinRoleCode } from '../../lib/auth/permission-codes'
import { BUILTIN_ROLE_PERMISSION_MATRIX, isSuperAdminRole, roleCanAccessRoute, roleHasPermission } from '../../lib/auth/role-permissions'

test('built-in roles and permission codes match the application contract', () => {
  assert.deepEqual(BUILTIN_ROLES, {
    SUPER_ADMIN: 'Super Admin',
    ADMIN: 'Admin',
    CASHIER: 'Kasir',
    BARISTA: 'Barista',
    MANAGER: 'Manajer',
  })
  assert.equal(new Set(Object.values(PERMISSIONS)).size, Object.keys(PERMISSIONS).length)
  assert.equal(isBuiltinRoleCode('CASHIER'), true)
  assert.equal(isBuiltinRoleCode('UNKNOWN'), false)
})

test('built-in role permissions match the requested access matrix', () => {
  assert.deepEqual(BUILTIN_ROLE_PERMISSION_MATRIX.ADMIN, [
    PERMISSIONS.dashboardView, PERMISSIONS.posView, PERMISSIONS.posSearch,
    PERMISSIONS.ordersView, PERMISSIONS.ordersSearch,
    PERMISSIONS.productsView, PERMISSIONS.productsCreate, PERMISSIONS.productsUpdate, PERMISSIONS.productsDelete,
    PERMISSIONS.inventoryView, PERMISSIONS.inventoryAdjust,
    PERMISSIONS.transfersView, PERMISSIONS.transfersCreate, PERMISSIONS.transfersDispatch, PERMISSIONS.transfersReceive, PERMISSIONS.transfersCancel,
    PERMISSIONS.catalogView, PERMISSIONS.catalogCreate, PERMISSIONS.catalogUpdate, PERMISSIONS.catalogDelete,
    PERMISSIONS.purchasingView, PERMISSIONS.purchasingCreate, PERMISSIONS.purchasingUpdate, PERMISSIONS.purchasingApprove, PERMISSIONS.purchasingReceive,
    PERMISSIONS.reportsView,
  ])
  assert.equal(roleHasPermission('Admin', PERMISSIONS.posSearch), true)
  assert.equal(roleHasPermission('Super Admin', PERMISSIONS.posCancel), true)
  assert.equal(roleHasPermission('Admin', PERMISSIONS.posCancel), false)
  assert.equal(roleHasPermission('Manajer', PERMISSIONS.posCancel), false)
  assert.equal(roleHasPermission('Admin', PERMISSIONS.posCancel), false)
  assert.equal(roleHasPermission('Kasir', PERMISSIONS.posCancel), false)
  assert.equal(roleHasPermission('Super Admin', PERMISSIONS.purchasingCancel), true)
  assert.equal(roleHasPermission('Admin', PERMISSIONS.purchasingCancel), false)
  assert.equal(roleHasPermission('Admin', PERMISSIONS.posCheckout), false)
  assert.equal(roleHasPermission('Kasir', PERMISSIONS.posCheckout), true)
  assert.equal(roleHasPermission('Kasir', PERMISSIONS.posCancel), true)
  assert.equal(roleHasPermission('Kasir', PERMISSIONS.reportsView), true)
  assert.equal(roleHasPermission('Kasir', PERMISSIONS.dashboardView), true)
  assert.equal(roleHasPermission('Kasir', PERMISSIONS.purchasingView), false)
  assert.equal(roleCanAccessRoute('Kasir', '/reports'), true)
  assert.equal(roleCanAccessRoute('Kasir', '/dashboard'), true)
  assert.equal(roleCanAccessRoute('Kasir', '/purchases'), false)
  assert.equal(roleHasPermission('Kasir', PERMISSIONS.ordersUpdate), false)
  assert.equal(roleHasPermission('Barista', PERMISSIONS.ordersUpdate), true)
  assert.equal(roleHasPermission('Manajer', PERMISSIONS.posView), true)
  assert.equal(roleHasPermission('Manajer', PERMISSIONS.posSearch), true)
  assert.equal(roleHasPermission('Manajer', PERMISSIONS.posCheckout), false)
  assert.equal(roleHasPermission('Manajer', PERMISSIONS.posCancel), false)
  assert.equal(roleCanAccessRoute('Manajer', '/pos'), true)
  assert.equal(roleCanAccessRoute('Barista', '/orders'), true)
  assert.equal(roleCanAccessRoute('Barista', '/dashboard'), false)
  assert.equal(roleCanAccessRoute('Manajer', '/purchases'), true)
  assert.equal(roleCanAccessRoute('Kasir', '/purchases'), false)
  assert.equal(roleCanAccessRoute('Admin', '/products'), true)
  assert.equal(roleCanAccessRoute('Kasir', '/products'), true)
  assert.equal(roleCanAccessRoute('Barista', '/products'), false)
  assert.equal(roleCanAccessRoute('Admin', '/users'), false)
  assert.equal(roleCanAccessRoute('Super Admin', '/employees'), true)
})

test('purchase deletion is exposed only to Super Admin role labels', () => {
  assert.equal(isSuperAdminRole('Super Admin'), true)
  assert.equal(isSuperAdminRole('SUPER_ADMIN'), true)
  assert.equal(isSuperAdminRole('Admin'), false)
  assert.equal(isSuperAdminRole('Manajer'), false)
  assert.equal(isSuperAdminRole('Kasir'), false)
  assert.equal(isSuperAdminRole('Barista'), false)
})
