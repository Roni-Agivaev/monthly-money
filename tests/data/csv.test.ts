import { describe, expect, it } from 'vitest';
import { toCsv } from '../../src/data/csv';
import { tx } from '../helpers/tx';

describe('toCsv', () => {
  it('starts with a BOM and a header row', () => {
    const lines = toCsv([]).split('\n');
    expect(lines[0]).toBe('﻿date,merchant,category,card,amount_ils,original_amount,original_currency,status,tx_type,billing_date,notes');
  });

  it('quotes values with commas and quotes', () => {
    const csv = toCsv([tx({ date: '2026-11-01', merchant: 'A, "B"', amount_ils: 10 })]);
    expect(csv.split('\n')[1]).toBe('2026-11-01,"A, ""B""",Other,1111,10,10,₪,charged,רגילה,,');
  });
});
