import assert from 'node:assert/strict'
import test from 'node:test'
import {
  getMigrationDatabaseUrl,
  getRuntimeDatabaseUrl,
  validateDatabaseUrl,
} from '../../lib/db/environment'

const pooledUrl = 'postgresql://user:pass@localhost:5432/app?sslmode=require'
const directUrl = 'postgresql://user:pass@localhost:5432/app?sslmode=require'

test('accepts configured runtime and migration URLs independently', () => {
  assert.equal(getRuntimeDatabaseUrl({ DATABASE_URL: pooledUrl }), pooledUrl)
  assert.equal(
    getMigrationDatabaseUrl({ DATABASE_URL_UNPOOLED: directUrl }),
    directUrl,
  )
})

test('requires the direct URL for migration and never falls back to runtime URL', () => {
  assert.throws(
    () =>
      getMigrationDatabaseUrl({
        DATABASE_URL: pooledUrl,
        DATABASE_URL_UNPOOLED: undefined,
      }),
    /DATABASE_URL_UNPOOLED is required/,
  )
})

test('rejects malformed URLs without including their values in errors', () => {
  const secretLikeValue = 'not-a-url-with-password'

  assert.throws(
    () => validateDatabaseUrl('DATABASE_URL', secretLikeValue),
    (error: Error) => {
      assert.match(error.message, /DATABASE_URL must be a valid PostgreSQL/)
      assert.equal(error.message.includes(secretLikeValue), false)
      return true
    },
  )
})

test('rejects non-PostgreSQL URLs', () => {
  assert.throws(
    () => validateDatabaseUrl('DATABASE_URL_UNPOOLED', 'https://example.com'),
    /DATABASE_URL_UNPOOLED must be a valid PostgreSQL/,
  )
})
