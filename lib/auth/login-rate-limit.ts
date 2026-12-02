import { createHmac } from 'node:crypto'

export const LOGIN_RATE_WINDOW_MS = 15 * 60 * 1000
export const LOGIN_LOCKOUT_MS = 15 * 60 * 1000
export const LOGIN_IDENTITY_MAX_ATTEMPTS = 10
export const LOGIN_IP_MAX_ATTEMPTS = 60

export interface LoginRateLimitBucket {
  key: string
  limit: number
}

export interface LoginRateLimitStore {
  recordAttempts(buckets: LoginRateLimitBucket[], now: Date): Promise<boolean>
  clear(keys: string[]): Promise<void>
}

export function getLoginRateLimitKeys(
  storeCode: string,
  email: string,
  ipAddress: string,
  hmacSecret: string,
): { identityKey: string; ipKey: string } {
  const digest = (dimension: string, value: string) => createHmac('sha256', hmacSecret)
    .update(`${dimension}\u0000${value}`)
    .digest('hex')

  const normalizedIp = ipAddress.trim()

  return {
    identityKey: digest(
      'identity-ip',
      `${storeCode.trim().toUpperCase()}\u0000${email.trim().toLowerCase()}\u0000${normalizedIp}`,
    ),
    ipKey: digest('ip', normalizedIp),
  }
}

export async function recordLoginAttempt(
  store: LoginRateLimitStore,
  storeCode: string,
  email: string,
  ipAddress: string,
  hmacSecret: string,
  now = new Date(),
): Promise<{ allowed: boolean; identityKey: string }> {
  const { identityKey, ipKey } = getLoginRateLimitKeys(storeCode, email, ipAddress, hmacSecret)
  const blocked = await store.recordAttempts([
    { key: identityKey, limit: LOGIN_IDENTITY_MAX_ATTEMPTS },
    { key: ipKey, limit: LOGIN_IP_MAX_ATTEMPTS },
  ], now)

  return { allowed: !blocked, identityKey }
}

export async function clearSuccessfulLogin(
  store: LoginRateLimitStore,
  identityKey: string,
): Promise<void> {
  await store.clear([identityKey])
}
