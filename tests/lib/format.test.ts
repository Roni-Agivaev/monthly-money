import { describe, expect, it } from 'vitest';
import { dayLabel, ils, ils2, money, monthLabel, pct } from '../../src/lib/format';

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
});
