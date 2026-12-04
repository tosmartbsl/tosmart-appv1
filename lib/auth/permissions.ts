import 'server-only'
import { ApiError } from '@/lib/api/errors'
import { getCurrentSession } from './server'
import { getPrismaClient } from '@/lib/db/prisma'
import type { PermissionCode } from './permission-codes'

export { BUILTIN_ROLES, PERMISSIONS, isBuiltinRoleCode } from './permission-codes'
export type { BuiltinRoleCode, PermissionCode } from './permission-codes'

export async function requireSuperAdmin() {
  const session = await getCurrentSession()
  if (!session) throw new ApiError(401, 'UNAUTHORIZED', 'Authentication is required.')

  const assignments = await getPrismaClient().userRole.findMany({
    where: { storeId: session.user.storeId, userId: session.user.id, revokedAt: null, role: { code: 'SUPER_ADMIN' } },
    select: { role: { select: { code: true } } },
  })
  if (!assignments.length) throw new ApiError(403, 'FORBIDDEN', 'Hanya Super Admin yang dapat membatalkan transaksi.')
  return session.user
}

export async function requirePermission(permission: PermissionCode) {
  const session = await getCurrentSession()
  if (!session) throw new ApiError(401, 'UNAUTHORIZED', 'Authentication is required.')

  const assignments = await getPrismaClient().userRole.findMany({
    where: { storeId: session.user.storeId, userId: session.user.id, revokedAt: null },
    select: {
      role: {
        select: {
          code: true,
          permissions: { select: { permission: { select: { code: true } } } },
        },
      },
    },
  })

  const hasSuperAdmin = assignments.some(({ role }) => role.code === 'SUPER_ADMIN')
  const hasPermission = assignments.some(({ role }) =>
    role.permissions.some(({ permission: assigned }) => assigned.code === permission),
  )

  if (!hasSuperAdmin && !hasPermission) {
    throw new ApiError(403, 'FORBIDDEN', 'You do not have permission to perform this action.')
  }

  return session.user
}
