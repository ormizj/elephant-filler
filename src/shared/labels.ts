/**
 * The one place the user-facing *wording on controls and statuses* is written —
 * the counterpart to `help.ts`, which owns the longer *explanations*. Before this
 * existed the same three field outcomes were worded four different ways (the row
 * aria-label, the legend key, the summary line and the setup legend all disagreed),
 * and every button label was a string literal wherever it happened to be built.
 *
 * The `Record<…>` types are load-bearing in the same way help.ts's are: a new
 * `MatchConfidence` or a new `ActionKey` fails `npm run typecheck` until it has
 * been given words here, so the vocabulary cannot silently grow a synonym.
 *
 * Note the dot *class* stays the `MatchConfidence` value itself (`cf-dot high` /
 * `low` / `none`, aliased to ok/warn/none in primitives.css) — this file governs
 * the words, not the class names.
 */

import type { JobUrlStatus, LearnNote, LearnVerb, MatchConfidence, Profile } from './types';
import { convert, type ExchangeRates } from './exchange';
import { amountsFor, defaultPeriod, salaryValue, type SalaryPeriod } from './salary';
import { derivePhoneParts } from './phoneParts';
import type { SyncBadgeState } from './syncBadge';
import type { AnswerList } from './answerLists';
import type { JobView } from './jobUrls';
import type { AddedPreset } from './postingsFilter';
import type { BatchState, BatchSummary, PostingsAction } from './batches';
import { daysBack, formatDay, formatDayTime, relativeDay } from './timeText';

export interface StatusText {
  /** Capitalised, for the stat-tile caption: "Filled" / "To check" / "New". */
  tile: string;
  /** Lower-case chip/legend/summary word: "filled" / "to check" / "new". */
  word: string;
  /** The spoken descriptor for a dot's `aria-label` — a touch more explicit. */
  aria: string;
}

/**
 * The three outcomes of an input, worded once. `high` is an answer that is in the
 * box — ours, or the user's; `low` is a guess, or a match with nothing to fill it
 * with; `none` is a question nothing recognised yet — not a failure: the user
 * answers it, and the answer is remembered for the next form that asks.
 */
export const STATUS_TEXT: Record<MatchConfidence, StatusText> = {
  high: { tile: 'Filled', word: 'filled', aria: 'filled' },
  low: { tile: 'To check', word: 'to check', aria: 'needs review' },
  none: { tile: 'New', word: 'new', aria: 'not recognised yet' },
};

/**
 * Where the page is, as the card's banner says it. `shared/flowState.ts` decides
 * which; this is what each is called. There is no sending any more — the user
 * presses the site's own button — so the states are only about the filling, and
 * about whether this posting was already done with.
 */
export type FlowKey = 'alreadyDone' | 'ready' | 'nothing' | 'empty' | 'watching';

export interface FlowText {
  title: string;
  detail: string;
}

export const FLOW_TEXT: Record<FlowKey, FlowText> = {
  // `{when}` is filled by `flowBanner`, or removed on an entry with no date.
  alreadyDone: {
    title: 'Already done',
    detail: 'was marked done{when}. The form was filled again anyway — set it back to New in Options → Queue if you are not finished with it.',
  },
  // The resting state: the extension's part is done and the rest is the user's.
  // It names the site's own button because that is the one thing left, and the one
  // thing the extension will never do.
  ready: { title: 'Filled — submit on the site when you are ready', detail: 'Nothing is ever sent for you.' },
  // A page with inputs, none of them recognised. Not a failure: answering them is
  // how they are learned, and the sentence says so.
  nothing: {
    title: 'Nothing recognised yet',
    detail: 'Answer them yourself — each answer is remembered for the next form that asks.',
  },
  // The card opened from the always-on pill on a page with nothing to fill. Says
  // what the extension is doing here, because that is why the pill is showing.
  watching: {
    title: 'Watching this page',
    detail: 'Anything that appears is filled as it does, and the answers you type are remembered.',
  },
  // Not "no form was found here": this is reached when the profile is empty, and
  // only the profile can cause it.
  empty: {
    title: 'Nothing to fill with yet',
    detail: 'Your profile is empty — add your details and your CV in Options → Profile.',
  },
};

/**
 * The tag in the popup's header: what the extension is doing on the tab in front.
 * `help.ts` `POPUP_TAG_HELP` explains each one, behind the `?` beside it.
 */
export type PopupTag = 'blocked' | 'paused' | 'queue' | 'filled' | 'on';

export const POPUP_TAG_TEXT: Record<PopupTag, string> = {
  blocked: 'can’t fill',
  paused: 'paused',
  queue: 'queue',
  filled: 'filled',
  on: 'on',
};

/**
 * The verbs on the extension's buttons. Kept together so the same action reads
 * the same on every surface — the card's footer, its rows, the popup.
 */
export type ActionKey =
  | 'next'
  | 'stopQueue'
  | 'startQueue'
  | 'rerun'
  | 'fillAgain'
  | 'done'
  | 'learned'
  | 'answered'
  | 'undo'
  | 'ignored';

export const ACTION_LABELS: Record<ActionKey, string> = {
  // A queue tab's way on: this posting is done — the same as closing its tab — and
  // the next one opens. The pill's second half, and the card's queue block. Not
  // "Skip": it is pressed just as often after applying.
  next: 'Next →',
  // The queue's own control, in the card's queue block, the popup and Options.
  // Named in full: a bare "Stop" beside a posting does not say what stops.
  stopQueue: 'Stop queue',
  startQueue: 'Start queue',
  rerun: 'Re-run',
  // The footer's one visible action. "Fill again" rather than "Re-run": it is what
  // the press does to the page, and it never writes over an answer already there.
  fillAgain: 'Fill again',
  done: 'Done',
  // A row's tags once the user has been at it. Rows hold still, so the tag is what
  // says something happened: "Remembered" — next time this question gets what they
  // left in it; "Yours" — they answered it, and it was not kept (long text, a tick box).
  learned: 'Remembered',
  answered: 'Yours',
  // Takes back what was just learned, and leaves that question to the user.
  undo: 'Undo',
  // A question a lesson sets aside: the user emptied what we put there, or undid it.
  ignored: 'Won’t fill',
};

/** The verb before a learned answer's name, on the pill and in the open card. */
export const LEARN_VERBS: Record<LearnVerb, string> = {
  remembered: 'Remembered',
  updated: 'Updated',
  wontFill: 'Won’t fill',
};

/** "Remembered · Notice period" — what was just learned, beside its Undo. */
export function learnText(note: LearnNote): string {
  return `${LEARN_VERBS[note.verb]} · ${note.label}`;
}

/**
 * A batch's short name: the day of its first add — "Dec 5" — with the time when
 * another of `ids` began the same day ("Dec 5, 14:30"), so two never read alike.
 */
export function batchName(id: number, ids: readonly number[] = [], now: number = Date.now(), locale?: string): string {
  const day = (t: number) => new Date(t).toDateString();
  const twin = ids.some((other) => other !== id && day(other) === day(id));
  return twin ? formatDayTime(id, now, locale) : formatDay(id, now, locale);
}

/**
 * A batch in Start's picker: "Dec 5 — 51 waiting · 9 done". The list's label says
 * "Batch", so the option does not: on a phone the words after it were cut off.
 */
export function batchPickText(b: Pick<BatchSummary, 'waiting' | 'done'>, name: string): string {
  const done = b.done ? ` · ${b.done} done` : '';
  return `${name} — ${b.waiting} waiting${done}`;
}

/**
 * A batch in a list labelled for batches (Add to): "Dec 5 · 12
 * links".
 */
export function batchAddText(b: Pick<BatchSummary, 'total'>, name: string): string {
  return `${name} · ${b.total} link${b.total === 1 ? '' : 's'}`;
}

/** A batch's state, in the words of the Batch lists (`batchState`). */
export const BATCH_STATE_TEXT: Record<BatchState, string> = {
  running: 'Running',
  started: 'In progress',
  fresh: 'Not started',
  finished: 'Finished',
  stale: 'Stale',
};

/** The Batch lists (Postings' filter): the group after the open batches. */
export const FINISHED_BATCHES_TEXT = 'Finished batches';

/** A batch in the Batch lists (Postings' filter), its state in words: "Dec 1 · 5 links · stale". */
export function batchOptionText(b: Pick<BatchSummary, 'total'>, name: string, state: BatchState): string {
  return `${batchAddText(b, name)} · ${BATCH_STATE_TEXT[state].toLowerCase()}`;
}

/** "Add to"'s first choice. */
export const NEW_BATCH_TEXT = 'New batch';

/** Beside a done posting's dates when it is stale: why it is apart. */
export const STALE_ROW_NOTE = 'earlier batch';

/**
 * A posting's small line in Options: "added Dec 5 · done Dec 6 · earlier batch".
 * It carries the state — there is no tag on the row (the filters above already
 * say it): a done posting has its done day, a stale one says why it is apart, and
 * a status this build does not know is named as it came.
 */
export function postingLine(p: { added: string; done?: string; stale?: boolean; other?: string }): string {
  const bits = [`added ${p.added}`];
  if (p.done) bits.push(`done ${p.done}`);
  if (p.stale) bits.push(STALE_ROW_NOTE);
  if (p.other) bits.push(p.other);
  return bits.join(' · ');
}

/**
 * The queue on a queue tab's pill, beside what was filled: "Queue 9/60". Short on
 * purpose — the pill sits in a corner of somebody else's page, and the batch's name
 * is in the card.
 */
export function pillQueueText(done: number, total: number): string {
  return total > 0 ? `Queue ${done}/${total}` : 'Queue';
}

/**
 * The queue's state in words — the card's queue block and the popup's: "Queue
 * running · Dec 5". Paired with `.cf-queue-dot`; the count stands beside it.
 */
export function queueStateText(state: { active?: boolean }, batch?: string): string {
  const name = state.active ? 'Queue running' : 'Queue';
  return batch ? `${name} · ${batch}` : name;
}

/** The batch's count, beside its state: "9/60 done". Nothing for an empty batch. */
export function queueCountText(done: number, total: number): string {
  return total > 0 ? `${done}/${total} done` : '';
}

/**
 * What is left of the batch: "2 open · 49 waiting". Not "filled" — in this
 * extension "filled" is a field that took a value.
 */
export function queueLeftText(inFlight: number, queued: number): string {
  return `${inFlight} open · ${queued} waiting`;
}

/**
 * What the queue's controls say to a screen reader — the words on the buttons do
 * not say what happens to the tabs.
 */
export const QUEUE_CONTROL_ARIA = {
  start: 'Start queue — the postings waiting open in tabs, a few at a time',
  stop: 'Stop the queue — its tabs close, and their postings stay waiting',
  next: 'Next posting — this one is marked done, and the next one opens',
} as const;

/**
 * What one press of "Add to queue" did — the dialog's title and line, or (with
 * nothing added) the status line on its own. Built, because it carries counts.
 */
export function addedText(added: number, already: number, into?: string): { title: string; detail: string } {
  const links = (n: number) => `${n} link${n === 1 ? '' : 's'}`;
  if (added === 0) {
    return {
      title: already === 1 ? 'That link is already in the queue' : `All ${links(already)} are already in the queue`,
      detail: '',
    };
  }
  // `into`: the batch's name, or NEW_BATCH_TEXT for one this add started.
  const where = into === undefined ? '' : into === NEW_BATCH_TEXT ? 'In a new batch.' : `In the batch of ${into}.`;
  const dup = already === 0 ? '' : `${already} ${already === 1 ? 'was' : 'were'} already in it.`;
  return {
    title: `Added ${links(added)} to the queue`,
    detail: [where, dup].filter(Boolean).join(' '),
  };
}

const postings = (n: number): string => `${n} posting${n === 1 ? '' : 's'}`;

/** The action bar's dropdown: each action, with how many postings it would take. */
const POSTINGS_ACTION_TEXT: Record<PostingsAction, string> = {
  open: 'Open in tabs',
  done: 'Mark done',
  remove: 'Remove',
};
export function postingsActionText(action: PostingsAction, n: number): string {
  return `${POSTINGS_ACTION_TEXT[action]} (${n})`;
}

/** The bar's one button: what a press does, with the count; at none, the verb alone. */
export function postingsGoText(action: PostingsAction, n: number): string {
  if (n === 0) return postingsConfirmButton(action);
  switch (action) {
    case 'open': return `Open ${postings(n)}`;
    case 'done': return `Mark ${n} done`;
    case 'remove': return `Remove ${postings(n)}`;
  }
}

/** What a confirm has to say besides the count. */
export interface PostingsConfirmContext {
  /** Sync is on: a removal reaches the other browser. */
  syncOn: boolean;
}

/** The bar's confirm: how many, and what the press will do besides. */
export function postingsConfirmText(action: PostingsAction, n: number, ctx: PostingsConfirmContext): string {
  switch (action) {
    case 'open':
      return `Open ${postings(n)} in new tabs? Closing a tab marks its posting done.`;
    case 'done':
      return `Mark ${postings(n)} done?`;
    case 'remove':
      return `Remove ${postings(n)} from the queue?${
        ctx.syncOn ? ' Sync is on, so the other browser removes them too at the next sync.' : ''}`;
  }
}

/** The confirm's own button. */
export function postingsConfirmButton(action: PostingsAction): string {
  return { open: 'Open', done: 'Mark done', remove: 'Remove' }[action];
}

/** What one press did, beside its Undo. */
export function postingsResultText(action: PostingsAction, n: number): string {
  switch (action) {
    case 'open': return `Opened ${postings(n)}`;
    case 'done': return `Marked ${postings(n)} done`;
    case 'remove': return `Removed ${postings(n)}`;
  }
}

/** What the Undo took back. */
export function postingsUndoneText(action: PostingsAction, n: number): string {
  switch (action) {
    case 'open': return n === 1 ? 'Closed that tab' : `Closed those ${n} tabs`;
    case 'done': return n === 1 ? 'Set that posting back to New' : `Set those ${n} postings back to New`;
    case 'remove': return n === 1 ? 'Put that posting back' : `Put those ${n} postings back`;
  }
}

/**
 * The words beside the bar's tick box — the list's count, and how much of it an
 * action would take: "16 postings, all ticked", "15 of 16 ticked".
 */
export function postingsSummary(shown: number, ticked: number): string {
  if (shown === 0) return 'No postings';
  if (ticked === shown) return shown === 1 ? '1 posting, ticked' : `${postings(shown)}, all ticked`;
  return `${ticked || 'None'} of ${shown} ticked`;
}

/* The bar on top of Your answers, Also asked as and Won't fill: one press for every
   entry the list's search shows. */

const LIST_NOUN: Record<AnswerList, string> = { custom: 'answer', also: 'question', wontfill: 'question' };
const entries = (list: AnswerList, n: number): string => `${n} ${LIST_NOUN[list]}${n === 1 ? '' : 's'}`;

/** "25 answers", or under a search "3 of 25 answers". */
export function listCountText(list: AnswerList, found: number, total: number): string {
  return found === total ? entries(list, total) : `${found} of ${entries(list, total)}`;
}

/** The bar's button — Won't fill's own verb is Fill again, as on each of its rows. */
export function listGoText(list: AnswerList, n: number): string {
  return list === 'wontfill' ? `Fill ${entries(list, n)} again` : `Remove ${entries(list, n)}`;
}

/** What it asks first. `linked`: the questions that go with the answers. */
export function listConfirmText(list: AnswerList, n: number, ctx: { linked: number; syncOn: boolean }): string {
  const it = n === 1 ? 'it' : 'they';
  const ask: Record<AnswerList, string> = {
    custom: ctx.linked
      ? `Remove ${entries('custom', n)}, and the ${ctx.linked === 1 ? 'question' : `${ctx.linked} questions`} ${it} ${n === 1 ? 'fills' : 'fill'}?`
      : `Remove ${entries('custom', n)}?`,
    also: `Remove ${entries('also', n)}? Your details keep their values.`,
    wontfill: `Fill ${entries('wontfill', n)} again?`,
  };
  const sync = list === 'wontfill'
    ? ' Sync is on, so the other browser fills them too after the next sync.'
    : ' Sync is on, so the other browser removes them too at the next sync.';
  return ask[list] + (ctx.syncOn ? sync : '');
}

/** The confirm's own button. */
export const LIST_CONFIRM_BUTTON: Record<AnswerList, string> = {
  custom: 'Remove', also: 'Remove', wontfill: 'Fill again',
};

/** What one press did, beside its Undo. */
export function listResultText(list: AnswerList, n: number): string {
  return list === 'wontfill' ? `Fills ${entries(list, n)} again` : `Removed ${entries(list, n)}`;
}

/** What the forms over Your answers and Also asked as say when a part is missing. */
export const ADD_MISSING_TEXT = {
  question: 'Type the question first.',
  answer: 'Give it an answer first.',
  detail: 'Choose a detail first.',
  wording: 'Type a wording first.',
} as const;

/** What an add did: the questions it saved, and what fills them now. */
export function addedToListText(questions: string[], answer: string): string {
  const many = questions.length > 1;
  return `Saved — “${questions.join('”, “')}” ${many ? 'are' : 'is'} filled with ${answer}`;
}

/** The question has an answer already: it is opened, not added twice. */
export function alreadyAnsweredText(label: string): string {
  return `You already have an answer for “${label}” — it is open below.`;
}

/** What the Undo took back. */
export function listUndoneText(list: AnswerList, n: number): string {
  return list === 'wontfill' ? `Set ${entries(list, n)} aside again` : `Put ${entries(list, n)} back`;
}

/** The chips under the Postings filters' Added dates. */
export const ADDED_PRESET_LABELS: Record<AddedPreset, string> = {
  today: 'Today',
  week: 'Last 7 days',
  month: 'Last 30 days',
  overWeek: 'Over a week ago',
  overMonth: 'Over a month ago',
};

/**
 * The Added range in words, under the date boxes: `from` is the first
 * day's start, `before` the start of the day after the last (either may be open).
 * Empty with neither set — every posting, nothing to say.
 */
export function addedRangeText(from: number | undefined, before: number | undefined, now: number = Date.now()): string {
  const last = before === undefined ? undefined : before - 1;
  if (from === undefined && last === undefined) return '';
  if (from !== undefined && last !== undefined) {
    if (last < from) return 'No day is both after the first date and before the second';
    if (daysBack(from, now) === daysBack(last, now)) return `Added ${relativeDay(from, now)}`;
    return `Added between ${relativeDay(from, now)} and ${relativeDay(last, now)}`;
  }
  if (from !== undefined) {
    const days = daysBack(from, now);
    if (days <= 0) return 'Added today';
    return `Added in the last ${days + 1} days`;
  }
  return `Added ${relativeDay(last!, now)} or earlier`;
}


/**
 * The sync badge's words (`shared/syncBadge.ts`). "Synced" is followed by how
 * long ago — "Synced · 2 min ago" — built there, because it carries the time.
 */
export const SYNC_BADGE_TEXT: Record<SyncBadgeState, string> = {
  synced: 'Synced',
  running: 'Syncing…',
  failed: 'Sync failed',
  retrying: 'Sync will retry',
  never: 'Not synced yet',
};

/* ---------------- The pill ---------------- */

export interface PillInput {
  filled: number;
  /** Questions nothing recognised yet. */
  fresh: number;
  rows: number;
  alreadyDone?: boolean;
  /** Just learned from an answer — shown for a moment instead of the counts, beside an Undo. */
  learn?: LearnNote;
  /** Just switched off from the card — said for a moment before the pill goes. */
  paused?: boolean;
  /** The switch is off. Only a queue tab keeps its pill then: the queue is on it. */
  off?: boolean;
}

/**
 * The pill's words. It is the one mark the extension keeps on every page while it
 * is on, so on a page with nothing to fill it says *that it is on* rather than
 * "0 filled" — the user should always be able to tell it is reading the page.
 */
export function pillText(p: PillInput): string {
  if (p.paused) return 'Paused · turn back on from the toolbar button';
  if (p.learn) return learnText(p.learn);
  if (p.alreadyDone) return 'Already done';
  // What was filled stays filled while it is paused; only "On" would be untrue.
  if (!p.rows) return p.off ? 'Paused' : 'On · learning';
  return p.fresh ? `${p.filled} filled · ${p.fresh} new` : `${p.filled} filled`;
}

/* ---------------- The field chip ---------------- */

/**
 * The field chip beside the box the user is in, and its menu (`content/bindChip.ts`).
 * A recognised box's chip carries its field's name instead of `setField`.
 */
export const BIND_TEXT = {
  setField: 'Set field',
  notFilled: 'Not filled here',
  menuTitle: 'Fill this box with',
  /** The menu's last line: none of these — clear a wrong fill and learn the answer typed instead. */
  somethingElse: 'Something else…',
  nothingFits: 'Nothing in your profile fits this box yet.',
  openOptions: 'Add it in Options',
  /** Heard after the chip's own words, never seen: what pressing it does. */
  chipHint: ', choose what fills this box',
  searchPlaceholder: 'Search your details',
  searchLabel: 'Search what fills this box',
} as const;

/**
 * An upload whose `accept` does not take the document: what it takes, and which file
 * was left out — "takes images only, not cv.pdf". Lower case, to follow a field's name.
 */
export function refusedUploadText(takes: string, file: string | undefined): string {
  return `takes ${takes} only${file ? `, not ${file}` : ''}`;
}

/**
 * The line under the field menu's items, when it is not showing everything: how many
 * more there are and that typing finds them, or that nothing matches. Nothing when
 * every value is on show.
 */
export function bindMenuHint(view: { items: readonly unknown[]; hidden: number; searched: boolean }): string | undefined {
  if (view.searched) {
    if (!view.items.length) return 'Nothing of yours matches.';
    return view.hidden ? `${view.hidden} more match — keep typing.` : undefined;
  }
  if (!view.hidden) return undefined;
  const details = view.hidden === 1 ? 'detail' : 'details';
  return view.items.length
    ? `${view.hidden} more ${details} — type to find one.`
    : `Type to find one of your ${view.hidden} ${details}.`;
}


/* ---------------- A phone number in parts ---------------- */

/** One line under a detail in Options: what a kind of box will get from it. */
export interface SplitLine {
  label: string;
  /** The parts with a dot between them — or, when it cannot split, how to make it. */
  text: string;
  ok: boolean;
}

/**
 * How the two numbers in the profile split, for Options → Profile: what a form that
 * asks for a dial code, or a prefix, in a box of its own will get. A line only for a
 * number that is there.
 */
export function phoneSplitLines(phone: string, local: string): SplitLine[] {
  const p = derivePhoneParts(phone.trim() || undefined, local.trim() || undefined);
  const out: SplitLine[] = [];
  if (phone.trim()) {
    out.push(p.phoneCountryCode
      ? { label: 'With a dial code', text: `${p.phoneCountryCode} · ${p.phoneAfterCode}`, ok: true }
      : { label: 'With a dial code', text: 'Can’t split — put a space after the country code', ok: false });
  }
  if (phone.trim() || local.trim()) {
    const rest = p.phoneLocalPrefix ? [p.phoneLocalPrefix, p.phoneLocalSuffix] : [p.phoneAfterPrefix];
    out.push(p.phonePrefix
      ? { label: 'With a prefix', text: [p.phonePrefix, ...rest].join(' · '), ok: true }
      : { label: 'With a prefix', text: 'Can’t split — put a space or dash after the prefix', ok: false });
  }
  return out;
}

const PERIOD_TEXT: Record<SalaryPeriod, string> = { monthly: 'monthly', yearly: 'yearly' };

/**
 * What forms will get from the salary in the profile, for Options → Profile: a box to
 * write in, a box for numbers, and each period named. Nothing while no amount is there.
 */
export function salaryLines(values: Profile['values']): SplitLine[] {
  const profile: Profile = { values };
  const usual = defaultPeriod(profile);
  if (!usual) return [];
  const problem = (['monthly', 'yearly'] as const).flatMap((period): SplitLine[] => {
    const a = amountsFor(profile, period);
    if (a !== 'unreadable' && a !== 'reversed') return [];
    return [{
      label: `The ${PERIOD_TEXT[period]} amounts`,
      text: a === 'reversed' ? 'The minimum is above the maximum' : 'Can’t read these — write a number, like 25,000',
      ok: false,
    }];
  });
  const line = (label: string, value: string | undefined, none: string): SplitLine =>
    (value ? { label, text: value, ok: true } : { label, text: none, ok: false });
  const lines: SplitLine[] = [];
  if (typeof amountsFor(profile, usual) === 'object') {
    lines.push(
      line('A text box', salaryValue(profile, 'salary', { numeric: false }), ''),
      line('A box for numbers', salaryValue(profile, 'salary', { numeric: true }), 'Left for you — it takes one number, not a range'),
    );
  }
  for (const period of ['monthly', 'yearly'] as const) {
    if (typeof amountsFor(profile, period) === 'string') continue;
    lines.push(line(`Asked ${PERIOD_TEXT[period]}`, salaryValue(profile, 'salary', { numeric: false, period }), 'Left for you — no amount here'));
  }
  return [...lines, ...problem];
}

/**
 * One currency's rate against the user's, and what a form asking in it would get from
 * the salary: per month and per year, whichever is kept. Nothing without a rate.
 */
export function rateLines(values: Profile['values'], rates: ExchangeRates, code: string): SplitLine[] {
  const ours = values.salaryCurrency;
  const one = ours ? convert(1, code, ours, rates) : undefined;
  if (one === undefined) return [];
  const digits = one < 1 ? { maximumSignificantDigits: 3 } : { minimumFractionDigits: 2, maximumFractionDigits: 2 };
  const lines: SplitLine[] = [{ label: 'Rate', text: `1 ${code} = ${one.toLocaleString('en-US', digits)} ${ours}`, ok: true }];
  for (const [period, label] of [['monthly', 'Per month'], ['yearly', 'Per year']] as const) {
    const pay = salaryValue({ values }, 'salary', { numeric: false, period, currencies: [code], rates });
    if (pay) lines.push({ label, text: pay.replace(/ per \w+$/, ''), ok: true });
  }
  return lines;
}

export const RATES_TEXT = {
  /** The list's first entry, as Currency has "Not set": none picked, nothing shown. */
  choose: 'Choose a currency',
  getting: 'Getting the rates…',
  failed: 'Could not get the rates. Check your connection, then pick the currency again.',
  /** The list of currencies a form may ask in. */
  pick: (ours: string) => (ours ? `Convert from ${ours} to` : 'Convert to'),
  noCurrency: 'Choose your currency above to see its rates.',
  none: (code: string) => `There is no rate for ${code}, so a form asking in it is left for you.`,
  from: (when: string) => `Rates from frankfurter.dev · ${when}`,
};

/** The pill's accessible name: what it is, and what pressing it does. */
export const PILL_ARIA = 'Elephant Filler is on and learning on this page — open the report';

/**
 * The pill's accessible name as it stands: paused or on, and — on a queue tab — the
 * queue it carries ("… Queue running · Dec 5, 9 of 60 done").
 */
export function pillAria(p: {
  off?: boolean;
  queue?: { active?: boolean; done: number; total: number; batchName?: string };
} = {}): string {
  const head = p.off ? 'Elephant Filler is paused on this browser — open the report' : PILL_ARIA;
  if (!p.queue) return head;
  const count = p.queue.total > 0 ? `, ${p.queue.done} of ${p.queue.total} done` : '';
  return `${head}. ${queueStateText(p.queue, p.queue.batchName)}${count}`;
}

/** The on/off switch on the card and in the popup, as a screen reader hears it. */
export const SWITCH_ARIA = 'Fill and learn on this browser';

/* ---------------- Posting statuses ---------------- */

/**
 * What each posting status is called where it is offered as a choice — the
 * queue filters and a row's status control. Keyed off `JobUrlStatus`, so a new
 * status must be given words before `ALL_JOB_STATUSES` can offer it.
 */
export const JOB_STATUS_LABELS: Record<JobUrlStatus, string> = {
  new: 'New',
  done: 'Done',
};

/** How a posting is shown in Options (`jobView`): Stale is a view of Done, never stored. */
export const JOB_VIEW_LABELS: Record<JobView, string> = {
  new: 'New',
  done: 'Done',
  stale: 'Stale',
};
