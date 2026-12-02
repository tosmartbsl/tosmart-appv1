import assert from 'node:assert/strict'
import test from 'node:test'
import { BUILTIN_ROLES, PERMISSIONS, isBuiltinRoleCode } from '../../lib/auth/permission-codes'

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
