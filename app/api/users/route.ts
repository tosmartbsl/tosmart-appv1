import { z } from 'zod'
import { ApiError } from '@/lib/api/errors'
import { handleApiRequest, apiSuccess } from '@/lib/api/response'
import { parseJsonBody } from '@/lib/api/validation'
import { assertSameOrigin } from '@/lib/auth/request'
import { hashPassword } from '@/lib/auth/password'
import { requirePermission } from '@/lib/auth/permissions'
import { PERMISSIONS, isBuiltinRoleCode } from '@/lib/auth/permission-codes'
import { getPrismaClient } from '@/lib/db/prisma'

const createUserSchema = z.object({
  name: z.string().trim().min(1).max(180),
  email: z.string().trim().email().max(254).transform((value) => value.toLowerCase()),
  roleCode: z.string().min(1).max(60).refine((value) => isBuiltinRoleCode(value) && value !== 'SUPER_ADMIN'),
  password: z.string().min(8).max(1024),
})

const LISTABLE_ROLES = ['SUPER_ADMIN', 'ADMIN', 'CASHIER', 'BARISTA', 'MANAGER']

export async function GET(request: Request): Promise<Response> {
  return handleApiRequest(async () => {
    const actor = await requirePermission(PERMISSIONS.usersView)
    const url = new URL(request.url)
    const query = (url.searchParams.get('q') ?? '').trim().slice(0, 120)
    const status = url.searchParams.get('status')
    const requestedPage = Math.max(1, Number.parseInt(url.searchParams.get('page') ?? '1', 10) || 1)
    const page = requestedPage
    const pageSize = Math.min(100, Math.max(1, Number.parseInt(url.searchParams.get('pageSize') ?? '50', 10) || 50))
    const searchFilter = query ? {
      OR: [
        { name: { contains: query, mode: 'insensitive' as const } },
        { email: { contains: query, mode: 'insensitive' as const } },
        { roleAssignments: { some: { revokedAt: null, role: { name: { contains: query, mode: 'insensitive' as const } } } } },
      ],
    } : {}
    const where = {
      storeId: actor.storeId,
      ...(status === 'active' ? { isActive: true } : status === 'inactive' ? { isActive: false } : {}),
      ...searchFilter,
    }
    const prisma = getPrismaClient()
    const summaryWhere = { storeId: actor.storeId, ...searchFilter }
    const [total, activeTotal, adminTotal, filteredTotal, users] = await prisma.$transaction([
      prisma.user.count({ where: summaryWhere }),
      prisma.user.count({ where: { ...summaryWhere, isActive: true } }),
      prisma.userRole.count({ where: { storeId: actor.storeId, revokedAt: null, role: { code: { in: ['SUPER_ADMIN', 'ADMIN'] } }, user: { storeId: actor.storeId, isActive: true, ...(query ? { OR: [{ name: { contains: query, mode: 'insensitive' as const } }, { email: { contains: query, mode: 'insensitive' as const } }, { roleAssignments: { some: { revokedAt: null, role: { name: { contains: query, mode: 'insensitive' as const } } } } }] } : {}) } } }),
      prisma.user.count({ where }),
      prisma.user.findMany({
        where,
        orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
        skip: (requestedPage - 1) * pageSize,
        take: pageSize,
        select: {
          id: true,
          name: true,
          email: true,
          isActive: true,
          createdAt: true,
          roleAssignments: {
            where: { revokedAt: null, role: { code: { in: LISTABLE_ROLES } } },
            orderBy: { assignedAt: 'asc' },
            take: 1,
            select: { role: { select: { code: true, name: true } } },
          },
        },
      }),
    ])

    return apiSuccess({
      users: users.map(({ roleAssignments, ...user }) => ({
        ...user,
        roleCode: roleAssignments[0]?.role.code ?? null,
        role: roleAssignments[0]?.role.name ?? 'Tanpa peran',
      })),
      page,
      pageSize,
      total,
      activeTotal,
      adminTotal,
      filteredTotal,
      pages: Math.max(1, Math.ceil(filteredTotal / pageSize)),
    })
  })
}

export async function POST(request: Request): Promise<Response> {
  return handleApiRequest(async () => {
    assertSameOrigin(request)
    const actor = await requirePermission(PERMISSIONS.usersCreate)
    const input = await parseJsonBody(request, createUserSchema)
    const prisma = getPrismaClient()
    const role = await prisma.role.findUnique({ where: { code: input.roleCode }, select: { id: true, code: true } })
    if (!role || role.code === 'SUPER_ADMIN') throw new ApiError(400, 'INVALID_ROLE', 'The selected role is not available.')

    const existing = await prisma.user.findUnique({
      where: { storeId_email: { storeId: actor.storeId, email: input.email } },
      select: { id: true },
    })
    if (existing) throw new ApiError(409, 'EMAIL_IN_USE', 'A user with this email already exists in the store.')

    const passwordHash = await hashPassword(input.password)
    try {
      const user = await prisma.$transaction(async (tx) => {
        const created = await tx.user.create({
          data: { storeId: actor.storeId, name: input.name, email: input.email, passwordHash, createdByUserId: actor.id },
          select: { id: true, name: true, email: true, isActive: true, createdAt: true },
        })
        await tx.userRole.create({ data: { storeId: actor.storeId, userId: created.id, roleId: role.id, assignedByUserId: actor.id } })
        await tx.auditLog.create({
          data: {
            storeId: actor.storeId,
            actorUserId: actor.id,
            action: 'user.create',
            entityType: 'user',
            entityId: created.id,
            afterData: { name: created.name, email: created.email, roleCode: role.code, isActive: created.isActive },
          },
        })
        return created
      })
      return apiSuccess({ ...user, roleCode: role.code }, 201)
    } catch (error) {
      if (typeof error === 'object' && error !== null && 'code' in error && error.code === 'P2002') {
        throw new ApiError(409, 'EMAIL_IN_USE', 'A user with this email already exists in the store.')
      }
      throw error
    }
  })
}
