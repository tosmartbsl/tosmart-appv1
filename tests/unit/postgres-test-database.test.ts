import assert from 'node:assert/strict'
import { test } from 'node:test'
import { assertDisposablePostgresUrl } from '../integration/postgres-test-database'

test('accepts credentialed loopback disposable database URLs', () => {
  const url = 'postgresql://tester:secret@localhost:5432/tosmart_test_auth_run1'
  assert.equal(assertDisposablePostgresUrl(url), url)
})

test('rejects non-loopback database URLs before client creation', () => {
  assert.throws(
    () => assertDisposablePostgresUrl('postgresql://tester:secret@db.example.com:5432/tosmart_test_auth'),
    /Refusing TEST_DATABASE_URL/,
  )
})

test('rejects project or production database names', () => {
  assert.throws(
    () => assertDisposablePostgresUrl('postgresql://tester:secret@localhost:5432/tosmart'),
    /Refusing TEST_DATABASE_URL/,
  )
})
