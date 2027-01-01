import type { CustomerStatus } from "./customers";
import type { PairStatus } from "./intercompany";
import type { SupplierStatus } from "./suppliers";
import type { AgingKind, SupplierRule } from "./types";

/** Every Hebrew string of the three agings (screens, sync errors, email subjects). */
export const agingCopy = {
  titles: {
    customers: "גיול לקוחות (100)",
    suppliers: "גיול ספקים (200)",
    intercompany: "גיול בין-חברתי (250)",
  } satisfies Record<AgingKind, string>,
  subtitles: {
    customers:
      "לקוחות בקוד מיון 100 שעוד לא שילמו. המייל הראשון יוצא יומיים אחרי מועד התשלום ואחריו כל 3 ימים, ואחרי 5 מיילים הטיפול עובר לרעות.",
    suppliers:
      "ספקים בקוד מיון 200: תשלום שיצא בלי חשבונית מדווח תמיד, וחשבונית שלא שולמה מדווחת רק כשהיא נחשבת באיחור.",
    intercompany:
      "חשבונות בקוד מיון 250: היתרה של כל חברה מול היתרה בצד השני. פער מדווח תמיד, ויתרה תואמת מדווחת אחרי 35 יום מסוף חודש החשבונית.",
  } satisfies Record<AgingKind, string>,

  syncNow: "סנכרן עכשיו מחשבשבת",
  syncing: "מסנכרן…",
  syncingOf: (name: string, n: number, total: number) => `מסנכרן ${name} (${n} מתוך ${total})…`,
  syncDone: "הסנכרון הסתיים",
  syncPartial: (names: string) => `הסנכרון נכשל ב: ${names}. הסיבה מופיעה בכרטיס החברה.`,
  loading: "טוען…",
  loadFailed: "לא הצלחנו לטעון את נתוני הגיול",
  updateFailed: "העדכון נכשל",
  saved: "נשמר",
  retry: "נסה שוב",
  noReportDefinition: "הגדרת הדוח לא נטענה למערכת.",
  noPermission: "אין הרשאת דוחות (reports) לחברה הזו ב-H-Connect. צריך להוסיף אותה בהגדרות H-Connect של החברה.",
  reportError: (detail: string) => `משיכת הדוח מחשבשבת נכשלה: ${detail.slice(0, 160)}`,
  saveError: "שמירת נתוני הגיול נכשלה.",
  outOfTime: "הסנכרון לא הספיק להגיע לחברה הזו. היא תהיה ראשונה בסנכרון הבא.",

  companies: "חברות",
  lastSync: "סנכרון אחרון",
  neverSynced: "עוד לא סונכרן",
  sendingOn: "שליחה פעילה",
  sendingOff: "שליחה כבויה",
  enable: "הפעל שליחה",
  cancel: "ביטול",
  save: "שמור",
  enableConfirm: {
    customers: (name: string) => `להפעיל מיילים ללקוחות של ${name}? מהריצה הבאה יישלחו תזכורות אמיתיות ללקוחות.`,
    suppliers: (name: string) => `להפעיל את הדוח החודשי של ${name}? הוא יישלח למייל של מנהלת החשבונות שמוגדר בכרטיס.`,
    intercompany: () => "להפעיל את ההתראה הבין-חברתית? היא תישלח לכתובות שבהגדרות.",
  },

  search: "חיפוש",
  searchEmpty: "אין תוצאות לחיפוש.",
  searchCount: (shown: number, total: number) => `${shown} מתוך ${total}`,
  preview: "נוסח המייל",
  previewNote: "כך ייראה המייל לפי הנתונים שנמשכו לאחרונה. הצפייה לא שולחת כלום.",
  previewTo: "אל",
  previewCc: "עותק",
  previewReplyTo: "תשובות יגיעו אל",
  previewSubject: "נושא",
  previewFailed: "לא הצלחנו להציג את המייל",
  previewNothing: "אין היום מה לדווח, אז אין מייל להציג.",
  noRecipient: "לא הוגדרה כתובת",

  customers: {
    empty: "אין לקוחות עם חוב פתוח. אם עוד לא סנכרנת היום, לחצי על \"סנכרן עכשיו\".",
    columns: {
      name: "לקוח",
      amount: "חוב פתוח",
      oldest: "חשבונית פתוחה ותיקה",
      due: "מועד תשלום",
      status: "מצב",
      sent: "מיילים שנשלחו",
      next: "המייל הבא",
      email: "נשלח אל",
      actions: "פעולות",
    },
    noCard: "אין כרטיס לקוח",
    noEmail: "חסר מייל",
    missingEmail: (n: number) => (n === 1 ? "ללקוח אחד חסר מייל, ולכן לא יישלחו לו תזכורות." : `ל-${n} לקוחות חסר מייל, ולכן לא יישלחו להם תזכורות.`),
    onlyMissingEmail: "להציג רק לקוחות בלי מייל",
    terms: (days: number) => (days === 0 ? "שוטף" : `שוטף+${days}`),
    unreadTerms: (text: string) => `תנאי התשלום בכרטיס ("${text}") לא נקראו אוטומטית, אז החישוב הוא לפי שוטף+30.`,
    edit: "עריכה",
    editTitle: (name: string) => `הגדרות גבייה: ${name}`,
    editNote: "ההגדרות נשמרות במערכת ולא משתנות בסנכרון.",
    linkLabel: "כרטיס לקוח במערכת",
    linkNone: "לפי השם בחשבשבת, או בלי כרטיס",
    cardEmailHint: "לכתובת הזו יישלחו תזכורות התשלום. ריק = למייל הרגיל של הלקוח. נשמר בנפרד משאר הכרטיס.",
    emailLabel: "מייל הנהלת חשבונות",
    termsLabel: "תנאי תשלום: שוטף ועוד כמה ימים",
    termsPlaceholder: "ריק = לפי הכרטיס, או 30",
    relinkHint: "אחרי השמירה יחולו המייל ותנאי התשלום של הכרטיס שנבחר.",
    pausedLabel: "להשהות מיילים ללקוח הזה",
    status: {
      send: "יישלח היום",
      dry_run: "היה נשלח היום (שליחה כבויה)",
      stale: "לא סונכרן היום, לא יישלח",
      no_email: "חסר מייל, לא יישלח",
      paused: "מושהה",
      not_due: "עוד לא הגיע המועד",
      already_sent: "נשלחה תזכורת",
      not_workday: "יישלח ביום העבודה הבא",
      handed_over: "5 מיילים נשלחו, עבר לרעות",
    } satisfies Record<CustomerStatus, string>,
  },

  suppliers: {
    empty: "אין יתרות פתוחות של ספקים. אם עוד לא סנכרנת היום, לחצי על \"סנכרן עכשיו\".",
    columns: {
      name: "ספק",
      company: "חברה",
      status: "מצב",
      reported: "סכום לטיפול",
      balance: "יתרה בחשבון",
      oldest: "תנועה פתוחה ותיקה",
    },
    /** Debit = the supplier got money with no invoice against it. */
    balance: (open: number, amount: string) => (open > 0 ? `${amount} לטובתנו` : `${amount} לתשלום`),
    nothingToReport: "אין כרגע יתרות שצריך לטפל בהן.",
    showAll: "להציג גם יתרות שלא בדוח",
    status: {
      paid_no_invoice: "שולם בלי חשבונית",
      late: "חשבונית שלא שולמה",
      check_matching: "לבדוק התאמה בכרטיס",
      current: "עוד לא באיחור",
    } satisfies Record<SupplierStatus, string>,
    statusHint: {
      paid_no_invoice: "יצא כסף מהבנק ועוד לא נקלטה חשבונית.",
      late: "חשבוניות ישנות שעוד לא שולמו.",
      check_matching: "יש תנועה ישנה פתוחה, אבל החשבוניות האחרונות מסבירות את כל היתרה. כנראה תשלום שלא הותאם. לא נכנס למייל.",
      current: "חשבוניות חדשות, שעוד לא נחשבות באיחור. לא נכנס למייל.",
    } satisfies Record<SupplierStatus, string>,
    bookkeeperEmail: "מייל מנהלת החשבונות",
    cutoff: (date: string) => `חשבוניות מלפני ${date} נחשבות באיחור.`,
    ruleName: {
      after_payment_day: "אחרי יום התשלום",
      previous_month: "מתחילת החודש הבא",
    } satisfies Record<SupplierRule, string>,
    ruleHint: (rule: SupplierRule, day: number) =>
      rule === "after_payment_day"
        ? `לדוגמה: חשבונית מנובמבר נחשבת באיחור אחרי ה-${day} בינואר.`
        : "לדוגמה: חשבונית מנובמבר נחשבת באיחור כבר ב-1 בדצמבר.",
  },

  intercompany: {
    empty: "אין יתרות פתוחות בין החברות. אם עוד לא סנכרנת היום, לחצי על \"סנכרן עכשיו\".",
    columns: {
      first: "חברה",
      second: "מול חברה",
      difference: "פער",
      days: "ימים מסוף החודש",
      status: "מצב",
    },
    booksSay: "בספרים",
    status: {
      mismatch: "לא תואם",
      overdue: "תואם, עברו 35 יום",
      ok: "תואם",
      unverified: "אחת החברות לא סונכרנה היום",
    } satisfies Record<PairStatus, string>,
    mapTitle: "לאיזו חברה שייך כל חשבון",
    mapNote: "חשבון בלי חברה לא נכנס להשוואה. חברה שזוהתה לפי השם מסומנת, ואפשר לשנות.",
    account: "חשבון בחשבשבת",
    inCompany: "בספרים של",
    balance: "יתרה",
    counter: "החברה שמולה",
    choose: "בחירת חברה",
    guessed: "זוהה לפי השם",
    unmappedHint: "צריך לבחור להם חברה בטבלה למטה, אחרת ייתכנו פערים שאינם אמיתיים.",
    unmapped: (n: number) => (n === 1 ? "חשבון אחד לא משויך לחברה" : `${n} חשבונות לא משויכים לחברה`),
  },

  settings: {
    title: "הגדרות הדוח",
    to: "נשלח אל",
    toHint: "אפשר כמה כתובות, מופרדות בפסיק.",
    cc: "עותק אל",
    ccHint: "בדוח הספקים רעות מכותבת בשלב הראשון.",
    monthDay: "יום השליחה בחודש",
    monthDayHint: "אם זה יוצא בשישי, בשבת או בחג, הדוח יוצא ביום העבודה הבא.",
    rule: "מתי חשבונית ספק נחשבת באיחור",
    paymentDay: "יום התשלום לספקים בחודש",
  },

  subjects: {
    customer: "תזכורת תשלום: יתרה פתוחה",
    suppliers: (company: string) => `גיול ספקים: ${company}`,
    intercompany: "גיול בין-חברתי: יתרות לבדיקה",
    handover: (n: number) => (n === 1 ? "לקוח אחד לא שילם אחרי 5 מיילים" : `${n} לקוחות לא שילמו אחרי 5 מיילים`),
  },

  /** A balance from the company's own side. `amount` is already formatted, without a sign. */
  balanceText: (balance: number, amount: string) =>
    balance === 0 ? "אין יתרה" : balance > 0 ? `חייבים לה ${amount}` : `היא חייבת ${amount}`,
} as const;
