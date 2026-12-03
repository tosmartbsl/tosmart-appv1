import { z } from 'zod'
import { PrismaClient } from '@/generated/prisma/client'
import { hashPassword } from './password'

const inputSchema = z.object({
  storeCode: z.string().trim().min(1).max(40).transform((value) => value.toUpperCase()),
  storeName: z.string().trim().min(1).max(160).optional(),
  name: z.string().trim().min(1).max(180).optional(),
  email: z.string().trim().email().max(254).transform((value) => value.toLowerCase()),
  password: z.string().min(8).max(1024),
})

const SUPER_ADMIN_CODE = 'SUPER_ADMIN'
const PROVISIONING_LOCK_ID = BigInt('7326018114029337121')

export class SuperAdminProvisioningError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'SuperAdminProvisioningError'
  }
}

export async function provisionInitialSuperAdmin(
  prisma: PrismaClient,
  rawInput: z.input<typeof inputSchema>,
): Promise<void> {
  const input = inputSchema.parse(rawInput)

  await prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(${PROVISIONING_LOCK_ID}::bigint)`

    const role = await tx.role.findUnique({
      where: { code: SUPER_ADMIN_CODE },
      select: { id: true, isSystem: true },
    })

    if (role) {
      const priorProvisioning = await tx.userRole.findFirst({
        where: { roleId: role.id },
        select: { id: true },
      })
      if (priorProvisioning) {
        throw new SuperAdminProvisioningError('A Super Admin has already been provisioned.')
      }
      if (!role.isSystem) {
        throw new SuperAdminProvisioningError('The SUPER_ADMIN role is not configured as a system role.')
      }
    }

    let store = await tx.store.findUnique({
      where: { code: input.storeCode },
      select: { id: true, isActive: true },
    })
    if (!store) {
      const existingStoreCount = await tx.store.count()
      if (existingStoreCount > 0 || !input.storeName) {
        throw new SuperAdminProvisioningError('The store code is invalid or inactive.')
      }
      store = await tx.store.create({
        data: { code: input.storeCode, name: input.storeName },
        select: { id: true, isActive: true },
      })
    }
    if (!store.isActive) {
      throw new SuperAdminProvisioningError('The store code is invalid or inactive.')
    }

    const existingAccount = await tx.user.findUnique({
      where: { storeId_email: { storeId: store.id, email: input.email } },
      select: { id: true },
    })
    if (existingAccount) {
      throw new SuperAdminProvisioningError('An account already uses this email for the selected store.')
    }

    const superAdminRole = role ?? await tx.role.create({
      data: { code: SUPER_ADMIN_CODE, name: 'Super Admin', isSystem: true },
      select: { id: true, isSystem: true },
    })
    const permissions = await tx.permission.findMany({ select: { id: true } })
    if (permissions.length === 0) {
      throw new SuperAdminProvisioningError('The RBAC permission catalog must be configured before provisioning.')
    }

    const passwordHash = await hashPassword(input.password)
    const user = await tx.user.create({
      data: {
        storeId: store.id,
        email: input.email,
        name: input.name ?? (input.email.split('@')[0].slice(0, 180) || 'Super Admin'),
        passwordHash,
      },
      select: { id: true },
    })

    await tx.rolePermission.createMany({
      data: permissions.map(({ id }) => ({ roleId: superAdminRole.id, permissionId: id })),
      skipDuplicates: true,
    })
    await tx.userRole.create({
      data: { storeId: store.id, userId: user.id, roleId: superAdminRole.id },
    })
  })
}
