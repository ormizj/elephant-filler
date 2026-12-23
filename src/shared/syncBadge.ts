/**
 * The sync badge: one glance at whether this browser is in step — the chip in
 * the Options top bar and the line in the popup footer.
 *
 * Shown only once there is something to report: sync on, and an account
 * connected or a failure standing. The second half matters: Google expiring the
 * sign-in drops the tokens, so the failure that most needs the user is also the
 * one that ends the connection. Before that a permanent "not set up" on every page would nag
 * everyone who never wanted sync; the Sync tab says how to set it up.
 */

import { SYNC_BADGE_TEXT } from './labels';
import { timeAgo } from './timeText';

export type SyncBadgeState = 'synced' | 'running' | 'failed' | 'retrying' | 'never';

export type SyncBadgeTone = 'accent' | 'err' | 'idle';

/** The dot's class: `accent` clay ✓, `err` red ✕, `idle` grey — (`primitives.css`). */
export const SYNC_BADGE_TONE: Record<SyncBadgeState, SyncBadgeTone> = {
  synced: 'accent',
  running: 'idle',
  failed: 'err',
  // Not red: red is the failure that waits for the user, and this one does not.
  retrying: 'idle',
  never: 'idle',
};

export interface SyncBadgeInput {
  /** `settings.syncEnabled`. */
  enabled: boolean;
  connected: boolean;
  running?: boolean;
  lastError?: string;
  /** The failure is tried again by itself then. */
  retryAt?: number;
  lastSyncAt?: number;
}

/**
 * Which one, in order of what the user most needs to know: a run in progress,
 * then a failure (cleared by the next success, so its presence means the last
 * attempt failed — a refused email mismatch included), then the last sync.
 */
export function syncBadgeState(s: SyncBadgeInput): SyncBadgeState | null {
  if (!s.enabled || (!s.connected && !s.lastError)) return null;
  if (s.running) return 'running';
  if (s.lastError) return s.connected && s.retryAt ? 'retrying' : 'failed';
  return s.lastSyncAt ? 'synced' : 'never';
}

export interface SyncBadge {
  state: SyncBadgeState;
  tone: SyncBadgeTone;
  text: string;
}

export function syncBadge(s: SyncBadgeInput, now: number = Date.now()): SyncBadge | null {
  const state = syncBadgeState(s);
  if (!state) return null;
  const word = SYNC_BADGE_TEXT[state];
  return {
    state,
    tone: SYNC_BADGE_TONE[state],
    text: state === 'synced' && s.lastSyncAt ? `${word} · ${timeAgo(s.lastSyncAt, now)}` : word,
  };
}
