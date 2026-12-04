import { describe, expect, it } from 'vitest';
import { translateCategory, txTypeLabel, TX_TYPES } from '../../src/domain/categories';
import { groupOf, isSubscription, isUnmappedCategory, recurringKind } from '../../src/domain/classify';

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
  it('detects standing orders in the transaction type', () => {
    expect(isSubscription({ merchant: 'Insure', tx_type: 'הוראת קבע', notes: null }, none)).toBe(true);
  });
  it('detects standing orders in the notes column', () => {
    expect(isSubscription({ merchant: 'Insure', tx_type: 'רגילה', notes: ' הוראת קבע ' }, none)).toBe(true);
    expect(isSubscription({ merchant: 'Insure', tx_type: 'רגילה', notes: 'תשלום 1 מתוך 3' }, none)).toBe(false);
  });
  it('detects known subscription names, case-insensitively', () => {
    expect(isSubscription({ merchant: 'NETFLIX.COM SOMECITY XX', tx_type: 'חיוב עסקות מיידי', notes: null }, none)).toBe(true);
  });
  it('does not treat "billed monthly" as a subscription', () => {
    expect(isSubscription({ merchant: 'SP MADEUP GROUP LTD', tx_type: 'חיוב חודשי', notes: null }, none)).toBe(false);
  });
  it('lets the user override both ways', () => {
    expect(isSubscription({ merchant: 'NETFLIX.COM SOMECITY XX', tx_type: 'רגילה', notes: null }, new Map([['NETFLIX.COM SOMECITY XX', false]]))).toBe(false);
    expect(isSubscription({ merchant: 'Gym', tx_type: 'רגילה', notes: null }, new Map([['Gym', true]]))).toBe(true);
  });
});

describe('groupOf', () => {
  it('puts subscriptions in Recurring, essentials in Essentials, the rest in Optional', () => {
    expect(groupOf('Groceries', true)).toBe('Recurring');
    expect(groupOf('Groceries', false)).toBe('Essentials');
    expect(groupOf('Home', false)).toBe('Optional');
  });
});

describe('recurringKind', () => {
  it('calls essentials bills and everything else subscriptions', () => {
    expect(recurringKind('Insurance')).toBe('Bill');
    expect(recurringKind('Groceries')).toBe('Bill');
    expect(recurringKind('Telecom')).toBe('Subscription');
    expect(recurringKind('Leisure & sport')).toBe('Subscription');
  });
});

describe('txTypeLabel', () => {
  it('translates known purchase types, trimming whitespace', () => {
    expect(TX_TYPES['רגילה']).toBe('Regular');
    expect(txTypeLabel(' הוראת קבע ')).toBe('Standing order');
    expect(txTypeLabel('תשלומים')).toBe('Installments');
    expect(txTypeLabel('חיוב חודשי')).toBe('Monthly charge');
    expect(txTypeLabel('חיוב עסקות מיידי')).toBe('Immediate charge');
    expect(txTypeLabel('קרדיט')).toBe('Credit plan');
  });
  it('passes unknown types through unchanged', () => {
    expect(txTypeLabel('משהו אחר')).toBe('משהו אחר');
  });
});

describe('isUnmappedCategory', () => {
  it('is true when the category is still Hebrew', () => {
    expect(isUnmappedCategory({ category: 'חיות מחמד', category_he: 'חיות מחמד' })).toBe(true);
    expect(isUnmappedCategory({ category: 'Groceries', category_he: 'מזון וצריכה' })).toBe(false);
  });
});
