/**
 * Fetches the exchange rates — only when a form asks for the salary in another currency
 * than the user keeps it in, or the user picks one to convert to in Options (`MSG.NEED_RATES`),
 * and at most once a day.
 *
 * The request is the same for everyone: the whole table, against the euro. It carries no
 * currency, no amount and nothing of the user's or the page's.
 */

import { RATES_FRESH_MS, RATES_KEY, parseRates, type ExchangeRates } from '../shared/exchange';

const RATES_URL = 'https://api.frankfurter.dev/v2/rates';
/** After a failure, not again for this long: every page asking would try otherwise. */
export const RATES_RETRY_MS = 60 * 60_000;
/** Generous: the first answer can take several seconds, and a miss costs an hour. */
const TIMEOUT_MS = 25_000;
const TRIED_KEY = 'exchangeRatesTried';

let running: Promise<void> | undefined;

/**
 * Bring the table up to date. The pages waiting for it hear storage change. `pressed`:
 * the user is asking, so a failure a moment ago is no reason to wait.
 */
export function refreshRates(now = Date.now(), pressed = false): Promise<void> {
  return running ??= refresh(now, pressed).finally(() => { running = undefined; });
}

async function refresh(now: number, pressed: boolean): Promise<void> {
  const raw = await chrome.storage.local.get([RATES_KEY, TRIED_KEY]);
  const stored = raw[RATES_KEY] as ExchangeRates | undefined;
  if (stored && now - stored.at < RATES_FRESH_MS) return;
  if (!pressed && now - ((raw[TRIED_KEY] as number | undefined) ?? 0) < RATES_RETRY_MS) return;
  await chrome.storage.local.set({ [TRIED_KEY]: now });
  const res = await fetch(RATES_URL, {
    credentials: 'omit', referrerPolicy: 'no-referrer', signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!res.ok) throw new Error(`exchange rates: HTTP ${res.status}`);
  const rates = parseRates(await res.json(), now);
  if (!rates) throw new Error('exchange rates: not an answer this knows');
  await chrome.storage.local.set({ [RATES_KEY]: rates });
}
