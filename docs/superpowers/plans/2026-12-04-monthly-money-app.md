# Monthly Money App Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A phone-first web app that reads the card company's monthly `.xlsx` export, saves the transactions to Supabase, and shows spending insights (the same ones as the existing "Monthly money" dashboard) synced across phone and laptop.

**Architecture:** Static Vite + TypeScript single-page app (installable PWA) on GitHub Pages. The `.xlsx` is parsed in the browser with SheetJS; clean rows are upserted into a Supabase Postgres table protected by row-level security; all insights are pure TypeScript functions over the loaded rows, drawn with d3. Pure logic (`parse/`, `domain/`, `data/importPlan`, `insights/`, `lib/`) is unit-tested with Vitest; UI is thin DOM code checked manually.

**Tech Stack:** Vite, TypeScript (strict), Vitest, SheetJS (`xlsx` 0.20.3 from cdn.sheetjs.com), d3 v7, `@supabase/supabase-js` v2, `vite-plugin-pwa`, GitHub Actions + Pages.

**Spec:** `docs/superpowers/specs/2026-12-04-monthly-money-app-design.md`

## Global Constraints

- Single user; only this card company's export format (3 sheets, title rows, Hebrew header row starting with `תאריך עסקה`, `סך הכל` total rows).
- The raw `.xlsx` never leaves the device; only normalized rows go to Supabase.
- Transaction id: `"date|merchant|signed original amount (2 decimals)|original currency|card|n"`, `n` = occurrence index of identical rows within one file. Primary key `(user_id, id)`.
- Status: pending-sheet row or empty `סכום חיוב` → `pending`; `סכום חיוב` < 0 → `refund`; else `charged`. Refund sign comes from `סכום חיוב`.
- Month = month of the **transaction date**, not billing date.
- Subscription: merchant rule override → else `tx_type === 'הוראת קבע'` → else known-name list. `חיוב חודשי` does **not** imply subscription.
- Group: subscription → `Recurring`; category in Essentials list → `Essentials`; else `Optional`.
- Pending rows are never added to totals.
- Phone-first; laptop (≥ 960px) uses 2-column layout. Light + dark mode. Hebrew names wrapped in `<bdi>`.
- No personal data committed: test fixtures are generated with made-up merchants. `.env*` files are git-ignored.
- Untrusted text (merchant names, notes) is only ever inserted as text nodes — never `innerHTML`.

## File Structure

```
index.html                      app shell HTML
vite.config.ts                  Vite + Vitest (+ PWA from Task 14)
tsconfig.json
package.json
.env.example                    VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY
.gitignore
public/favicon.svg              logo (source for generated icons)
pwa-assets.config.ts            icon generator config (Task 14)
supabase/schema.sql             tables + RLS
.github/workflows/deploy.yml    build + GitHub Pages
.github/workflows/keep-alive.yml  twice-weekly ping
README.md                       one-time setup steps
src/
  types.ts                      Transaction, Status, Group, MerchantRules
  vite-env.d.ts                 env typing
  main.ts                       boot: auth → sign-in or app
  styles.css
  lib/format.ts                 ₪/%, date and month labels
  domain/categories.ts          Hebrew→English table, ESSENTIALS
  domain/classify.ts            isSubscription, groupOf
  parse/readWorkbook.ts         xlsx bytes → RawRow[]; ExportFormatError; importErrorText
  parse/normalize.ts            RawRow[] → Transaction[]
  data/importPlan.ts            planImport, describePlan
  data/csv.ts                   toCsv
  data/supabase.ts              client, auth, fetch/upsert, merchant rules
  insights/prep.ts              Row, MonthData, prepMonth, helpers
  insights/summary.ts           summary
  insights/breakdowns.ts        split, byCategory, daily, monthly, cards
  insights/cut.ts               cut, subs
  ui/dom.ts                     h(), chartSlot(), showDialog(), bdiList()
  ui/store.ts                   app state + subscribe
  ui/actions.ts                 reload, toggleSubscription, errorText
  ui/filterTx.ts                filterTransactions (pure)
  ui/charts.ts                  pulseChart, dailyChart, ringChart, GROUP_COLOR
  ui/signIn.ts                  magic-link screen
  ui/shell.ts                   header, month picker, tabs, routing
  ui/importSheet.ts             import dialog
  ui/overview.ts                Overview tab
  ui/insightsTab.ts             Insights tab
  ui/transactionsTab.ts         Transactions tab
  ui/details.ts                 transaction details dialog
  ui/settings.ts                settings dialog
tests/
  fixtures/makeExport.ts        builds an .xlsx identical in layout to the real export
  helpers/tx.ts                 tx() factory + sampleTx()
  lib/format.test.ts
  domain/classify.test.ts
  parse/readWorkbook.test.ts
  parse/normalize.test.ts
  data/importPlan.test.ts
  data/csv.test.ts
  insights/prep.test.ts
  insights/summary.test.ts
  insights/breakdowns.test.ts
  insights/cut.test.ts
  ui/filterTx.test.ts
```

---

### Task 1: Project scaffold + formatting helpers

**Files:**
- Create: `package.json`, `tsconfig.json`, `vite.config.ts`, `index.html`, `.gitignore`, `.env.example`, `src/vite-env.d.ts`, `src/types.ts`, `src/main.ts`, `src/lib/format.ts`
- Test: `tests/lib/format.test.ts`

**Interfaces:**
- Produces: `Transaction`, `Status`, `Group`, `MerchantRules` (in `src/types.ts`); `ils(v)`, `ils2(v)`, `pct(v)`, `money(amount, currency)`, `dayLabel(iso)`, `monthLabel(yyyyMm)` (in `src/lib/format.ts`).

- [ ] **Step 1: Init git and write config files**

Run in the project folder (`C:\Users\Roni Agivaev\Desktop\Monthly money`):

```bash
git init -b main
```

`package.json`:

```json
{
  "name": "monthly-money",
  "private": true,
  "version": "0.1.0",
  "type": "module",
  "scripts": {
    "dev": "vite",
    "build": "tsc --noEmit && vite build",
    "preview": "vite preview",
    "test": "vitest run"
  }
}
```

`tsconfig.json`:

```json
{
  "compilerOptions": {
    "target": "ES2022",
    "module": "ESNext",
    "moduleResolution": "Bundler",
    "lib": ["ES2022", "DOM", "DOM.Iterable"],
    "strict": true,
    "noEmit": true,
    "skipLibCheck": true,
    "isolatedModules": true,
    "noUnusedLocals": true,
    "noUnusedParameters": true
  },
  "include": ["src", "tests", "vite.config.ts"]
}
```

`vite.config.ts`:

```ts
/// <reference types="vitest/config" />
import { defineConfig } from 'vite';

export default defineConfig({
  base: process.env.VITE_BASE ?? '/',
  test: { include: ['tests/**/*.test.ts'] },
});
```

`.gitignore`:

```
node_modules
dist
dev-dist
.env
.env.*
!.env.example
```

`.env.example`:

```
# Copy to .env.local and fill in from Supabase → Project Settings → API
VITE_SUPABASE_URL=https://YOUR-PROJECT.supabase.co
VITE_SUPABASE_ANON_KEY=your-anon-or-publishable-key
```

`index.html`:

```html
<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
    <meta name="theme-color" content="#6a4cf5" />
    <link rel="icon" href="%BASE_URL%favicon.svg" type="image/svg+xml" />
    <title>Monthly Money</title>
  </head>
  <body>
    <div id="app"></div>
    <script type="module" src="/src/main.ts"></script>
  </body>
</html>
```

`src/vite-env.d.ts`:

```ts
/// <reference types="vite/client" />
interface ImportMetaEnv {
  readonly VITE_SUPABASE_URL: string;
  readonly VITE_SUPABASE_ANON_KEY: string;
}
interface ImportMeta {
  readonly env: ImportMetaEnv;
}
```

`src/main.ts` (placeholder, replaced in Task 9):

```ts
document.getElementById('app')!.textContent = 'Monthly Money';
```

`src/types.ts`:

```ts
export type Status = 'charged' | 'refund' | 'pending';
export type Group = 'Optional' | 'Recurring' | 'Essentials';

export interface Transaction {
  id: string;
  date: string; // YYYY-MM-DD (transaction date)
  month: string; // YYYY-MM, from date
  billing_date: string | null; // YYYY-MM-DD
  merchant: string;
  category: string; // English, or Hebrew if unmapped
  category_he: string;
  card: string; // last 4 digits
  tx_type: string; // סוג עסקה as given
  amount_ils: number | null; // null while pending
  original_amount: number; // signed: negative for refunds
  original_currency: string;
  status: Status;
  notes: string | null;
}

/** merchant → user's subscription override */
export type MerchantRules = Map<string, boolean>;
```

- [ ] **Step 2: Install dependencies**

```bash
npm install d3 @supabase/supabase-js https://cdn.sheetjs.com/xlsx-0.20.3/xlsx-0.20.3.tgz
npm install -D vite typescript vitest @types/d3 @types/node
```

Expected: installs without errors; `package.json` now lists them. (SheetJS is installed from its own CDN because the npm registry copy is outdated.)

- [ ] **Step 3: Write the failing test** — `tests/lib/format.test.ts`

```ts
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
```

- [ ] **Step 4: Run it to make sure it fails**

Run: `npx vitest run tests/lib/format.test.ts`
Expected: FAIL — cannot resolve `../../src/lib/format`.

- [ ] **Step 5: Implement** — `src/lib/format.ts`

```ts
import * as d3 from 'd3';

const f0 = d3.format(',.0f');
const f2 = d3.format(',.2f');
const fTrim = d3.format(',.2~f');
const fPct = d3.format('.0%');
const fDay = d3.utcFormat('%-d %b');
const fMonth = d3.utcFormat('%B %Y');

export const ils = (v: number): string => (v < 0 ? '−' : '') + '₪' + f0(Math.abs(v));
export const ils2 = (v: number): string => (v < 0 ? '−' : '') + '₪' + f2(Math.abs(v));
export const pct = (v: number): string => fPct(v);
export const money = (amount: number, currency: string): string =>
  currency === '₪' ? ils2(amount) : (amount < 0 ? '−' : '') + currency + fTrim(Math.abs(amount));
export const dayLabel = (iso: string): string => fDay(new Date(iso + 'T00:00:00Z'));
export const monthLabel = (month: string): string => fMonth(new Date(month + '-01T00:00:00Z'));
```

- [ ] **Step 6: Run the tests and make sure they pass**

Run: `npm test`
Expected: PASS (3 tests).

- [ ] **Step 7: Commit**

```bash
git add -A
git commit -m "chore: scaffold Vite + TypeScript app with formatting helpers"
```

---

### Task 2: Categories and classification

**Files:**
- Create: `src/domain/categories.ts`, `src/domain/classify.ts`
- Test: `tests/domain/classify.test.ts`

**Interfaces:**
- Consumes: `Transaction`, `Group`, `MerchantRules` from `src/types.ts`.
- Produces: `CATEGORY_TABLE`, `ESSENTIALS`, `translateCategory(he: string): string | null`; `KNOWN_SUBSCRIPTIONS`, `STANDING_ORDER`, `isSubscription(tx: Pick<Transaction,'merchant'|'tx_type'>, rules: MerchantRules): boolean`, `groupOf(category: string, subscription: boolean): Group`.

- [ ] **Step 1: Write the failing test** — `tests/domain/classify.test.ts`

```ts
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
```

- [ ] **Step 2: Run it to make sure it fails**

Run: `npx vitest run tests/domain/classify.test.ts`
Expected: FAIL — modules not found.

- [ ] **Step 3: Implement** — `src/domain/categories.ts`

```ts
export const CATEGORY_TABLE: Readonly<Record<string, string>> = {
  'מזון וצריכה': 'Groceries',
  'מסעדות, קפה וברים': 'Restaurants & cafés',
  'פנאי, בידור וספורט': 'Leisure & sport',
  'שירותי תקשורת': 'Telecom',
  'חשמל ומחשבים': 'Electronics',
  'עיצוב הבית': 'Home',
  'אופנה': 'Fashion',
  'דלק, חשמל וגז': 'Fuel & energy',
  'תחבורה ורכבים': 'Transport & car',
  'רפואה ובתי מרקחת': 'Health & pharmacy',
  'ביטוח': 'Insurance',
  'קוסמטיקה וטיפוח': 'Personal care',
  'טיפוח ויופי': 'Personal care',
  'שונות': 'Other',
};

export const ESSENTIALS: readonly string[] = [
  'Groceries',
  'Fuel & energy',
  'Transport & car',
  'Health & pharmacy',
  'Insurance',
  'Personal care',
];

export function translateCategory(he: string): string | null {
  return CATEGORY_TABLE[he.replace(/\s+/g, ' ').trim()] ?? null;
}
```

`src/domain/classify.ts`

```ts
import type { Group, MerchantRules, Transaction } from '../types';
import { ESSENTIALS } from './categories';

export const STANDING_ORDER = 'הוראת קבע';

export const KNOWN_SUBSCRIPTIONS: readonly string[] = [
  'netflix', 'spotify', 'anthropic', 'claude', 'playstation', 'apple.com/bill',
  'google one', 'youtube', 'disney', 'openai', 'chatgpt',
];

export function isSubscription(tx: Pick<Transaction, 'merchant' | 'tx_type'>, rules: MerchantRules): boolean {
  const override = rules.get(tx.merchant);
  if (override !== undefined) return override;
  if (tx.tx_type === STANDING_ORDER) return true;
  const m = tx.merchant.toLowerCase();
  return KNOWN_SUBSCRIPTIONS.some((k) => m.includes(k));
}

export function groupOf(category: string, subscription: boolean): Group {
  if (subscription) return 'Recurring';
  return ESSENTIALS.includes(category) ? 'Essentials' : 'Optional';
}
```

- [ ] **Step 4: Run the tests and make sure they pass**

Run: `npm test`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add -A
git commit -m "feat: category translation and subscription/group classification"
```

---

### Task 3: Read the workbook

**Files:**
- Create: `src/parse/readWorkbook.ts`, `tests/fixtures/makeExport.ts`
- Test: `tests/parse/readWorkbook.test.ts`

**Interfaces:**
- Produces:
  - `interface RawRow { sheet: string; pendingSheet: boolean; cells: Record<string, unknown> }`
  - `class ExportFormatError extends Error { code: 'not-excel' | 'no-table' }`
  - `readWorkbook(data: ArrayBuffer): RawRow[]`
  - `importErrorText(e: unknown): string`
  - Test fixture: `makeExport(sheets: Record<string, Cell[][]>): ArrayBuffer`, `sheetRows(rows, total)`, `row(...)`, `pendingRow(...)`, `sampleExport()`, constants `MAIN`, `PENDING`, `FOREIGN`, `HEADERS`.

- [ ] **Step 1: Write the fixture builder** — `tests/fixtures/makeExport.ts`

```ts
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
```

- [ ] **Step 2: Write the failing test** — `tests/parse/readWorkbook.test.ts`

```ts
import { describe, expect, it } from 'vitest';
import { ExportFormatError, importErrorText, readWorkbook } from '../../src/parse/readWorkbook';
import { makeExport, sampleExport } from '../fixtures/makeExport';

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
```

- [ ] **Step 3: Run it to make sure it fails**

Run: `npx vitest run tests/parse/readWorkbook.test.ts`
Expected: FAIL — module `src/parse/readWorkbook` not found.

- [ ] **Step 4: Implement** — `src/parse/readWorkbook.ts`

```ts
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
  if (!found) throw new ExportFormatError('no-table');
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
```

- [ ] **Step 5: Run the tests and make sure they pass**

Run: `npm test`
Expected: PASS. If "rejects bytes that are not a spreadsheet" fails because SheetJS parsed the bytes as text, that is still covered by the `no-table` path — confirm the thrown error is an `ExportFormatError` (either code is fine).

- [ ] **Step 6: Commit**

```bash
git add -A
git commit -m "feat: read card-company xlsx export into raw rows"
```

---

### Task 4: Normalize rows into transactions

**Files:**
- Create: `src/parse/normalize.ts`
- Test: `tests/parse/normalize.test.ts`

**Interfaces:**
- Consumes: `RawRow` (Task 3), `translateCategory` (Task 2), `Transaction`, `Status` (Task 1).
- Produces: `interface NormalizeResult { transactions: Transaction[]; unknownCategories: string[] }`, `normalize(rows: RawRow[]): NormalizeResult`, `toIsoDate(v: unknown): string | null`, `toNumber(v: unknown): number | null`.

- [ ] **Step 1: Write the failing test** — `tests/parse/normalize.test.ts`

```ts
import { describe, expect, it } from 'vitest';
import { normalize, toIsoDate } from '../../src/parse/normalize';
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
```

- [ ] **Step 2: Run it to make sure it fails**

Run: `npx vitest run tests/parse/normalize.test.ts`
Expected: FAIL — module not found.

- [ ] **Step 3: Implement** — `src/parse/normalize.ts`

```ts
import * as XLSX from 'xlsx';
import { translateCategory } from '../domain/categories';
import type { Status, Transaction } from '../types';
import type { RawRow } from './readWorkbook';

const H = {
  date: 'תאריך עסקה',
  merchant: 'שם בית העסק',
  category: 'קטגוריה',
  card: '4 ספרות אחרונות של כרטיס האשראי',
  type: 'סוג עסקה',
  ils: 'סכום חיוב',
  orig: 'סכום עסקה מקורי',
  currency: 'מטבע עסקה מקורי',
  billing: 'תאריך חיוב',
  notes: 'הערות',
} as const;

export interface NormalizeResult {
  transactions: Transaction[];
  unknownCategories: string[];
}

const pad = (n: number) => String(n).padStart(2, '0');
const clean = (v: unknown): string => String(v ?? '').replace(/\s+/g, ' ').trim();

export function toIsoDate(v: unknown): string | null {
  if (typeof v === 'number') {
    const d = XLSX.SSF.parse_date_code(v);
    return d ? `${d.y}-${pad(d.m)}-${pad(d.d)}` : null;
  }
  const m = /^(\d{2})-(\d{2})-(\d{4})$/.exec(clean(v));
  return m ? `${m[3]}-${m[2]}-${m[1]}` : null;
}

export function toNumber(v: unknown): number | null {
  if (v === null || v === undefined || v === '') return null;
  const n = typeof v === 'number' ? v : Number(String(v).replace(/[^\d.-]/g, ''));
  return Number.isFinite(n) ? n : null;
}

export function normalize(rows: RawRow[]): NormalizeResult {
  const seen = new Map<string, number>();
  const unknown = new Set<string>();
  const transactions: Transaction[] = [];

  for (const row of rows) {
    const c = row.cells;
    const date = toIsoDate(c[H.date]);
    if (!date) continue;

    const ils = toNumber(c[H.ils]);
    const status: Status = row.pendingSheet || ils === null ? 'pending' : ils < 0 ? 'refund' : 'charged';
    const origAbs = Math.abs(toNumber(c[H.orig]) ?? ils ?? 0);
    const original_amount = status === 'refund' ? -origAbs : origAbs;

    const category_he = clean(c[H.category]);
    const english = category_he ? translateCategory(category_he) : 'Other';
    if (!english) unknown.add(category_he);

    const merchant = clean(c[H.merchant]);
    const card = clean(c[H.card]);
    const original_currency = clean(c[H.currency]) || '₪';

    const base = [date, merchant, original_amount.toFixed(2), original_currency, card].join('|');
    const n = seen.get(base) ?? 0;
    seen.set(base, n + 1);

    transactions.push({
      id: `${base}|${n}`,
      date,
      month: date.slice(0, 7),
      billing_date: toIsoDate(c[H.billing]),
      merchant,
      category: english ?? category_he,
      category_he,
      card,
      tx_type: clean(c[H.type]),
      amount_ils: status === 'pending' ? null : ils,
      original_amount,
      original_currency,
      status,
      notes: clean(c[H.notes]) || null,
    });
  }
  return { transactions, unknownCategories: [...unknown] };
}
```

- [ ] **Step 4: Run the tests and make sure they pass**

Run: `npm test`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add -A
git commit -m "feat: normalize raw export rows into transactions"
```

---

### Task 5: Import plan, preview text and CSV export

**Files:**
- Create: `src/data/importPlan.ts`, `src/data/csv.ts`, `tests/helpers/tx.ts`
- Test: `tests/data/importPlan.test.ts`, `tests/data/csv.test.ts`

**Interfaces:**
- Consumes: `Transaction`.
- Produces:
  - `interface ImportPlan { toSave: Transaction[]; newCount: number; unchangedCount: number; billedCount: number; updatedCount: number }`
  - `planImport(parsed: Transaction[], saved: Transaction[]): ImportPlan`
  - `describePlan(plan: ImportPlan, unknownCategories: string[]): string[]`
  - `toCsv(tx: Transaction[]): string`
  - Test helpers: `tx(partial)`, `sampleTx(): Transaction[]` (used by Tasks 6, 7, 9)

- [ ] **Step 1: Write the test helper** — `tests/helpers/tx.ts`

```ts
import type { Transaction } from '../../src/types';

let n = 0;

export function tx(p: Partial<Transaction> & Pick<Transaction, 'date' | 'merchant' | 'amount_ils'>): Transaction {
  const status = p.status ?? (p.amount_ils === null ? 'pending' : p.amount_ils < 0 ? 'refund' : 'charged');
  return {
    id: `t${n++}`,
    month: p.date.slice(0, 7),
    billing_date: null,
    category: 'Other',
    category_he: '',
    card: '1111',
    tx_type: 'רגילה',
    original_amount: p.amount_ils ?? 0,
    original_currency: '₪',
    notes: null,
    ...p,
    status,
  };
}

/**
 * October: ₪150. November: posted ₪1,049.90 —
 * Optional ₪620, Recurring ₪169.90 (Insure + Netflix), Essentials ₪260; one pending $20.
 */
export function sampleTx(): Transaction[] {
  return [
    tx({ date: '2026-10-05', merchant: 'Super', category: 'Groceries', amount_ils: 100 }),
    tx({ date: '2026-10-06', merchant: 'Cafe', category: 'Restaurants & cafés', amount_ils: 50 }),
    tx({ date: '2026-11-01', merchant: 'Super', category: 'Groceries', amount_ils: 200 }),
    tx({ date: '2026-11-01', merchant: 'Cafe', category: 'Restaurants & cafés', amount_ils: 40 }),
    tx({ date: '2026-11-03', merchant: 'Gym', category: 'Leisure & sport', amount_ils: 420 }),
    tx({ date: '2026-11-05', merchant: 'Wash', category: 'Transport & car', amount_ils: 30 }),
    tx({ date: '2026-11-05', merchant: 'Wash', category: 'Transport & car', amount_ils: 30 }),
    tx({ date: '2026-11-10', merchant: 'Bar', category: 'Restaurants & cafés', amount_ils: 60 }),
    tx({ date: '2026-11-15', merchant: 'Insure', category: 'Insurance', tx_type: 'הוראת קבע', amount_ils: 100 }),
    tx({ date: '2026-11-20', merchant: 'Shop', category: 'Home', amount_ils: 60 }),
    tx({ date: '2026-11-21', merchant: 'Shop', category: 'Home', amount_ils: 40 }),
    tx({ date: '2026-11-09', merchant: 'NETFLIX.COM SOMECITY XX', category: 'Telecom', card: '2222', amount_ils: 69.9 }),
    tx({ date: '2026-11-14', merchant: 'FOODAPP FOODAPP XX', category: 'Restaurants & cafés', amount_ils: 29 }),
    tx({ date: '2026-11-16', merchant: 'FOODAPP FOODAPP XX', category: 'Restaurants & cafés', amount_ils: -29 }),
    tx({ date: '2026-11-29', merchant: 'SPOTIFY* MADEUP PLAN', category: 'Electronics', amount_ils: null, original_amount: 20, original_currency: '$' }),
  ];
}
```

- [ ] **Step 2: Write the failing tests** — `tests/data/importPlan.test.ts`

```ts
import { describe, expect, it } from 'vitest';
import { describePlan, planImport } from '../../src/data/importPlan';
import { sampleTx, tx } from '../helpers/tx';

describe('planImport', () => {
  it('saves everything on a first import', () => {
    const p = planImport(sampleTx(), []);
    expect(p.newCount).toBe(15);
    expect(p.toSave).toHaveLength(15);
  });

  it('saves nothing when the same file is added again', () => {
    const all = sampleTx();
    const p = planImport(all, all.map((t) => ({ ...t })));
    expect(p).toMatchObject({ newCount: 0, unchangedCount: 15, billedCount: 0, updatedCount: 0 });
    expect(p.toSave).toHaveLength(0);
  });

  it('updates a pending charge once it is billed', () => {
    const pending = tx({ id: 'a', date: '2026-11-29', merchant: 'X', amount_ils: null, original_amount: 20, original_currency: '$' });
    const billed = { ...pending, status: 'charged' as const, amount_ils: 74.5 };
    const p = planImport([billed], [pending]);
    expect(p.billedCount).toBe(1);
    expect(p.toSave).toEqual([billed]);
  });

  it('never turns a billed charge back into pending', () => {
    const billed = tx({ id: 'a', date: '2026-11-29', merchant: 'X', amount_ils: 74.5 });
    const pending = { ...billed, status: 'pending' as const, amount_ils: null };
    const p = planImport([pending], [billed]);
    expect(p.unchangedCount).toBe(1);
    expect(p.toSave).toHaveLength(0);
  });

  it('re-saves a row whose details changed', () => {
    const old = tx({ id: 'a', date: '2026-11-01', merchant: 'X', amount_ils: 10, category: 'Other' });
    const p = planImport([{ ...old, category: 'Groceries' }], [old]);
    expect(p.updatedCount).toBe(1);
    expect(p.toSave).toHaveLength(1);
  });
});

describe('describePlan', () => {
  it('summarizes a first import', () => {
    const one = [tx({ date: '2026-11-01', merchant: 'X', amount_ils: 10 })];
    expect(describePlan(planImport(one, []), [])).toEqual(['1 new transaction']);
  });

  it('says when there is nothing to save, and lists unknown categories', () => {
    const all = sampleTx();
    expect(describePlan(planImport(all, all), ['חיות מחמד'])).toEqual([
      'Nothing new to save — this file is already in.',
      '15 already saved',
      'Unknown categories (kept in Hebrew): חיות מחמד',
    ]);
  });
});
```

`tests/data/csv.test.ts`

```ts
import { describe, expect, it } from 'vitest';
import { toCsv } from '../../src/data/csv';
import { tx } from '../helpers/tx';

describe('toCsv', () => {
  it('starts with a BOM and a header row', () => {
    const lines = toCsv([]).split('\n');
    expect(lines[0]).toBe('\uFEFFdate,merchant,category,card,amount_ils,original_amount,original_currency,status,tx_type,billing_date,notes');
  });

  it('quotes values with commas and quotes', () => {
    const csv = toCsv([tx({ date: '2026-11-01', merchant: 'A, "B"', amount_ils: 10 })]);
    expect(csv.split('\n')[1]).toBe('2026-11-01,"A, ""B""",Other,1111,10,10,₪,charged,רגילה,,');
  });
});
```

- [ ] **Step 3: Run them to make sure they fail**

Run: `npx vitest run tests/data`
Expected: FAIL — modules not found.

- [ ] **Step 4: Implement** — `src/data/importPlan.ts`

```ts
import type { Transaction } from '../types';

export interface ImportPlan {
  toSave: Transaction[];
  newCount: number;
  unchangedCount: number;
  billedCount: number;
  updatedCount: number;
}

const FIELDS: (keyof Transaction)[] = [
  'date', 'billing_date', 'merchant', 'category', 'category_he', 'card', 'tx_type',
  'amount_ils', 'original_amount', 'original_currency', 'status', 'notes',
];

export function planImport(parsed: Transaction[], saved: Transaction[]): ImportPlan {
  const byId = new Map(saved.map((t) => [t.id, t]));
  const plan: ImportPlan = { toSave: [], newCount: 0, unchangedCount: 0, billedCount: 0, updatedCount: 0 };
  for (const t of parsed) {
    const old = byId.get(t.id);
    if (!old) {
      plan.newCount++;
      plan.toSave.push(t);
    } else if (t.status === 'pending' && old.status !== 'pending') {
      plan.unchangedCount++;
    } else if (old.status === 'pending' && t.status !== 'pending') {
      plan.billedCount++;
      plan.toSave.push(t);
    } else if (FIELDS.every((f) => old[f] === t[f])) {
      plan.unchangedCount++;
    } else {
      plan.updatedCount++;
      plan.toSave.push(t);
    }
  }
  return plan;
}

const count = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

export function describePlan(plan: ImportPlan, unknownCategories: string[]): string[] {
  const lines: string[] = [];
  if (plan.toSave.length === 0) lines.push('Nothing new to save — this file is already in.');
  else lines.push(count(plan.newCount, 'new transaction', 'new transactions'));
  if (plan.unchangedCount) lines.push(`${plan.unchangedCount} already saved`);
  if (plan.billedCount) lines.push(count(plan.billedCount, 'pending charge now billed', 'pending charges now billed'));
  if (plan.updatedCount) lines.push(`${plan.updatedCount} changed since last time`);
  if (unknownCategories.length) lines.push('Unknown categories (kept in Hebrew): ' + unknownCategories.join(', '));
  return lines;
}
```

`src/data/csv.ts`

```ts
import type { Transaction } from '../types';

const COLS = [
  'date', 'merchant', 'category', 'card', 'amount_ils', 'original_amount',
  'original_currency', 'status', 'tx_type', 'billing_date', 'notes',
] as const satisfies readonly (keyof Transaction)[];

const esc = (v: unknown): string => {
  const s = v === null || v === undefined ? '' : String(v);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

/** UTF-8 BOM so Excel shows Hebrew correctly. */
export function toCsv(tx: Transaction[]): string {
  return '\uFEFF' + [COLS.join(','), ...tx.map((t) => COLS.map((c) => esc(t[c])).join(','))].join('\n');
}
```

- [ ] **Step 5: Run the tests and make sure they pass**

Run: `npm test`
Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add -A
git commit -m "feat: import plan with preview text, and CSV export"
```

---

### Task 6: Insights — month preparation and summary

**Files:**
- Create: `src/insights/prep.ts`, `src/insights/summary.ts`
- Test: `tests/insights/prep.test.ts`, `tests/insights/summary.test.ts`

**Interfaces:**
- Consumes: `Transaction`, `MerchantRules`, `Group`; `isSubscription`, `groupOf` (Task 2); `sampleTx()` (Task 5).
- Produces:
  - `interface Row extends Transaction { amt: number; subscription: boolean; group: Group; paired: boolean }`
  - `interface MonthData { months: string[]; month: string | null; prevMonth: string | null; rows: Row[]; prev: Row[] }`
  - `toRows(tx, rules): Row[]`, `prepMonth(tx: Transaction[], rules: MerchantRules, wanted?: string | null): MonthData`
  - `posted(rows): Row[]`, `purchases(rows): Row[]`, `round2(v): number`, `sumAmt(rows): number`, `sumBy(rows, key): [string, number][]`, `daysInMonth(month): number`
  - `interface PendingItem { merchant: string; amount: number; currency: string }`
  - `interface Summary { month; total; purchases; days; partial; avgPerDay; refunds; pending: PendingItem[]; topCategory: string | null; topCategoryWho: string[]; optionalTotal; optionalShare; recurringMonth; recurringYear; prevMonth: string | null; prevTotal: number | null; delta: number | null; deltaPct: number | null }`
  - `summary(md: MonthData): Summary | null`

- [ ] **Step 1: Write the failing tests** — `tests/insights/prep.test.ts`

```ts
import { describe, expect, it } from 'vitest';
import { prepMonth } from '../../src/insights/prep';
import { sampleTx } from '../helpers/tx';

const none = new Map<string, boolean>();

describe('prepMonth', () => {
  it('defaults to the latest month and finds the previous one', () => {
    const md = prepMonth(sampleTx(), none);
    expect(md.months).toEqual(['2026-10', '2026-11']);
    expect(md.month).toBe('2026-11');
    expect(md.prevMonth).toBe('2026-10');
    expect(md.rows).toHaveLength(13);
    expect(md.prev).toHaveLength(2);
  });

  it('honours a chosen month and ignores an unknown one', () => {
    expect(prepMonth(sampleTx(), none, '2026-10')).toMatchObject({ month: '2026-10', prevMonth: null });
    expect(prepMonth(sampleTx(), none, '1999-01').month).toBe('2026-11');
  });

  it('pairs a refund with the charge it cancels', () => {
    const foodapp = prepMonth(sampleTx(), none).rows.filter((r) => r.merchant === 'FOODAPP FOODAPP XX');
    expect(foodapp.map((r) => r.paired)).toEqual([true, true]);
  });

  it('classifies groups', () => {
    const rows = prepMonth(sampleTx(), none).rows;
    const g = (m: string) => rows.find((r) => r.merchant === m)!.group;
    expect([g('Insure'), g('Super'), g('Gym')]).toEqual(['Recurring', 'Essentials', 'Optional']);
  });

  it('handles no data', () => {
    expect(prepMonth([], none)).toEqual({ months: [], month: null, prevMonth: null, rows: [], prev: [] });
  });
});
```

`tests/insights/summary.test.ts`

```ts
import { describe, expect, it } from 'vitest';
import { prepMonth } from '../../src/insights/prep';
import { summary } from '../../src/insights/summary';
import { sampleTx } from '../helpers/tx';

const none = new Map<string, boolean>();

describe('summary', () => {
  it('summarizes November', () => {
    expect(summary(prepMonth(sampleTx(), none))).toEqual({
      month: '2026-11',
      total: 1049.9,
      purchases: 10,
      days: 30,
      partial: false,
      avgPerDay: 35,
      refunds: 29,
      pending: [{ merchant: 'SPOTIFY* MADEUP PLAN', amount: 20, currency: '$' }],
      topCategory: 'Leisure & sport',
      topCategoryWho: ['Gym'],
      optionalTotal: 620,
      optionalShare: 0.59,
      recurringMonth: 169.9,
      recurringYear: 2038.8,
      prevMonth: '2026-10',
      prevTotal: 150,
      delta: 899.9,
      deltaPct: 6,
    });
  });

  it('treats the latest month as partial when data stops early', () => {
    const early = sampleTx().filter((t) => t.date <= '2026-11-10');
    const s = summary(prepMonth(early, none))!;
    expect(s.days).toBe(10);
    expect(s.partial).toBe(true);
  });

  it('returns null with no data', () => {
    expect(summary(prepMonth([], none))).toBeNull();
  });
});
```

- [ ] **Step 2: Run them to make sure they fail**

Run: `npx vitest run tests/insights`
Expected: FAIL — modules not found.

- [ ] **Step 3: Implement** — `src/insights/prep.ts`

```ts
import { groupOf, isSubscription } from '../domain/classify';
import type { Group, MerchantRules, Transaction } from '../types';

export interface Row extends Transaction {
  amt: number;
  subscription: boolean;
  group: Group;
  paired: boolean;
}

export interface MonthData {
  months: string[];
  month: string | null;
  prevMonth: string | null;
  rows: Row[];
  prev: Row[];
}

export const round2 = (v: number): number => Math.round(v * 100) / 100;

export const sumAmt = (rows: Row[]): number => round2(rows.reduce((s, r) => s + r.amt, 0));

/** Totals by key, largest first; ties keep first-seen order. */
export function sumBy(rows: Row[], key: (r: Row) => string): [string, number][] {
  const m = new Map<string, number>();
  for (const r of rows) m.set(key(r), (m.get(key(r)) ?? 0) + r.amt);
  return [...m].map(([k, v]): [string, number] => [k, round2(v)]).sort((a, b) => b[1] - a[1]);
}

export const posted = (rows: Row[]): Row[] => rows.filter((r) => r.status !== 'pending');
export const purchases = (rows: Row[]): Row[] => rows.filter((r) => r.status === 'charged' && !r.paired);

export function daysInMonth(month: string): number {
  const [y, m] = month.split('-').map(Number);
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
}

export function toRows(tx: Transaction[], rules: MerchantRules): Row[] {
  const rows: Row[] = tx.map((t) => {
    const subscription = isSubscription(t, rules);
    return { ...t, amt: t.amount_ils ?? 0, subscription, group: groupOf(t.category, subscription), paired: false };
  });
  for (const refund of rows.filter((r) => r.status === 'refund')) {
    const charge = rows.find((r) => r.status === 'charged' && !r.paired && r.merchant === refund.merchant
      && Math.abs(r.amt + refund.amt) < 0.005);
    if (charge) { charge.paired = true; refund.paired = true; }
  }
  return rows;
}

export function prepMonth(tx: Transaction[], rules: MerchantRules, wanted?: string | null): MonthData {
  const all = toRows(tx, rules);
  const months = [...new Set(all.map((r) => r.month))].sort();
  const month = wanted && months.includes(wanted) ? wanted : (months[months.length - 1] ?? null);
  const i = month ? months.indexOf(month) : -1;
  const prevMonth = i > 0 ? months[i - 1] : null;
  return {
    months,
    month,
    prevMonth,
    rows: all.filter((r) => r.month === month),
    prev: prevMonth ? all.filter((r) => r.month === prevMonth) : [],
  };
}
```

`src/insights/summary.ts`

```ts
import { daysInMonth, posted, purchases, round2, sumAmt, sumBy, type MonthData } from './prep';

export interface PendingItem { merchant: string; amount: number; currency: string }

export interface Summary {
  month: string;
  total: number;
  purchases: number;
  days: number;
  partial: boolean;
  avgPerDay: number;
  refunds: number;
  pending: PendingItem[];
  topCategory: string | null;
  topCategoryWho: string[];
  optionalTotal: number;
  optionalShare: number;
  recurringMonth: number;
  recurringYear: number;
  prevMonth: string | null;
  prevTotal: number | null;
  delta: number | null;
  deltaPct: number | null;
}

export function summary(md: MonthData): Summary | null {
  if (!md.month) return null;
  const p = posted(md.rows);
  const total = sumAmt(p);
  const monthDays = daysInMonth(md.month);
  const lastDay = Math.max(0, ...md.rows.map((r) => Number(r.date.slice(8, 10))));
  const isLatest = md.month === md.months[md.months.length - 1];
  const days = isLatest && lastDay < monthDays - 3 ? lastDay : monthDays;

  const cats = sumBy(p, (r) => r.category);
  const topCategory = cats.length ? cats[0][0] : null;
  const topCategoryWho = topCategory
    ? sumBy(p.filter((r) => r.category === topCategory), (r) => r.merchant).slice(0, 2).map(([m]) => m)
    : [];

  const optionalTotal = sumAmt(p.filter((r) => r.group === 'Optional'));
  const recurringMonth = sumAmt(purchases(md.rows).filter((r) => r.subscription));
  const prevTotal = md.prevMonth ? sumAmt(posted(md.prev)) : null;

  return {
    month: md.month,
    total,
    purchases: purchases(md.rows).length,
    days,
    partial: days < monthDays,
    avgPerDay: days ? round2(total / days) : 0,
    refunds: Math.abs(sumAmt(p.filter((r) => r.status === 'refund'))),
    pending: md.rows.filter((r) => r.status === 'pending')
      .map((r) => ({ merchant: r.merchant, amount: r.original_amount, currency: r.original_currency })),
    topCategory,
    topCategoryWho,
    optionalTotal,
    optionalShare: total ? round2(optionalTotal / total) : 0,
    recurringMonth,
    recurringYear: round2(recurringMonth * 12),
    prevMonth: md.prevMonth,
    prevTotal,
    delta: prevTotal === null ? null : round2(total - prevTotal),
    deltaPct: prevTotal ? round2((total - prevTotal) / prevTotal) : null,
  };
}
```

- [ ] **Step 4: Run the tests and make sure they pass**

Run: `npm test`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add -A
git commit -m "feat: month preparation and month summary insights"
```

---

### Task 7: Insights — breakdowns, where to cut, recurring

**Files:**
- Create: `src/insights/breakdowns.ts`, `src/insights/cut.ts`
- Test: `tests/insights/breakdowns.test.ts`, `tests/insights/cut.test.ts`

**Interfaces:**
- Consumes: everything from `src/insights/prep.ts` (Task 6); `ils`, `dayLabel` (Task 1).
- Produces:
  - `interface SplitRow { group: Group; total: number; share: number }`, `split(md): SplitRow[]`
  - `interface CategoryRow { category: string; total: number; share: number; count: number; group: Group; who: [string, number][]; prevTotal: number | null; delta: number | null }`, `byCategory(md): CategoryRow[]`
  - `interface DayRow { date: string; total: number; cumulative: number; count: number; biggest: { merchant: string; amount: number } | null }`, `daily(md): DayRow[]`
  - `interface MonthTotal { month: string; total: number }`, `monthly(tx: Transaction[]): MonthTotal[]`
  - `interface CardTotal { card: string; total: number }`, `cards(md): CardTotal[]`
  - `interface CutItem { key: string; kind: 'Big one-off' | 'Habit' | 'Recurring'; label: string; total: number; detail: string }`, `cut(md): CutItem[]`
  - `interface SubRow { merchant: string; state: 'active' | 'pending' | 'cancelled'; amount: number | null; original: string | null }`, `subs(md): SubRow[]`

- [ ] **Step 1: Write the failing tests** — `tests/insights/breakdowns.test.ts`

```ts
import { describe, expect, it } from 'vitest';
import { byCategory, cards, daily, monthly, split } from '../../src/insights/breakdowns';
import { prepMonth } from '../../src/insights/prep';
import { sampleTx } from '../helpers/tx';

const md = () => prepMonth(sampleTx(), new Map());

describe('split', () => {
  it('splits the month into optional, recurring and essentials', () => {
    expect(split(md())).toEqual([
      { group: 'Optional', total: 620, share: 0.591 },
      { group: 'Recurring', total: 169.9, share: 0.162 },
      { group: 'Essentials', total: 260, share: 0.248 },
    ]);
  });
});

describe('byCategory', () => {
  it('ranks categories and compares with last month', () => {
    const cats = byCategory(md());
    expect(cats.map((c) => c.category).slice(0, 2)).toEqual(['Leisure & sport', 'Groceries']);
    expect(cats.find((c) => c.category === 'Restaurants & cafés')).toEqual({
      category: 'Restaurants & cafés', total: 100, share: 0.095, count: 2, group: 'Optional',
      who: [['Bar', 60], ['Cafe', 40]], prevTotal: 50, delta: 50,
    });
  });
});

describe('daily', () => {
  it('has one row per day with a running total', () => {
    const days = daily(md());
    expect(days).toHaveLength(30);
    expect(days[0]).toEqual({ date: '2026-11-01', total: 240, cumulative: 240, count: 2, biggest: { merchant: 'Super', amount: 200 } });
    expect(days[15].total).toBe(-29);
    expect(days[29].cumulative).toBe(1049.9);
  });
});

describe('monthly and cards', () => {
  it('totals every month', () => {
    expect(monthly(sampleTx())).toEqual([{ month: '2026-10', total: 150 }, { month: '2026-11', total: 1049.9 }]);
  });
  it('totals each card', () => {
    expect(cards(md())).toEqual([{ card: '1111', total: 980 }, { card: '2222', total: 69.9 }]);
  });
});
```

`tests/insights/cut.test.ts`

```ts
import { describe, expect, it } from 'vitest';
import { cut, subs } from '../../src/insights/cut';
import { prepMonth } from '../../src/insights/prep';
import { sampleTx } from '../helpers/tx';

const md = () => prepMonth(sampleTx(), new Map());

describe('cut', () => {
  it('lists the biggest things to cut, largest first', () => {
    const items = cut(md());
    expect(items.map((c) => [c.kind, c.label, c.total])).toEqual([
      ['Big one-off', 'Gym', 420],
      ['Recurring', 'Subscriptions to review', 169.9],
      ['Habit', 'Eating out', 100],
      ['Habit', 'Shop', 100],
    ]);
    expect(items[2].detail).toBe('2 times · biggest: Bar ₪60');
  });
});

describe('subs', () => {
  it('lists active subscriptions first, then pending', () => {
    expect(subs(md())).toEqual([
      { merchant: 'Insure', state: 'active', amount: 100, original: null },
      { merchant: 'NETFLIX.COM SOMECITY XX', state: 'active', amount: 69.9, original: null },
      { merchant: 'SPOTIFY* MADEUP PLAN', state: 'pending', amount: null, original: '$20' },
    ]);
  });
});
```

- [ ] **Step 2: Run them to make sure they fail**

Run: `npx vitest run tests/insights`
Expected: FAIL — modules not found.

- [ ] **Step 3: Implement** — `src/insights/breakdowns.ts`

```ts
import type { Group, Transaction } from '../types';
import { daysInMonth, posted, round2, sumAmt, sumBy, type MonthData, type Row } from './prep';

export interface SplitRow { group: Group; total: number; share: number }
export interface CategoryRow {
  category: string; total: number; share: number; count: number; group: Group;
  who: [string, number][]; prevTotal: number | null; delta: number | null;
}
export interface DayRow {
  date: string; total: number; cumulative: number; count: number;
  biggest: { merchant: string; amount: number } | null;
}
export interface MonthTotal { month: string; total: number }
export interface CardTotal { card: string; total: number }

const share = (part: number, total: number) => (total ? Math.round((part / total) * 1000) / 1000 : 0);

export function split(md: MonthData): SplitRow[] {
  const p = posted(md.rows);
  const total = sumAmt(p);
  return (['Optional', 'Recurring', 'Essentials'] as Group[]).map((group) => {
    const t = sumAmt(p.filter((r) => r.group === group));
    return { group, total: t, share: share(t, total) };
  });
}

export function byCategory(md: MonthData): CategoryRow[] {
  const p = posted(md.rows);
  const total = sumAmt(p);
  const prevBy = new Map(sumBy(posted(md.prev), (r) => r.category));
  return sumBy(p, (r) => r.category)
    .filter(([, t]) => t > 0)
    .map(([category, t]) => {
      const rows = p.filter((r) => r.category === category);
      const groups = new Set(rows.map((r) => r.group));
      const prevTotal = md.prevMonth ? (prevBy.get(category) ?? 0) : null;
      return {
        category,
        total: t,
        share: share(t, total),
        count: rows.filter((r) => r.status === 'charged' && !r.paired).length,
        group: groups.has('Optional') ? 'Optional' : [...groups][0],
        who: sumBy(rows, (r) => r.merchant).filter(([, v]) => v > 0).slice(0, 3),
        prevTotal,
        delta: prevTotal === null ? null : round2(t - prevTotal),
      };
    });
}

export function daily(md: MonthData): DayRow[] {
  if (!md.month) return [];
  const p = posted(md.rows);
  const out: DayRow[] = [];
  let cumulative = 0;
  for (let d = 1; d <= daysInMonth(md.month); d++) {
    const date = `${md.month}-${String(d).padStart(2, '0')}`;
    const v = p.filter((r) => r.date === date);
    const total = sumAmt(v);
    cumulative = round2(cumulative + total);
    const big = v.reduce<Row | null>((b, r) => (!b || r.amt > b.amt ? r : b), null);
    out.push({
      date, total, cumulative, count: v.length,
      biggest: big && big.amt > 0 ? { merchant: big.merchant, amount: big.amt } : null,
    });
  }
  return out;
}

export function monthly(tx: Transaction[]): MonthTotal[] {
  const m = new Map<string, number>();
  for (const t of tx) if (t.status !== 'pending') m.set(t.month, (m.get(t.month) ?? 0) + (t.amount_ils ?? 0));
  return [...m].map(([month, total]) => ({ month, total: round2(total) })).sort((a, b) => a.month.localeCompare(b.month));
}

export function cards(md: MonthData): CardTotal[] {
  return sumBy(posted(md.rows), (r) => r.card).map(([card, total]) => ({ card, total }));
}
```

`src/insights/cut.ts`

```ts
import { dayLabel, ils } from '../lib/format';
import { purchases, round2, sumAmt, sumBy, type MonthData } from './prep';

export interface CutItem {
  key: string;
  kind: 'Big one-off' | 'Habit' | 'Recurring';
  label: string;
  total: number;
  detail: string;
}

export interface SubRow {
  merchant: string;
  state: 'active' | 'pending' | 'cancelled';
  amount: number | null;
  original: string | null;
}

const EATING_OUT = 'Restaurants & cafés';

export function cut(md: MonthData): CutItem[] {
  const buys = purchases(md.rows);
  const opt = buys.filter((r) => r.group === 'Optional');
  const out: CutItem[] = [];

  for (const r of opt) {
    if (r.amt >= 150 && r.category !== EATING_OUT) {
      out.push({ key: 'one-' + r.id, kind: 'Big one-off', label: r.merchant, total: r.amt, detail: `${r.category} · ${dayLabel(r.date)}` });
    }
  }

  const eat = opt.filter((r) => r.category === EATING_OUT);
  if (eat.length) {
    const big = eat.reduce((b, r) => (r.amt > b.amt ? r : b));
    out.push({ key: 'eating-out', kind: 'Habit', label: 'Eating out', total: sumAmt(eat), detail: `${eat.length} times · biggest: ${big.merchant} ${ils(big.amt)}` });
  }

  const other = opt.filter((r) => r.category !== EATING_OUT);
  for (const [merchant, total] of sumBy(other, (r) => r.merchant)) {
    const visits = other.filter((r) => r.merchant === merchant).length;
    if (visits >= 2 && total >= 50) {
      out.push({ key: 'habit-' + merchant, kind: 'Habit', label: merchant, total, detail: `${visits} visits, ${ils(total / visits)} each on average` });
    }
  }

  const subscriptions = sumBy(buys.filter((r) => r.subscription), (r) => r.merchant);
  if (subscriptions.length) {
    out.push({
      key: 'subscriptions', kind: 'Recurring', label: 'Subscriptions to review',
      total: round2(subscriptions.reduce((s, [, v]) => s + v, 0)),
      detail: subscriptions.slice(0, 3).map(([m, v]) => `${m} ${ils(v)}`).join(' · ') + ' a month',
    });
  }

  return out.sort((a, b) => b.total - a.total).slice(0, 6);
}

const ORDER = { active: 0, pending: 1, cancelled: 2 } as const;

export function subs(md: MonthData): SubRow[] {
  const merchants = [...new Set(md.rows.filter((r) => r.subscription).map((r) => r.merchant))];
  return merchants
    .map((merchant): SubRow => {
      const v = md.rows.filter((r) => r.subscription && r.merchant === merchant);
      const live = v.filter((r) => r.status === 'charged' && !r.paired);
      const pend = v.filter((r) => r.status === 'pending');
      return {
        merchant,
        state: live.length ? 'active' : pend.length ? 'pending' : 'cancelled',
        amount: live.length ? sumAmt(live) : null,
        original: pend.length ? pend.map((r) => `${r.original_currency}${r.original_amount}`).join(' + ') : null,
      };
    })
    .sort((a, b) => ORDER[a.state] - ORDER[b.state] || (b.amount ?? 0) - (a.amount ?? 0));
}
```

- [ ] **Step 4: Run the tests and make sure they pass**

Run: `npm test`
Expected: PASS. (Restaurants share: 100 / 1049.9 = 0.0952 → `0.095`.)

- [ ] **Step 5: Commit**

```bash
git add -A
git commit -m "feat: category, daily, monthly, card, cut and recurring insights"
```

---

### Task 8: Supabase schema and data layer

**Files:**
- Create: `supabase/schema.sql`, `src/data/supabase.ts`

**Interfaces:**
- Consumes: `Transaction`, `MerchantRules`.
- Produces (`src/data/supabase.ts`): `supabase` client, `class AuthExpiredError`, `sendMagicLink(email: string)`, `signOut(): Promise<void>`, `fetchTransactions(): Promise<Transaction[]>`, `upsertTransactions(rows: Transaction[]): Promise<void>`, `fetchMerchantRules(): Promise<MerchantRules>`, `setMerchantRule(merchant: string, subscription: boolean | null): Promise<void>` (`null` removes the override).

**Owner action needed first:** create a free Supabase project (supabase.com → New project). Then in the project folder copy `.env.example` to `.env.local` and fill in the Project URL and the anon (or publishable) key from Project Settings → API.

- [ ] **Step 1: Write the schema** — `supabase/schema.sql`

```sql
-- Run once in Supabase → SQL Editor.
create table if not exists public.transactions (
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  id text not null,
  date date not null,
  month text not null,
  billing_date date,
  merchant text not null,
  category text not null,
  category_he text not null default '',
  card text not null default '',
  tx_type text not null default '',
  amount_ils numeric,
  original_amount numeric not null,
  original_currency text not null,
  status text not null check (status in ('charged', 'refund', 'pending')),
  notes text,
  updated_at timestamptz not null default now(),
  primary key (user_id, id)
);

create table if not exists public.merchant_rules (
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  merchant text not null,
  subscription boolean not null,
  primary key (user_id, merchant)
);

alter table public.transactions enable row level security;
alter table public.merchant_rules enable row level security;

drop policy if exists "own transactions" on public.transactions;
create policy "own transactions" on public.transactions
  for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

drop policy if exists "own merchant rules" on public.merchant_rules;
create policy "own merchant rules" on public.merchant_rules
  for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));
```

- [ ] **Step 2: Run the schema in Supabase**

Paste the file into Supabase → SQL Editor → Run.
Expected: "Success. No rows returned". Table Editor shows `transactions` and `merchant_rules`, each with an "RLS enabled" badge.

- [ ] **Step 3: Implement the data layer** — `src/data/supabase.ts`

```ts
import { createClient } from '@supabase/supabase-js';
import type { MerchantRules, Transaction } from '../types';

const url = import.meta.env.VITE_SUPABASE_URL;
const key = import.meta.env.VITE_SUPABASE_ANON_KEY;
if (!url || !key) {
  throw new Error('Missing VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY — copy .env.example to .env.local and fill them in.');
}

export const supabase = createClient(url, key);

export class AuthExpiredError extends Error {
  constructor() {
    super('Your session expired — sign in again, then add the file again.');
    this.name = 'AuthExpiredError';
  }
}

const COLS = 'id,date,month,billing_date,merchant,category,category_he,card,tx_type,amount_ils,original_amount,original_currency,status,notes';
const PAGE = 1000;

function check(error: { message: string; code?: string } | null, status: number): void {
  if (!error) return;
  if (status === 401 || error.code === 'PGRST301' || error.code === 'PGRST303') throw new AuthExpiredError();
  throw new Error(error.message);
}

async function userId(): Promise<string> {
  const { data } = await supabase.auth.getUser();
  if (!data.user) throw new AuthExpiredError();
  return data.user.id;
}

const fromDb = (r: Record<string, unknown>): Transaction => ({
  ...(r as unknown as Transaction),
  amount_ils: r.amount_ils === null ? null : Number(r.amount_ils),
  original_amount: Number(r.original_amount),
});

export function sendMagicLink(email: string) {
  return supabase.auth.signInWithOtp({
    email,
    options: { emailRedirectTo: window.location.origin + import.meta.env.BASE_URL },
  });
}

export async function signOut(): Promise<void> {
  await supabase.auth.signOut();
}

export async function fetchTransactions(): Promise<Transaction[]> {
  const all: Transaction[] = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error, status } = await supabase
      .from('transactions').select(COLS).order('date').order('id').range(from, from + PAGE - 1);
    check(error, status);
    const rows = (data ?? []) as Record<string, unknown>[];
    all.push(...rows.map(fromDb));
    if (rows.length < PAGE) return all;
  }
}

export async function upsertTransactions(rows: Transaction[]): Promise<void> {
  if (!rows.length) return;
  const user_id = await userId();
  const updated_at = new Date().toISOString();
  const { error, status } = await supabase
    .from('transactions')
    .upsert(rows.map((r) => ({ ...r, user_id, updated_at })), { onConflict: 'user_id,id' });
  check(error, status);
}

export async function fetchMerchantRules(): Promise<MerchantRules> {
  const { data, error, status } = await supabase.from('merchant_rules').select('merchant,subscription');
  check(error, status);
  return new Map((data ?? []).map((r) => [r.merchant as string, r.subscription as boolean]));
}

export async function setMerchantRule(merchant: string, subscription: boolean | null): Promise<void> {
  const user_id = await userId();
  const { error, status } = subscription === null
    ? await supabase.from('merchant_rules').delete().eq('merchant', merchant)
    : await supabase.from('merchant_rules').upsert({ user_id, merchant, subscription }, { onConflict: 'user_id,merchant' });
  check(error, status);
}
```

- [ ] **Step 4: Type-check**

Run: `npx tsc --noEmit`
Expected: no errors.

- [ ] **Step 5: Commit**

```bash
git add -A
git commit -m "feat: Supabase schema with row-level security and data layer"
```

(This layer is verified end-to-end in Task 10, when a real import is saved and reloaded.)

---

### Task 9: App shell — sign-in, state, layout, tabs

**Files:**
- Create: `src/ui/dom.ts`, `src/ui/store.ts`, `src/ui/actions.ts`, `src/ui/filterTx.ts`, `src/ui/signIn.ts`, `src/ui/shell.ts`, `src/styles.css`, `public/favicon.svg`, `.claude/launch.json`
- Modify: `src/main.ts` (replace placeholder)
- Test: `tests/ui/filterTx.test.ts`

**Interfaces:**
- Consumes: data layer (Task 8), `prepMonth`/`MonthData` (Task 6), `monthLabel` (Task 1).
- Produces:
  - `h(tag, attrs?, ...children)`, `chartSlot(cls: string, draw: (width: number) => Element): HTMLDivElement`, `showDialog(dlg: HTMLDialogElement): void`, `bdiList(names: string[], sep?: string): Node[]` (`src/ui/dom.ts`)
  - `type Tab`, `interface State`, `getState()`, `setState(patch)`, `subscribe(fn)`, `resetState()` (`src/ui/store.ts`)
  - `reload()`, `toggleSubscription(merchant, value)`, `errorText(e)` (`src/ui/actions.ts`)
  - `interface TxFilter`, `filterTransactions(tx, f): Transaction[]` (`src/ui/filterTx.ts`)
  - `renderSignIn(): HTMLElement`, `setSignInNotice(text)` (`src/ui/signIn.ts`)
  - `mountApp(root: HTMLElement): void` (`src/ui/shell.ts`). Views from later tasks plug into `VIEWS` in `shell.ts`.

- [ ] **Step 1: Write the failing test** — `tests/ui/filterTx.test.ts`

```ts
import { describe, expect, it } from 'vitest';
import { filterTransactions, type TxFilter } from '../../src/ui/filterTx';
import { sampleTx } from '../helpers/tx';

const base: TxFilter = { month: '2026-11', category: null, card: null, query: '', sort: 'date' };

describe('filterTransactions', () => {
  it('keeps the chosen month, newest first', () => {
    const rows = filterTransactions(sampleTx(), base);
    expect(rows).toHaveLength(13);
    expect(rows[0].merchant).toBe('SPOTIFY* MADEUP PLAN');
  });
  it('filters by category, card and search', () => {
    expect(filterTransactions(sampleTx(), { ...base, category: 'Restaurants & cafés' })).toHaveLength(4);
    expect(filterTransactions(sampleTx(), { ...base, card: '2222' })).toHaveLength(1);
    expect(filterTransactions(sampleTx(), { ...base, query: ' foodapp ' })).toHaveLength(2);
  });
  it('sorts by amount', () => {
    expect(filterTransactions(sampleTx(), { ...base, sort: 'amount' })[0].merchant).toBe('Gym');
  });
});
```

- [ ] **Step 2: Run it to make sure it fails**

Run: `npx vitest run tests/ui/filterTx.test.ts`
Expected: FAIL — module not found.

- [ ] **Step 3: Implement `src/ui/filterTx.ts`**

```ts
import type { Transaction } from '../types';

export interface TxFilter {
  month: string | null;
  category: string | null;
  card: string | null;
  query: string;
  sort: 'date' | 'amount';
}

const size = (t: Transaction) => Math.abs(t.amount_ils ?? t.original_amount);

export function filterTransactions(tx: Transaction[], f: TxFilter): Transaction[] {
  const q = f.query.trim().toLowerCase();
  return tx
    .filter((t) => (!f.month || t.month === f.month)
      && (!f.category || t.category === f.category)
      && (!f.card || t.card === f.card)
      && (!q || t.merchant.toLowerCase().includes(q)))
    .sort((a, b) => (f.sort === 'amount' ? size(b) - size(a) : b.date.localeCompare(a.date)) || a.id.localeCompare(b.id));
}
```

Run: `npm test` — Expected: PASS.

- [ ] **Step 4: Write `src/ui/dom.ts`**

```ts
type Child = Node | string | number | null | undefined | false;
type Attrs = Record<string, string | number | boolean | null | undefined | ((e: Event) => unknown)>;

/** Tiny element builder. Strings become text nodes, so untrusted text is always safe. */
export function h<K extends keyof HTMLElementTagNameMap>(tag: K, attrs: Attrs = {}, ...kids: Child[]): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v === null || v === undefined || v === false) continue;
    if (typeof v === 'function') el.addEventListener(k.replace(/^on/, ''), v as EventListener);
    else if (v === true) el.setAttribute(k, '');
    else el.setAttribute(k, String(v));
  }
  for (const c of kids) {
    if (c !== null && c !== undefined && c !== false) el.append(typeof c === 'number' ? String(c) : c);
  }
  return el;
}

/** A box that (re)draws its chart whenever its width changes. */
export function chartSlot(cls: string, draw: (width: number) => Element): HTMLDivElement {
  const div = h('div', { class: cls });
  let last = 0;
  const ro = new ResizeObserver(([entry]) => {
    if (!div.isConnected) { ro.disconnect(); return; }
    const w = Math.round(entry.contentRect.width);
    if (w > 0 && Math.abs(w - last) > 4) { last = w; div.replaceChildren(draw(w)); }
  });
  ro.observe(div);
  return div;
}

export function showDialog(dlg: HTMLDialogElement): void {
  document.body.append(dlg);
  dlg.addEventListener('close', () => dlg.remove());
  dlg.showModal();
}

/** Names wrapped in <bdi> so Hebrew sits correctly inside English text. */
export function bdiList(names: string[], sep = ' and '): Node[] {
  const out: Node[] = [];
  names.forEach((n, i) => {
    if (i) out.push(document.createTextNode(sep));
    out.push(h('bdi', {}, n));
  });
  return out;
}
```

- [ ] **Step 5: Write `src/ui/store.ts` and `src/ui/actions.ts`**

`src/ui/store.ts`

```ts
import type { MerchantRules, Transaction } from '../types';

export type Tab = 'overview' | 'insights' | 'transactions';

export interface State {
  tx: Transaction[];
  rules: MerchantRules;
  month: string | null; // null = latest
  tab: Tab;
  category: string | null;
  card: string | null;
  query: string;
  sort: 'date' | 'amount';
  loading: boolean;
  error: string | null;
}

const initial = (): State => ({
  tx: [], rules: new Map(), month: null, tab: 'overview', category: null, card: null,
  query: '', sort: 'date', loading: false, error: null,
});

let state = initial();
const listeners = new Set<() => void>();

export const getState = (): State => state;

export function setState(patch: Partial<State>): void {
  state = { ...state, ...patch };
  listeners.forEach((f) => f());
}

export function subscribe(f: () => void): () => void {
  listeners.add(f);
  return () => listeners.delete(f);
}

export function resetState(): void {
  state = initial();
  listeners.clear();
}
```

`src/ui/actions.ts`

```ts
import { fetchMerchantRules, fetchTransactions, setMerchantRule } from '../data/supabase';
import { getState, setState } from './store';

export const errorText = (e: unknown): string => (e instanceof Error ? e.message : String(e));

export async function reload(): Promise<void> {
  setState({ loading: true, error: null });
  try {
    const [tx, rules] = await Promise.all([fetchTransactions(), fetchMerchantRules()]);
    setState({ tx, rules, loading: false });
  } catch (e) {
    setState({ loading: false, error: `Couldn't load your transactions: ${errorText(e)}` });
  }
}

export async function toggleSubscription(merchant: string, value: boolean | null): Promise<void> {
  await setMerchantRule(merchant, value);
  const rules = new Map(getState().rules);
  if (value === null) rules.delete(merchant);
  else rules.set(merchant, value);
  setState({ rules });
}
```

- [ ] **Step 6: Write `src/ui/signIn.ts`**

```ts
import { sendMagicLink } from '../data/supabase';
import { h } from './dom';

let notice: string | null = null;

export function setSignInNotice(text: string): void {
  notice = text;
}

export function renderSignIn(): HTMLElement {
  const email = h('input', { type: 'email', id: 'email', class: 'field', required: true, autocomplete: 'email', placeholder: 'you@example.com' });
  const btn = h('button', { type: 'submit', class: 'btn-main' }, 'Send me a sign-in link');
  const status = h('p', { class: 'muted', 'aria-live': 'polite' }, notice ?? '');
  notice = null;
  const form = h('form', {
    class: 'signin-form',
    onsubmit: async (e: Event) => {
      e.preventDefault();
      btn.disabled = true;
      status.textContent = 'Sending…';
      const { error } = await sendMagicLink(email.value.trim());
      status.textContent = error
        ? `Couldn't send the link: ${error.message}`
        : 'Check your email and open the link on this device.';
      btn.disabled = false;
    },
  }, h('label', { for: 'email' }, 'Email'), email, btn);
  return h('section', { class: 'signin' },
    h('h1', { class: 'title' }, 'Money flows. ', h('span', { class: 'grad' }, 'You decide where.')),
    h('p', { class: 'muted' }, 'Sign in with a link sent to your email.'),
    form, status);
}
```

- [ ] **Step 7: Write `src/ui/shell.ts`** (views are placeholders until Tasks 11–13 replace the `VIEWS` entries)

```ts
import { prepMonth, type MonthData } from '../insights/prep';
import { monthLabel } from '../lib/format';
import { h } from './dom';
import { getState, setState, subscribe, type State, type Tab } from './store';

type View = (s: State, md: MonthData) => HTMLElement;

const placeholder = (name: string): View => () => h('section', { class: 'card' }, h('h2', {}, name), h('p', { class: 'muted' }, 'Coming soon.'));

/** Tasks 11–13 replace these entries with the real views. */
export const VIEWS: Record<Tab, View> = {
  overview: placeholder('Overview'),
  insights: placeholder('Insights'),
  transactions: placeholder('Transactions'),
};

/** Set by Task 10 (import) and Task 13 (settings). */
export const hooks = {
  startImport: (_file: File): void => {},
  openSettings: (): void => {},
};

const TABS: [Tab, string][] = [['overview', 'Overview'], ['insights', 'Insights'], ['transactions', 'Transactions']];

function monthPicker(md: MonthData): HTMLElement | null {
  if (!md.months.length || !md.month) return null;
  const i = md.months.indexOf(md.month);
  const go = (m: string) => setState({ month: m });
  return h('div', { class: 'month-pick' },
    h('button', { type: 'button', class: 'icon-btn', 'aria-label': 'Previous month', disabled: i <= 0, onclick: () => go(md.months[i - 1]) }, '‹'),
    h('select', { class: 'select', 'aria-label': 'Month', onchange: (e: Event) => go((e.target as HTMLSelectElement).value) },
      ...[...md.months].reverse().map((m) => h('option', { value: m, selected: m === md.month }, monthLabel(m)))),
    h('button', { type: 'button', class: 'icon-btn', 'aria-label': 'Next month', disabled: i >= md.months.length - 1, onclick: () => go(md.months[i + 1]) }, '›'));
}

function emptyState(pick: () => void): HTMLElement {
  return h('section', { class: 'card empty' },
    h('h1', { class: 'title' }, 'Money flows. ', h('span', { class: 'grad' }, 'You decide where.')),
    h('p', { class: 'muted' }, 'Add the Excel export from your card company to see where your money went.'),
    h('button', { type: 'button', class: 'btn-main', onclick: pick }, 'Add your first export'));
}

export function mountApp(root: HTMLElement): void {
  const fileInput = h('input', { type: 'file', accept: '.xlsx,.xls', hidden: true });
  fileInput.addEventListener('change', () => {
    const f = fileInput.files?.[0];
    fileInput.value = '';
    if (f) hooks.startImport(f);
  });
  const pick = () => fileInput.click();

  const header = h('header', { class: 'top' });
  const main = h('main', { class: 'view' });
  const nav = h('nav', { class: 'tabs', 'aria-label': 'Sections' });
  root.replaceChildren(header, main, nav, fileInput);

  root.addEventListener('dragover', (e) => e.preventDefault());
  root.addEventListener('drop', (e) => {
    e.preventDefault();
    const f = e.dataTransfer?.files[0];
    if (f) hooks.startImport(f);
  });

  const render = () => {
    const s = getState();
    const md = prepMonth(s.tx, s.rules, s.month);

    header.replaceChildren(
      h('span', { class: 'brand' }, 'Monthly money'),
      monthPicker(md) ?? '',
      h('button', { type: 'button', class: 'btn-main small', onclick: pick }, '+ Add export'),
      h('button', { type: 'button', class: 'icon-btn', 'aria-label': 'Settings', onclick: () => hooks.openSettings() }, '⚙'));

    let view: HTMLElement;
    if (s.loading && !s.tx.length) view = h('p', { class: 'muted center' }, 'Loading your transactions…');
    else if (!s.tx.length) view = emptyState(pick);
    else view = VIEWS[s.tab](s, md);
    if (s.error) view.prepend(h('p', { class: 'error', role: 'alert' }, s.error));

    // Keep focus and caret in the search box across re-renders.
    const active = document.activeElement as HTMLInputElement | null;
    const focusId = active && main.contains(active) ? active.id : '';
    const caret = focusId ? active!.selectionStart : null;
    main.replaceChildren(view);
    if (focusId) {
      const el = document.getElementById(focusId) as HTMLInputElement | null;
      el?.focus();
      if (el && caret !== null && 'setSelectionRange' in el) el.setSelectionRange(caret, caret);
    }

    nav.replaceChildren(...TABS.map(([tab, label]) =>
      h('button', { type: 'button', 'aria-current': s.tab === tab ? 'page' : null, onclick: () => setState({ tab }) }, label)));
  };

  subscribe(render);
  render();
}
```

- [ ] **Step 8: Replace `src/main.ts`**

```ts
import './styles.css';
import type { Session } from '@supabase/supabase-js';
import { supabase } from './data/supabase';
import { reload } from './ui/actions';
import { mountApp } from './ui/shell';
import { renderSignIn } from './ui/signIn';
import { resetState } from './ui/store';

const root = document.getElementById('app')!;
let signedIn = false;

function show(session: Session | null): void {
  if (!session) {
    signedIn = false;
    resetState();
    root.replaceChildren(renderSignIn());
    return;
  }
  if (signedIn) return;
  signedIn = true;
  mountApp(root);
  void reload();
}

// Defer: Supabase warns against awaiting its own calls inside this callback.
supabase.auth.onAuthStateChange((_event, session) => {
  setTimeout(() => show(session), 0);
});
```

- [ ] **Step 9: Write `src/styles.css`**

```css
:root {
  --violet: #6a4cf5; --teal: #34a89a; --gold: #c99a14;
  --grad: linear-gradient(100deg, #6a4cf5 0%, #4f7cf2 32%, #3fae9e 62%, #a9b52c 82%, #d39a12 100%);
  --bg: #f7f5ff; --card: #ffffff; --fg: #1d1a2e; --muted: #6b6880; --line: #e6e1f7;
  --ok: #1f8a5b; --bad: #c43d3d;
  --shadow: 0 1px 2px rgb(40 30 90 / .05), 0 12px 32px -12px rgb(60 40 140 / .18);
  color-scheme: light dark;
  font-family: system-ui, -apple-system, "Segoe UI", Roboto, "Noto Sans Hebrew", sans-serif;
  -webkit-text-size-adjust: 100%;
}
@media (prefers-color-scheme: dark) {
  :root { --bg: #14121d; --card: #1e1b2b; --fg: #eeeaf8; --muted: #a19cb8; --line: #2e2a40; --ok: #4cc38a; --bad: #ff7a7a; --shadow: none; }
}
* { box-sizing: border-box; }
body { margin: 0; background: var(--bg); color: var(--fg); }
button, input, select { font: inherit; color: inherit; }
:focus-visible { outline: 2px solid var(--violet); outline-offset: 2px; border-radius: 8px; }
#app { min-height: 100dvh; display: flex; flex-direction: column; }

.num { font-variant-numeric: tabular-nums; }
.muted { color: var(--muted); }
.center { text-align: center; }
.error { color: var(--bad); margin: 0; }
.up { color: var(--bad); } .down { color: var(--ok); }
bdi { unicode-bidi: isolate; }

/* Header + tabs */
.top { position: sticky; top: 0; z-index: 5; display: flex; flex-wrap: wrap; align-items: center; gap: 8px 10px;
  padding: max(10px, env(safe-area-inset-top)) 16px 10px; background: color-mix(in srgb, var(--bg) 88%, transparent);
  backdrop-filter: blur(10px); border-bottom: 1px solid var(--line); }
.brand { font-weight: 600; letter-spacing: .2em; text-transform: uppercase; font-size: 12px; margin-right: auto; }
.month-pick { display: flex; align-items: center; gap: 4px; order: 3; width: 100%; }
.month-pick .select { flex: 1; }
.tabs { position: fixed; inset: auto 0 0 0; display: grid; grid-template-columns: repeat(3, 1fr); background: var(--card);
  border-top: 1px solid var(--line); padding-bottom: env(safe-area-inset-bottom); z-index: 5; }
.tabs button { background: none; border: 0; color: var(--muted); padding: 14px 0; font-size: 14px; cursor: pointer; }
.tabs button[aria-current="page"] { color: var(--violet); font-weight: 600; }
.view { flex: 1; width: 100%; max-width: 1200px; margin: 0 auto; padding: 16px 16px calc(84px + env(safe-area-inset-bottom));
  display: flex; flex-direction: column; gap: 16px; }
@media (min-width: 960px) {
  .top { order: -2; }
  .month-pick { order: 0; width: auto; }
  .tabs { order: -1; position: static; max-width: 460px; margin: 14px auto 0; border: 1px solid var(--line); border-radius: 999px; overflow: hidden; }
  .view { padding-bottom: 40px; }
}

/* Controls */
.btn-main { border: 0; border-radius: 999px; padding: 10px 20px; color: #fff; background: var(--grad); cursor: pointer;
  box-shadow: 0 10px 28px -10px rgb(90 60 220 / .55); }
.btn-main.small { padding: 7px 14px; font-size: 14px; }
.btn-main:disabled { opacity: .5; cursor: default; }
.btn { border: 1.5px solid color-mix(in srgb, var(--violet) 35%, transparent); background: transparent; color: var(--violet);
  border-radius: 999px; padding: 7px 14px; font-size: 14px; cursor: pointer; }
.icon-btn { border: 1px solid var(--line); background: var(--card); border-radius: 999px; width: 36px; height: 36px; cursor: pointer; }
.icon-btn:disabled { opacity: .4; }
.select, .field, .search { border: 1px solid var(--line); background: var(--card); border-radius: 999px; padding: 8px 14px; min-width: 0; }

/* Cards and type */
.card { background: var(--card); border: 1px solid var(--line); border-radius: 20px; box-shadow: var(--shadow); padding: 18px 20px; min-width: 0; }
h2 { font-size: 12px; letter-spacing: .14em; text-transform: uppercase; margin: 0 0 12px; font-weight: 600; }
.title { font-size: clamp(34px, 8vw, 64px); line-height: 1.05; letter-spacing: -0.03em; margin: 8px 0 14px; }
.grad { background: var(--grad); -webkit-background-clip: text; background-clip: text; color: transparent; }
.empty { text-align: left; display: flex; flex-direction: column; align-items: flex-start; gap: 6px; }

/* Sign-in */
.signin { max-width: 440px; margin: 12vh auto 0; padding: 0 20px; }
.signin-form { display: flex; flex-direction: column; gap: 10px; margin-top: 16px; }

/* Dialogs */
.sheet { border: 0; border-radius: 20px; padding: 20px; width: min(520px, calc(100vw - 24px)); background: var(--card); color: var(--fg); }
.sheet::backdrop { background: rgb(10 5 30 / .45); }
.sheet .actions { display: flex; justify-content: flex-end; gap: 10px; margin-top: 16px; }
.plan { padding-left: 18px; line-height: 1.7; }
```

- [ ] **Step 10: Add the logo and a launch config**

`public/favicon.svg`:

```svg
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 40 40">
  <defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#6a4cf5"/><stop offset=".55" stop-color="#3fae9e"/><stop offset="1" stop-color="#d39a12"/></linearGradient></defs>
  <rect width="40" height="40" rx="9" fill="#f7f5ff"/>
  <circle cx="20" cy="20" r="14" fill="none" stroke="url(#g)" stroke-width="1.6" stroke-dasharray="1.4 2.6" stroke-linecap="round"/>
  <path d="M13 25c4 3 11 2 13-4s-4-9-8-6 0 7 4 5" fill="none" stroke="url(#g)" stroke-width="3" stroke-linecap="round"/>
</svg>
```

`.claude/launch.json`:

```json
{
  "version": "0.0.1",
  "configurations": [
    { "name": "dev", "runtimeExecutable": "npm", "runtimeArgs": ["run", "dev"], "port": 5173 }
  ]
}
```

- [ ] **Step 11: Configure Supabase auth URLs (owner)**

In Supabase → Authentication → URL Configuration: Site URL `http://localhost:5173`, and add `http://localhost:5173/**` to Redirect URLs.

- [ ] **Step 12: Run and check manually**

Run: `npm test` then `npx tsc --noEmit` — Expected: PASS / no errors.
Run: `npm run dev`, open `http://localhost:5173` at 375px wide.
Expected: sign-in screen → enter email → magic link arrives → opening it shows the empty state ("Add your first export") with header and three tabs; at ≥ 960px the tabs move under the header. Light and dark both readable.

- [ ] **Step 13: Commit**

```bash
git add -A
git commit -m "feat: app shell with magic-link sign-in, state store and tabs"
```

---

### Task 10: Import flow UI

**Files:**
- Create: `src/ui/importSheet.ts`
- Modify: `src/main.ts` (register the import hook)

**Interfaces:**
- Consumes: `readWorkbook`, `importErrorText` (Task 3), `normalize`, `NormalizeResult` (Task 4), `planImport`, `describePlan` (Task 5), `upsertTransactions`, `AuthExpiredError`, `signOut` (Task 8), `h`, `showDialog`, `getState`, `setState`, `reload`, `errorText`, `setSignInNotice`, `hooks` (Task 9).
- Produces: `startImport(file: File): Promise<void>`.

- [ ] **Step 1: Implement** — `src/ui/importSheet.ts`

```ts
import { describePlan, planImport } from '../data/importPlan';
import { AuthExpiredError, signOut, upsertTransactions } from '../data/supabase';
import { normalize, type NormalizeResult } from '../parse/normalize';
import { importErrorText, readWorkbook } from '../parse/readWorkbook';
import { errorText, reload } from './actions';
import { h, showDialog } from './dom';
import { setSignInNotice } from './signIn';
import { getState, setState } from './store';

function message(title: string, text: string): HTMLDialogElement {
  return h('dialog', { class: 'sheet' }, h('h2', {}, title), h('p', {}, text),
    h('form', { method: 'dialog', class: 'actions' }, h('button', { class: 'btn' }, 'OK')));
}

async function parse(file: File): Promise<NormalizeResult | null> {
  try {
    return normalize(readWorkbook(await file.arrayBuffer()));
  } catch (e) {
    showDialog(message("Couldn't read this file", importErrorText(e)));
    return null;
  }
}

export async function startImport(file: File): Promise<void> {
  const result = await parse(file);
  if (!result) return;
  const plan = planImport(result.transactions, getState().tx);

  const err = h('p', { class: 'error', role: 'alert' });
  const offline = h('p', { class: 'muted' }, "You're offline — saving will be possible when you're back online.");
  const save = h('button', { type: 'button', class: 'btn-main' }, 'Save');
  const sync = () => {
    offline.hidden = navigator.onLine;
    save.disabled = !navigator.onLine || plan.toSave.length === 0;
  };

  const dlg = h('dialog', { class: 'sheet' },
    h('h2', {}, 'Add export'),
    h('p', { class: 'muted' }, h('bdi', {}, file.name)),
    h('ul', { class: 'plan' }, ...describePlan(plan, result.unknownCategories).map((line) => h('li', {}, line))),
    offline, err,
    h('div', { class: 'actions' },
      h('button', { type: 'button', class: 'btn', onclick: () => dlg.close() }, plan.toSave.length ? 'Cancel' : 'Close'),
      save));

  window.addEventListener('online', sync);
  window.addEventListener('offline', sync);
  dlg.addEventListener('close', () => {
    window.removeEventListener('online', sync);
    window.removeEventListener('offline', sync);
  });

  save.addEventListener('click', async () => {
    save.disabled = true;
    save.textContent = 'Saving…';
    err.textContent = '';
    try {
      await upsertTransactions(plan.toSave);
      dlg.close();
      await reload();
      const months = result.transactions.map((t) => t.month).sort();
      setState({ month: months[months.length - 1] ?? null, tab: 'overview' });
    } catch (e) {
      if (e instanceof AuthExpiredError) {
        dlg.close();
        setSignInNotice(e.message);
        await signOut();
        return;
      }
      err.textContent = `Couldn't save: ${errorText(e)}`;
      save.textContent = 'Save';
      sync();
    }
  });

  sync();
  showDialog(dlg);
}
```

- [ ] **Step 2: Register the hook in `src/main.ts`** — add these lines after the existing imports:

```ts
import { startImport } from './ui/importSheet';
import { hooks } from './ui/shell';

hooks.startImport = (file) => { void startImport(file); };
```

- [ ] **Step 3: Type-check and test**

Run: `npx tsc --noEmit && npm test`
Expected: no errors; all tests pass.

- [ ] **Step 4: Manual end-to-end check (verifies Task 8 too)**

Run `npm run dev`, sign in, tap "+ Add export", choose the real export from Downloads.
Expected:
1. Preview lists "N new transactions" (N = every data row across the three sheets) and no unknown categories → Save → the dialog closes, the placeholder Overview appears, and Supabase → Table Editor → `transactions` has N rows.
2. Add the same file again → "Nothing new to save — this file is already in." / "N already saved", Save disabled.
3. Choose any non-export file (e.g. a `.txt` renamed `.xlsx`) → "Couldn't read this file" message, nothing saved.

- [ ] **Step 5: Commit**

```bash
git add -A
git commit -m "feat: import dialog with preview, save and error handling"
```

---

### Task 11: Charts and the Overview tab

**Files:**
- Create: `src/ui/charts.ts`, `src/ui/overview.ts`
- Modify: `src/main.ts` (register view), `src/styles.css` (append)

**Interfaces:**
- Consumes: `summary` (Task 6), `daily`, `split`, `DayRow`, `SplitRow` (Task 7), `cut` (Task 7), `h`, `chartSlot`, `bdiList`, `VIEWS` (Task 9), format helpers (Task 1).
- Produces: `GROUP_COLOR: Record<Group, string>`, `pulseChart(days, width)`, `dailyChart(days, width)`, `ringChart(parts, size)`; `renderOverview(s: State, md: MonthData): HTMLElement`.

- [ ] **Step 1: Implement** — `src/ui/charts.ts`

```ts
import * as d3 from 'd3';
import type { DayRow, SplitRow } from '../insights/breakdowns';
import { dayLabel, ils } from '../lib/format';
import type { Group } from '../types';

export const GROUP_COLOR: Record<Group, string> = {
  Optional: 'var(--violet)',
  Recurring: 'var(--teal)',
  Essentials: 'var(--gold)',
};

const parse = (d: string) => new Date(d + 'T00:00:00Z');

function base(w: number, h: number, label: string) {
  return d3.create('svg').attr('viewBox', `0 0 ${w} ${h}`).attr('width', w).attr('height', h)
    .attr('role', 'img').attr('aria-label', label);
}

export function pulseChart(days: DayRow[], w: number): SVGSVGElement {
  const h = 150, m = { t: 12, r: 10, b: 24, l: 10 };
  const svg = base(w, h, 'Running total through the month');
  if (!days.length) return svg.node()!;
  const x = d3.scaleUtc().domain([parse(days[0].date), parse(days[days.length - 1].date)]).range([m.l, w - m.r]);
  const y = d3.scaleLinear()
    .domain([Math.min(0, d3.min(days, (d) => d.cumulative) ?? 0), Math.max(1, d3.max(days, (d) => d.cumulative) ?? 1)])
    .nice().range([h - m.b, m.t]);

  const grad = svg.append('defs').append('linearGradient').attr('id', 'pulse-fill').attr('x1', 0).attr('x2', 0).attr('y1', 0).attr('y2', 1);
  grad.append('stop').attr('offset', 0).attr('stop-color', '#6a4cf5').attr('stop-opacity', 0.28);
  grad.append('stop').attr('offset', 1).attr('stop-color', '#6a4cf5').attr('stop-opacity', 0);

  const area = d3.area<DayRow>().x((d) => x(parse(d.date))).y0(y(0)).y1((d) => y(d.cumulative)).curve(d3.curveMonotoneX);
  const line = d3.line<DayRow>().x((d) => x(parse(d.date))).y((d) => y(d.cumulative)).curve(d3.curveMonotoneX);
  svg.append('path').attr('d', area(days) ?? '').attr('fill', 'url(#pulse-fill)');
  svg.append('path').attr('d', line(days) ?? '').attr('fill', 'none').style('stroke', 'var(--violet)').attr('stroke-width', 2.5);

  svg.append('g').selectAll('circle').data(days).join('circle')
    .attr('cx', (d) => x(parse(d.date))).attr('cy', (d) => y(d.cumulative)).attr('r', 7).attr('fill', 'transparent')
    .append('title').text((d) => `${dayLabel(d.date)}: ${ils(d.cumulative)} so far`);

  svg.append('g').attr('class', 'axis').attr('transform', `translate(0,${h - m.b})`)
    .call(d3.axisBottom(x).ticks(4).tickFormat((d) => dayLabel((d as Date).toISOString().slice(0, 10))).tickSize(0).tickPadding(8))
    .call((g) => g.select('.domain').remove());
  return svg.node()!;
}

export function dailyChart(days: DayRow[], w: number): SVGSVGElement {
  const h = 200, m = { t: 22, r: 6, b: 24, l: 6 };
  const svg = base(w, h, 'Spending per day');
  const x = d3.scaleBand<string>().domain(days.map((d) => d.date)).range([m.l, w - m.r]).padding(0.25);
  const y = d3.scaleLinear().domain([0, Math.max(1, d3.max(days, (d) => d.total) ?? 1)]).nice().range([h - m.b, m.t]);
  const top = new Set([...days].filter((d) => d.total > 0).sort((a, b) => b.total - a.total).slice(0, 3).map((d) => d.date));
  const val = (d: DayRow) => Math.max(0, d.total);

  svg.append('g').selectAll('rect').data(days).join('rect')
    .attr('x', (d) => x(d.date)!).attr('width', x.bandwidth())
    .attr('y', (d) => y(val(d))).attr('height', (d) => y(0) - y(val(d))).attr('rx', 2)
    .style('fill', (d) => (top.has(d.date) ? 'var(--violet)' : 'color-mix(in srgb, var(--violet) 35%, transparent)'))
    .append('title').text((d) => `${dayLabel(d.date)}: ${ils(d.total)}${d.biggest ? ` — biggest: ${d.biggest.merchant} ${ils(d.biggest.amount)}` : ''}`);

  svg.append('g').selectAll('text').data(days.filter((d) => top.has(d.date))).join('text')
    .attr('class', 'anno').attr('text-anchor', 'middle')
    .attr('x', (d) => x(d.date)! + x.bandwidth() / 2).attr('y', (d) => y(d.total) - 6).text((d) => ils(d.total));

  const ticks = days.filter((_, i) => i === 0 || (i + 1) % 7 === 0).map((d) => d.date);
  svg.append('g').attr('class', 'axis').attr('transform', `translate(0,${h - m.b})`)
    .call(d3.axisBottom(x).tickValues(ticks).tickFormat((d) => dayLabel(d)).tickSize(0).tickPadding(8))
    .call((g) => g.select('.domain').remove());
  return svg.node()!;
}

export function ringChart(parts: SplitRow[], size: number): SVGSVGElement {
  const r = size / 2;
  const svg = base(size, size, 'Optional, recurring and essential spending');
  const g = svg.append('g').attr('transform', `translate(${r},${r})`);
  const pie = d3.pie<SplitRow>().value((p) => Math.max(0, p.total)).sort(null).padAngle(0.03);
  const arc = d3.arc<d3.PieArcDatum<SplitRow>>().innerRadius(r * 0.68).outerRadius(r - 2).cornerRadius(4);
  g.selectAll('path').data(pie(parts)).join('path')
    .attr('d', (d) => arc(d) ?? '').style('fill', (d) => GROUP_COLOR[d.data.group])
    .append('title').text((d) => `${d.data.group}: ${ils(d.data.total)}`);
  g.append('text').attr('class', 'ring-total').attr('text-anchor', 'middle').attr('dy', '0.35em')
    .text(ils(d3.sum(parts, (p) => Math.max(0, p.total))));
  return svg.node()!;
}
```

- [ ] **Step 2: Implement** — `src/ui/overview.ts`

```ts
import { daily, split } from '../insights/breakdowns';
import { cut } from '../insights/cut';
import type { MonthData } from '../insights/prep';
import { summary } from '../insights/summary';
import { ils, money, monthLabel, pct } from '../lib/format';
import { GROUP_COLOR, pulseChart, ringChart } from './charts';
import { bdiList, chartSlot, h } from './dom';
import type { State } from './store';

const stat = (value: string, label: string) => h('span', {}, h('b', { class: 'num' }, value), ' ', label);

export function renderOverview(_s: State, md: MonthData): HTMLElement {
  const s = summary(md);
  if (!s) return h('p', { class: 'muted' }, 'No transactions yet.');
  const days = daily(md);
  const parts = split(md);
  const cuts = cut(md);

  const delta = s.delta === null || s.prevMonth === null ? null
    : h('p', { class: `delta ${s.delta > 0 ? 'up' : 'down'}` },
      `${s.delta > 0 ? '↑' : '↓'} ${ils(Math.abs(s.delta))} (${pct(Math.abs(s.deltaPct ?? 0))}) vs ${monthLabel(s.prevMonth)}`);

  const hero = h('section', { class: 'card hero', id: 'hero' },
    h('p', { class: 'kicker muted' }, monthLabel(s.month) + (s.partial ? ' · so far' : '')),
    h('p', { class: 'big num' }, ils(s.total)),
    delta,
    h('p', { class: 'meta muted' },
      stat(String(s.purchases), 'purchases'), stat(ils(s.avgPerDay), 'a day'),
      s.refunds ? stat(ils(s.refunds), 'refunded') : null),
    h('p', { class: 'lede' },
      h('b', {}, ils(s.optionalTotal)), `, ${pct(s.optionalShare)} of the month, was optional spending you control.`,
      s.topCategory
        ? h('span', {}, ' Your biggest category was ', h('b', {}, s.topCategory),
          s.topCategoryWho.length ? h('span', {}, ', mostly ', ...bdiList(s.topCategoryWho)) : null, '.')
        : null));

  const pending = s.pending.length
    ? h('p', { class: 'strip', id: 'pending' }, h('b', {}, 'Pending: '),
      ...s.pending.flatMap((p, i) => [i ? ' + ' : '', money(p.amount, p.currency), ' (', h('bdi', {}, p.merchant), ')']),
      " — not billed in shekels yet, so it isn't in any total.")
    : null;

  const pulse = h('section', { class: 'card', id: 'pulse' }, h('h2', {}, 'Month pulse'),
    chartSlot('chart', (w) => pulseChart(days, w)));

  const splitCard = h('section', { class: 'card', id: 'split' }, h('h2', {}, 'Month split'),
    h('div', { class: 'split' },
      chartSlot('ring', (w) => ringChart(parts, w)),
      h('ul', { class: 'legend' }, ...parts.map((p) => h('li', {},
        h('i', { class: 'dot', style: `background:${GROUP_COLOR[p.group]}` }), p.group,
        h('b', { class: 'num' }, ils(p.total)), h('em', { class: 'num muted' }, pct(p.share)))))));

  const cutSection = h('section', { id: 'cut', class: 'wide' },
    h('h2', {}, 'Where you could cut'),
    h('p', { class: 'muted' }, 'Your biggest optional purchases, repeat habits and recurring charges this month.'),
    cuts.length
      ? h('div', { class: 'cut-grid' }, ...cuts.map((c) => h('article', { class: 'card cut' },
        h('p', { class: 'kind muted' }, c.kind),
        h('h3', {}, h('bdi', {}, c.label)),
        h('p', { class: 'cut-total num' }, ils(c.total)),
        h('p', { class: 'muted' }, h('bdi', {}, c.detail)))))
      : h('p', { class: 'muted' }, 'Nothing stands out this month.'));

  return h('div', { class: 'grid' }, hero, h('div', { class: 'stack' }, pulse, splitCard), pending, cutSection);
}
```

- [ ] **Step 3: Register the view in `src/main.ts`** — add:

```ts
import { renderOverview } from './ui/overview';
import { VIEWS } from './ui/shell';

VIEWS.overview = renderOverview;
```

(If `hooks` is already imported from `./ui/shell`, merge into one import: `import { hooks, VIEWS } from './ui/shell';`.)

- [ ] **Step 4: Append to `src/styles.css`**

```css
/* Overview */
.grid { display: grid; gap: 16px; grid-template-columns: minmax(0, 1fr); }
@media (min-width: 960px) { .grid { grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); align-items: start; } .grid > .wide, .grid > .strip { grid-column: 1 / -1; } }
.stack { display: grid; gap: 16px; min-width: 0; }
.hero .kicker { margin: 0; font-size: 14px; }
.big { font-size: clamp(40px, 11vw, 60px); font-weight: 600; letter-spacing: -0.03em; margin: 4px 0; }
.delta { margin: 0 0 8px; font-size: 14px; }
.meta { display: flex; flex-wrap: wrap; gap: 4px 16px; font-size: 14px; margin: 0 0 12px; }
.meta b { color: var(--fg); font-weight: 600; }
.lede { font-size: 17px; line-height: 1.55; margin: 0; }
.strip { margin: 0; padding: 12px 18px; border-radius: 16px; background: var(--card); border: 1px solid var(--line); line-height: 1.5; }
.chart { position: relative; min-height: 150px; }
.chart svg { display: block; overflow: visible; }
.axis text { fill: var(--muted); font-size: 11px; font-family: inherit; }
.anno { fill: var(--fg); font-size: 11px; font-variant-numeric: tabular-nums; }
.split { display: flex; align-items: center; gap: 18px; flex-wrap: wrap; }
.ring { width: 150px; height: 150px; flex: none; }
.ring-total { fill: var(--fg); font-size: 18px; font-weight: 600; }
.legend { list-style: none; padding: 0; margin: 0; display: grid; gap: 8px; flex: 1; min-width: 160px; font-size: 14px; }
.legend li { display: flex; align-items: center; gap: 8px; }
.legend b { margin-left: auto; font-weight: 600; }
.legend em { font-style: normal; width: 3em; text-align: right; }
.dot { width: 9px; height: 9px; border-radius: 50%; display: inline-block; flex: none; }
.cut-grid { display: grid; gap: 12px; grid-template-columns: repeat(auto-fill, minmax(min(220px, 100%), 1fr)); }
.cut h3 { margin: 2px 0; font-size: 17px; font-weight: 600; }
.cut .kind { margin: 0; font-size: 11px; letter-spacing: .12em; text-transform: uppercase; }
.cut-total { font-size: 26px; margin: 4px 0; }
.cut p:last-child { margin: 0; font-size: 14px; }
```

- [ ] **Step 5: Type-check, test, check manually**

Run: `npx tsc --noEmit && npm test` — Expected: no errors, tests pass.
Run `npm run dev` with the real data already saved (Task 10). Expected at 375px: hero shows the month total (= the sum of the export's two total rows), a pending strip naming each pending charge, the pulse line rising to the total, the ring + legend, and cut cards. At ≥ 960px: hero left, pulse/split right, cut cards full width. Check dark mode.

- [ ] **Step 6: Commit**

```bash
git add -A
git commit -m "feat: Overview tab with pulse, split ring and where-to-cut cards"
```

---

### Task 12: Insights tab

**Files:**
- Create: `src/ui/insightsTab.ts`
- Modify: `src/main.ts` (register view), `src/styles.css` (append)

**Interfaces:**
- Consumes: `byCategory`, `daily`, `monthly`, `cards` (Task 7), `subs` (Task 7), `summary` (Task 6), `dailyChart`, `GROUP_COLOR` (Task 11), `h`, `chartSlot`, `setState`.
- Produces: `renderInsights(s: State, md: MonthData): HTMLElement`.

- [ ] **Step 1: Implement** — `src/ui/insightsTab.ts`

```ts
import { byCategory, cards, daily, monthly } from '../insights/breakdowns';
import { subs } from '../insights/cut';
import type { MonthData } from '../insights/prep';
import { summary } from '../insights/summary';
import { dayLabel, ils, monthLabel, pct } from '../lib/format';
import { dailyChart, GROUP_COLOR } from './charts';
import { chartSlot, h } from './dom';
import { setState, type State } from './store';

export function renderInsights(s: State, md: MonthData): HTMLElement {
  const sum = summary(md);
  if (!sum) return h('p', { class: 'muted' }, 'No transactions yet.');
  const cats = byCategory(md);
  const max = Math.max(1, ...cats.map((c) => c.total));

  const categories = h('section', { class: 'card', id: 'categories' }, h('h2', {}, 'Categories'),
    h('ul', { class: 'cats' }, ...cats.map((c) => h('li', {},
      h('button', { type: 'button', class: 'cat', onclick: () => setState({ tab: 'transactions', category: c.category }) },
        h('span', { class: 'cat-name' }, h('i', { class: 'dot', style: `background:${GROUP_COLOR[c.group]}` }), c.category),
        h('span', { class: 'cat-val num' }, ils(c.total), ' ', h('em', { class: 'muted' }, pct(c.share))),
        h('span', { class: 'track' }, h('span', { class: 'fill', style: `width:${(c.total / max) * 100}%;background:${GROUP_COLOR[c.group]}` })),
        h('span', { class: 'cat-who muted' },
          ...c.who.flatMap(([m, v], i) => [i ? ' · ' : '', h('bdi', {}, m), ` ${ils(v)}`]),
          c.delta ? h('span', { class: c.delta > 0 ? 'up' : 'down' }, `  ${c.delta > 0 ? '↑' : '↓'} ${ils(Math.abs(c.delta))}`) : null))))));

  const subRows = subs(md);
  const recurring = h('section', { class: 'card', id: 'recurring' }, h('h2', {}, 'Recurring charges'),
    h('p', { class: 'rec-head' }, h('span', { class: 'big2 num' }, ils(sum.recurringMonth)),
      h('span', { class: 'muted' }, ` a month · ${ils(sum.recurringYear)} a year if nothing changes`)),
    subRows.length
      ? h('ul', { class: 'subs' }, ...subRows.map((r) => h('li', { class: r.state },
        h('bdi', { class: 'n' }, r.merchant),
        h('span', { class: 'a num' }, r.amount !== null ? ils(r.amount) : (r.original ?? '')),
        r.state !== 'active' ? h('span', { class: 'tag' }, r.state) : null)))
      : h('p', { class: 'muted' }, 'No recurring charges this month.'));

  const days = daily(md);
  const topDays = [...days].filter((d) => d.total > 0).sort((a, b) => b.total - a.total).slice(0, 3);
  const byDay = h('section', { class: 'card', id: 'daily' }, h('h2', {}, 'Day by day'),
    h('p', { class: 'muted' }, 'What you spent each day. The three biggest days are labelled.'),
    chartSlot('chart tall', (w) => dailyChart(days, w)),
    h('ol', { class: 'topdays' }, ...topDays.map((d) => h('li', { class: 'muted' },
      h('b', { class: 'num' }, `${dayLabel(d.date)} · ${ils(d.total)}`),
      d.biggest ? h('span', {}, 'biggest: ', h('bdi', {}, d.biggest.merchant), ` ${ils(d.biggest.amount)}`) : null))));

  const months = monthly(s.tx);
  const mmax = Math.max(1, ...months.map((m) => m.total));
  const monthOverMonth = months.length > 1
    ? h('section', { class: 'card', id: 'monthly' }, h('h2', {}, 'Month over month'),
      h('ul', { class: 'months' }, ...months.map((m) => h('li', { class: m.month === md.month ? 'cur' : '' },
        h('span', {}, monthLabel(m.month)),
        h('span', { class: 'track' }, h('span', { class: 'fill', style: `width:${(Math.max(0, m.total) / mmax) * 100}%` })),
        h('span', { class: 'num' }, ils(m.total))))))
    : h('p', { class: 'muted', id: 'monthly' }, "Month-to-month comparisons start once you add next month's export.");

  const perCard = h('section', { class: 'card', id: 'cards' }, h('h2', {}, 'Cards'),
    h('ul', { class: 'subs' }, ...cards(md).map((c) => h('li', {},
      h('span', { class: 'n' }, `•••• ${c.card}`), h('span', { class: 'a num' }, ils(c.total))))));

  return h('div', { class: 'grid' }, categories, h('div', { class: 'stack' }, recurring, perCard), byDay, monthOverMonth);
}
```

- [ ] **Step 2: Register in `src/main.ts`**

```ts
import { renderInsights } from './ui/insightsTab';

VIEWS.insights = renderInsights;
```

- [ ] **Step 3: Append to `src/styles.css`**

```css
/* Insights */
.cats, .subs, .months, .topdays { list-style: none; margin: 0; padding: 0; }
.cats li + li { border-top: 1px solid var(--line); }
.cat { width: 100%; background: none; border: 0; text-align: left; cursor: pointer; padding: 12px 4px; border-radius: 12px;
  display: grid; grid-template-columns: 1fr auto; grid-template-areas: "name val" "bar bar" "who who"; gap: 6px 12px; align-items: center; }
.cat:hover { background: color-mix(in srgb, var(--violet) 6%, transparent); }
.cat-name { grid-area: name; display: flex; align-items: center; gap: 8px; font-weight: 600; }
.cat-val { grid-area: val; white-space: nowrap; }
.cat-val em { font-style: normal; font-size: 13px; }
.cat .track { grid-area: bar; }
.cat-who { grid-area: who; font-size: 13px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.track { display: block; height: 8px; border-radius: 4px; background: color-mix(in srgb, var(--violet) 10%, transparent); overflow: hidden; }
.fill { display: block; height: 100%; border-radius: 4px; background: color-mix(in srgb, var(--violet) 40%, transparent); }
.months li.cur .fill { background: var(--grad); }
.rec-head { display: flex; flex-wrap: wrap; align-items: baseline; gap: 4px 10px; margin: 0 0 10px; }
.big2 { font-size: 30px; font-weight: 600; }
.subs li { display: grid; grid-template-columns: 1fr auto auto; gap: 8px; padding: 10px 0; border-top: 1px solid var(--line); align-items: center; }
.subs li:first-child { border-top: 0; }
.subs li.cancelled .n, .subs li.cancelled .a { text-decoration: line-through; color: var(--muted); }
.tag { font-size: 11px; padding: 0 8px; border-radius: 999px; border: 1px solid var(--line); }
.chart.tall { min-height: 200px; }
.topdays { display: grid; gap: 8px; grid-template-columns: repeat(auto-fit, minmax(min(170px, 100%), 1fr)); margin-top: 12px; font-size: 13px; }
.topdays b { display: block; color: var(--fg); font-size: 14px; }
.months { display: grid; gap: 10px; }
.months li { display: grid; grid-template-columns: 120px 1fr auto; gap: 12px; align-items: center; font-size: 14px; }
```

- [ ] **Step 4: Type-check, test, check manually**

Run: `npx tsc --noEmit && npm test` — Expected: clean.
In the browser: Insights tab shows categories (Groceries near the top for the real November data), tapping a category jumps to Transactions with that category filter (the placeholder will show until Task 13 — verify the tab switches). Recurring lists your subscriptions, day chart with three labelled days, "Month-to-month comparisons start…" note (only one month so far), and the per-card list.

- [ ] **Step 5: Commit**

```bash
git add -A
git commit -m "feat: Insights tab with categories, recurring, daily, monthly and cards"
```

---

### Task 13: Transactions tab, details and settings

**Files:**
- Create: `src/ui/transactionsTab.ts`, `src/ui/details.ts`, `src/ui/settings.ts`
- Modify: `src/main.ts` (register view + settings hook), `src/styles.css` (append)

**Interfaces:**
- Consumes: `filterTransactions` (Task 9), `isSubscription` (Task 2), `toCsv` (Task 5), `signOut` (Task 8), `toggleSubscription`, `errorText` (Task 9), `h`, `showDialog`, format helpers.
- Produces: `renderTransactions(s, md)`, `openTxDetails(t: Transaction)`, `openSettings()`.

- [ ] **Step 1: Implement** — `src/ui/details.ts`

```ts
import { isSubscription } from '../domain/classify';
import { dayLabel, ils2, money } from '../lib/format';
import type { Transaction } from '../types';
import { errorText, toggleSubscription } from './actions';
import { h, showDialog } from './dom';
import { getState } from './store';

export function openTxDetails(t: Transaction): void {
  const box = h('input', { type: 'checkbox', id: 'sub-toggle', checked: isSubscription(t, getState().rules) });
  const err = h('p', { class: 'error', role: 'alert' });
  box.addEventListener('change', async () => {
    box.disabled = true;
    err.textContent = '';
    try {
      await toggleSubscription(t.merchant, box.checked);
    } catch (e) {
      err.textContent = `Couldn't save: ${errorText(e)}`;
      box.checked = !box.checked;
    }
    box.disabled = false;
  });

  const row = (k: string, v: string) => h('div', { class: 'kv' }, h('dt', { class: 'muted' }, k), h('dd', {}, h('bdi', {}, v)));
  const amount = t.amount_ils === null ? `${money(t.original_amount, t.original_currency)} (pending)` : ils2(t.amount_ils);

  showDialog(h('dialog', { class: 'sheet' },
    h('h2', {}, h('bdi', {}, t.merchant)),
    h('dl', { class: 'details' },
      row('Date', dayLabel(t.date)),
      row('Amount', amount),
      t.original_currency !== '₪' && t.amount_ils !== null ? row('Original', money(t.original_amount, t.original_currency)) : null,
      row('Category', t.category_he && t.category_he !== t.category ? `${t.category} (${t.category_he})` : t.category),
      row('Card', `•••• ${t.card}`),
      row('Type', t.tx_type),
      t.billing_date ? row('Billed', dayLabel(t.billing_date)) : null,
      t.notes ? row('Notes', t.notes) : null),
    h('label', { class: 'toggle', for: 'sub-toggle' }, box, ' Subscription — applies to every charge from this business'),
    err,
    h('form', { method: 'dialog', class: 'actions' }, h('button', { class: 'btn' }, 'Close'))));
}
```

- [ ] **Step 2: Implement** — `src/ui/transactionsTab.ts`

```ts
import { isSubscription } from '../domain/classify';
import type { MonthData } from '../insights/prep';
import { dayLabel, ils, ils2, money } from '../lib/format';
import { openTxDetails } from './details';
import { h } from './dom';
import { filterTransactions } from './filterTx';
import { setState, type State } from './store';

function picker(label: string, all: string, values: string[], current: string | null,
  onPick: (v: string | null) => void, fmt: (v: string) => string = (v) => v): HTMLSelectElement {
  return h('select', { class: 'select', 'aria-label': label, onchange: (e: Event) => onPick((e.target as HTMLSelectElement).value || null) },
    h('option', { value: '' }, all),
    ...values.map((v) => h('option', { value: v, selected: v === current }, fmt(v))));
}

export function renderTransactions(s: State, md: MonthData): HTMLElement {
  const monthTx = s.tx.filter((t) => t.month === md.month);
  const rows = filterTransactions(s.tx, { month: md.month, category: s.category, card: s.card, query: s.query, sort: s.sort });
  const total = rows.filter((t) => t.status !== 'pending').reduce((a, t) => a + (t.amount_ils ?? 0), 0);

  const tools = h('div', { class: 'tools' },
    h('input', { type: 'search', id: 'q', class: 'search', placeholder: 'Search a business', 'aria-label': 'Search a business', value: s.query,
      oninput: (e: Event) => setState({ query: (e.target as HTMLInputElement).value }) }),
    picker('Category', 'All categories', [...new Set(monthTx.map((t) => t.category))].sort(), s.category, (v) => setState({ category: v })),
    picker('Card', 'All cards', [...new Set(monthTx.map((t) => t.card))].sort(), s.card, (v) => setState({ card: v }), (c) => `•••• ${c}`),
    h('button', { type: 'button', class: 'btn', onclick: () => setState({ sort: s.sort === 'date' ? 'amount' : 'date' }) },
      s.sort === 'date' ? 'Sort: newest' : 'Sort: biggest'),
    s.category || s.card || s.query
      ? h('button', { type: 'button', class: 'btn', onclick: () => setState({ category: null, card: null, query: '' }) }, 'Clear filters')
      : null);

  const list = h('ul', { class: 'txlist' }, ...rows.map((t) => h('li', {},
    h('button', { type: 'button', class: `tx ${t.status}`, onclick: () => openTxDetails(t) },
      h('bdi', { class: 'tx-m' }, t.merchant),
      h('span', { class: 'tx-a num' }, t.amount_ils === null ? money(t.original_amount, t.original_currency) : ils2(t.amount_ils)),
      h('span', { class: 'tx-s muted' },
        `${dayLabel(t.date)} · ${t.category} · •••• ${t.card}`
        + (t.status === 'pending' ? ' · pending' : '')
        + (t.status === 'refund' ? ' · refund' : '')
        + (isSubscription(t, s.rules) ? ' · subscription' : ''))))));

  return h('section', { class: 'card', id: 'transactions' }, h('h2', {}, 'Transactions'), tools,
    h('p', { class: 'muted', 'aria-live': 'polite' }, `${rows.length} transactions · ${ils(total)}`),
    rows.length ? list : h('p', { class: 'muted' }, 'No transactions match.'));
}
```

- [ ] **Step 3: Implement** — `src/ui/settings.ts`

```ts
import { toCsv } from '../data/csv';
import { signOut } from '../data/supabase';
import { isSubscription } from '../domain/classify';
import { errorText, toggleSubscription } from './actions';
import { h, showDialog } from './dom';
import { getState } from './store';

function downloadCsv(): void {
  const blob = new Blob([toCsv(getState().tx)], { type: 'text/csv;charset=utf-8' });
  const href = URL.createObjectURL(blob);
  const a = h('a', { href, download: `monthly-money-${new Date().toISOString().slice(0, 10)}.csv` });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(href), 1000);
}

export function openSettings(): void {
  const { tx, rules } = getState();
  const merchants = [...new Set(tx.map((t) => t.merchant))].sort();
  const subscriptions = merchants.filter((m) => tx.some((t) => t.merchant === m && isSubscription(t, rules)));
  const err = h('p', { class: 'error', role: 'alert' });

  const list = subscriptions.length
    ? h('ul', { class: 'subs' }, ...subscriptions.map((m) => {
      const btn = h('button', { type: 'button', class: 'btn' }, 'Not a subscription');
      const li = h('li', {}, h('bdi', { class: 'n' }, m), btn);
      btn.addEventListener('click', async () => {
        btn.disabled = true;
        try {
          await toggleSubscription(m, false);
          li.remove();
        } catch (e) {
          err.textContent = `Couldn't save: ${errorText(e)}`;
          btn.disabled = false;
        }
      });
      return li;
    }))
    : h('p', { class: 'muted' }, 'No subscriptions found yet.');

  const dlg = h('dialog', { class: 'sheet' },
    h('h2', {}, 'Settings'),
    h('h3', { class: 'sub-h' }, 'Subscriptions'),
    h('p', { class: 'muted' }, 'To add one, open any of its transactions and tick “Subscription”.'),
    list, err,
    h('h3', { class: 'sub-h' }, 'Your data'),
    h('button', { type: 'button', class: 'btn', onclick: downloadCsv }, 'Download everything as CSV'),
    h('div', { class: 'actions' },
      h('button', { type: 'button', class: 'btn', onclick: async () => { dlg.close(); await signOut(); } }, 'Sign out'),
      h('button', { type: 'button', class: 'btn-main', onclick: () => dlg.close() }, 'Done')));
  showDialog(dlg);
}
```

- [ ] **Step 4: Register in `src/main.ts`**

```ts
import { renderTransactions } from './ui/transactionsTab';
import { openSettings } from './ui/settings';

VIEWS.transactions = renderTransactions;
hooks.openSettings = openSettings;
```

- [ ] **Step 5: Append to `src/styles.css`**

```css
/* Transactions */
.tools { display: flex; flex-wrap: wrap; gap: 8px; margin-bottom: 10px; }
.tools .search { flex: 1 1 180px; }
.txlist { list-style: none; margin: 0; padding: 0; }
.txlist li + li { border-top: 1px solid var(--line); }
.tx { width: 100%; background: none; border: 0; text-align: left; cursor: pointer; padding: 11px 4px; border-radius: 10px;
  display: grid; grid-template-columns: 1fr auto; gap: 2px 12px; }
.tx:hover { background: color-mix(in srgb, var(--violet) 6%, transparent); }
.tx-m { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.tx-a { text-align: right; white-space: nowrap; }
.tx-s { grid-column: 1 / -1; font-size: 13px; }
.tx.refund .tx-a { color: var(--ok); }
.tx.pending .tx-a { color: var(--muted); }

/* Details + settings */
.details { display: grid; gap: 8px; margin: 0 0 14px; }
.kv { display: grid; grid-template-columns: 90px 1fr; gap: 10px; }
.kv dd { margin: 0; }
.toggle { display: flex; align-items: center; gap: 8px; padding: 10px 0; }
.sub-h { font-size: 15px; margin: 18px 0 4px; }
```

- [ ] **Step 6: Type-check, test, check manually**

Run: `npx tsc --noEmit && npm test` — Expected: clean.
In the browser: Transactions lists 51 November rows newest first; typing "רמי" in search keeps focus and filters; category and card dropdowns filter; Sort toggles; tapping a row opens details; ticking "Subscription" on a gym/padel transaction moves it into Recurring on the Overview and Insights tabs, and survives a page reload (saved in `merchant_rules`). Settings lists subscriptions, "Not a subscription" removes one, CSV downloads and opens in Excel with Hebrew intact, Sign out returns to the sign-in screen.

- [ ] **Step 7: Commit**

```bash
git add -A
git commit -m "feat: Transactions tab, transaction details and settings"
```

---

### Task 14: Installable app, deploy, keep-alive, README

**Files:**
- Create: `pwa-assets.config.ts`, `.github/workflows/deploy.yml`, `.github/workflows/keep-alive.yml`, `README.md`
- Modify: `vite.config.ts`, `index.html`, `package.json` (script), `tsconfig.json` (include)

**Interfaces:**
- Consumes: the finished app.
- Produces: a deployable PWA at `https://<github-user>.github.io/<repo>/`.

- [ ] **Step 1: Install PWA tooling and generate icons**

```bash
npm install -D vite-plugin-pwa @vite-pwa/assets-generator
```

`pwa-assets.config.ts`:

```ts
import { defineConfig, minimal2023Preset } from '@vite-pwa/assets-generator/config';

export default defineConfig({
  preset: minimal2023Preset,
  images: ['public/favicon.svg'],
});
```

Add to `package.json` scripts: `"icons": "pwa-assets-generator"`, and add `"pwa-assets.config.ts"` to `tsconfig.json` `include`.

Run: `npm run icons`
Expected: `public/` now has `pwa-64x64.png`, `pwa-192x192.png`, `pwa-512x512.png`, `maskable-icon-512x512.png`, `apple-touch-icon-180x180.png`, `favicon.ico`.

- [ ] **Step 2: Enable the PWA** — replace `vite.config.ts`

```ts
/// <reference types="vitest/config" />
import { defineConfig } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig({
  base: process.env.VITE_BASE ?? '/',
  plugins: [
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['favicon.svg', 'favicon.ico', 'apple-touch-icon-180x180.png'],
      manifest: {
        name: 'Monthly Money',
        short_name: 'Money',
        description: 'Where your card money went, month by month.',
        theme_color: '#6a4cf5',
        background_color: '#f7f5ff',
        display: 'standalone',
        icons: [
          { src: 'pwa-192x192.png', sizes: '192x192', type: 'image/png' },
          { src: 'pwa-512x512.png', sizes: '512x512', type: 'image/png' },
          { src: 'maskable-icon-512x512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
    }),
  ],
  test: { include: ['tests/**/*.test.ts'] },
});
```

In `index.html` `<head>`, after the icon link, add:

```html
    <link rel="apple-touch-icon" href="%BASE_URL%apple-touch-icon-180x180.png" />
```

- [ ] **Step 3: Build check**

Run: `npm run build`
Expected: succeeds; `dist/` contains `manifest.webmanifest` and `sw.js`. Run `npm run preview`, open it, and confirm the browser offers "Install app".

- [ ] **Step 4: Deploy workflow** — `.github/workflows/deploy.yml`

```yaml
name: Deploy
on:
  push:
    branches: [main]
  workflow_dispatch:

permissions:
  contents: read
  pages: write
  id-token: write

concurrency:
  group: pages
  cancel-in-progress: true

jobs:
  build:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with:
          node-version: 22
          cache: npm
      - run: npm ci
      - run: npm test
      - run: npm run build
        env:
          VITE_BASE: /${{ github.event.repository.name }}/
          VITE_SUPABASE_URL: ${{ secrets.SUPABASE_URL }}
          VITE_SUPABASE_ANON_KEY: ${{ secrets.SUPABASE_ANON_KEY }}
      - uses: actions/upload-pages-artifact@v3
        with:
          path: dist
  deploy:
    needs: build
    runs-on: ubuntu-latest
    environment:
      name: github-pages
      url: ${{ steps.deployment.outputs.page_url }}
    steps:
      - id: deployment
        uses: actions/deploy-pages@v4
```

- [ ] **Step 5: Keep-alive workflow** — `.github/workflows/keep-alive.yml`

```yaml
name: Keep Supabase awake
on:
  schedule:
    - cron: '17 6 * * 1,4' # Mondays and Thursdays
  workflow_dispatch:

permissions:
  actions: write

jobs:
  ping:
    runs-on: ubuntu-latest
    steps:
      - name: Ping the database API
        run: curl -fsS "$URL/rest/v1/transactions?select=id&limit=1" -H "apikey: $KEY" -o /dev/null
        env:
          URL: ${{ secrets.SUPABASE_URL }}
          KEY: ${{ secrets.SUPABASE_ANON_KEY }}
      # GitHub turns off scheduled workflows after 60 days without commits; this keeps this one on.
      - uses: liskin/gh-workflow-keepalive@v1
```

(The anon request returns no rows because of RLS, but it counts as project activity. If `liskin/gh-workflow-keepalive` is unavailable when this runs, remove that step — GitHub emails a warning before disabling the schedule and it can be re-enabled with one click.)

- [ ] **Step 6: README** — `README.md`

````markdown
# Monthly Money

Turns the card company's monthly Excel export into spending insights. Phone-first web app, data synced through Supabase.

## One-time setup

1. **Supabase**
   - Create a free project at supabase.com.
   - SQL Editor → paste `supabase/schema.sql` → Run.
   - Authentication → URL Configuration: Site URL = your GitHub Pages URL (`https://<user>.github.io/<repo>/`); Redirect URLs = that URL with `**` appended, plus `http://localhost:5173/**`.
   - After your first sign-in: Authentication → Sign In / Providers → turn **off** "Allow new users to sign up", so nobody else can create an account.
2. **Local**
   - `npm install`
   - Copy `.env.example` to `.env.local`, fill in the Project URL and anon/publishable key (Project Settings → API).
   - `npm run dev` → http://localhost:5173
3. **GitHub**
   - Create a repo and push this folder (`git remote add origin …`, `git push -u origin main`).
   - Settings → Secrets and variables → Actions → add `SUPABASE_URL` and `SUPABASE_ANON_KEY`.
   - Settings → Pages → Source: **GitHub Actions**.
   - Every push to `main` deploys. The "Keep Supabase awake" workflow runs twice a week.
4. **Phone**
   - Open the Pages URL → Share / menu → **Add to Home Screen**.

## Each month

Download the export from the card company → open the app → **+ Add export** → check the preview → **Save**.

## Development

- `npm test` — unit tests
- `npm run build` — type-check and build
- `npm run icons` — regenerate app icons from `public/favicon.svg`
````

- [ ] **Step 7: Final check and commit**

Run: `npm test && npm run build`
Expected: all tests pass; build succeeds.

```bash
git add -A
git commit -m "feat: installable PWA, GitHub Pages deploy, Supabase keep-alive, README"
```

- [ ] **Step 8: Publish (owner, with the agent's help)**

Follow README step 3. After the "Deploy" workflow goes green, open the Pages URL on the phone, sign in, add the export, and add the app to the home screen. Then disable new sign-ups in Supabase (README step 1).
