import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { RATES_FRESH_MS, RATES_KEY } from '../shared/exchange';
import { RATES_RETRY_MS, refreshRates } from './rates';

const NOW = 1_800_000_000_000;
const answer = () => new Response(JSON.stringify([{ base: 'EUR', quote: 'USD', rate: 1.1 }]));
const fetched = vi.fn();
const stored = async () => (await chrome.storage.local.get(RATES_KEY))[RATES_KEY];

beforeEach(async () => {
  await chrome.storage.local.clear();
  fetched.mockReset().mockImplementation(async () => answer());
  vi.stubGlobal('fetch', fetched);
});
afterEach(() => vi.unstubAllGlobals());

describe('refreshRates', () => {
  it('fetches once a day, however many pages ask', async () => {
    await Promise.all([refreshRates(NOW), refreshRates(NOW)]);
    await refreshRates(NOW + RATES_FRESH_MS - 1);
    expect(fetched).toHaveBeenCalledTimes(1);
    expect(await stored()).toEqual({ at: NOW, perEuro: { EUR: 1, USD: 1.1 } });
    await refreshRates(NOW + RATES_FRESH_MS);
    expect(fetched).toHaveBeenCalledTimes(2);
  });

  it('sends nothing but the address, the same for everyone', async () => {
    await refreshRates(NOW);
    const [url, init] = fetched.mock.calls[0];
    expect(url).toBe('https://api.frankfurter.dev/v2/rates');
    expect(init).toMatchObject({ credentials: 'omit', referrerPolicy: 'no-referrer' });
    expect(init.body).toBeUndefined();
  });

  it('a press tries again at once after a failure, but never asks for a fresh table twice', async () => {
    fetched.mockRejectedValueOnce(new TypeError('offline'));
    await expect(refreshRates(NOW)).rejects.toThrow();
    await refreshRates(NOW + 1000, true);
    expect(await stored()).toMatchObject({ at: NOW + 1000 });
    await refreshRates(NOW + 2000, true);
    expect(fetched).toHaveBeenCalledTimes(2);
  });

  it('a failure keeps the old table and waits an hour', async () => {
    await refreshRates(NOW);
    const later = NOW + RATES_FRESH_MS;
    fetched.mockRejectedValueOnce(new TypeError('offline'));
    await expect(refreshRates(later)).rejects.toThrow();
    expect(await stored()).toMatchObject({ at: NOW });
    await refreshRates(later + RATES_RETRY_MS - 1);
    expect(fetched).toHaveBeenCalledTimes(2);
    await refreshRates(later + RATES_RETRY_MS);
    expect(await stored()).toMatchObject({ at: later + RATES_RETRY_MS });
  });
});
