import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { createServer, type AddressInfo } from 'node:net'
import { test } from 'node:test'
import { PrismaPg } from '@prisma/adapter-pg'
import { PrismaClient } from '../../generated/prisma/client'
import {
  clearSuccessfulLogin,
  getLoginRateLimitKeys,
  LOGIN_IDENTITY_MAX_ATTEMPTS,
  LOGIN_IP_MAX_ATTEMPTS,
  LOGIN_LOCKOUT_MS,
  recordLoginAttempt,
} from '../../lib/auth/login-rate-limit'
import {
  LOGIN_RATE_LIMIT_CLEANUP_BATCH_SIZE,
  LOGIN_RATE_LIMIT_CLEANUP_LOCK_ID,
} from '../../lib/auth/login-rate-limit-cleanup'
import { PrismaLoginRateLimitStore } from '../../lib/auth/login-rate-limit-store'
import { SuperAdminProvisioningError, provisionInitialSuperAdmin } from '../../lib/auth/provision-super-admin'
import { verifyPassword } from '../../lib/auth/password'
import { assertDisposablePostgresUrl } from './postgres-test-database'

const databaseUrl = assertDisposablePostgresUrl(process.env.TEST_DATABASE_URL)
if (process.env.DATABASE_URL !== databaseUrl || process.env.DATABASE_URL_UNPOOLED !== databaseUrl) {
  throw new Error('The integration runner must set both Prisma URLs to TEST_DATABASE_URL.')
}

function createPrismaClient(): PrismaClient {
  return new PrismaClient({ adapter: new PrismaPg({ connectionString: databaseUrl, max: 1 }) })
}

const prismaA = createPrismaClient()
const prismaB = createPrismaClient()
const limiterA = new PrismaLoginRateLimitStore(prismaA)
const limiterB = new PrismaLoginRateLimitStore(prismaB)
const hmacSecret = databaseUrl
const suffix = randomUUID().replaceAll('-', '').slice(0, 12)
const storeCode = `IT_AUTH_${suffix.toUpperCase()}`
const email = `admin-${suffix}@example.test`
const password = `Disposable-${suffix}-Safe-Password!`
const permissionCodes = [`IT_AUTH_${suffix}_READ`, `IT_AUTH_${suffix}_WRITE`]
const usedLimiterKeys = new Set<string>()

async function attempt(
  store: PrismaLoginRateLimitStore,
  emailAddress: string,
  ip: string,
  now: Date,
) {
  const keys = getLoginRateLimitKeys(storeCode, emailAddress, ip, hmacSecret)
  usedLimiterKeys.add(keys.identityKey)
  usedLimiterKeys.add(keys.ipKey)
  return recordLoginAttempt(store, storeCode, emailAddress, ip, hmacSecret, now)
}

async function removeFixtures(
  storeId: string,
  permissionIds: string[],
  ownsSuperAdminRole: boolean,
): Promise<void> {
  const role = ownsSuperAdminRole
    ? await prismaA.role.findUnique({ where: { code: 'SUPER_ADMIN' }, select: { id: true } })
    : null

  await prismaA.$transaction(async (tx) => {
    if (role) {
      await tx.userRole.deleteMany({ where: { storeId, roleId: role.id } })
      await tx.rolePermission.deleteMany({ where: { roleId: role.id } })
    }
    await tx.authSession.deleteMany({ where: { storeId } })
    await tx.user.deleteMany({ where: { storeId } })
    if (role) await tx.role.deleteMany({ where: { id: role.id } })
    if (permissionIds.length > 0) {
      await tx.permission.deleteMany({ where: { id: { in: permissionIds } } })
    }
    await tx.store.deleteMany({ where: { id: storeId } })
    if (usedLimiterKeys.size > 0) {
      await tx.loginRateLimit.deleteMany({ where: { key: { in: [...usedLimiterKeys] } } })
    }
  })
}

test('PostgreSQL auth integration: provisioning, limiter concurrency, and bounded cleanup', async (t) => {
  let storeId: string | undefined
  let permissionIds: string[] = []
  let ownsSuperAdminRole = false

  try {
    await t.test('provisions exactly one Super Admin under concurrent attempts', async () => {
      assert.equal(
        await prismaA.role.findUnique({ where: { code: 'SUPER_ADMIN' } }),
        null,
        'Run this suite only against a fresh disposable database without a SUPER_ADMIN role.',
      )

      ownsSuperAdminRole = true
      const store = await prismaA.store.create({ data: { code: storeCode, name: 'Disposable auth test store' } })
      const testStoreId = store.id
      storeId = testStoreId
      const permissions = await prismaA.permission.createManyAndReturn({
        data: permissionCodes.map((code) => ({ code, module: 'integration-test', action: code.endsWith('READ') ? 'read' : 'write' })),
        select: { id: true },
      })
      permissionIds = permissions.map(({ id }) => id)
      assert.equal(permissionIds.length, permissionCodes.length)

      const input = { storeCode, email, password }
      const results = await Promise.allSettled([
        provisionInitialSuperAdmin(prismaA, input),
        provisionInitialSuperAdmin(prismaB, input),
      ])
      assert.equal(
        results.filter((result) => result.status === 'fulfilled').length,
        1,
        `Provisioning results: ${JSON.stringify(results.map((result) => result.status === 'rejected' ? String(result.reason) : 'fulfilled'))}`,
      )
      const rejected = results.filter((result): result is PromiseRejectedResult => result.status === 'rejected')
      assert.equal(rejected.length, 1)
      assert.ok(rejected[0].reason instanceof SuperAdminProvisioningError)

      const createdUser = await prismaA.user.findUnique({
        where: { storeId_email: { storeId: testStoreId, email } },
        select: { passwordHash: true },
      })
      assert.ok(createdUser)
      assert.notEqual(createdUser.passwordHash, password)
      assert.match(createdUser.passwordHash, /^scrypt\$/)
      assert.equal(await verifyPassword(password, createdUser.passwordHash), true)
      assert.equal(await prismaA.userRole.count({ where: { storeId: testStoreId } }), 1)
      const role = await prismaA.role.findUniqueOrThrow({ where: { code: 'SUPER_ADMIN' } })
      assert.equal(await prismaA.rolePermission.count({ where: { roleId: role.id } }), await prismaA.permission.count())
      await assert.rejects(
        provisionInitialSuperAdmin(prismaA, input),
        (error: unknown) => error instanceof SuperAdminProvisioningError,
      )
    })

    await t.test('enforces identity and IP limits across independent Prisma clients', async () => {
      const now = new Date('2026-12-02T12:00:00.000Z')
      let lastIdentityResult: { allowed: boolean; identityKey: string } | undefined
      for (let index = 0; index < LOGIN_IDENTITY_MAX_ATTEMPTS; index += 1) {
        lastIdentityResult = await attempt(limiterA, 'target@example.test', '192.0.2.10', now)
      }
      assert.equal(lastIdentityResult?.allowed, false)
      const identityBucket = await prismaA.loginRateLimit.findUnique({ where: { key: lastIdentityResult!.identityKey } })
      assert.equal(identityBucket?.attempts, LOGIN_IDENTITY_MAX_ATTEMPTS)
      assert.equal(identityBucket?.lockedUntil?.getTime(), now.getTime() + LOGIN_LOCKOUT_MS)

      const otherIpAttempt = await attempt(limiterB, 'target@example.test', '192.0.2.11', now)
      assert.equal(otherIpAttempt.allowed, true)

      const afterLockout = await attempt(
        limiterB,
        'target@example.test',
        '192.0.2.10',
        new Date(now.getTime() + LOGIN_LOCKOUT_MS + 1),
      )
      assert.equal(afterLockout.allowed, true)
      const resetBucket = await prismaA.loginRateLimit.findUnique({ where: { key: afterLockout.identityKey } })
      assert.equal(resetBucket?.attempts, 1)

      const clearKeys = getLoginRateLimitKeys(storeCode, 'successful@example.test', '192.0.2.12', hmacSecret)
      usedLimiterKeys.add(clearKeys.identityKey)
      usedLimiterKeys.add(clearKeys.ipKey)
      await recordLoginAttempt(limiterA, storeCode, 'successful@example.test', '192.0.2.12', hmacSecret, now)
      await clearSuccessfulLogin(limiterA, clearKeys.identityKey)
      assert.equal(await prismaA.loginRateLimit.findUnique({ where: { key: clearKeys.identityKey } }), null)
      assert.ok(await prismaA.loginRateLimit.findUnique({ where: { key: clearKeys.ipKey } }))

      let lastIpResult: { allowed: boolean; identityKey: string } | undefined
      for (let index = 0; index < LOGIN_IP_MAX_ATTEMPTS; index += 1) {
        lastIpResult = await attempt(limiterA, `ip-test-${index}@example.test`, '198.51.100.20', now)
      }
      assert.equal(lastIpResult?.allowed, false)
      const ipKeys = getLoginRateLimitKeys(storeCode, 'ip-test-0@example.test', '198.51.100.20', hmacSecret)
      const ipBucket = await prismaA.loginRateLimit.findUnique({ where: { key: ipKeys.ipKey } })
      assert.equal(ipBucket?.attempts, LOGIN_IP_MAX_ATTEMPTS)
    })

    await t.test('concurrent ON CONFLICT updates do not lose limiter increments', async () => {
      const now = new Date('2026-12-02T12:30:00.000Z')
      const results = await Promise.all(Array.from({ length: 20 }, (_, index) =>
        attempt(index % 2 === 0 ? limiterA : limiterB, 'parallel@example.test', '203.0.113.30', now),
      ))
      assert.ok(results.some((result) => !result.allowed))
      const keys = getLoginRateLimitKeys(storeCode, 'parallel@example.test', '203.0.113.30', hmacSecret)
      const identityBucket = await prismaA.loginRateLimit.findUnique({ where: { key: keys.identityKey } })
      assert.equal(identityBucket?.attempts, LOGIN_IDENTITY_MAX_ATTEMPTS)
    })

    await t.test('database failures reject limiter checks instead of allowing login', async () => {
      const server = createServer()
      const port = await new Promise<number>((resolve, reject) => {
        server.once('error', reject)
        server.listen(0, '127.0.0.1', () => resolve((server.address() as AddressInfo).port))
      })
      await new Promise<void>((resolve, reject) => {
        server.close((error) => error ? reject(error) : resolve())
      })

      const unavailableUrl = new URL(databaseUrl)
      unavailableUrl.port = String(port)
      const unavailablePrisma = new PrismaClient({
        adapter: new PrismaPg({ connectionString: unavailableUrl.toString(), max: 1 }),
      })
      try {
        await assert.rejects(
          recordLoginAttempt(
            new PrismaLoginRateLimitStore(unavailablePrisma),
            storeCode,
            'database-offline@example.test',
            '192.0.2.90',
            hmacSecret,
            new Date(),
          ),
        )
      } finally {
        await unavailablePrisma.$disconnect()
      }
    })

    await t.test('cleanup lock skips concurrent cleanup and deletes expired rows in batches', async () => {
      const now = new Date('2026-12-02T13:00:00.000Z')
      const expiredAt = new Date(now.getTime() - 60 * 60 * 1000)
      const expiredKeys = Array.from({ length: LOGIN_RATE_LIMIT_CLEANUP_BATCH_SIZE * 2 + 3 }, () => `expired-${randomUUID()}`)
      const activeKey = `active-${randomUUID()}`
      await prismaA.loginRateLimit.createMany({
        data: [
          ...expiredKeys.map((key) => ({ key, attempts: 1, windowStartedAt: expiredAt, expiresAt: expiredAt })),
          { key: activeKey, attempts: 1, windowStartedAt: now, expiresAt: new Date(now.getTime() + LOGIN_LOCKOUT_MS) },
        ],
      })
      if (usedLimiterKeys.size > 0) {
        await prismaA.loginRateLimit.deleteMany({ where: { key: { in: [...usedLimiterKeys] } } })
        usedLimiterKeys.clear()
      }
      usedLimiterKeys.add(activeKey)
      for (const key of expiredKeys) usedLimiterKeys.add(key)

      const before = await prismaA.loginRateLimit.count({ where: { key: { in: expiredKeys } } })
      assert.equal(before, expiredKeys.length)
      await prismaA.$transaction(async (tx) => {
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(${LOGIN_RATE_LIMIT_CLEANUP_LOCK_ID}::bigint)`
        await attempt(limiterB, 'cleanup-lock@example.test', '198.51.100.30', now)
        assert.equal(await tx.loginRateLimit.count({ where: { key: { in: expiredKeys } } }), expiredKeys.length)
      })

      await attempt(limiterA, 'cleanup-batch-one@example.test', '198.51.100.31', now)
      assert.equal(
        await prismaA.loginRateLimit.count({ where: { key: { in: expiredKeys } } }),
        expiredKeys.length - LOGIN_RATE_LIMIT_CLEANUP_BATCH_SIZE,
      )
      assert.ok(await prismaA.loginRateLimit.findUnique({ where: { key: activeKey } }))

      await attempt(limiterB, 'cleanup-batch-two@example.test', '198.51.100.32', now)
      assert.equal(
        await prismaA.loginRateLimit.count({ where: { key: { in: expiredKeys } } }),
        expiredKeys.length - LOGIN_RATE_LIMIT_CLEANUP_BATCH_SIZE * 2,
      )
      await attempt(limiterA, 'cleanup-batch-three@example.test', '198.51.100.33', now)
      assert.equal(await prismaA.loginRateLimit.count({ where: { key: { in: expiredKeys } } }), 0)
    })
  } finally {
    try {
      if (storeId) await removeFixtures(storeId, permissionIds, ownsSuperAdminRole)
    } finally {
      await Promise.all([prismaA.$disconnect(), prismaB.$disconnect()])
    }
  }
})
