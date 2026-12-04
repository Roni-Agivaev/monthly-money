import { describe, expect, it } from 'vitest';
import { dayLabel, dayRange, ils, ils2, money, monthLabel, pct } from '../../src/lib/format';

describe('format', () => {
  it('formats shekels', () => {
    expect(ils(1234.4)).toBe('₪1,234');
    expect(ils(-29)).toBe('−₪29');
    expect(ils2(69.9)).toBe('₪69.90');
  });
  it('formats other currencies', () => {
    expect(money(20, '$')).toBe('$20');
    expect(money(69.9, '₪')).toBe('₪69.90');
  });
  it('formats percent and dates', () => {
    expect(pct(0.591)).toBe('59%');
    expect(dayLabel('2026-11-05')).toBe('5 Nov');
    expect(monthLabel('2026-11')).toBe('November 2026');
  });
  it('adds the year to a day range only when it is not the current year', () => {
    expect(dayRange('2026-08-03', '2026-08-23', 2026)).toBe('3 Aug – 23 Aug');
    expect(dayRange('2026-08-03', '2026-08-23', 2027)).toBe('3 Aug – 23 Aug 2026');
  });
});
