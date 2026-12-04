import { describe, expect, it } from 'vitest';
import { translateCategory } from '../../src/domain/categories';
import { groupOf, isSubscription } from '../../src/domain/classify';

const none = new Map<string, boolean>();

describe('translateCategory', () => {
  it('maps known Hebrew categories', () => {
    expect(translateCategory('מזון וצריכה')).toBe('Groceries');
    expect(translateCategory('קוסמטיקה וטיפוח')).toBe('Personal care');
    expect(translateCategory('מסעדות,  קפה וברים ')).toBe('Restaurants & cafés');
  });
  it('returns null for unknown categories', () => {
    expect(translateCategory('חיות מחמד')).toBeNull();
  });
});

describe('isSubscription', () => {
  it('detects standing orders', () => {
    expect(isSubscription({ merchant: 'Insure', tx_type: 'הוראת קבע' }, none)).toBe(true);
  });
  it('detects known subscription names, case-insensitively', () => {
    expect(isSubscription({ merchant: 'NETFLIX.COM SOMECITY XX', tx_type: 'חיוב עסקות מיידי' }, none)).toBe(true);
  });
  it('does not treat "billed monthly" as a subscription', () => {
    expect(isSubscription({ merchant: 'SP MADEUP GROUP LTD', tx_type: 'חיוב חודשי' }, none)).toBe(false);
  });
  it('lets the user override both ways', () => {
    expect(isSubscription({ merchant: 'NETFLIX.COM SOMECITY XX', tx_type: 'רגילה' }, new Map([['NETFLIX.COM SOMECITY XX', false]]))).toBe(false);
    expect(isSubscription({ merchant: 'Gym', tx_type: 'רגילה' }, new Map([['Gym', true]]))).toBe(true);
  });
});

describe('groupOf', () => {
  it('puts subscriptions in Recurring, essentials in Essentials, the rest in Optional', () => {
    expect(groupOf('Groceries', true)).toBe('Recurring');
    expect(groupOf('Groceries', false)).toBe('Essentials');
    expect(groupOf('Home', false)).toBe('Optional');
  });
});
