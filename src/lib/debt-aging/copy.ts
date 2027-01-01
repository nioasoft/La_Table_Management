import type { PlanStatus } from "./reminders";

/** Every Hebrew string of the debt-aging feature (screen, sync errors, email subject). */
export const debtCopy = {
  pageTitle: "גיול חובות עמלות רשת (102)",
  pageSubtitle:
    "עמלות שספקים עוד לא שילמו, לפי דוח הגיול בחשבשבת. שוטף+30 מהחשבונית הפתוחה הוותיקה, או יום התשלום הקבוע של הספק אם הוגדר בכרטיס.",
  paymentDay: (day: number) => `משלם ב-${day} לחודש`,
  syncNow: "סנכרן עכשיו מחשבשבת",
  syncing: "מסנכרן…",
  syncDone: "הסנכרון הסתיים",
  syncFailed: "הסנכרון נכשל",
  loadFailed: "לא הצלחנו לטעון את נתוני הגיול",
  retry: "נסה שוב",
  empty: "אין חובות פתוחים של ספקים. אם עוד לא סנכרנת היום, לחצי על \"סנכרן עכשיו\".",
  companies: "חברות",
  remindersOn: "תזכורות פעילות",
  remindersOff: "תזכורות כבויות (רק תצוגה)",
  enableConfirm: (name: string) =>
    `להפעיל תזכורות תשלום אוטומטיות לספקים של ${name}? מהריצה הבאה יישלחו מיילים אמיתיים לספקים.`,
  lastSync: "סנכרון אחרון",
  neverSynced: "עוד לא סונכרן",
  totalOwed: "סה\"כ חוב פתוח",
  columns: {
    supplier: "ספק",
    amount: "חוב פתוח",
    oldest: "חשבונית פתוחה ותיקה",
    due: "מועד תשלום",
    status: "מצב",
    lastSent: "תזכורת אחרונה",
    next: "תזכורת הבאה",
    email: "נשלח אל",
    pause: "השהיה",
    preview: "נוסח המייל",
  },
  searchLabel: "חיפוש ספק",
  searchPlaceholder: "חיפוש לפי ספק, מייל, איש קשר או חברה…",
  searchCount: (shown: number, total: number) => `${shown} מתוך ${total} ספקים`,
  searchEmpty: "אין ספק שמתאים לחיפוש.",
  searchClear: "נקה חיפוש",
  noEmail: "אין מייל בכרטיס הספק",
  pause: "השהה",
  resume: "חדש",
  preview: "הצג",
  previewTitle: (supplierName: string) => `תזכורת התשלום: ${supplierName}`,
  previewNote: "כך ייראה המייל שהספק יקבל, לפי נתוני הגיול של היום. הצפייה לא שולחת כלום.",
  previewTo: "אל",
  previewReplyTo: "תשובות יגיעו אל",
  previewSubject: "נושא",
  previewFailed: "לא הצלחנו להציג את המייל",
  previewNotOwing: "לספק הזה אין היום חוב פתוח, אז אין מייל להציג.",
  updateFailed: "העדכון נכשל",
  noPermission: "אין הרשאת דוחות (reports) לחברה הזו ב-H-Connect. צריך להוסיף אותה בהגדרות H-Connect של החברה.",
  noReportDefinition: "הגדרת דוח הגיול לא נטענה למערכת.",
  reportError: (detail: string) => `משיכת דוח הגיול נכשלה: ${detail.slice(0, 160)}`,
  saveError: "שמירת נתוני הגיול נכשלה.",
  unmatched: (n: number) => `${n} חשבונות בקוד המיון בלי כרטיס ספק תואם`,
  status: {
    send: "יישלח היום",
    dry_run: "היה נשלח היום (תזכורות כבויות)",
    stale: "לא סונכרן היום, לא יישלח",
    no_email: "אין מייל, לא יישלח",
    paused: "מושהה",
    not_due: "עוד לא הגיע מועד התשלום",
    already_sent: "נשלחה תזכורת",
    not_workday: "יישלח ביום העבודה הבא",
  } satisfies Record<PlanStatus, string>,
  // No amount: Reut does not want suppliers alarmed by a grand total.
  emailSubject: "תזכורת תשלום: יתרת עמלות פתוחה",
  escalationSubject: (n: number) =>
    n === 1 ? "ספק אחד לא שילם אחרי 5 תזכורות" : `${n} ספקים לא שילמו אחרי 5 תזכורות`,
} as const;

export function formatShekels(amount: number): string {
  return `₪${amount.toLocaleString("he-IL", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

/** YYYY-MM-DD → DD/MM/YYYY without going through a Date. */
export function formatIsraeliDate(iso: string | null): string {
  if (!iso) return "—";
  const [y, m, d] = iso.slice(0, 10).split("-");
  return `${d}/${m}/${y}`;
}

/** 'ש.מ מינה טומאי (ניהול מותג) בע"מ' → "מינה טומאי". Screen only: emails keep the legal name. */
export function shortCompanyName(nameHe: string): string {
  const short = nameHe
    .replace(/^ש\.מ\s+/, "")
    .replace(/\s*\(ניהול מותג\)/, "")
    .replace(/\s*בע["״']?מ\s*$/, "")
    .trim();
  return short || nameHe;
}
