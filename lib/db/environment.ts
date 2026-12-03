export type DatabaseEnvironment = Record<string, string | undefined>

export type DatabaseUrlName = keyof DatabaseEnvironment

export function validateDatabaseUrl(
  name: DatabaseUrlName,
  value: string | undefined,
): string {
  if (!value?.trim()) {
    throw new Error(`${name} is required for this operation.`)
  }

  let parsed: URL
  try {
    parsed = new URL(value)
  } catch {
    throw new Error(`${name} must be a valid PostgreSQL connection URL.`)
  }

  if (
    !['postgres:', 'postgresql:'].includes(parsed.protocol) ||
    !parsed.hostname ||
    !parsed.username ||
    !parsed.password ||
    parsed.pathname.length < 2
  ) {
    throw new Error(`${name} must be a valid PostgreSQL connection URL.`)
  }

  return value
}

export function getRuntimeDatabaseUrl(
  environment: DatabaseEnvironment = process.env,
): string {
  return validateDatabaseUrl('DATABASE_URL', environment.DATABASE_URL)
}

export function getMigrationDatabaseUrl(
  environment: DatabaseEnvironment = process.env,
): string {
  return validateDatabaseUrl(
    'DATABASE_URL_UNPOOLED',
    environment.DATABASE_URL_UNPOOLED,
  )
}
