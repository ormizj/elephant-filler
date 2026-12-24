/**
 * The salary the user expects, in the shape each box asks for it — pure.
 *
 * The user keeps a monthly and a yearly amount, each a minimum and a maximum, one
 * currency, and which period to use when a form does not say. The period is never
 * converted: a yearly figure is not always twelve monthly ones. The currency is, at the
 * day's rate, for a box that names another one. The fields that *fill* —
 * `salary`, `salaryMin`, `salaryMax`, `salaryPeriod` — are **derived, never stored**,
 * like the parts of a phone number, and a page never writes any of it.
 *
 * The period comes from the **box**, not from the field: a question taught "this is my
 * salary" gets the yearly amount on a form that says yearly.
 *
 * It fails closed. A box naming a currency there is no rate for, asking for net pay or an hourly
 * rate, or taking one number where the user keeps a range, has no value here, and is
 * left for the user: a wrong figure in an employer's form is worse than a blank one.
 */

import type { FieldId, Profile, SalaryFieldKey } from './types';
import { convert, roundAmount, type ExchangeRates } from './exchange';

export type SalaryPeriod = 'monthly' | 'yearly';

/** The fields that fill, none of them ever written from a page. */
export const SALARY_FIELDS: readonly SalaryFieldKey[] = ['salary', 'salaryMin', 'salaryMax', 'salaryCurrency', 'salaryPeriod'];

const FIELD_SET: ReadonlySet<string> = new Set(SALARY_FIELDS);

export function isSalaryField(id: FieldId | undefined): id is SalaryFieldKey {
  return !!id && FIELD_SET.has(id);
}

/** The salary fields read off others. The currency is kept under its own key. */
export function isDerivedSalary(id: FieldId): boolean {
  return isSalaryField(id) && id !== 'salaryCurrency';
}

/** One entry of a list: its words and its value. */
interface Option { text: string; value: string }

/** What one box asks for, beyond "a salary". */
export interface SalaryBox {
  /** The period it names, or the list beside it shows. */
  period?: SalaryPeriod;
  /** The currencies it names, or the list beside it shows: ISO codes, or `$` for any dollar. */
  currencies?: string[];
  /** It takes a bare number. */
  numeric: boolean;
  /** Net pay, an hourly rate, thousands: nothing the profile keeps. */
  unsupported?: true;
  /** The entries of an unanswered period list beside it. */
  periodChoices?: readonly Option[];
  /** The entries of an unanswered currency list beside it. */
  currencyChoices?: readonly Option[];
  maxLength?: number;
  /** The exchange rates, when there are any to go by. */
  rates?: ExchangeRates;
}

/* ---------------- Amounts ---------------- */

/** One amount, however it is punctuated. Two numbers, or none, is no amount. */
export function parseAmount(text: string): number | undefined {
  const m = /^\D*?(\d(?:[\d.,'’\s]*\d)?)\s*(k(?![a-z]))?(\D*)$/i.exec(text.normalize('NFKC').trim());
  if (!m || /^\s*(m|mil|million|lakh|lac|lpa|crore|cr)\b/i.test(m[3])) return undefined;
  let digits = m[1].replace(/['’\s]/g, '');
  let cents = '';
  const tail = /[.,](\d{1,2})$/.exec(digits);
  if (tail) { cents = tail[1]; digits = digits.slice(0, tail.index); }
  if (!/^\d+$/.test(digits)) {
    // Thousands in threes, or the Indian way: 12,00,000.
    if (!/^\d{1,3}(?:([.,])\d{3})(?:\1\d{3})*$/.test(digits) && !/^\d{1,2}(,\d{2})+,\d{3}$/.test(digits)) return undefined;
    digits = digits.replace(/[.,]/g, '');
  }
  const n = Number(cents ? `${digits}.${cents}` : digits) * (m[2] ? 1000 : 1);
  return n > 0 ? n : undefined;
}

const pretty = (n: number) => n.toLocaleString('en-US');

interface Amounts { min?: number; max?: number }

/** What is wrong with a period's two amounts, for Options to say. */
export type AmountProblem = 'unreadable' | 'reversed';

export function amountsFor(profile: Profile, period: SalaryPeriod): Amounts | AmountProblem | undefined {
  const v = profile.values;
  const [lo, hi] = period === 'monthly' ? [v.salaryMonthlyMin, v.salaryMonthlyMax] : [v.salaryYearlyMin, v.salaryYearlyMax];
  if (!lo?.trim() && !hi?.trim()) return undefined;
  const min = lo?.trim() ? parseAmount(lo) : undefined;
  const max = hi?.trim() ? parseAmount(hi) : undefined;
  if ((lo?.trim() && !min) || (hi?.trim() && !max)) return 'unreadable';
  if (min && max && min > max) return 'reversed';
  return { min, max };
}

function usable(profile: Profile, period: SalaryPeriod): Amounts | undefined {
  const a = amountsFor(profile, period);
  return typeof a === 'object' ? a : undefined;
}

const other = (p: SalaryPeriod): SalaryPeriod => (p === 'monthly' ? 'yearly' : 'monthly');

/** The period used when a form does not say: the user's choice, or the only one kept. */
export function defaultPeriod(profile: Profile): SalaryPeriod | undefined {
  const chosen: SalaryPeriod = profile.values.salaryDefaultPeriod === 'yearly' ? 'yearly' : 'monthly';
  return [chosen, other(chosen)].find((p) => amountsFor(profile, p) !== undefined);
}

/** The profile keeps an amount at all, readable or not. */
export function hasSalary(profile: Profile): boolean {
  return defaultPeriod(profile) !== undefined;
}

/* ---------------- What a box says ---------------- */

const YEARLY = /\b(annual(ly|ized|ised)?|year(ly|s)?|annum|yr|p\.?a)\b/i;
const MONTHLY = /\b(month(ly|s)?|p\.?m|mo)\b/i;
const OTHER_PERIOD = /\b(hour(ly|s)?|hr|day|daily|week(ly|s)?|fortnight(ly)?)\b/i;
const NET = /\bnet\b|\bafter[- ]tax|\btake[- ]?home\b/i;
const THOUSANDS = /\bthousands?\b|\bin k\b|\(k\)|\p{Sc}\s?k\b|\blakhs?\b|\blpa\b|\bmillions?\b/iu;
const NUMBERS_ONLY = /\b(numbers?|digits?|numeric|numerals?)( characters| values?)? only\b|\bonly (numbers?|digits?|numeric)\b|\bno (symbols|commas|currency symbols?)\b/i;

/** The one period words name. Both, or neither: undefined. */
function periodOf(text: string): SalaryPeriod | undefined {
  const y = YEARLY.test(text);
  const m = MONTHLY.test(text);
  return y === m ? undefined : y ? 'yearly' : 'monthly';
}

/**
 * A pay period and nothing else — "Monthly", "per year", "/ hour", "Bi-weekly". Never
 * "1 month" or "Less than a year", which is a notice period or an experience list, and
 * "Semi-monthly" is a period of its own.
 */
const PERIOD_ENTRY = /^\W*(?:gross\W+)?(?:(?:per|a|an|each)\s+)?(?:(semi|bi|twice)\W*)?(hour(?:ly)?|hr|day|daily|week(?:ly)?|fortnight(?:ly)?|month(?:ly)?|quarter(?:ly)?|year(?:ly)?|annual(?:ly)?|annum|yr|mo|p\.?a\.?)(?:\s+(?:salary|gross|rate|basis|pay))?\W*$/i;

/** The pay period one entry of a list is; `other` for one the profile does not keep. */
export function periodEntry(text: string): SalaryPeriod | 'other' | undefined {
  const m = PERIOD_ENTRY.exec(text.trim());
  if (!m) return undefined;
  return m[1] ? 'other' : periodOf(m[2]) ?? 'other';
}

const CODES: ReadonlySet<string> = new Set(
  (Intl as { supportedValuesOf?: (key: string) => string[] }).supportedValuesOf?.('currency')
    ?? ['USD', 'EUR', 'GBP', 'ILS', 'CAD', 'AUD', 'CHF', 'INR', 'JPY', 'SEK', 'NOK', 'DKK', 'PLN', 'CZK', 'SGD', 'NZD', 'BRL', 'ZAR'],
);

/** Every currency the browser knows, for a list to pick one from. */
export const CURRENCY_CODES: readonly string[] = [...CODES].sort();

/** Codes that are words too: not a currency in a label written all in capitals. */
const WORD_CODES = new Set(['ALL', 'TOP', 'CUP', 'TRY', 'MOP']);
/** Codes written small in an input's `name`: `salary_usd`. */
const SMALL_CODES = /\b(usd|eur|gbp|ils|inr|cad|aud|chf)\b/g;
const DOLLARS = new Set(['USD', 'CAD', 'AUD', 'NZD', 'SGD', 'HKD', 'MXN', 'TWD', 'ARS', 'CLP', 'COP']);

/** The names lists and labels use, beside the ones the browser knows. */
const NAMES: Array<[RegExp, string]> = [
  [/₪|\bnis\b|\bshekels?\b|\bsheqels?\b|ש"ח|ש״ח|שקל/i, 'ILS'],
  [/€|\beuros?\b/i, 'EUR'],
  [/£|\bpounds?\b/i, 'GBP'],
  [/₹|\brupees?\b/i, 'INR'],
  [/\bus\$|\b(us|u\.s\.|american) dollars?\b/i, 'USD'],
];

/** Every currency words name: ISO codes, and `$` for a dollar that does not say whose. */
export function currenciesIn(text: string): string[] {
  const out = new Set<string>();
  const shouting = !/[a-z]/.test(text);
  for (const [code] of text.matchAll(/\b[A-Z]{3}\b/g)) {
    if (CODES.has(code) && !(shouting && WORD_CODES.has(code) && text.trim() !== code)) out.add(code);
  }
  for (const [code] of text.matchAll(SMALL_CODES)) out.add(code.toUpperCase());
  for (const [re, code] of NAMES) if (re.test(text)) out.add(code);
  if (/\$|\bdollars?\b/i.test(text) && ![...out].some((c) => DOLLARS.has(c))) out.add('$');
  return [...out];
}

const isOurs = (named: string, ours: string) => named === ours || (named === '$' && DOLLARS.has(ours));

/** What a box's own words say about the figure it wants. */
export function salaryBoxFromWords(text: string): SalaryBox {
  const period = periodOf(text);
  const currencies = currenciesIn(text);
  const unsupported = NET.test(text) || THOUSANDS.test(text)
    || (OTHER_PERIOD.test(text) && !YEARLY.test(text) && !MONTHLY.test(text));
  return {
    numeric: NUMBERS_ONLY.test(text),
    ...(period ? { period } : {}),
    ...(currencies.length ? { currencies } : {}),
    ...(unsupported ? { unsupported: true as const } : {}),
  };
}

/* ---------------- Lists ---------------- */

const only = <T>(list: T[]): T | undefined => (list.length === 1 ? list[0] : undefined);

/** A currency's own name — "Israeli New Shekel" — in English and `langs`. */
export function currencyNames(code: string, langs: readonly string[] = []): string[] {
  const out: string[] = [];
  for (const lang of ['en', ...langs]) {
    try {
      const name = new Intl.DisplayNames([lang], { type: 'currency' }).of(code);
      if (name && name !== code) out.push(name);
    } catch { /* a language the browser does not know */ }
  }
  return out;
}

/**
 * The one entry of a currency list that is ours: by its code, else its name, else a
 * symbol only it carries. Two that could be meant: none.
 */
export function currencyChoice<T extends Option>(options: readonly T[], code: string, langs: readonly string[] = []): T | undefined {
  const ours = code.trim().toUpperCase();
  if (!ours) return undefined;
  const lower = ours.toLowerCase();
  const names = currencyNames(ours, langs).map((n) => n.toLowerCase());
  const steps: Array<(o: T) => boolean> = [
    (o) => o.value.trim().toLowerCase() === lower || o.text.trim().toLowerCase() === lower,
    (o) => new RegExp(`\\b${ours}\\b`).test(o.text),
    (o) => names.some((n) => o.text.toLowerCase().includes(n)),
    (o) => currenciesIn(o.text).some((c) => isOurs(c, ours)),
  ];
  for (const step of steps) {
    const hits = options.filter(step);
    if (hits.length) return only(hits);
  }
  return undefined;
}

/** The one entry of a period list that means this period. */
export function periodChoice<T extends Option>(options: readonly T[], period: SalaryPeriod): T | undefined {
  return only(options.filter((o) => periodEntry(o.text) === period))
    ?? only(options.filter((o) => periodEntry(o.value) === period));
}

export const PERIOD_WORD: Record<SalaryPeriod, string> = { monthly: 'Monthly', yearly: 'Yearly' };

/** The period a value of the period field names. */
export function periodFrom(value: string): SalaryPeriod | undefined {
  return periodOf(value);
}

/* ---------------- The value ---------------- */

/** The period this box is answered in, or nothing when the profile has none for it. */
function periodForBox(profile: Profile, box: SalaryBox): SalaryPeriod | undefined {
  if (box.period) return box.period;
  const usual = defaultPeriod(profile);
  if (!usual || !box.periodChoices) return usual;
  return [usual, other(usual)].find((p) => usable(profile, p) && periodChoice(box.periodChoices!, p));
}

function currencyAgrees(box: SalaryBox, ours: string): boolean {
  const named = box.currencies;
  if (named?.length) {
    // One number under two currencies says neither.
    if (box.numeric && named.length > 1) return false;
    return !!ours && named.some((c) => isOurs(c, ours));
  }
  if (box.currencyChoices && ours) return !!currencyChoice(box.currencyChoices, ours);
  return true;
}

/** The one currency a box asks for that is not the user's — nothing for a dollar that does not say whose. */
export function foreignCurrency(profile: Profile, box: SalaryBox): string | undefined {
  const ours = (profile.values.salaryCurrency ?? '').trim().toUpperCase();
  const named = box.currencies ?? [];
  if (!ours || named.length !== 1 || named[0] === '$' || named[0] === ours) return undefined;
  return named[0];
}

/**
 * The amounts in another currency, rounded to figures a person would name: the minimum
 * down and the maximum up, so the range never narrows.
 */
function converted(a: Amounts, from: string, to: string, rates: ExchangeRates | undefined): Amounts | undefined {
  if (!rates) return undefined;
  const one = (n: number | undefined, way: 'down' | 'up') => {
    const c = n === undefined ? undefined : convert(n, from, to, rates);
    return c === undefined ? undefined : roundAmount(c, way);
  };
  const out = { min: one(a.min, 'down'), max: one(a.max, 'up') };
  return out.min === undefined && out.max === undefined ? undefined : out;
}

const PER: Record<SalaryPeriod, string> = { monthly: 'per month', yearly: 'per year' };

/** Exactly what goes into this box for this field — or nothing, and it is the user's. */
export function salaryValue(profile: Profile, field: SalaryFieldKey, box: SalaryBox): string | undefined {
  const ours = (profile.values.salaryCurrency ?? '').trim().toUpperCase();
  if (field === 'salaryCurrency') return ours || undefined;

  const period = periodForBox(profile, box);
  const amounts = period && usable(profile, period);
  if (!period || !amounts) return undefined;
  if (field === 'salaryPeriod') return PERIOD_WORD[period];
  if (box.unsupported) return undefined;
  const foreign = foreignCurrency(profile, box);
  if (!foreign && !currencyAgrees(box, ours)) return undefined;
  const inTheirs = foreign ? converted(amounts, ours, foreign, box.rates) : amounts;
  if (!inTheirs) return undefined;

  // One figure kept stays one figure, though its two roundings differ.
  const { min } = inTheirs;
  const max = field === 'salary' && amounts.min === amounts.max ? min : inTheirs.max;
  const figures = field === 'salaryMin' ? [min] : field === 'salaryMax' ? [max]
    : min && max && min !== max ? [min, max] : [min ?? max];
  if (figures.some((n) => n === undefined)) return undefined;
  const known = figures as number[];

  const bare = known.length === 1 ? String(known[0]) : undefined;
  const words = [known.map(pretty).join('–'), foreign ?? ours, PER[period]].filter(Boolean).join(' ');
  const fits = (s: string | undefined) => (s && (!box.maxLength || s.length <= box.maxLength) ? s : undefined);
  return box.numeric ? fits(bare) : fits(words) ?? fits(bare);
}

/** Two writings of one salary: the same figures, and no currency or period that differs. */
export function sameSalary(typed: string, value: string): boolean {
  const figures = (s: string) => s.split(/\s*[–—-]\s*|\s+to\s+/i).map(parseAmount);
  const a = figures(typed);
  const b = figures(value);
  if (a.length !== b.length || a.some((n, i) => n === undefined || n !== b[i])) return false;
  const [pa, pb] = [periodOf(typed), periodOf(value)];
  if (pa && pb && pa !== pb) return false;
  const [ca, cb] = [currenciesIn(typed), currenciesIn(value)];
  return !ca.length || !cb.length || ca.some((c) => cb.some((d) => isOurs(c, d)));
}
