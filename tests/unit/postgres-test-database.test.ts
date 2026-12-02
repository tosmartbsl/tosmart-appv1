import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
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

test('rejects PostgreSQL connection overrides in query parameters or fragments', () => {
  for (const suffix of ['?host=db.example.com', '?hostaddr=203.0.113.10', '#host=db.example.com']) {
    assert.throws(
      () => assertDisposablePostgresUrl(`postgresql://tester:secret@127.0.0.1:5432/tosmart_test_auth${suffix}`),
      /query parameters and fragments are not allowed/,
    )
  }
})

test('rejects project or production database names', () => {
  assert.throws(
    () => assertDisposablePostgresUrl('postgresql://tester:secret@localhost:5432/tosmart'),
    /Refusing TEST_DATABASE_URL/,
  )
})

test('shell runner rejects a query host override before running migrations', () => {
  const result = spawnSync('bash', ['prisma/tests/run-postgres-auth.sh'], {
    encoding: 'utf8',
    env: {
      ...process.env,
      TEST_DATABASE_URL: 'postgresql://tester:secret@127.0.0.1:5432/tosmart_test_auth?host=db.example.com',
    },
  })

  assert.equal(result.status, 2)
  assert.match(result.stderr, /query parameters and fragments are not allowed/)
  assert.doesNotMatch(result.stdout, /Applying migrations/)
})
