import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { PrismaClient } from '../../generated/prisma/client'
import { provisionInitialSuperAdmin } from '../../lib/auth/provision-super-admin'
import { verifyPassword } from '../../lib/auth/password'

type State = {
  role: { id: string; isSystem: boolean } | null
  user: { id: string; storeId: string; email: string; passwordHash: string; isActive: boolean } | null
  activeSuperAdmin: boolean
  permissionIds: string[]
  assignedPermissionIds: string[]
  storeAvailable: boolean
  storeCount: number
  storeCreated: boolean
  lockAcquisitions: number
}

function createPrismaFake(options: { storeAvailable?: boolean; existingEmail?: string; storeCount?: number } = {}) {
  const state: State = {
    role: null,
    user: options.existingEmail
      ? { id: 'existing-user', storeId: 'store-1', email: options.existingEmail, passwordHash: 'existing-hash', isActive: false }
      : null,
    activeSuperAdmin: false,
    permissionIds: ['perm-1', 'perm-2'],
    assignedPermissionIds: [],
    storeAvailable: options.storeAvailable ?? true,
    storeCount: options.storeCount ?? 1,
    storeCreated: false,
    lockAcquisitions: 0,
  }
  let transactionTail = Promise.resolve()

  const tx = {
    $executeRaw: async () => {
      state.lockAcquisitions += 1
      return 1
    },
    role: {
      findUnique: async () => state.role,
      create: async ({ data }: { data: { code: string; name: string; isSystem: boolean } }) => {
        state.role = { id: 'role-super-admin', isSystem: data.isSystem }
        return state.role
      },
    },
    userRole: {
      findFirst: async () => state.activeSuperAdmin ? { id: 'active-assignment' } : null,
      create: async () => {
        state.activeSuperAdmin = true
        return { id: 'assignment-1' }
      },
    },
    store: {
      findUnique: async () => state.storeAvailable ? { id: state.storeCreated ? 'store-created' : 'store-1', isActive: true } : null,
      count: async () => state.storeCount,
      create: async () => {
        state.storeCreated = true
        state.storeAvailable = true
        state.storeCount += 1
        return { id: 'store-created', isActive: true }
      },
    },
    user: {
      findUnique: async () => state.user ? { id: state.user.id } : null,
      create: async ({ data }: { data: { storeId: string; email: string; passwordHash: string } }) => {
        state.user = { id: 'new-user', ...data, isActive: true }
        return { id: state.user.id }
      },
    },
    permission: {
      findMany: async () => state.permissionIds.map((id) => ({ id })),
    },
    rolePermission: {
      createMany: async ({ data }: { data: Array<{ permissionId: string }> }) => {
        state.assignedPermissionIds = data.map(({ permissionId }) => permissionId)
        return { count: data.length }
      },
    },
  }

  const prisma = {
    $transaction: async (callback: (client: typeof tx) => Promise<unknown>) => {
      const previous = transactionTail
      let release = () => {}
      transactionTail = new Promise<void>((resolve) => { release = resolve })
      await previous
      try {
        return await callback(tx)
      } finally {
        release()
      }
    },
  } as unknown as PrismaClient

  return { prisma, state }
}

const input = { storeCode: 'toko01', email: 'owner@example.com', password: 'Strong-password-2026' }

test('creates the first Super Admin, assigns all configured permissions and stores scrypt only', async () => {
  const { prisma, state } = createPrismaFake()
  await provisionInitialSuperAdmin(prisma, input)

  assert.equal(state.user?.email, 'owner@example.com')
  assert.ok(state.user?.passwordHash.startsWith('scrypt$'))
  assert.notEqual(state.user?.passwordHash, input.password)
  assert.equal(await verifyPassword(input.password, state.user!.passwordHash), true)
  assert.deepEqual(state.assignedPermissionIds, state.permissionIds)
  assert.equal(state.activeSuperAdmin, true)
  assert.equal(state.lockAcquisitions, 1)
})

test('creates the first store and Super Admin together when the database has no stores', async () => {
  const { prisma, state } = createPrismaFake({ storeAvailable: false, storeCount: 0 })
  await provisionInitialSuperAdmin(prisma, { ...input, storeName: 'Toko Pertama', name: 'Pemilik Tosmart' })

  assert.equal(state.storeCreated, true)
  assert.equal(state.user?.email, input.email)
  assert.equal(state.activeSuperAdmin, true)
})

test('rejects the second provisioning attempt', async () => {
  const { prisma } = createPrismaFake()
  await provisionInitialSuperAdmin(prisma, input)
  await assert.rejects(
    () => provisionInitialSuperAdmin(prisma, { ...input, email: 'second@example.com' }),
    /Super Admin has already been provisioned/,
  )
})

test('rejects an invalid or inactive store without creating an account', async () => {
  const { prisma, state } = createPrismaFake({ storeAvailable: false })
  await assert.rejects(() => provisionInitialSuperAdmin(prisma, input), /store code is invalid or inactive/)
  assert.equal(state.user, null)
})

test('rejects an email already used by an account in the selected store', async () => {
  const { prisma, state } = createPrismaFake({ existingEmail: input.email })
  await assert.rejects(() => provisionInitialSuperAdmin(prisma, input), /already uses this email/)
  assert.equal(state.activeSuperAdmin, false)
})

test('serializes concurrent initial provisioning attempts under one transaction lock', async () => {
  const { prisma, state } = createPrismaFake()
  const attempts = await Promise.allSettled([
    provisionInitialSuperAdmin(prisma, input),
    provisionInitialSuperAdmin(prisma, { ...input, email: 'second@example.com' }),
  ])

  assert.equal(attempts.filter((attempt) => attempt.status === 'fulfilled').length, 1)
  assert.equal(attempts.filter((attempt) => attempt.status === 'rejected').length, 1)
  assert.equal(state.lockAcquisitions, 2)
})

test('does not log the supplied store code, email or password', async () => {
  const { prisma } = createPrismaFake()
  const originalLog = console.log
  const originalWarn = console.warn
  const originalError = console.error
  const output: string[] = []
  console.log = (...values: unknown[]) => output.push(values.join(' '))
  console.warn = (...values: unknown[]) => output.push(values.join(' '))
  console.error = (...values: unknown[]) => output.push(values.join(' '))

  try {
    await provisionInitialSuperAdmin(prisma, input)
  } finally {
    console.log = originalLog
    console.warn = originalWarn
    console.error = originalError
  }

  const combined = output.join('\n')
  assert.equal(combined.includes(input.storeCode), false)
  assert.equal(combined.includes(input.email), false)
  assert.equal(combined.includes(input.password), false)
})
