import { netBalances, pairwiseDebts, simplifyDebts, type Transfer } from "../../shared/simplify";
import type { Expense, GroupDetail } from "../../shared/types";

export interface GroupLedger {
  /** Payments (between member ids) that would settle the group, per currency. */
  transfers: Record<string, Transfer[]>;
  /** How many payments it would take without simplification, per currency. */
  rawCount: Record<string, number>;
  /** My net position per currency: positive means I get money back. */
  mine: Record<string, number>;
}

export function groupLedger(group: GroupDetail, simplify: boolean): GroupLedger {
  const currencies = new Set([...group.expenses.map((e) => e.currency), ...group.settlements.map((s) => s.currency)]);

  const result: GroupLedger = { transfers: {}, rawCount: {}, mine: {} };
  for (const cur of currencies) {
    const expenses = group.expenses
      .filter((e) => e.currency === cur)
      .map((e) => ({
        paid: Object.fromEntries(e.shares.map((s) => [s.memberId, s.paid])),
        owed: Object.fromEntries(e.shares.map((s) => [s.memberId, s.owed])),
      }));
    const payments = group.settlements.filter((s) => s.currency === cur);
    const net = netBalances(expenses, payments);
    const raw = pairwiseDebts(expenses, payments);
    result.rawCount[cur] = raw.length;
    result.transfers[cur] = simplify ? simplifyDebts(net) : raw;
    const mine = net.get(group.myMemberId) ?? 0;
    if (mine !== 0) result.mine[cur] = mine;
  }
  return result;
}

/** What one expense means for a member: positive if they lent, negative if they borrowed. */
export function netShare(expense: Expense, memberId: string): number | null {
  const share = expense.shares.find((s) => s.memberId === memberId);
  return share ? share.paid - share.owed : null;
}
