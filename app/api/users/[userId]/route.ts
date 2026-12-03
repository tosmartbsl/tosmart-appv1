import { z } from 'zod'
import { ApiError } from '@/lib/api/errors'
import { handleApiRequest, apiSuccess } from '@/lib/api/response'
import { parseJsonBody } from '@/lib/api/validation'
import { assertSameOrigin } from '@/lib/auth/request'
import { hashPassword } from '@/lib/auth/password'
import { requirePermission } from '@/lib/auth/permissions'
import { PERMISSIONS, isBuiltinRoleCode } from '@/lib/auth/permission-codes'
import { getPrismaClient } from '@/lib/db/prisma'

const updateUserSchema = z.object({
  name: z.string().trim().min(1).max(180).optional(),
  email: z.string().trim().email().max(254).transform((value) => value.toLowerCase()).optional(),
  roleCode: z.string().min(1).max(60).refine((value) => isBuiltinRoleCode(value) && value !== 'SUPER_ADMIN').optional(),
  isActive: z.boolean().optional(),
  password: z.string().min(8).max(1024).optional(),
}).refine((value) => Object.values(value).some((field) => field !== undefined))

const ADMIN_LOCK_ID = BigInt('7326018114029337121')

export async function PATCH(request: Request, context: { params: Promise<{ userId: string }> }): Promise<Response> {
  return handleApiRequest(async () => {
    assertSameOrigin(request)
    const actor = await requirePermission(PERMISSIONS.usersUpdate)
    const { userId } = await context.params
    if (!z.string().uuid().safeParse(userId).success) throw new ApiError(400, 'INVALID_USER_ID', 'The user ID is invalid.')
    const input = await parseJsonBody(request, updateUserSchema)
    const prisma = getPrismaClient()

    const target = await prisma.user.findFirst({
      where: { id: userId, storeId: actor.storeId },
      select: { id: true, name: true, email: true, isActive: true, roleAssignments: { where: { revokedAt: null }, select: { role: { select: { code: true } } } } },
    })
    if (!target) throw new ApiError(404, 'USER_NOT_FOUND', 'The requested user was not found.')

    if (input.isActive !== undefined && input.isActive !== target.isActive) {
      await requirePermission(PERMISSIONS.usersDeactivate)
      if (userId === actor.id && input.isActive === false) {
        throw new ApiError(409, 'CANNOT_DEACTIVATE_SELF', 'You cannot deactivate the account currently in use.')
      }
    }
    const nextRole = input.roleCode ? await prisma.role.findUnique({ where: { code: input.roleCode }, select: { id: true, code: true } }) : null
    if (input.roleCode && (!nextRole || nextRole.code === 'SUPER_ADMIN')) {
      throw new ApiError(400, 'INVALID_ROLE', 'The selected role is not available.')
    }

    const isDemotingSuperAdmin = target.roleAssignments.some(({ role }) => role.code === 'SUPER_ADMIN') && nextRole !== null
    const isDeactivatingSuperAdmin = target.roleAssignments.some(({ role }) => role.code === 'SUPER_ADMIN') && input.isActive === false
    const passwordHash = input.password ? await hashPassword(input.password) : undefined

    let updated: { id: string; name: string; email: string; isActive: boolean; updatedAt: Date }
    try {
      updated = await prisma.$transaction(async (tx) => {
      if (isDemotingSuperAdmin || isDeactivatingSuperAdmin) {
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(${ADMIN_LOCK_ID}::bigint)`
        const activeSuperAdmins = await tx.userRole.count({
          where: {
            storeId: actor.storeId,
            revokedAt: null,
            role: { code: 'SUPER_ADMIN' },
            user: { isActive: true },
          },
        })
        if (activeSuperAdmins <= 1) throw new ApiError(409, 'LAST_SUPER_ADMIN', 'The last active Super Admin cannot be demoted or deactivated.')
      }

      const user = await tx.user.update({
        where: { storeId_id: { storeId: actor.storeId, id: userId } },
        data: {
          ...(input.name !== undefined ? { name: input.name } : {}),
          ...(input.email !== undefined ? { email: input.email } : {}),
          ...(input.isActive !== undefined ? { isActive: input.isActive } : {}),
          ...(passwordHash ? { passwordHash } : {}),
        },
        select: { id: true, name: true, email: true, isActive: true, updatedAt: true },
      })
      if (nextRole) {
        await tx.userRole.updateMany({ where: { storeId: actor.storeId, userId, revokedAt: null }, data: { revokedAt: new Date() } })
        await tx.userRole.create({ data: { storeId: actor.storeId, userId, roleId: nextRole.id, assignedByUserId: actor.id } })
      }
      if (passwordHash) {
        await tx.authSession.updateMany({ where: { storeId: actor.storeId, userId, revokedAt: null }, data: { revokedAt: new Date() } })
      }
      await tx.auditLog.create({
        data: {
          storeId: actor.storeId,
          actorUserId: actor.id,
          action: 'user.update',
          entityType: 'user',
          entityId: userId,
          beforeData: {
            name: target.name,
            email: target.email,
            roleCodes: target.roleAssignments.map(({ role }) => role.code),
            isActive: target.isActive,
          },
          afterData: {
            name: user.name,
            email: user.email,
            roleCode: nextRole?.code ?? target.roleAssignments[0]?.role.code ?? null,
            isActive: user.isActive,
            passwordReset: Boolean(passwordHash),
          },
        },
      })
      return user
      })
    } catch (error) {
      if (typeof error === 'object' && error !== null && 'code' in error && error.code === 'P2002') {
        throw new ApiError(409, 'EMAIL_IN_USE', 'A user with this email already exists in the store.')
      }
      throw error
    }

    return apiSuccess({ ...updated, ...(nextRole ? { roleCode: nextRole.code } : {}) })
  })
}
