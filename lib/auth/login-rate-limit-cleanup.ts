export const LOGIN_RATE_LIMIT_CLEANUP_BATCH_SIZE = 500

export async function runRateLimitCleanupWhenLockAcquired(
  lockAcquired: boolean,
  cleanup: () => Promise<unknown>,
): Promise<void> {
  if (lockAcquired) await cleanup()
}
