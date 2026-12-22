/**
 * Which failed syncs are worth trying again, and how long to wait.
 *
 * A failure is **transient** when time alone can clear it: no network, Google
 * busy or limiting, the other browser writing at the same moment. Everything else
 * needs the user — an ended sign-in, two different profile emails, an API that is
 * not turned on — and trying again would only repeat it. An error nobody marked is
 * not transient: a failure we do not understand is shown, not looped on.
 *
 * Marked by a `transient` property rather than a shared base class, because the
 * auth errors already have one of their own (`SyncAuthError`).
 */

/** A request that got no answer, or one that only says "not now". */
export class TransientSyncError extends Error {
  readonly transient = true;
}

export function isTransient(e: unknown): boolean {
  return (e as { transient?: boolean } | undefined)?.transient === true;
}

/** Google answers a rate limit with 403 as often as with 429; only the reason tells. */
const RATE_LIMITS = new Set(['rateLimitExceeded', 'userRateLimitExceeded']);

export function isTransientStatus(status: number, reason?: string): boolean {
  if (status === 408 || status === 429 || status >= 500) return true;
  return status === 403 && !!reason && RATE_LIMITS.has(reason);
}

/** The last one repeats until a sync succeeds: a night offline should mend itself. */
const RETRY_MINUTES = [1, 2, 5, 15];

/** How long after the `attempt`th failure in a row (from 1) to try again. */
export function retryDelayMs(attempt: number): number {
  return RETRY_MINUTES[Math.min(attempt, RETRY_MINUTES.length) - 1] * 60_000;
}
