import { describe, it, expect } from 'vitest';
import {
  addableBatches, asksFirst, batchForAdd, batchState, batchSummaries, carryOnBatch, nextRunBatch, openAllUrls,
  addTargetPolicy, resolveAddTarget, sameDay, shownAddTarget, splitBatches, todaysBatch,
} from './batches';
import { addUrls, applyStatus, deleteUrls } from './jobUrls';
import type { JobUrlEntry } from './types';

/** Batch 100: a, b (b done). Batch 200: c, d, e — e joined later. Batch 300: f, removed. */
function build(): JobUrlEntry[] {
  let { list } = addUrls([], ['a', 'b'], 100);
  list = applyStatus(list, 'b', 'done', 150);
  list = addUrls(list, ['c', 'd'], 200).list;
  list = addUrls(list, ['e'], 250, 200).list;
  list = addUrls(list, ['f'], 300).list;
  return deleteUrls(list, ['f'], 310);
}

describe('batchSummaries — the batches, newest first', () => {
  it('counts each batch, and drops one emptied by removals', () => {
    expect(batchSummaries(build())).toEqual([
      { id: 200, total: 3, waiting: 3, done: 0 },
      { id: 100, total: 2, waiting: 1, done: 1 },
    ]);
  });

  it('counts a newer peer\'s status in the total only', () => {
    const list = applyStatus(build(), 'a', 'interviewing', 400);
    expect(batchSummaries(list)[1]).toEqual({ id: 100, total: 2, waiting: 0, done: 1 });
  });
});

describe('openAllUrls — what "Open all new" opens', () => {
  it('opens the waiting postings of one batch, or of every batch', () => {
    expect(openAllUrls(build(), 200)).toEqual(['c', 'd', 'e']);
    expect(openAllUrls(build(), 100)).toEqual(['a']);
    expect(openAllUrls(build(), undefined)).toEqual(['a', 'c', 'd', 'e']);
  });

  it('opens nothing in a finished batch or a removed one', () => {
    const list = applyStatus(build(), 'a', 'done', 500);
    expect(openAllUrls(list, 100)).toEqual([]);
    expect(openAllUrls(build(), 300)).toEqual([]);
  });

  it('leaves out the batch a queue is running: the queue opens those', () => {
    expect(openAllUrls(build(), 200, 200)).toEqual([]);
    expect(openAllUrls(build(), undefined, 200)).toEqual(['a']);
    expect(openAllUrls(build(), 100, 200)).toEqual(['a']);
  });
});

describe('nextRunBatch — what Start offers', () => {
  it('carries on the batch last run while it has anything waiting', () => {
    expect(nextRunBatch(build(), { lastRun: 100 })).toBe(100);
  });

  it('else the newest batch with something waiting', () => {
    expect(nextRunBatch(build())).toBe(200);
    const list = applyStatus(build(), 'a', 'done', 500);
    expect(nextRunBatch(list, { lastRun: 100 })).toBe(200);
  });

  it('skips the batch named, and what was already opened', () => {
    expect(nextRunBatch(build(), { except: 200 })).toBe(100);
    expect(nextRunBatch(build(), { except: 100, seen: ['c', 'd', 'e'] })).toBeUndefined();
  });

  it('is nothing when nothing waits', () => {
    expect(nextRunBatch([])).toBeUndefined();
  });
});

describe('carryOnBatch — the one reader of queueCarriesOn', () => {
  it('goes on to the next batch with something waiting, only when the setting is on', () => {
    expect(carryOnBatch({ queueCarriesOn: true }, build(), 200, ['c', 'd', 'e'])).toBe(100);
    expect(carryOnBatch({ queueCarriesOn: false }, build(), 200, ['c', 'd', 'e'])).toBeUndefined();
  });

  it('never carries on into the batch that just drained', () => {
    expect(carryOnBatch({ queueCarriesOn: true }, build(), 100, ['a'])).toBe(200);
    expect(carryOnBatch({ queueCarriesOn: true }, build(), 200, ['a', 'c', 'd', 'e'])).toBeUndefined();
  });
});

describe('addableBatches — what Add to offers', () => {
  it('every batch with something waiting, newest first; a finished one is left out', () => {
    expect(addableBatches(build()).map((b) => b.id)).toEqual([200, 100]);
    const finished = applyStatus(build(), 'a', 'done', 400);
    expect(addableBatches(finished).map((b) => b.id)).toEqual([200]);
  });
});

describe('resolveAddTarget / batchForAdd — where new links go', () => {
  it('keeps a batch that still has postings, else a new batch', () => {
    expect(resolveAddTarget(100, build())).toBe(100);
    expect(resolveAddTarget(300, build())).toBe('new');
    expect(resolveAddTarget(undefined, build())).toBe('new');
    expect(resolveAddTarget(null, build())).toBe('new');
  });

  it('never a finished batch — every posting done — until one is waiting again', () => {
    const finished = applyStatus(build(), 'a', 'done', 400);
    expect(resolveAddTarget(100, finished)).toBe('new');
    expect(resolveAddTarget(100, applyStatus(finished, 'b', 'new', 500))).toBe(100);
  });

  it('starts a batch at the moment of the add, or joins the one chosen', () => {
    expect(batchForAdd('new', 999)).toBe(999);
    expect(batchForAdd(100, 999)).toBe(100);
  });
});

describe('todaysBatch / addTargetPolicy / shownAddTarget — what Add to shows', () => {
  const at = (day: number, h: number, m = 0) => new Date(2026, 11, day, h, m).getTime();
  const now = at(22, 15);
  const on = { addToTodaysBatch: true };
  const off = { addToTodaysBatch: false };
  /** Yesterday's batch (late), and two of today's. */
  function days(): JobUrlEntry[] {
    let { list } = addUrls([], ['y1'], at(21, 23, 59));
    list = addUrls(list, ['t1'], at(22, 9)).list;
    list = addUrls(list, ['t2'], at(22, 13)).list;
    return list;
  }

  it('tells days apart by the local calendar', () => {
    expect(sameDay(at(22, 0), at(22, 23, 59))).toBe(true);
    expect(sameDay(at(21, 23, 59), at(22, 0))).toBe(false);
  });

  it('picks the newest batch begun today — never one from 23:59 yesterday', () => {
    expect(todaysBatch(days(), now)).toBe(at(22, 13));
    const yesterdayOnly = addUrls([], ['y1'], at(21, 23, 59)).list;
    expect(todaysBatch(yesterdayOnly, now)).toBeUndefined();
    expect(addTargetPolicy(on, yesterdayOnly, now)).toBe('new');
  });

  it('passes over a batch of today\'s that has finished', () => {
    const list = applyStatus(days(), 't2', 'done', at(22, 14));
    expect(todaysBatch(list, now)).toBe(at(22, 9));
    const allDone = applyStatus(list, 't1', 'done', at(22, 14));
    expect(addTargetPolicy(on, allDone, now)).toBe('new');
  });

  it('is New batch with the setting off', () => {
    expect(addTargetPolicy(on, days(), now)).toBe(at(22, 13));
    expect(addTargetPolicy(off, days(), now)).toBe('new');
  });

  it('keeps a pick made on this visit, and follows the rule without one', () => {
    expect(shownAddTarget(undefined, days(), now, on)).toBe(at(22, 13));
    expect(shownAddTarget('new', days(), now, on)).toBe('new');
    expect(shownAddTarget(at(21, 23, 59), days(), now, on)).toBe(at(21, 23, 59));
    // A picked batch that has finished since reads as New batch.
    const done = applyStatus(days(), 'y1', 'done', at(22, 14));
    expect(shownAddTarget(at(21, 23, 59), done, now, on)).toBe('new');
  });
});

describe('batchState — what a batch is now', () => {
  const b = (id: number, waiting: number, done: number) => ({ id, total: waiting + done, waiting, done });

  it('the batch the queue is running is Running, whatever its counts', () => {
    expect(batchState(b(100, 3, 2), { running: 100, staleLine: 0 })).toBe('running');
    expect(batchState(b(100, 0, 5), { running: 100, staleLine: 200 })).toBe('running');
  });

  it('waiting with some done is In progress; with none done, Not started', () => {
    expect(batchState(b(100, 3, 2), { staleLine: 0 })).toBe('started');
    expect(batchState(b(100, 3, 0), { staleLine: 0 })).toBe('fresh');
  });

  it('nothing waiting is Finished — Stale once older than the latest run', () => {
    expect(batchState(b(100, 0, 5), { staleLine: 0 })).toBe('finished');
    expect(batchState(b(100, 0, 5), { staleLine: 100 })).toBe('finished');
    expect(batchState(b(100, 0, 5), { staleLine: 200 })).toBe('stale');
  });

  it('an old batch with postings waiting is still open, never Stale', () => {
    expect(batchState(b(100, 1, 4), { staleLine: 200 })).toBe('started');
  });
});

describe('splitBatches — open ones, then the finished fold', () => {
  it('keeps each side newest first, and the running batch open', () => {
    let list = build();
    list = applyStatus(list, 'a', 'done', 500);
    // 200: three waiting (open); 100: all done (finished).
    expect(splitBatches(list, { staleLine: 0 })).toEqual({
      open: [{ id: 200, total: 3, waiting: 3, done: 0 }],
      finished: [{ id: 100, total: 2, waiting: 0, done: 2 }],
    });
    expect(splitBatches(list, { running: 100, staleLine: 0 }).open.map((x) => x.id)).toEqual([200, 100]);
  });
});

describe('asksFirst — before a bulk action on the Postings list', () => {
  it('Open and Mark done act at once up to ten, and ask above', () => {
    for (const action of ['open', 'done'] as const) {
      expect(asksFirst(action, 10)).toBe(false);
      expect(asksFirst(action, 11)).toBe(true);
    }
  });

  it('Remove always asks', () => {
    expect(asksFirst('remove', 1)).toBe(true);
  });
});
