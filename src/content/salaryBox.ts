/**
 * Which boxes on a page are one salary question, and what each of them asks for.
 *
 * The figure is often not alone: a currency list, a period list, or a From and a To
 * stand beside it, with no word of pay in their own labels. They are read as one
 * question only when they touch the figure in page order, and what a list beside it
 * shows — "USD", "Yearly" — decides what may go in the figure's box.
 */

import type { SalaryFieldKey } from '../shared/types';
import { currenciesIn, periodEntry, salaryBoxFromWords, type SalaryBox } from '../shared/salary';
import { normalizeAttr, PAY_WORDS, SALARY_EXCLUDES } from '../shared/fieldKeys';
import { isPromptText, widgetValue } from '../shared/widgets';
import type { Candidate } from './fieldDetect';
import { hasValue } from './fill';

type Role = 'amount' | 'currency' | 'period';

/** Share of a list's entries that must look alike for the list to be read by its look. */
const SHAPE_SHARE = 0.6;
const LIST_KINDS = new Set(['select', 'listbox']);
const AMOUNT_KINDS = new Set(['text', 'number', 'tel']);

/** Everything a box says about itself, as written: its labels, its question, its names. */
function wordsOf(c: Candidate): string {
  const el = c.el;
  const labels = Array.from((el as HTMLInputElement).labels ?? []).map((l) => l.textContent ?? '');
  return [
    ...labels, c.question, el.getAttribute('aria-label') ?? '', el.getAttribute('placeholder') ?? '',
    normalizeAttr(el.getAttribute('name')), normalizeAttr(el.id),
  ].join(' \n ').replace(/[^\S\n]+/g, ' ');
}

const isList = (c: Candidate) => LIST_KINDS.has(c.kind) || !!c.dropdown;

/** A native list's entries, its prompt left out. */
function entries(el: HTMLElement): Array<{ text: string; value: string }> {
  if (!(el instanceof HTMLSelectElement)) return [];
  return Array.from(el.options)
    .filter((o) => o.value.trim() !== '' && !isPromptText(o.text.trim()))
    .map((o) => ({ text: o.text.trim(), value: o.value }));
}

/** A currency or a period list, by its entries — or, drawn by the site, by its words. */
function listRole(c: Candidate): Role | undefined {
  if (!isList(c)) return undefined;
  const list = entries(c.el);
  if (list.length) {
    const share = (test: (t: string) => boolean) => list.filter((o) => test(o.text) || test(o.value)).length / list.length;
    if (share((t) => currenciesIn(t).length > 0) >= SHAPE_SHARE) return 'currency';
    if (share((t) => !!periodEntry(t)) >= SHAPE_SHARE) return 'period';
    return undefined;
  }
  const words = wordsOf(c);
  if (/\bcurrency\b/i.test(words)) return 'currency';
  // Not "Notice period".
  return /\b(pay|payment|salary|compensation|wage) (period|frequency)\b|^\W*(period|frequency|per)\W*$/im.test(words) ? 'period' : undefined;
}

const MIN_ALONE = /^(from|min|minimum)$/;
const MAX_ALONE = /^(to|up to|max|maximum)$/;

/** One end of a range with no word of pay: "From", "Max". */
function endOf(c: Candidate): 'salaryMin' | 'salaryMax' | undefined {
  if (!AMOUNT_KINDS.has(c.kind)) return undefined;
  const el = c.el;
  const own = [
    ...Array.from((el as HTMLInputElement).labels ?? []).map((l) => l.textContent), c.question,
    el.getAttribute('aria-label'), el.getAttribute('placeholder'),
  ].map((t) => normalizeAttr(t).replace(/[*:]/g, '').trim());
  if (own.some((t) => MIN_ALONE.test(t))) return 'salaryMin';
  return own.some((t) => MAX_ALONE.test(t)) ? 'salaryMax' : undefined;
}

/** A heading or legend that asks for the expected salary. */
function paySection(c: Candidate): boolean {
  const s = normalizeAttr(c.parts.section);
  return !!s && PAY_WORDS.test(s) && !SALARY_EXCLUDES.some((re) => re.test(s));
}

/** From and To, side by side, under a heading about pay — else neither is anything. */
export function salaryEnds(all: readonly Candidate[]): Map<Candidate, SalaryFieldKey> {
  const out = new Map<Candidate, SalaryFieldKey>();
  for (let i = 0; i + 1 < all.length; i++) {
    const [a, b] = [all[i], all[i + 1]];
    if (endOf(a) !== 'salaryMin' || endOf(b) !== 'salaryMax') continue;
    if (!paySection(a) || !paySection(b)) continue;
    out.set(a, 'salaryMin');
    out.set(b, 'salaryMax');
  }
  return out;
}

/** How many steps up from `a` until its block holds `b` too. */
function distance(a: HTMLElement, b: HTMLElement): number {
  let n = 0;
  for (let node: HTMLElement | null = a; node; node = node.parentElement, n++) if (node.contains(b)) return n;
  return Infinity;
}

interface Beside {
  currency?: Candidate;
  period?: Candidate;
  /** Two lists of one kind stand equally near: whose is whose cannot be told. */
  unclear?: true;
}

/**
 * The lists that belong to a figure's box: reached from it, either way, through nothing
 * but such lists and other ends of the same range. Of two of a kind, the one sharing the
 * closer block — or, equally near, neither.
 */
function beside(cand: Candidate, all: readonly Candidate[], amounts: ReadonlySet<Candidate>): Beside {
  const at = all.indexOf(cand);
  const found: Record<'currency' | 'period', Candidate[]> = { currency: [], period: [] };
  for (const step of [-1, 1]) {
    const met = new Set<Role>();
    for (let i = at + step; i >= 0 && i < all.length; i += step) {
      const role = amounts.has(all[i]) ? 'amount' : listRole(all[i]);
      if (!role) break;
      if (role === 'amount') continue;
      if (met.has(role)) break;
      met.add(role);
      found[role].push(all[i]);
    }
  }
  const out: Beside = {};
  for (const role of ['currency', 'period'] as const) {
    const [a, b] = found[role];
    if (!b) { if (a) out[role] = a; continue; }
    const [da, db] = [distance(cand.el, a.el), distance(cand.el, b.el)];
    if (da === db) out.unclear = true;
    else out[role] = da < db ? a : b;
  }
  return out;
}

/** The currency and period lists beside the page's salary figures. */
export function salaryLists(all: readonly Candidate[], amounts: ReadonlySet<Candidate>): Map<Candidate, SalaryFieldKey> {
  const out = new Map<Candidate, SalaryFieldKey>();
  for (const cand of amounts) {
    const { currency, period } = beside(cand, all, amounts);
    if (currency) out.set(currency, 'salaryCurrency');
    if (period) out.set(period, 'salaryPeriod');
  }
  return out;
}

/** What a list shows as chosen — nothing while it shows its prompt. */
function shown(c: Candidate): { text: string; value: string } | undefined {
  if (!hasValue(c.el)) return undefined;
  if (c.el instanceof HTMLSelectElement) {
    const opt = c.el.selectedOptions[0];
    return opt && { text: opt.text.trim(), value: opt.value };
  }
  return { text: widgetValue(c.el), value: '' };
}

/**
 * What this box asks for: its own words, what kind of box it is, and the lists beside
 * it. `amounts` are the page's salary figures, itself included.
 */
export function salaryBoxFor(cand: Candidate, all: readonly Candidate[], amounts: ReadonlySet<Candidate>): SalaryBox {
  const el = cand.el;
  // A period list is answered in the period of the figure beside it.
  if (listRole(cand) === 'period') {
    return { numeric: false, periodChoices: el instanceof HTMLSelectElement ? entries(el) : undefined };
  }
  const box = salaryBoxFromWords(paySection(cand) ? `${wordsOf(cand)} \n ${cand.parts.section ?? ''}` : wordsOf(cand));
  if (el instanceof HTMLInputElement) {
    if (el.type === 'number' || /^(numeric|decimal)$/i.test(el.inputMode || el.getAttribute('inputmode') || '')
      || /^\^?(\[0-9[.,]*\]|\\d)[+*{]/.test(el.pattern ?? '')) box.numeric = true;
    if (el.maxLength > 0) box.maxLength = el.maxLength;
  }

  const lists = beside(cand, all, amounts);
  if (lists.unclear) box.unsupported = true;
  // The lists say the currency and the period: the figure's box wants the figure.
  if (lists.currency || lists.period) box.numeric = true;
  if (lists.period) {
    const says = shown(lists.period);
    if (says) {
      const period = periodEntry(says.text) ?? periodEntry(says.value);
      if (period === 'monthly' || period === 'yearly') box.period = period;
      else box.unsupported = true;
    } else if (!box.period && lists.period.el instanceof HTMLSelectElement) box.periodChoices = entries(lists.period.el);
  }
  if (lists.currency) {
    const says = shown(lists.currency);
    if (says) {
      const named = currenciesIn(`${says.text} ${says.value}`);
      if (named.length) box.currencies = named;
      else box.unsupported = true;
    } else if (lists.currency.el instanceof HTMLSelectElement) box.currencyChoices = entries(lists.currency.el);
  }
  return box;
}
