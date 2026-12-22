/**
 * The queue's batches — pure.
 *
 * A batch is a round of postings: the links added on one day, unless the user
 * chose otherwise. Nothing describes a batch but its
 * postings: its id is the time of its first add, and each posting knows its own
 * (`batchOf`), so batches sync with the job list and an emptied one is simply gone.
 *
 *   adding      links go into the "Add to" batch (`shownAddTarget`): today's batch,
 *               else a new one (`addTargetPolicy`); on the page, the batch an add
 *               began or one the user picks sticks until the page is left;
 *               a finished batch — nothing waiting — takes no more (`addableBatches`)
 *   Start       runs one batch: the one last run while it has anything waiting,
 *               else the newest that has (`nextRunBatch`)
 *   carry on    with `queueCarriesOn`, a drained batch hands over to the next
 *               (`carryOnBatch`) instead of ending the queue
 *   Stale       done postings in a batch older than the last run (`jobView`)
 *   state       what a batch is now, drawn on its card (`batchState`): Running,
 *               In progress, Not started — open — or Finished, Stale
 */

import type { JobUrlEntry, Settings } from './types';
import { batchOf, visibleUrls } from './jobUrls';

export interface BatchSummary {
  /** The time of the batch's first add — its identity. */
  id: number;
  /** Its postings still in the queue (not removed). */
  total: number;
  /** Waiting: `new`. */
  waiting: number;
  done: number;
}

/** Every batch with a posting still in the queue, newest first. */
export function batchSummaries(list: JobUrlEntry[]): BatchSummary[] {
  const byId = new Map<number, BatchSummary>();
  for (const e of visibleUrls(list)) {
    const id = batchOf(e);
    const b = byId.get(id) ?? { id, total: 0, waiting: 0, done: 0 };
    b.total++;
    if (e.status === 'new') b.waiting++;
    else if (e.status === 'done') b.done++;
    byId.set(id, b);
  }
  return [...byId.values()].sort((a, b) => b.id - a.id);
}

/**
 * What a batch is now — told apart on its card by a dot's shape and a word:
 *   running   the queue is working through it
 *   started   postings waiting, some done ("In progress")
 *   fresh     postings waiting, none done ("Not started")
 *   finished  nothing waiting
 *   stale     finished, and older than the batch the latest queue ran
 */
export type BatchState = 'running' | 'started' | 'fresh' | 'finished' | 'stale';

export interface BatchStateContext {
  /** The batch a running queue has; undefined while idle. */
  running?: number;
  /** Where the stale line falls (`staleBefore`); 0: no line. */
  staleLine: number;
}

export function batchState(b: BatchSummary, ctx: BatchStateContext): BatchState {
  if (ctx.running === b.id) return 'running';
  if (b.waiting === 0) return ctx.staleLine > 0 && b.id < ctx.staleLine ? 'stale' : 'finished';
  return b.done > 0 ? 'started' : 'fresh';
}

/** A batch that is over: finished or stale. */
export function batchIsOver(state: BatchState): boolean {
  return state === 'finished' || state === 'stale';
}

/** The batches split into the open ones and the finished ones, each newest first. */
export function splitBatches(
  list: JobUrlEntry[],
  ctx: BatchStateContext,
): { open: BatchSummary[]; finished: BatchSummary[] } {
  const open: BatchSummary[] = [];
  const finished: BatchSummary[] = [];
  for (const b of batchSummaries(list)) (batchIsOver(batchState(b, ctx)) ? finished : open).push(b);
  return { open, finished };
}

export interface RunBatchOptions {
  /** The batch the latest queue ran: preferred while it has anything waiting. */
  lastRun?: number;
  /** Never this batch (the one that just drained). */
  except?: number;
  /** Postings already opened — they do not count as waiting. */
  seen?: readonly string[];
}

/** The batches with a posting waiting that has not been opened, newest first. */
function waitingBatches(list: JobUrlEntry[], seen: readonly string[] = []): number[] {
  const opened = new Set(seen);
  const ids = new Set<number>();
  for (const e of visibleUrls(list)) {
    if (e.status === 'new' && !opened.has(e.url)) ids.add(batchOf(e));
  }
  return [...ids].sort((a, b) => b - a);
}

/** What the Postings list's action bar can do to the ticked postings, in its order. */
export const POSTINGS_ACTIONS = ['open', 'done', 'remove'] as const;
export type PostingsAction = (typeof POSTINGS_ACTIONS)[number];

/**
 * How many postings Open or Mark done may take on one press. Above it the press asks
 * first; at or below, it acts, and its Undo is the way back. Remove always asks.
 */
export const CONFIRM_ABOVE = 10;

export function asksFirst(action: PostingsAction, n: number): boolean {
  return action === 'remove' || n > CONFIRM_ABOVE;
}

/**
 * What Open opens, of the postings it is given: the ones still waiting, in one batch or in every
 * batch (`batch` undefined), in the list's order. Never the batch a queue is
 * running (`running`) — the queue opens those itself, so opening them again would
 * double every tab. Empty: the button is disabled.
 */
export function openAllUrls(list: JobUrlEntry[], batch: number | undefined, running?: number): string[] {
  return visibleUrls(list)
    .filter((e) => e.status === 'new')
    .filter((e) => (batch === undefined || batchOf(e) === batch) && batchOf(e) !== running)
    .map((e) => e.url);
}

/**
 * The batch Start offers: the one the latest queue ran while it still has
 * something waiting — a stopped round is carried on, not abandoned — else the
 * newest batch that has. Undefined: nothing waits.
 */
export function nextRunBatch(list: JobUrlEntry[], opts: RunBatchOptions = {}): number | undefined {
  const ids = waitingBatches(list, opts.seen).filter((id) => id !== opts.except);
  if (opts.lastRun !== undefined && ids.includes(opts.lastRun)) return opts.lastRun;
  return ids[0];
}

/**
 * The batch a queue goes on to when `current` has nothing left to open: the one
 * Start would offer next. The one place `settings.queueCarriesOn` is read — off,
 * a drained batch ends the queue.
 */
export function carryOnBatch(
  settings: Pick<Settings, 'queueCarriesOn'>,
  list: JobUrlEntry[],
  current: number,
  seen: readonly string[],
): number | undefined {
  if (!settings.queueCarriesOn) return undefined;
  return nextRunBatch(list, { except: current, seen });
}

/** "Add to": a batch, or a new one. */
export type AddTarget = number | 'new';

/**
 * The batches new links may join, newest first: those with a posting waiting. A
 * batch whose postings are all done is finished, and takes no more — until one is
 * waiting again (set back to New, or a removal undone).
 */
export function addableBatches(list: JobUrlEntry[]): BatchSummary[] {
  return batchSummaries(list).filter((b) => b.waiting > 0);
}

/**
 * The stored "Add to" as the list stands: a batch that has finished, or lost every
 * posting (removed, or a stale choice synced from the other browser), is a new
 * batch again. Nothing is written — the choice reads this way wherever it is read.
 */
export function resolveAddTarget(stored: number | null | undefined, list: JobUrlEntry[]): AddTarget {
  if (typeof stored !== 'number') return 'new';
  return addableBatches(list).some((b) => b.id === stored) ? stored : 'new';
}

/** The batch an add made at `now` goes into: the one chosen, or a new one dated now. */
export function batchForAdd(target: AddTarget, now: number): number {
  return target === 'new' ? now : target;
}

/** Two times on the same local calendar day. */
export function sameDay(a: number, b: number): boolean {
  const x = new Date(a);
  const y = new Date(b);
  return x.getFullYear() === y.getFullYear() && x.getMonth() === y.getMonth() && x.getDate() === y.getDate();
}

/** The newest batch begun on `now`'s day that still takes links; undefined: none. */
export function todaysBatch(list: JobUrlEntry[], now: number): number | undefined {
  return addableBatches(list).find((b) => sameDay(b.id, now))?.id;
}

/**
 * Where Add to starts when the page opens: today's batch, else a new one. The one
 * reader of `settings.addToTodaysBatch` — off, every visit starts a new batch.
 */
export function addTargetPolicy(
  settings: Pick<Settings, 'addToTodaysBatch'>,
  list: JobUrlEntry[],
  now: number,
): AddTarget {
  if (!settings.addToTodaysBatch) return 'new';
  return todaysBatch(list, now) ?? 'new';
}

/**
 * What Add to shows: the choice made on this visit to the page (`pick` — a batch
 * picked, or the one an add began), else the rule. A picked batch that has finished
 * reads as New batch. Nothing is stored: a reload goes back to the rule.
 */
export function shownAddTarget(
  pick: AddTarget | undefined,
  list: JobUrlEntry[],
  now: number,
  settings: Pick<Settings, 'addToTodaysBatch'>,
): AddTarget {
  if (pick === undefined) return addTargetPolicy(settings, list, now);
  if (pick === 'new') return 'new';
  return resolveAddTarget(pick, list);
}
