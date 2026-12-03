import 'server-only'
import { getPrismaClient } from '@/lib/db/prisma'
import {
  LOGIN_LOCKOUT_MS,
  LOGIN_RATE_WINDOW_MS,
  type LoginRateLimitBucket,
  type LoginRateLimitStore,
} from './login-rate-limit'
import {
  LOGIN_RATE_LIMIT_CLEANUP_BATCH_SIZE,
  LOGIN_RATE_LIMIT_CLEANUP_LOCK_ID,
  runRateLimitCleanupWhenLockAcquired,
} from './login-rate-limit-cleanup'

const EXPIRY_RETENTION_MS = LOGIN_RATE_WINDOW_MS + LOGIN_LOCKOUT_MS

export class PrismaLoginRateLimitStore implements LoginRateLimitStore {
  constructor(private readonly prisma = getPrismaClient()) {}

  async recordAttempts(buckets: LoginRateLimitBucket[], now: Date): Promise<boolean> {
    return this.prisma.$transaction(async (tx) => {
      const cleanupLock = await tx.$queryRaw<Array<{ acquired: boolean }>>`
        SELECT pg_try_advisory_xact_lock(${LOGIN_RATE_LIMIT_CLEANUP_LOCK_ID}::bigint) AS acquired
      `
      await runRateLimitCleanupWhenLockAcquired(Boolean(cleanupLock[0]?.acquired), () => tx.$executeRaw`
        DELETE FROM "login_rate_limits"
        WHERE "key" IN (
          SELECT "key"
          FROM "login_rate_limits"
          WHERE "expires_at" < ${now}
          ORDER BY "expires_at"
          LIMIT ${LOGIN_RATE_LIMIT_CLEANUP_BATCH_SIZE}
        )
      `)

      const resetBefore = new Date(now.getTime() - LOGIN_RATE_WINDOW_MS)
      const expiresAt = new Date(now.getTime() + EXPIRY_RETENTION_MS)
      const lockedUntil = new Date(now.getTime() + LOGIN_LOCKOUT_MS)
      let blocked = false

      for (const { key, limit } of buckets) {
        const rows = await tx.$queryRaw<Array<{ locked_until: Date | null }>>`
          INSERT INTO "login_rate_limits" (
          "key", "attempts", "window_started_at", "locked_until", "expires_at"
        ) VALUES (${key}, 1, ${now}, NULL, ${expiresAt})
        ON CONFLICT ("key") DO UPDATE SET
          "attempts" = CASE
            WHEN "login_rate_limits"."locked_until" > ${now}
              THEN "login_rate_limits"."attempts"
            WHEN "login_rate_limits"."window_started_at" <= ${resetBefore}
              THEN 1
            ELSE "login_rate_limits"."attempts" + 1
          END,
          "window_started_at" = CASE
            WHEN "login_rate_limits"."locked_until" > ${now}
              THEN "login_rate_limits"."window_started_at"
            WHEN "login_rate_limits"."window_started_at" <= ${resetBefore}
              THEN ${now}
            ELSE "login_rate_limits"."window_started_at"
          END,
          "locked_until" = CASE
            WHEN "login_rate_limits"."locked_until" > ${now}
              THEN "login_rate_limits"."locked_until"
            WHEN "login_rate_limits"."window_started_at" <= ${resetBefore}
              THEN NULL
            WHEN "login_rate_limits"."attempts" + 1 >= ${limit}
              THEN ${lockedUntil}
            ELSE NULL
          END,
          "expires_at" = CASE
            WHEN "login_rate_limits"."locked_until" > ${now}
              THEN "login_rate_limits"."locked_until"
            WHEN "login_rate_limits"."window_started_at" <= ${resetBefore}
              THEN ${expiresAt}
            ELSE GREATEST(
              "login_rate_limits"."window_started_at" + INTERVAL '30 minutes',
              CASE
                WHEN "login_rate_limits"."attempts" + 1 >= ${limit}
                  THEN ${lockedUntil}::timestamptz
                ELSE ${expiresAt}::timestamptz
              END
            )
          END
        RETURNING "locked_until"
      `

      blocked ||= Boolean(rows[0]?.locked_until && rows[0].locked_until > now)
      }

      return blocked
    })
  }

  async clear(keys: string[]): Promise<void> {
    if (keys.length === 0) return
    await this.prisma.loginRateLimit.deleteMany({ where: { key: { in: keys } } })
  }
}
