import { describe, expect, it } from 'vitest';
import { RATES_KEY, RATES_MAX_AGE_MS, convert, getRates, parseRates, roundAmount } from './exchange';

describe('exchange rates', () => {
  it('reads the service’s list, and refuses anything else', () => {
    const list = [{ base: 'EUR', quote: 'USD', rate: 1.25 }, { base: 'EUR', quote: 'AAVE', rate: 1 }, { base: 'EUR', quote: 'ILS', rate: 0 }, null];
    expect(parseRates(list, 5)).toEqual({ at: 5, perEuro: { EUR: 1, USD: 1.25 } });
    for (const bad of [{}, [], 'x', null, [{ base: 'EUR', quote: 'USD', rate: '1' }]]) expect(parseRates(bad, 5)).toBeUndefined();
  });

  it('converts through the euro, or not at all', () => {
    const rates = { at: 0, perEuro: { EUR: 1, USD: 1, ILS: 3.6 } };
    expect(convert(36_000, 'ILS', 'USD', rates)).toBeCloseTo(10_000);
    expect(convert(36_000, 'ILS', 'XXX', rates)).toBeUndefined();
  });

  it.each([
    [6944.4, 6900, 7000], [83_333, 83_000, 84_000], [10_900, 10_900, 10_900], [8000.0000001, 8000, 8000], [7999.9999999, 8000, 8000], [31.4, 31, 32],
  ])('%s rounds down to %s and up to %s', (n, down, up) => {
    expect(roundAmount(n, 'down')).toBe(down);
    expect(roundAmount(n, 'up')).toBe(up);
  });

  it('a table too old is no table', async () => {
    await chrome.storage.local.set({ [RATES_KEY]: { at: 1000, perEuro: { EUR: 1, USD: 1 } } });
    expect(await getRates(2000)).toBeDefined();
    expect(await getRates(1000 + RATES_MAX_AGE_MS)).toBeUndefined();
  });
});
