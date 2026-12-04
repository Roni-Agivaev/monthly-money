import { describe, expect, it } from 'vitest';
import { normalize, toIsoDate, toNumber } from '../../src/parse/normalize';
import { readWorkbook, type RawRow } from '../../src/parse/readWorkbook';
import { sampleExport } from '../fixtures/makeExport';

const parsed = () => normalize(readWorkbook(sampleExport())).transactions;
const byMerchant = (m: string) => parsed().filter((t) => t.merchant === m);

describe('toIsoDate', () => {
  it('converts DD-MM-YYYY text and Excel serial dates', () => {
    expect(toIsoDate('01-11-2026')).toBe('2026-11-01');
    expect(toIsoDate(46327)).toBe('2026-11-01');
    expect(toIsoDate('bad')).toBeNull();
    expect(toIsoDate(null)).toBeNull();
  });
});

describe('toNumber', () => {
  it('reads numbers and numeric text', () => {
    expect(toNumber(12.5)).toBe(12.5);
    expect(toNumber('1,234.50₪')).toBe(1234.5);
    expect(toNumber('-29')).toBe(-29);
  });
  it('treats empty, blank and missing cells as no value', () => {
    expect(toNumber(null)).toBeNull();
    expect(toNumber(undefined)).toBeNull();
    expect(toNumber('')).toBeNull();
    expect(toNumber('   ')).toBeNull();
  });
});

describe('normalize', () => {
  it('turns a charged row into a transaction', () => {
    expect(byMerchant('Super')[0]).toMatchObject({
      date: '2026-11-01', month: '2026-11', billing_date: '2026-12-02', category: 'Groceries',
      category_he: 'מזון וצריכה', card: '1111', tx_type: 'רגילה', amount_ils: 200,
      original_amount: 200, original_currency: '₪', status: 'charged', notes: null,
    });
  });

  it('marks pending rows and collapses padded merchant names', () => {
    expect(byMerchant('SPOTIFY* MADEUP PLAN')[0]).toMatchObject({
      status: 'pending', amount_ils: null, original_amount: 20, original_currency: '$', billing_date: null,
    });
  });

  it('marks refunds with a negative original amount and a different id from the charge', () => {
    const [charge, refund] = byMerchant('FOODAPP FOODAPP XX');
    expect(charge.status).toBe('charged');
    expect(refund).toMatchObject({ status: 'refund', amount_ils: -29, original_amount: -29, notes: 'ביטול עסקה' });
    expect(refund.id).not.toBe(charge.id);
  });

  it('keeps identical same-day purchases as separate transactions', () => {
    expect(byMerchant('Wash').map((t) => t.id)).toEqual([
      '2026-11-05|Wash|30.00|₪|1111|0',
      '2026-11-05|Wash|30.00|₪|1111|1',
    ]);
  });

  it('is deterministic, so re-importing produces the same ids', () => {
    expect(parsed().map((t) => t.id)).toEqual(parsed().map((t) => t.id));
  });

  it('adds up to the posted total of the fixture', () => {
    const total = parsed().filter((t) => t.status !== 'pending').reduce((s, t) => s + (t.amount_ils ?? 0), 0);
    expect(total).toBeCloseTo(1049.9, 2);
    expect(parsed()).toHaveLength(13);
  });

  it('keeps a row with a blank billed amount pending', () => {
    const raw: RawRow = {
      sheet: 'x', pendingSheet: false,
      cells: { 'תאריך עסקה': '02-11-2026', 'שם בית העסק': 'Zoo', 'סכום חיוב': '  ', 'סכום עסקה מקורי': 50 },
    };
    expect(normalize([raw]).transactions[0]).toMatchObject({ status: 'pending', amount_ils: null });
  });

  it('keeps unknown categories in Hebrew and reports them', () => {
    const raw: RawRow = {
      sheet: 'x', pendingSheet: false,
      cells: {
        'תאריך עסקה': '02-11-2026', 'שם בית העסק': 'Zoo', 'קטגוריה': 'חיות מחמד',
        '4 ספרות אחרונות של כרטיס האשראי': '1111', 'סוג עסקה': 'רגילה', 'סכום חיוב': 50,
        'סכום עסקה מקורי': 50, 'מטבע עסקה מקורי': '₪', 'תאריך חיוב': '02-12-2026', 'הערות': null,
      },
    };
    const r = normalize([raw]);
    expect(r.transactions[0].category).toBe('חיות מחמד');
    expect(r.unknownCategories).toEqual(['חיות מחמד']);
    expect(normalize(readWorkbook(sampleExport())).unknownCategories).toEqual([]);
  });
});
