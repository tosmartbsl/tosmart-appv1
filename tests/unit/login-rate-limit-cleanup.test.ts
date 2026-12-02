import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  LOGIN_RATE_LIMIT_CLEANUP_BATCH_SIZE,
  runRateLimitCleanupWhenLockAcquired,
} from '../../lib/auth/login-rate-limit-cleanup'

test('cleanup runs only when the database cleanup lock is acquired', async () => {
  let cleanupCount = 0
  const cleanup = async () => { cleanupCount += 1 }

  await runRateLimitCleanupWhenLockAcquired(false, cleanup)
  assert.equal(cleanupCount, 0)

  await runRateLimitCleanupWhenLockAcquired(true, cleanup)
  assert.equal(cleanupCount, 1)
})

test('cleanup is configured to delete at most one bounded batch per transaction', () => {
  assert.equal(LOGIN_RATE_LIMIT_CLEANUP_BATCH_SIZE, 500)
})
