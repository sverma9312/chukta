import { netBalances, pairwiseDebts, simplifyDebts, type Transfer } from "../../shared/simplify";
import type { Expense, Group, Payment } from "../sample/data";

/** Amounts keyed by currency code, e.g. { INR: 145000, AED: -19500 }. */
export type ByCurrency = Record<string, number>;

export interface GroupLedger {
  /** Payments that would settle the group, per currency. */
  transfers: Record<string, Transfer[]>;
  /** How many payments it would take without simplification, per currency. */
  rawCount: Record<string, number>;
  /** My net position per currency: positive means I get money back. */
  mine: ByCurrency;
}

function byCurrency<T extends { currency: string }>(items: T[]): Map<string, T[]> {
  const out = new Map<string, T[]>();
  for (const item of items) out.set(item.currency, [...(out.get(item.currency) ?? []), item]);
  return out;
}

export function groupLedger(
  group: Group,
  expenses: Expense[],
  payments: Payment[],
  me: string,
): GroupLedger {
  const ex = byCurrency(expenses.filter((e) => e.groupId === group.id));
  const pay = byCurrency(payments.filter((p) => p.groupId === group.id));
  const currencies = new Set([...ex.keys(), ...pay.keys()]);

  const result: GroupLedger = { transfers: {}, rawCount: {}, mine: {} };
  for (const cur of currencies) {
    const e = ex.get(cur) ?? [];
    const p = pay.get(cur) ?? [];
    const net = netBalances(e, p);
    const raw = pairwiseDebts(e, p);
    result.rawCount[cur] = raw.length;
    result.transfers[cur] = group.simplify ? simplifyDebts(net) : raw;
    const m = net.get(me) ?? 0;
    if (m !== 0) result.mine[cur] = m;
  }
  return result;
}

/** Add up my position across groups, keeping currencies separate. */
export function sumByCurrency(parts: ByCurrency[]): ByCurrency {
  const total: ByCurrency = {};
  for (const part of parts) {
    for (const [cur, v] of Object.entries(part)) total[cur] = (total[cur] ?? 0) + v;
  }
  return total;
}

/** What one expense means for me: positive if I lent, negative if I borrowed. */
export function myShareOf(expense: Expense, me: string): number {
  return (expense.paid[me] ?? 0) - (expense.owed[me] ?? 0);
}
