import { describe, expect, it } from 'vitest';
import { ExportFormatError, importErrorText, readWorkbook } from '../../src/parse/readWorkbook';
import { HEADERS, makeExport, sampleExport } from '../fixtures/makeExport';

describe('readWorkbook', () => {
  it('reads data rows from every sheet and skips titles, blanks and totals', () => {
    const rows = readWorkbook(sampleExport());
    expect(rows).toHaveLength(13);
    expect(rows.every((r) => typeof r.cells['שם בית העסק'] === 'string')).toBe(true);
  });

  it('keys cells by Hebrew header', () => {
    const [first] = readWorkbook(sampleExport());
    expect(first.cells['שם בית העסק']).toBe('Super');
    expect(first.cells['סכום חיוב']).toBe(200);
    expect(first.cells['תאריך עסקה']).toBe('01-11-2026');
  });

  it('flags rows from the not-yet-charged sheet', () => {
    const pending = readWorkbook(sampleExport()).filter((r) => r.pendingSheet);
    expect(pending).toHaveLength(1);
    expect(pending[0].cells['סכום עסקה מקורי']).toBe(20);
  });

  it('rejects a workbook without the transactions table', () => {
    const buf = makeExport({ Sheet1: [['hello'], ['world']] });
    expect(() => readWorkbook(buf)).toThrowError(ExportFormatError);
    try { readWorkbook(buf); } catch (e) { expect((e as ExportFormatError).code).toBe('no-table'); }
  });

  it('rejects a table that has a header but no readable rows', () => {
    const buf = makeExport({ Sheet1: [HEADERS, ['not a date', 'X'], [], ['סך הכל'], ['0']] });
    try {
      readWorkbook(buf);
      expect.unreachable();
    } catch (e) {
      expect((e as ExportFormatError).code).toBe('no-table');
    }
  });

  it('rejects bytes that are not a spreadsheet', () => {
    const buf = new Uint8Array([0x50, 0x4b, 0x03, 0x04, 1, 2, 3]).buffer;
    expect(() => readWorkbook(buf)).toThrowError(ExportFormatError);
  });
});

describe('importErrorText', () => {
  it('explains each failure in plain words', () => {
    expect(importErrorText(new ExportFormatError('no-table'))).toBe("Couldn't find the transactions table in this file.");
    expect(importErrorText(new ExportFormatError('not-excel'))).toBe("This isn't an Excel file the app can read.");
    expect(importErrorText(new Error('x'))).toBe('Something went wrong reading this file.');
  });
});
