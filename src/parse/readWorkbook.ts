import * as XLSX from 'xlsx';

export interface RawRow {
  sheet: string;
  pendingSheet: boolean;
  cells: Record<string, unknown>;
}

export class ExportFormatError extends Error {
  constructor(public readonly code: 'not-excel' | 'no-table') {
    super(code);
    this.name = 'ExportFormatError';
  }
}

const HEADER = 'תאריך עסקה';
const PENDING_SHEET = 'עסקאות שאושרו וטרם נקלטו';
const TOTAL = 'סך הכל';
const DATE_RE = /^\d{2}-\d{2}-\d{4}$/;

const isDateCell = (v: unknown): boolean =>
  typeof v === 'number' || DATE_RE.test(String(v ?? '').trim());

export function readWorkbook(data: ArrayBuffer): RawRow[] {
  let wb: XLSX.WorkBook;
  try {
    wb = XLSX.read(data, { type: 'array' });
  } catch {
    throw new ExportFormatError('not-excel');
  }
  const out: RawRow[] = [];
  let found = false;
  for (const name of wb.SheetNames) {
    const grid = XLSX.utils.sheet_to_json<unknown[]>(wb.Sheets[name], {
      header: 1, raw: true, defval: null, blankrows: true,
    });
    const h = grid.findIndex((r) => Array.isArray(r) && String(r[0] ?? '').trim() === HEADER);
    if (h < 0) continue;
    found = true;
    const headers = grid[h].map((c) => String(c ?? '').trim());
    for (const r of grid.slice(h + 1)) {
      const first = r[0];
      if (String(first ?? '').trim() === TOTAL) break;
      if (!isDateCell(first)) continue;
      const cells: Record<string, unknown> = {};
      headers.forEach((key, i) => { if (key) cells[key] = r[i] ?? null; });
      out.push({ sheet: name, pendingSheet: name.trim() === PENDING_SHEET, cells });
    }
  }
  if (!found || out.length === 0) throw new ExportFormatError('no-table');
  return out;
}

export function importErrorText(e: unknown): string {
  if (e instanceof ExportFormatError) {
    return e.code === 'no-table'
      ? "Couldn't find the transactions table in this file."
      : "This isn't an Excel file the app can read.";
  }
  return 'Something went wrong reading this file.';
}
