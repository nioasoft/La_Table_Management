import { addDays, type IsWorkday, type ReminderReason } from "@/lib/debt-aging/schedule";

import { DEFAULT_TERMS_DAYS, dueDateByTerms, firstCustomerReminder, parsePaymentTerms } from "./payment-terms";
import { MIN_AMOUNT, round2, type AgingBalance } from "./types";

/**
 * Reut, 2026-12-31: after five unanswered emails she takes over on WhatsApp.
 * Unlike the commission suppliers, a customer gets no more emails after that.
 */
export const MAX_CUSTOMER_REMINDERS = 5;
/**
 * Business days between one email and the next: Reut's spacing for the
 * commission suppliers. Counted from the email before and not from the due
 * date, so a debt that is already old when the switch goes on gets five emails
 * over three weeks and not five in a row.
 */
const GAPS = [5, 4, 3, 2] as const;

export interface ClientCard {
  id: string;
  name: string;
  email: string | null;
  contactName: string | null;
  hashavshevetCode: string | null;
  hashavshevetName: string | null;
  hashavshevetByBrand: Record<string, string> | null;
  /** The card's free text, e.g. "שוטף + 30". */
  paymentTerms: string | null;
  paymentEmail: string | null;
  termsDays: number | null;
  paused: boolean;
}

export interface AccountSetting {
  companyId: string;
  accountKey: string;
  clientId: string | null;
  counterCompanyId: string | null;
  email: string | null;
  termsDays: number | null;
  paused: boolean;
}

export interface CustomerLine {
  companyId: string;
  companyName: string;
  accountKey: string;
  accountName: string;
  sendingEnabled: boolean;
  openAmount: number;
  oldestOpenDate: string;
  syncedOn: string | null;
}

/** One addressee: a client card with all its accounts, or an account that has no card. */
export interface CustomerParty {
  partyKey: string;
  name: string;
  clientId: string | null;
  email: string | null;
  contactName: string | null;
  termsDays: number;
  /** The card's terms could not be read, so the default applies. */
  unreadTerms: string | null;
  paused: boolean;
  lines: CustomerLine[];
}

export type CustomerStatus =
  | Exclude<ReminderReason, "send">
  | "send"
  | "dry_run"
  | "stale"
  | "no_email"
  | "paused"
  /** Got its five reminders; Reut is the one to call. */
  | "handed_over";

export interface CustomerPlan extends CustomerParty {
  status: CustomerStatus;
  totalOwed: number;
  oldestOpenDate: string;
  dueDate: string;
  nextDate: string | null;
  lastSentOn: string | null;
  remindersSent: number;
}

const normalize = (text: string): string => text.replace(/["'״׳]/g, "").replace(/\s+/g, " ").trim().toLowerCase();

/** Every way a card names its Hashavshevet account. */
function accountNamesOf(card: ClientCard): string[] {
  return [card.hashavshevetCode, card.hashavshevetName, card.name, ...Object.values(card.hashavshevetByBrand ?? {})]
    .filter((v): v is string => !!v?.trim())
    .map(normalize);
}

/** The card of an account, when exactly one card carries its key or name. */
export function guessClient(row: AgingBalance, cards: readonly ClientCard[]): ClientCard | null {
  const wanted = new Set([row.accountKey, row.accountName].map(normalize));
  const hits = cards.filter((c) => accountNamesOf(c).some((n) => wanted.has(n)));
  return hits.length === 1 ? hits[0] : null;
}

export const debtOf = ({ partyKey, oldestOpenDate }: { partyKey: string; oldestOpenDate: string }): string =>
  `${partyKey}|${oldestOpenDate}`;

export const accountId = (companyId: string, accountKey: string): string => `${companyId}|${accountKey}`;

function partyOfClient(card: ClientCard): Omit<CustomerParty, "lines"> {
  const parsed = parsePaymentTerms(card.paymentTerms);
  const text = card.paymentTerms?.trim() || null;
  return {
    partyKey: `client:${card.id}`,
    name: card.name,
    clientId: card.id,
    email: card.paymentEmail?.trim() || card.email?.trim() || null,
    // The contact owns the card's own address, not the bookkeeping one.
    contactName: card.paymentEmail?.trim() ? null : card.contactName?.trim() || null,
    termsDays: card.termsDays ?? parsed ?? DEFAULT_TERMS_DAYS,
    unreadTerms: card.termsDays === null && parsed === null ? text : null,
    paused: card.paused,
  };
}

function partyOfAccount(line: CustomerLine, setting: AccountSetting | undefined): Omit<CustomerParty, "lines"> {
  return {
    partyKey: `account:${line.companyId}:${line.accountKey}`,
    name: line.accountName,
    clientId: null,
    email: setting?.email?.trim() || null,
    contactName: null,
    termsDays: setting?.termsDays ?? DEFAULT_TERMS_DAYS,
    unreadTerms: null,
    paused: setting?.paused ?? false,
  };
}

/** Groups the accounts that owe money by who gets the email. */
export function buildParties(
  rows: ReadonlyArray<AgingBalance & Pick<CustomerLine, "companyName" | "sendingEnabled" | "syncedOn">>,
  cards: readonly ClientCard[],
  settings: readonly AccountSetting[]
): CustomerParty[] {
  const cardById = new Map(cards.map((c) => [c.id, c]));
  const settingOf = new Map(settings.map((s) => [accountId(s.companyId, s.accountKey), s]));
  const parties = new Map<string, CustomerParty>();
  for (const row of rows) {
    if (row.openAmount <= 0) continue;
    const setting = settingOf.get(accountId(row.companyId, row.accountKey));
    const card = (setting?.clientId ? cardById.get(setting.clientId) : undefined) ?? guessClient(row, cards);
    const line: CustomerLine = {
      companyId: row.companyId,
      companyName: row.companyName,
      accountKey: row.accountKey,
      accountName: row.accountName,
      sendingEnabled: row.sendingEnabled,
      openAmount: row.openAmount,
      oldestOpenDate: row.oldestOpenDate,
      syncedOn: row.syncedOn,
    };
    const party = card ? partyOfClient(card) : partyOfAccount(line, setting);
    const existing = parties.get(party.partyKey);
    if (existing) existing.lines.push(line);
    else parties.set(party.partyKey, { ...party, lines: [line] });
  }
  return [...parties.values()];
}

export interface ReminderHistory {
  /** partyKey → date of the last reminder. */
  lastSent: ReadonlyMap<string, string>;
  /** debtOf() → reminders sent for that debt. */
  sentByDebt: ReadonlyMap<string, number>;
}

function sendStatus(party: CustomerParty, basis: readonly CustomerLine[], today: string): CustomerStatus {
  if (!party.email) return "no_email";
  if (basis.some((l) => l.syncedOn !== today)) return "stale";
  return basis.some((l) => l.sendingEnabled) ? "send" : "dry_run";
}

function workdaysAfter(day: string, count: number, isWorkday: IsWorkday): string {
  let current = day;
  for (let left = count; left > 0; ) {
    current = addDays(current, 1);
    if (isWorkday(current)) left--;
  }
  return current;
}

const workdayOnOrAfter = (day: string, isWorkday: IsWorkday): string =>
  isWorkday(day) ? day : workdaysAfter(day, 1, isWorkday);

/**
 * The day of the next email. Another debt's email counts too: a customer that
 * paid its oldest invoice yesterday is not written to about the next one today.
 */
function nextReminderDay(startDate: string, sent: number, lastSentOn: string | null, isWorkday: IsWorkday): string {
  const first = workdayOnOrAfter(startDate, isWorkday);
  if (lastSentOn === null) return first;
  const spaced = workdaysAfter(lastSentOn, GAPS[Math.max(0, sent - 1)], isWorkday);
  return spaced > first ? spaced : first;
}

/**
 * One customer's plan for `today`, or null when it owes nothing worth an email.
 * As with the commission suppliers, only companies that are switched on count
 * toward a live email; with none on, the plan shows what would have happened.
 */
export function planCustomer(
  party: CustomerParty,
  history: ReminderHistory,
  today: string,
  isWorkday: IsWorkday
): CustomerPlan | null {
  const enabled = party.lines.filter((l) => l.sendingEnabled);
  const basis = enabled.length > 0 ? enabled : party.lines;
  const totalOwed = round2(basis.reduce((sum, l) => sum + l.openAmount, 0));
  if (totalOwed < MIN_AMOUNT) return null;

  const oldestOpenDate = basis.map((l) => l.oldestOpenDate).sort()[0];
  const lastSentOn = history.lastSent.get(party.partyKey) ?? null;
  const remindersSent = history.sentByDebt.get(debtOf({ partyKey: party.partyKey, oldestOpenDate })) ?? 0;
  const base = {
    ...party,
    lines: [...basis].sort((a, b) => b.openAmount - a.openAmount),
    totalOwed,
    oldestOpenDate,
    dueDate: dueDateByTerms(oldestOpenDate, party.termsDays),
    lastSentOn,
    remindersSent,
  };
  if (party.paused) return { ...base, status: "paused", nextDate: null };
  if (remindersSent >= MAX_CUSTOMER_REMINDERS) return { ...base, status: "handed_over", nextDate: null };

  const startDate = firstCustomerReminder(oldestOpenDate, party.termsDays);
  const nextDate = nextReminderDay(startDate, remindersSent, lastSentOn, isWorkday);
  if (today < startDate) return { ...base, status: "not_due", nextDate };
  if (today < nextDate) return { ...base, status: lastSentOn ? "already_sent" : "not_workday", nextDate };
  if (!isWorkday(today)) return { ...base, status: "not_workday", nextDate: workdayOnOrAfter(today, isWorkday) };
  return { ...base, status: sendStatus(party, basis, today), nextDate: today };
}

/** Handed over to Reut, by a balance pulled today, and not reported to her yet. The fifth email gets a day to work. */
export function selectHandovers(plans: readonly CustomerPlan[], reported: ReadonlySet<string>, today: string): CustomerPlan[] {
  return plans.filter(
    (p) =>
      p.status === "handed_over" &&
      p.lastSentOn !== today &&
      !reported.has(debtOf(p)) &&
      p.lines.every((l) => l.syncedOn === today)
  );
}
