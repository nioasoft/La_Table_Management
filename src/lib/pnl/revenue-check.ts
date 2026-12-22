import { mirrorAmounts, RECONCILIATION_THRESHOLD } from "@/lib/client-reconciliation-mirror";

/** Up to a few hundred shekels is fine (Reut); from here on it is worth a look. Net of VAT. */
export const REVENUE_GAP_THRESHOLD = 1000;

export interface RevenueCheckInput {
  /** The month's income in Hashavshevet, from the restaurants' own income accounts. */
  ledger: number;
  /** The company's restaurants. One company can run two. */
  restaurants: ReadonlyArray<{ name: string; turnover: Turnover | null }>;
  /** The month's client reports and Tabit amounts, both including VAT. */
  documents: ReadonlyArray<{ clientId: string; clientName: string; clientCode: string | null; side: "client" | "tabit"; amount: number }>;
}

/** Tabit's month, as billed for royalties. Receipts include tips and VAT. */
export interface Turnover {
  receipts: number;
  tips: number;
  /** 1.18 for 18% VAT. */
  vatFactor: number;
}

export interface RevenueCheck {
  ledger: number;
  /** Without tips and VAT. */
  turnover: number;
  restaurants: Array<{ name: string; turnover: number }>;
  /** What each client reported over what Tabit has for it, net of VAT. Only the ones that differ. */
  differences: Array<{ name: string; amount: number; missing: "client" | "tabit" | null }>;
  /** What the clients' differences leave unexplained: positive = Hashavshevet has more. */
  gap: number;
  isOff: boolean;
}

const toAgorot = (amount: number): number => Math.round(amount * 100) / 100 + 0;
const sum = (amounts: readonly number[]): number => amounts.reduce((total, amount) => total + amount, 0);

/**
 * Income in Hashavshevet against Tabit's turnover. The books carry what a client reported, not what
 * Tabit sold, so the clients' own differences are taken off first. null = no turnover for the month yet.
 *
 * Clients are added up over the company's restaurants: a client may put two of them on one invoice.
 */
export function buildRevenueCheck({ ledger, restaurants, documents }: RevenueCheckInput): RevenueCheck | null {
  const billed = restaurants.flatMap(({ name, turnover }) => (turnover ? [{ name, ...turnover }] : []));
  if (billed.length === 0 || billed.length < restaurants.length) return null;
  const { vatFactor } = billed[0];

  const clients = new Map<string, { name: string; code: string | null; client: number | null; tabit: number | null }>();
  for (const { clientId, clientName, clientCode, side, amount } of documents) {
    const entry = clients.get(clientId) ?? { name: clientName, code: clientCode, client: null, tabit: null };
    entry[side] = (entry[side] ?? 0) + amount;
    clients.set(clientId, entry);
  }
  const differences = [...clients.values()]
    .map(({ name, code, client, tabit }) => {
      const { clientAmount, tabitAmount } = mirrorAmounts(code, client, tabit);
      const amount = (clientAmount ?? 0) - (tabitAmount ?? 0);
      return { name, amount, missing: clientAmount === null ? ("client" as const) : tabitAmount === null ? ("tabit" as const) : null };
    })
    .filter(({ amount }) => Math.abs(amount) > RECONCILIATION_THRESHOLD)
    .map((d) => ({ ...d, amount: toAgorot(d.amount / vatFactor) }))
    .sort((a, b) => Math.abs(b.amount) - Math.abs(a.amount));

  const perRestaurant = billed.map(({ name, receipts, tips, vatFactor: factor }) => ({ name, turnover: toAgorot((receipts - tips) / factor) }));
  const turnover = toAgorot(sum(perRestaurant.map((r) => r.turnover)));
  const gap = toAgorot(ledger - turnover - sum(differences.map((d) => d.amount)));
  return { ledger: toAgorot(ledger), turnover, restaurants: perRestaurant, differences, gap, isOff: Math.abs(gap) >= REVENUE_GAP_THRESHOLD };
}
