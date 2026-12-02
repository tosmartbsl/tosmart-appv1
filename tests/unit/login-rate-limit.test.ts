import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  clearSuccessfulLogin,
  getLoginRateLimitKeys,
  LOGIN_IDENTITY_MAX_ATTEMPTS,
  LOGIN_IP_MAX_ATTEMPTS,
  LOGIN_LOCKOUT_MS,
  LOGIN_RATE_WINDOW_MS,
  recordLoginAttempt,
  type LoginRateLimitBucket,
  type LoginRateLimitStore,
} from '../../lib/auth/login-rate-limit'

type Bucket = { attempts: number; windowStartedAt: number; lockedUntil: number | null }

class SharedRateLimitStore implements LoginRateLimitStore {
  constructor(private readonly buckets: Map<string, Bucket>) {}

  async recordAttempts(buckets: LoginRateLimitBucket[], now: Date): Promise<boolean> {
    const timestamp = now.getTime()
    let blocked = false

    for (const { key, limit } of buckets) {
      const bucket = this.buckets.get(key)
      if (bucket?.lockedUntil && bucket.lockedUntil > timestamp) {
        blocked = true
        continue
      }

      const current = !bucket || bucket.windowStartedAt <= timestamp - LOGIN_RATE_WINDOW_MS
        ? { attempts: 1, windowStartedAt: timestamp, lockedUntil: null }
        : { ...bucket, attempts: bucket.attempts + 1 }
      if (current.attempts >= limit) current.lockedUntil = timestamp + LOGIN_LOCKOUT_MS
      this.buckets.set(key, current)
      blocked ||= Boolean(current.lockedUntil && current.lockedUntil > timestamp)
    }

    return blocked
  }

  async clear(keys: string[]): Promise<void> {
    for (const key of keys) this.buckets.delete(key)
  }
}

test('the identity bucket blocks at its configured attempt limit', async () => {
  const shared = new Map<string, Bucket>()
  const limiter = new SharedRateLimitStore(shared)
  const start = new Date('2026-12-02T12:00:00Z')
  let result = { allowed: true, identityKey: '' }

  for (let attempt = 1; attempt <= LOGIN_IDENTITY_MAX_ATTEMPTS; attempt += 1) {
    result = await recordLoginAttempt(limiter, 'TOKO01', 'owner@example.com', '192.0.2.1', 'test-secret', start)
  }

  assert.equal(result.allowed, false)
  assert.equal(shared.get(result.identityKey)?.attempts, LOGIN_IDENTITY_MAX_ATTEMPTS)
})

test('identity and store-code combinations are isolated and normalized', async () => {
  const shared = new Map<string, Bucket>()
  const limiter = new SharedRateLimitStore(shared)
  const start = new Date('2026-12-02T12:00:00Z')
  const upper = await recordLoginAttempt(limiter, 'toko01', 'Owner@Example.com', '192.0.2.1', 'secret', start)
  const normalized = getLoginRateLimitKeys('TOKO01', 'owner@example.com', '192.0.2.1', 'secret')
  const otherStore = getLoginRateLimitKeys('TOKO02', 'owner@example.com', '192.0.2.1', 'secret')
  const otherIp = getLoginRateLimitKeys('TOKO01', 'owner@example.com', '192.0.2.2', 'secret')

  assert.equal(upper.identityKey, normalized.identityKey)
  assert.notEqual(normalized.identityKey, otherStore.identityKey)
  assert.notEqual(normalized.identityKey, otherIp.identityKey)
})

test('one source IP cannot lock the same account from other source IPs', async () => {
  const shared = new Map<string, Bucket>()
  const limiter = new SharedRateLimitStore(shared)
  const start = new Date('2026-12-02T12:00:00Z')

  for (let attempt = 0; attempt < LOGIN_IDENTITY_MAX_ATTEMPTS; attempt += 1) {
    await recordLoginAttempt(limiter, 'TOKO01', 'owner@example.com', '192.0.2.1', 'secret', start)
  }

  const victimAttempt = await recordLoginAttempt(
    limiter,
    'TOKO01',
    'owner@example.com',
    '192.0.2.2',
    'secret',
    start,
  )
  assert.equal(victimAttempt.allowed, true)
})

test('IP attempts are independently capped across different identities', async () => {
  const shared = new Map<string, Bucket>()
  const limiter = new SharedRateLimitStore(shared)
  const start = new Date('2026-12-02T12:00:00Z')
  let result = { allowed: true, identityKey: '' }

  for (let attempt = 1; attempt <= LOGIN_IP_MAX_ATTEMPTS; attempt += 1) {
    result = await recordLoginAttempt(limiter, 'TOKO01', `owner${attempt}@example.com`, '198.51.100.4', 'secret', start)
  }

  assert.equal(result.allowed, false)
})

test('lockouts expire after fifteen minutes and windows reset safely', async () => {
  const shared = new Map<string, Bucket>()
  const limiter = new SharedRateLimitStore(shared)
  const start = new Date('2026-12-02T12:00:00Z')

  for (let attempt = 0; attempt < LOGIN_IDENTITY_MAX_ATTEMPTS; attempt += 1) {
    await recordLoginAttempt(limiter, 'TOKO01', 'owner@example.com', '192.0.2.1', 'secret', start)
  }

  const afterLockout = new Date(start.getTime() + LOGIN_LOCKOUT_MS + 1)
  const result = await recordLoginAttempt(limiter, 'TOKO01', 'owner@example.com', '192.0.2.1', 'secret', afterLockout)
  assert.equal(result.allowed, true)
  assert.equal(shared.get(result.identityKey)?.attempts, 1)
})

test('separate application instances use the same shared limiter state', async () => {
  const shared = new Map<string, Bucket>()
  const firstInstance = new SharedRateLimitStore(shared)
  const secondInstance = new SharedRateLimitStore(shared)
  const start = new Date('2026-12-02T12:00:00Z')

  for (let attempt = 0; attempt < LOGIN_IDENTITY_MAX_ATTEMPTS - 1; attempt += 1) {
    await recordLoginAttempt(firstInstance, 'TOKO01', 'owner@example.com', '203.0.113.4', 'secret', start)
  }

  const finalAttempt = await recordLoginAttempt(secondInstance, 'TOKO01', 'owner@example.com', '203.0.113.4', 'secret', start)
  assert.equal(finalAttempt.allowed, false)
})

test('successful authentication clears only the matching identity counter', async () => {
  const shared = new Map<string, Bucket>()
  const limiter = new SharedRateLimitStore(shared)
  const keys = getLoginRateLimitKeys('TOKO01', 'owner@example.com', '192.0.2.10', 'secret')
  shared.set(keys.identityKey, { attempts: 4, windowStartedAt: Date.now(), lockedUntil: null })
  shared.set(keys.ipKey, { attempts: 4, windowStartedAt: Date.now(), lockedUntil: null })

  await clearSuccessfulLogin(limiter, keys.identityKey)
  assert.equal(shared.has(keys.identityKey), false)
  assert.equal(shared.has(keys.ipKey), true)
})

test('rate-limit storage keys do not expose login identifiers or IP addresses', () => {
  const key = getLoginRateLimitKeys('TOKO01', 'owner@example.com', '192.0.2.44', 'secret').identityKey
  assert.match(key, /^[a-f0-9]{64}$/)
  assert.equal(key.includes('owner@example.com'), false)
  assert.equal(key.includes('TOKO01'), false)
})
