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
  'טיסות ותיירות': 'Flights & travel',
  'עירייה וממשלה': 'Government & municipality',
  'העברת כספים': 'Money transfers',
  'שונות': 'Other',
};

export const ESSENTIALS: readonly string[] = [
  'Groceries',
  'Fuel & energy',
  'Transport & car',
  'Health & pharmacy',
  'Insurance',
  'Personal care',
  'Government & municipality',
];

export function translateCategory(he: string): string | null {
  return CATEGORY_TABLE[he.replace(/\s+/g, ' ').trim()] ?? null;
}

export const TX_TYPES: Record<string, string> = {
  'רגילה': 'Regular',
  'הוראת קבע': 'Standing order',
  'תשלומים': 'Installments',
  'חיוב חודשי': 'Monthly charge',
  'חיוב עסקות מיידי': 'Immediate charge',
  'קרדיט': 'Credit plan',
};

export const txTypeLabel = (t: string): string => TX_TYPES[t.trim()] ?? t;
