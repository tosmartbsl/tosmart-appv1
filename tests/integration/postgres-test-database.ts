const TEST_DATABASE_NAME = /^tosmart_test_auth(?:_[a-z0-9]+)?$/i
const LOOPBACK_HOSTS = new Set(['localhost', '127.0.0.1', '::1'])

export function assertDisposablePostgresUrl(value: string | undefined): string {
  if (!value) {
    throw new Error('TEST_DATABASE_URL must point to a disposable local PostgreSQL database.')
  }

  let url: URL
  try {
    url = new URL(value)
  } catch {
    throw new Error('TEST_DATABASE_URL must be a valid PostgreSQL URL.')
  }

  if (url.search || url.hash) {
    throw new Error('Refusing TEST_DATABASE_URL: query parameters and fragments are not allowed.')
  }

  const hostname = url.hostname.replace(/^\[|\]$/g, '').toLowerCase()
  const databaseName = decodeURIComponent(url.pathname.replace(/^\//, ''))
  if (
    !['postgres:', 'postgresql:'].includes(url.protocol) ||
    !LOOPBACK_HOSTS.has(hostname) ||
    !TEST_DATABASE_NAME.test(databaseName) ||
    !url.username ||
    !url.password
  ) {
    throw new Error('Refusing TEST_DATABASE_URL: use a credentialed loopback URL and a tosmart_test_auth database name.')
  }

  return value
}
