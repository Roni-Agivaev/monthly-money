import * as XLSX from 'xlsx';

export type Cell = string | number | null;

export const MAIN = 'עסקאות במועד החיוב';
export const PENDING = 'עסקאות שאושרו וטרם נקלטו';
export const FOREIGN = 'עסקאות חו"ל ומט"ח';

export const HEADERS: Cell[] = [
  'תאריך עסקה', 'שם בית העסק', 'קטגוריה', '4 ספרות אחרונות של כרטיס האשראי', 'סוג עסקה',
  'סכום חיוב', 'מטבע חיוב', 'סכום עסקה מקורי', 'מטבע עסקה מקורי', 'תאריך חיוב', 'הערות',
  'תיוגים', 'מועדון הנחות', 'מפתח דיסקונט', 'אופן ביצוע ההעסקה', 'שער המרה ממטבע מקור/התחשבנות לש"ח',
];

/** Same layout as the real export: 3 title rows, header, data, blank, "סך הכל", total. */
export function sheetRows(rows: Cell[][], total: string): Cell[][] {
  return [['כל המשתמשים (1)'], ['כל הכרטיסים (3)'], ['12/2026'], HEADERS, ...rows, [], ['סך הכל'], [total]];
}

export function row(date: string, merchant: string, category: string, card: string, type: string,
  ils: number, orig: number = Math.abs(ils), notes: string | null = null): Cell[] {
  return [date, merchant, category, card, type, ils, '₪', orig, '₪', '02-12-2026', notes, null, null, null, 'אינטרנט', null];
}

export function pendingRow(date: string, merchant: string, category: string, card: string, orig: number, currency: string): Cell[] {
  return [date, merchant, category, card, 'רגילה', null, null, orig, currency, null, null, null, null, null, null, null];
}

export function makeExport(sheets: Record<string, Cell[][]>): ArrayBuffer {
  const wb = XLSX.utils.book_new();
  for (const [name, rows] of Object.entries(sheets)) {
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(rows), name);
  }
  return XLSX.write(wb, { type: 'array', bookType: 'xlsx' }) as ArrayBuffer;
}

/** November 2026, made-up merchants. Posted total = ₪1,049.90; 13 rows. */
export function sampleExport(): ArrayBuffer {
  return makeExport({
    [MAIN]: sheetRows([
      row('01-11-2026', 'Super', 'מזון וצריכה', '1111', 'רגילה', 200),
      row('01-11-2026', 'Cafe', 'מסעדות, קפה וברים', '1111', 'רגילה', 40),
      row('03-11-2026', 'Gym', 'פנאי, בידור וספורט', '1111', 'רגילה', 420),
      row('05-11-2026', 'Wash', 'תחבורה ורכבים', '1111', 'רגילה', 30),
      row('05-11-2026', 'Wash', 'תחבורה ורכבים', '1111', 'רגילה', 30),
      row('10-11-2026', 'Bar', 'מסעדות, קפה וברים', '1111', 'רגילה', 60),
      row('15-11-2026', 'Insure', 'ביטוח', '1111', 'הוראת קבע', 100),
      row('20-11-2026', 'Shop', 'עיצוב הבית', '1111', 'רגילה', 60),
      row('21-11-2026', 'Shop', 'עיצוב הבית', '1111', 'רגילה', 40),
    ], '980₪'),
    [PENDING]: sheetRows([
      pendingRow('29-11-2026', 'SPOTIFY* MADEUP PLAN    ', 'חשמל ומחשבים', '1111', 20, '$'),
    ], '0'),
    [FOREIGN]: sheetRows([
      row('09-11-2026', 'NETFLIX.COM            SOMECITY      XX', 'שירותי תקשורת', '2222', 'חיוב עסקות מיידי', 69.9),
      row('14-11-2026', 'FOODAPP                FOODAPP       XX ', 'מסעדות, קפה וברים', '1111', 'חיוב חודשי', 29),
      row('16-11-2026', 'FOODAPP                FOODAPP       XX ', 'מסעדות, קפה וברים', '1111', 'חיוב חודשי', -29, 29, 'ביטול עסקה'),
    ], '69.9₪'),
  });
}
