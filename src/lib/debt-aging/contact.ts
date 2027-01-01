import { z } from "zod";

/** The supplier-card fields that decide who a payment reminder goes to. */
export interface SupplierContactFields {
  paymentEmail: string | null;
  contactName: string | null;
  contactEmail: string | null;
  secondaryContactName: string | null;
  secondaryContactEmail: string | null;
}

export interface PaymentContact {
  email: string | null;
  /** The person behind `email`, when the card says who owns that address. */
  name: string | null;
}

const clean = (v: string | null): string | null => v?.trim() || null;
const sameAddress = (a: string | null, b: string | null) =>
  !!a && !!b && a.toLowerCase() === b.toLowerCase();

/**
 * Where a supplier's reminder goes (payment email, else main contact, else
 * secondary) and whom to greet. A name is used only when the card ties it to
 * that exact address, so a separate accounts address is never greeted by the
 * sales contact's name.
 */
export function paymentContactOf(card: SupplierContactFields): PaymentContact {
  const main = clean(card.contactEmail);
  const secondary = clean(card.secondaryContactEmail);
  const email = clean(card.paymentEmail) ?? main ?? secondary;
  if (sameAddress(email, main)) return { email, name: clean(card.contactName) };
  if (sameAddress(email, secondary))
    return { email, name: clean(card.secondaryContactName) };
  return { email, name: null };
}

/** "שלום מיכאל," — or a plain "שלום," when nobody on the card owns the address. */
export function reminderGreeting(name: string | null): string {
  return name ? `שלום ${name},` : "שלום,";
}

const OFFICE_MAILBOX = "office@latable.co.il";
const emailSchema = z.email();

/** The valid addresses of a comma-separated list. */
export function validAddresses(configured: string | undefined): string[] {
  return (configured ?? "")
    .split(",")
    .map((a) => a.trim())
    .filter((a) => emailSchema.safeParse(a).success);
}

/**
 * Reply-To of a reminder: the office mailbox plus every valid address in
 * DEBT_REMINDER_REPLY_TO (comma separated), for anyone else who should get the
 * suppliers' answers. Kept in an env var because the repo is public.
 */
export function debtReplyTo(configured: string | undefined): string[] {
  return [...new Set([OFFICE_MAILBOX, ...validAddresses(configured)])];
}

/**
 * Who hears about a supplier that ignores its reminders: DEBT_ESCALATION_TO
 * (comma separated). Separate from the Reply-To, because Reut wants this alert
 * but not the suppliers' answers.
 */
export function escalationRecipients(configured: string | undefined): string[] {
  return [...new Set(validAddresses(configured))];
}
