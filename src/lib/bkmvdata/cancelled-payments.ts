import type { BkmvTransaction } from './types';

/**
 * Payments that were cancelled in the franchisee's books.
 *
 * A payment to a supplier is a DEBIT on the supplier's account; cancelling it is
 * posted as a CREDIT of the same amount. Purchases are read off the credit side,
 * so every cancelled payment used to be counted as another purchase and opened a
 * false gap in the supplier reconciliation.
 *
 * "Same reference and amount on both sides" is NOT enough: many bookkeepers post
 * an invoice and its payment under the invoice number, and that credit is a real
 * purchase. What tells them apart is the other side of the journal — an invoice
 * stands against an expense account and VAT, a cancelled payment against the very
 * bank / card account the payment came from. All conditions must hold, and
 * anything unclear stays counted as before.
 */

/** Accounts a supplier is paid from: banks, credit cards, cheques, cash. */
const PAYMENT_ACCOUNT_PATTERN =
  /בנק|אשראי|דיינרס|ויזה|ישראכרט|מאסטרקארד|מסטרקארד|אמריקן|שיק|המחאות|מזומן|כ\.א/;

/** Offsets in the B100 record that the parsed transaction does not carry in full. */
const RAW = {
  journal: [22, 32],
  reference1: [60, 80],
  reference2: [83, 103],
  account: [172, 187],
} as const;

const raw = (tx: BkmvTransaction, [from, to]: readonly [number, number]): string =>
  tx.rawLine.slice(from, to).trim();

const references = (tx: BkmvTransaction): string[] =>
  [raw(tx, RAW.reference1), raw(tx, RAW.reference2)]
    .map((ref) => ref.replace(/^0+/, ''))
    .filter(Boolean);

const agorot = (tx: BkmvTransaction): number => Math.round(tx.amount * 100);

const journalKey = (tx: BkmvTransaction): string =>
  `${raw(tx, RAW.journal)}|${tx.documentDate.getTime()}`;

function groupBy<T>(items: T[], keyOf: (item: T) => string): Map<string, T[]> {
  const groups = new Map<string, T[]>();
  for (const item of items) {
    const key = keyOf(item);
    const group = groups.get(key);
    if (group) group.push(item);
    else groups.set(key, [item]);
  }
  return groups;
}

/**
 * The other side of a transaction's journal, or null when it is missing or
 * includes anything that is not a payment account.
 */
function paymentLegs(
  tx: BkmvTransaction,
  journals: Map<string, BkmvTransaction[]>
): BkmvTransaction[] | null {
  const account = raw(tx, RAW.account);
  const legs = (journals.get(journalKey(tx)) ?? []).filter(
    (leg) => leg.amount !== 0 && raw(leg, RAW.account) !== account
  );
  if (legs.length === 0) return null;
  if (!legs.every((leg) => PAYMENT_ACCOUNT_PATTERN.test(leg.counterpartyName))) return null;
  return legs;
}

/** The payment side of a journal as a comparable string. */
function paymentCounterSide(
  tx: BkmvTransaction,
  journals: Map<string, BkmvTransaction[]>
): string | null {
  const legs = paymentLegs(tx, journals);
  if (!legs) return null;
  return legs
    .map((leg) => `${raw(leg, RAW.account)}:${agorot(leg)}`)
    .sort()
    .join('|');
}

/**
 * Find the credit entries that only cancel a payment. Each payment can explain
 * one cancellation. Expects the whole file, with counterparty names resolved.
 */
export function findCancelledPayments(transactions: BkmvTransaction[]): Set<BkmvTransaction> {
  const cancelled = new Set<BkmvTransaction>();
  const journals = groupBy(transactions, journalKey);
  const payments = groupBy(
    transactions.filter((tx) => tx.side === 'debit' && tx.amount > 0),
    (tx) => `${raw(tx, RAW.account)}|${agorot(tx)}`
  );
  const used = new Set<BkmvTransaction>();

  for (const credit of transactions) {
    if (credit.side !== 'credit' || credit.amount <= 0) continue;
    // Bank-to-card transfers look the same but have no supplier in them.
    if (PAYMENT_ACCOUNT_PATTERN.test(credit.counterpartyName)) continue;

    const candidates = payments.get(`${raw(credit, RAW.account)}|${agorot(credit)}`);
    if (!candidates) continue;

    const refs = references(credit);
    if (refs.length === 0) continue;
    const counterSide = paymentCounterSide(credit, journals);
    if (!counterSide) continue;

    const payment = candidates.find(
      (debit) =>
        !used.has(debit) &&
        references(debit).some((ref) => refs.includes(ref)) &&
        paymentCounterSide(debit, journals) === counterSide
    );
    if (!payment) continue;

    used.add(payment);
    cancelled.add(credit);
  }

  return cancelled;
}

/**
 * Credits that MAY be a supplier's refund: the money went into a bank or card
 * account, for exactly this amount, and no cancelled payment explains it. Some are
 * booked that way and are still real purchases, so they stay counted and are only
 * pointed out on the reconciliation row.
 *
 * The amounts must balance: some bookkeepers' exports reuse one journal number for
 * unrelated entries, and there a real invoice sits next to a stranger's card line.
 */
export function findBankCredits(
  transactions: BkmvTransaction[],
  cancelled: Set<BkmvTransaction>
): Set<BkmvTransaction> {
  const journals = groupBy(transactions, journalKey);
  return new Set(
    transactions.filter((tx) => {
      if (tx.side !== 'credit' || tx.amount <= 0 || cancelled.has(tx)) return false;
      if (PAYMENT_ACCOUNT_PATTERN.test(tx.counterpartyName)) return false;
      const legs = paymentLegs(tx, journals);
      return (
        !!legs &&
        legs.every((leg) => leg.side === 'debit') &&
        legs.reduce((sum, leg) => sum + agorot(leg), 0) === agorot(tx)
      );
    })
  );
}
