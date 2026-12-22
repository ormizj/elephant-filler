import { describe, expect, it } from 'vitest';
import { SyncAuthError, SyncAuthRevokedError, SyncAuthTransientError } from './googleAuth';
import { RemoteConflictError } from './drive';
import { TransientSyncError, isTransient, isTransientStatus, retryDelayMs } from './syncErrors';

const MIN = 60_000;

describe('isTransientStatus — which answers can pass by themselves', () => {
  it.each([408, 429, 500, 502, 503, 504])('%i can', (status) => {
    expect(isTransientStatus(status)).toBe(true);
  });

  it.each([400, 401, 403, 404])('%i cannot', (status) => {
    expect(isTransientStatus(status)).toBe(false);
  });

  it('tells a rate limit from the 403s only the user can clear', () => {
    expect(isTransientStatus(403, 'rateLimitExceeded')).toBe(true);
    expect(isTransientStatus(403, 'userRateLimitExceeded')).toBe(true);
    expect(isTransientStatus(403, 'accessNotConfigured')).toBe(false);
    expect(isTransientStatus(403, 'storageQuotaExceeded')).toBe(false);
  });
});

describe('isTransient — which failures are tried again', () => {
  it('takes the network, a busy Google and a lost race', () => {
    expect(isTransient(new TransientSyncError('offline'))).toBe(true);
    expect(isTransient(new SyncAuthTransientError('offline'))).toBe(true);
    expect(isTransient(new RemoteConflictError())).toBe(true);
  });

  it('leaves what needs the user, and anything it does not know', () => {
    expect(isTransient(new SyncAuthRevokedError('expired'))).toBe(false);
    expect(isTransient(new SyncAuthError('no client'))).toBe(false);
    expect(isTransient(new Error('not a backup from this extension'))).toBe(false);
    expect(isTransient(undefined)).toBe(false);
  });
});

describe('retryDelayMs', () => {
  it('waits longer each time, and never more than a quarter of an hour', () => {
    expect([1, 2, 3, 4, 5, 50].map(retryDelayMs)).toEqual([1, 2, 5, 15, 15, 15].map((m) => m * MIN));
  });
});
