export const LOGIN_RATE_LIMIT_CLEANUP_BATCH_SIZE = 500
export const LOGIN_RATE_LIMIT_CLEANUP_LOCK_ID = BigInt('7326018114029337120')

export async function runRateLimitCleanupWhenLockAcquired(
  lockAcquired: boolean,
  cleanup: () => Promise<unknown>,
): Promise<void> {
  if (lockAcquired) await cleanup()
}
