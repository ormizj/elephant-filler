/**
 * Exchange rates, for a form that asks for the salary in a currency the user does not
 * keep it in. Pure, but for reading the stored table; `background/rates.ts` fetches it.
 *
 * The table is this browser's own: public figures, not the user's data, so it never
 * syncs and is in no backup.
 */

/** Where the table is kept in `chrome.storage.local`. */
export const RATES_KEY = 'exchangeRates';

export interface ExchangeRates {
  /** When it was fetched. */
  at: number;
  /** How much of each currency one euro buys. */
  perEuro: Record<string, number>;
}

const DAY = 86_400_000;
/** Asked for again after this long — and only when a form needs it. */
export const RATES_FRESH_MS = DAY;
/** Older than this a rate is not used: the box is left to the user instead. */
export const RATES_MAX_AGE_MS = 14 * DAY;

/** The rates service's answer — a list of `{base, quote, rate}` — or nothing if it is not one. */
export function parseRates(json: unknown, now: number): ExchangeRates | undefined {
  if (!Array.isArray(json)) return undefined;
  const perEuro: Record<string, number> = { EUR: 1 };
  for (const row of json as Array<{ base?: unknown; quote?: unknown; rate?: unknown } | null>) {
    if (row?.base !== 'EUR' || typeof row.quote !== 'string' || typeof row.rate !== 'number') continue;
    if (/^[A-Z]{3}$/.test(row.quote) && Number.isFinite(row.rate) && row.rate > 0) perEuro[row.quote] = row.rate;
  }
  return Object.keys(perEuro).length > 1 ? { at: now, perEuro } : undefined;
}

export function convert(amount: number, from: string, to: string, rates: ExchangeRates): number | undefined {
  const a = rates.perEuro[from];
  const b = rates.perEuro[to];
  return a && b ? (amount / a) * b : undefined;
}

/**
 * A converted amount as a person would name it: 6,944 is 6,900, or 7,000 the other way.
 * The step is the largest 1, 5, 10, 50… that is within 2% of the amount.
 */
export function roundAmount(n: number, way: 'down' | 'up'): number {
  const most = n * 0.02;
  if (most < 1) return way === 'down' ? Math.max(1, Math.floor(n)) : Math.ceil(n);
  const ten = 10 ** Math.floor(Math.log10(most));
  const step = ten * 5 <= most ? ten * 5 : ten;
  // Division leaves dust: 8,000.0000001 is 8,000, not 8,100.
  const steps = Number((n / step).toFixed(6));
  return (way === 'down' ? Math.floor(steps) : Math.ceil(steps)) * step;
}

/** The stored table, unless it is too old to go by. */
export async function getRates(now = Date.now()): Promise<ExchangeRates | undefined> {
  const stored = (await chrome.storage.local.get(RATES_KEY))[RATES_KEY] as ExchangeRates | undefined;
  return stored?.perEuro && now - stored.at < RATES_MAX_AGE_MS ? stored : undefined;
}
