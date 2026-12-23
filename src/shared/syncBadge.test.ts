import { describe, it, expect } from 'vitest';
import { syncBadge, syncBadgeState, SYNC_BADGE_TONE } from './syncBadge';
import { SYNC_BADGE_TEXT } from './labels';

const NOW = 1_700_000_000_000;
const on = { enabled: true, connected: true };

describe('syncBadgeState — what the badge says about this browser\'s sync', () => {
  it('is absent while sync is off or no account is connected — nothing to report', () => {
    expect(syncBadgeState({ enabled: false, connected: true, lastSyncAt: NOW })).toBeNull();
    expect(syncBadgeState({ enabled: true, connected: false })).toBeNull();
  });

  it('still reports the failure that ended the connection — Google expiring the sign-in drops the tokens', () => {
    expect(syncBadgeState({ enabled: true, connected: false, lastError: 'expired', lastSyncAt: NOW })).toBe('failed');
    expect(syncBadgeState({ enabled: false, connected: false, lastError: 'expired' })).toBeNull();
  });

  it('says it is syncing while a run is in progress, whatever came before', () => {
    expect(syncBadgeState({ ...on, running: true, lastError: 'offline' })).toBe('running');
  });

  it('reports a failure over an older success', () => {
    expect(syncBadgeState({ ...on, lastError: 'offline', lastSyncAt: NOW })).toBe('failed');
  });

  it('tells a failure it will retry from one that needs the user', () => {
    expect(syncBadgeState({ ...on, lastError: 'offline', retryAt: NOW })).toBe('retrying');
    expect(syncBadgeState({ ...on, running: true, lastError: 'offline', retryAt: NOW })).toBe('running');
    expect(syncBadgeState({ ...on, connected: false, lastError: 'expired', retryAt: NOW })).toBe('failed');
  });

  it('is synced with a last sync, and "not synced yet" without one', () => {
    expect(syncBadgeState({ ...on, lastSyncAt: NOW })).toBe('synced');
    expect(syncBadgeState(on)).toBe('never');
  });
});

describe('syncBadge — the words and the tone', () => {
  it('says how long ago it synced', () => {
    expect(syncBadge({ ...on, lastSyncAt: NOW - 2 * 60_000 }, NOW)).toEqual({
      state: 'synced', tone: 'accent', text: 'Synced · 2 min ago',
    });
  });

  it('words and tones every state — status is never colour alone', () => {
    for (const state of Object.keys(SYNC_BADGE_TEXT) as Array<keyof typeof SYNC_BADGE_TEXT>) {
      expect(SYNC_BADGE_TEXT[state].length).toBeGreaterThan(0);
      expect(['accent', 'err', 'idle']).toContain(SYNC_BADGE_TONE[state]);
    }
  });

  it('is the accent when synced and red when it failed', () => {
    expect(SYNC_BADGE_TONE).toEqual({ synced: 'accent', failed: 'err', retrying: 'idle', running: 'idle', never: 'idle' });
  });

  it('is null when there is nothing to show', () => {
    expect(syncBadge({ enabled: false, connected: false }, NOW)).toBeNull();
  });
});
