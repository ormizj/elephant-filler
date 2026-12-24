import { describe, expect, it } from 'vitest';
import type { Profile } from './types';
import {
  currencyChoice, parseAmount, periodChoice, salaryBoxFromWords, salaryValue, sameSalary, type SalaryBox,
} from './salary';

const RANGE: Profile = {
  values: {
    salaryMonthlyMin: '25,000', salaryMonthlyMax: '30,000', salaryYearlyMin: '300000', salaryYearlyMax: '360000',
    salaryCurrency: 'ILS',
  },
};
const with_ = (values: Profile['values']): Profile => ({ values: { ...RANGE.values, ...values } });
const SINGLE = with_({ salaryMonthlyMax: '25,000' });
const text = (over: Partial<SalaryBox> = {}): SalaryBox => ({ numeric: false, ...over });
const number = (over: Partial<SalaryBox> = {}): SalaryBox => ({ numeric: true, ...over });
const opts = (...texts: string[]) => texts.map((t) => ({ text: t, value: t }));

describe('parseAmount', () => {
  it.each([
    ['25000', 25000], ['25,000', 25000], ['25.000', 25000], ['25 000', 25000], ["25'000", 25000], ['₪25,000', 25000],
    ['25k', 25000], ['25.5k', 25500], ['25,000.50', 25000.5], ['25,000 ILS per month', 25000], ['12,00,000', 1200000],
  ])('%s', (s, n) => expect(parseAmount(s)).toBe(n));

  it.each(['', 'negotiable', '25-30k', '0', '1.5m', '25,00,1'])('%s is no amount', (s) => {
    expect(parseAmount(s)).toBeUndefined();
  });
});

describe('salaryBoxFromWords', () => {
  it('reads the period, unless it names both', () => {
    expect(salaryBoxFromWords('Expected annual salary').period).toBe('yearly');
    expect(salaryBoxFromWords('Salary per month').period).toBe('monthly');
    expect(salaryBoxFromWords('Salary (monthly or yearly)').period).toBeUndefined();
  });
  it('reads a currency by code, symbol or name', () => {
    expect(salaryBoxFromWords('Expected salary (USD)').currencies).toEqual(['USD']);
    expect(salaryBoxFromWords('Salary in €').currencies).toEqual(['EUR']);
    expect(salaryBoxFromWords('Salary in NIS').currencies).toEqual(['ILS']);
    expect(salaryBoxFromWords('salary usd').currencies).toEqual(['USD']);
    expect(salaryBoxFromWords('ALL SALARY EXPECTATIONS').currencies).toBeUndefined();
  });
  it('marks what the profile cannot answer', () => {
    for (const w of ['Net salary', 'Hourly rate', 'Daily salary', 'Salary in thousands', 'Expected salary after tax']) {
      expect(salaryBoxFromWords(w).unsupported, w).toBe(true);
    }
    expect(salaryBoxFromWords('Gross monthly salary').unsupported).toBeUndefined();
  });
  it('knows a box that takes numbers only', () => {
    expect(salaryBoxFromWords('Expected salary (numbers only)').numeric).toBe(true);
    expect(salaryBoxFromWords('Expected salary').numeric).toBe(false);
  });
});

describe('salaryValue — a text box', () => {
  it('says the range, the currency and the period', () => {
    expect(salaryValue(RANGE, 'salary', text())).toBe('25,000–30,000 ILS per month');
    expect(salaryValue(RANGE, 'salary', text({ period: 'yearly' }))).toBe('300,000–360,000 ILS per year');
    expect(salaryValue(SINGLE, 'salary', text())).toBe('25,000 ILS per month');
  });
  it('follows the default period, or the only one kept', () => {
    expect(salaryValue(with_({ salaryDefaultPeriod: 'yearly' }), 'salary', text())).toBe('300,000–360,000 ILS per year');
    const yearly: Profile = { values: { salaryYearlyMin: '300000' } };
    expect(salaryValue(yearly, 'salary', text())).toBe('300,000 per year');
    expect(salaryValue(yearly, 'salary', text({ period: 'monthly' }))).toBeUndefined();
  });
  it('falls back to the number alone where the words do not fit', () => {
    expect(salaryValue(SINGLE, 'salary', text({ maxLength: 8 }))).toBe('25000');
    expect(salaryValue(SINGLE, 'salary', text({ maxLength: 3 }))).toBeUndefined();
    expect(salaryValue(RANGE, 'salary', text({ maxLength: 8 }))).toBeUndefined();
  });
});

describe('salaryValue — a numbers-only box', () => {
  it('takes a single figure, never one end of a range', () => {
    expect(salaryValue(RANGE, 'salary', number())).toBeUndefined();
    expect(salaryValue(SINGLE, 'salary', number())).toBe('25000');
    expect(salaryValue(with_({ salaryMonthlyMax: '' }), 'salary', number())).toBe('25000');
  });
  it('takes the end it asks for', () => {
    expect(salaryValue(RANGE, 'salaryMin', number())).toBe('25000');
    expect(salaryValue(RANGE, 'salaryMax', number())).toBe('30000');
    expect(salaryValue(RANGE, 'salaryMax', number({ period: 'yearly' }))).toBe('360000');
    expect(salaryValue(with_({ salaryMonthlyMax: '' }), 'salaryMax', number())).toBeUndefined();
  });
});

describe('salaryValue — what it will not answer', () => {
  it('another currency, or one it does not know to be ours', () => {
    expect(salaryValue(RANGE, 'salary', text({ currencies: ['USD'] }))).toBeUndefined();
    expect(salaryValue(RANGE, 'salary', text({ currencies: ['ILS'] }))).toBeDefined();
    expect(salaryValue(with_({ salaryCurrency: '' }), 'salary', text({ currencies: ['ILS'] }))).toBeUndefined();
    expect(salaryValue(SINGLE, 'salary', number({ currencies: ['ILS', 'USD'] }))).toBeUndefined();
    expect(salaryValue(with_({ salaryCurrency: 'CAD' }), 'salary', text({ currencies: ['$'] }))).toBeDefined();
  });
  it('net, hourly — and amounts it cannot read or that are the wrong way round', () => {
    expect(salaryValue(RANGE, 'salary', text({ unsupported: true }))).toBeUndefined();
    expect(salaryValue(with_({ salaryMonthlyMin: 'a lot' }), 'salary', text())).toBeUndefined();
    expect(salaryValue(with_({ salaryMonthlyMax: '20,000' }), 'salary', text())).toBeUndefined();
  });
  it('nothing kept', () => expect(salaryValue({ values: {} }, 'salary', text())).toBeUndefined());
});

describe('salaryValue — another currency', () => {
  const rates = { at: 0, perEuro: { EUR: 1, USD: 1, ILS: 3.6 } };
  const usd = { currencies: ['USD'], rates };
  it('converts at the rate, the minimum rounded down and the maximum up', () => {
    expect(salaryValue(RANGE, 'salary', text(usd))).toBe('6,900–8,400 USD per month');
    expect(salaryValue(RANGE, 'salary', text({ ...usd, period: 'yearly' }))).toBe('83,000–100,000 USD per year');
    expect(salaryValue(RANGE, 'salaryMin', number(usd))).toBe('6900');
    expect(salaryValue(RANGE, 'salaryMax', number(usd))).toBe('8400');
    expect(salaryValue(RANGE, 'salary', number(usd))).toBeUndefined();
  });
  it('a single figure stays one', () => {
    expect(salaryValue(SINGLE, 'salary', text(usd))).toBe('6,900 USD per month');
    expect(salaryValue(SINGLE, 'salary', number(usd))).toBe('6900');
  });
  it('not without a rate, for a dollar that does not say whose, or between two', () => {
    expect(salaryValue(RANGE, 'salary', text({ currencies: ['USD'] }))).toBeUndefined();
    expect(salaryValue(RANGE, 'salary', text({ currencies: ['GBP'], rates }))).toBeUndefined();
    expect(salaryValue(RANGE, 'salary', text({ currencies: ['$'], rates }))).toBeUndefined();
    expect(salaryValue(RANGE, 'salary', text({ currencies: ['USD', 'EUR'], rates }))).toBeUndefined();
    expect(salaryValue(with_({ salaryCurrency: '' }), 'salary', text(usd))).toBeUndefined();
  });
});

describe('salaryValue — beside lists', () => {
  const periods = opts('Hourly', 'Monthly', 'Yearly');
  it('the period list takes the period the amount is in', () => {
    expect(salaryValue(RANGE, 'salaryPeriod', text({ periodChoices: periods }))).toBe('Monthly');
    const onlyYear = opts('Hourly', 'Annual');
    expect(salaryValue(RANGE, 'salaryPeriod', text({ periodChoices: onlyYear }))).toBe('Yearly');
    expect(salaryValue(RANGE, 'salaryMin', number({ periodChoices: onlyYear }))).toBe('300000');
    expect(salaryValue(RANGE, 'salaryMin', number({ periodChoices: opts('Hourly', 'Daily') }))).toBeUndefined();
  });
  it('a currency list without ours leaves the amount too', () => {
    expect(salaryValue(RANGE, 'salaryMin', number({ currencyChoices: opts('USD', 'EUR') }))).toBeUndefined();
    expect(salaryValue(RANGE, 'salaryMin', number({ currencyChoices: opts('USD', 'ILS') }))).toBe('25000');
    expect(salaryValue(RANGE, 'salaryCurrency', text())).toBe('ILS');
  });
});

describe('the lists', () => {
  it('a currency by code, name or its own symbol', () => {
    expect(currencyChoice(opts('USD ($)', 'ILS (₪)'), 'ILS')?.text).toBe('ILS (₪)');
    expect(currencyChoice(opts('US Dollar', 'Israeli New Shekel'), 'ILS')?.text).toBe('Israeli New Shekel');
    expect(currencyChoice(opts('$', '₪', '€'), 'ILS')?.text).toBe('₪');
    expect(currencyChoice(opts('NIS', 'USD'), 'ILS')?.text).toBe('NIS');
    expect(currencyChoice([{ text: 'Shekels', value: 'ils' }, { text: 'Dollars', value: 'usd' }], 'ILS')?.value).toBe('ils');
  });
  it('none when two could be meant', () => {
    expect(currencyChoice(opts('$ (US)', '$ (Canada)'), 'USD')).toBeUndefined();
    expect(currencyChoice(opts('EUR', 'GBP'), 'ILS')).toBeUndefined();
  });
  it('a period by any of its words', () => {
    expect(periodChoice(opts('Per hour', 'Per month', 'Per annum'), 'yearly')?.text).toBe('Per annum');
    expect(periodChoice(opts('Per hour', 'Month', 'Year'), 'monthly')?.text).toBe('Month');
    expect(periodChoice(opts('Weekly'), 'monthly')).toBeUndefined();
    expect(periodChoice(opts('Semi-monthly', 'Bi-weekly', 'Monthly'), 'monthly')?.text).toBe('Monthly');
    expect(periodChoice(opts('1 month', '2 months', 'Less than a year'), 'monthly')).toBeUndefined();
  });
});

describe('sameSalary', () => {
  it('compares by number, not by punctuation', () => {
    expect(sameSalary('25,000', '25000')).toBe(true);
    expect(sameSalary('25k', '25,000 ILS per month')).toBe(true);
    expect(sameSalary('25,000 - 30,000', '25,000–30,000 ILS per month')).toBe(true);
    expect(sameSalary('26,000', '25000')).toBe(false);
    expect(sameSalary('25,000 USD', '25,000 ILS per month')).toBe(false);
    expect(sameSalary('25,000 a year', '25,000 ILS per month')).toBe(false);
    expect(sameSalary('hello', 'hello')).toBe(false);
  });
});
