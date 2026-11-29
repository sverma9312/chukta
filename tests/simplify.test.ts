import { describe, expect, it } from "vitest";
import { netBalances, pairwiseDebts, simplifyDebts, type LedgerExpense, type Transfer } from "../shared/simplify";

/** Apply transfers to balances; settling correctly must zero everyone out. */
function settle(net: Map<string, number>, transfers: Transfer[]) {
  const after = new Map(net);
  for (const t of transfers) {
    after.set(t.from, (after.get(t.from) ?? 0) + t.amount);
    after.set(t.to, (after.get(t.to) ?? 0) - t.amount);
  }
  return [...after.values()].every((v) => v === 0);
}

const equalExpense = (payer: string, amount: number, people: string[]): LedgerExpense => ({
  paid: { [payer]: amount },
  owed: Object.fromEntries(people.map((p) => [p, amount / people.length])),
});

describe("netBalances", () => {
  it("credits payers and debits sharers", () => {
    const net = netBalances([equalExpense("a", 900, ["a", "b", "c"])], []);
    expect(Object.fromEntries(net)).toEqual({ a: 600, b: -300, c: -300 });
  });
  it("applies payments", () => {
    const net = netBalances([equalExpense("a", 900, ["a", "b", "c"])], [{ from: "b", to: "a", amount: 300 }]);
    expect(Object.fromEntries(net)).toEqual({ a: 300, b: 0, c: -300 });
  });
  it("handles several payers on one expense", () => {
    const net = netBalances([{ paid: { a: 500, b: 100 }, owed: { a: 200, b: 200, c: 200 } }], []);
    expect(Object.fromEntries(net)).toEqual({ a: 300, b: -100, c: -200 });
  });
  it("handles multi-payer split like Saurabh (250) and Abhishek (150) with Pratyush", () => {
    const net = netBalances(
      [{
        paid: { saurabh: 25000, abhishek: 15000, pratyush: 0 },
        owed: { saurabh: 13334, abhishek: 13333, pratyush: 13333 },
      }],
      [],
    );
    expect(Object.fromEntries(net)).toEqual({
      saurabh: 11666,
      abhishek: 1667,
      pratyush: -13333,
    });
    const transfers = simplifyDebts(net);
    expect(transfers).toEqual([
      { from: "pratyush", to: "saurabh", amount: 11666 },
      { from: "pratyush", to: "abhishek", amount: 1667 },
    ]);
    expect(settle(net, transfers)).toBe(true);
  });
});

describe("simplifyDebts", () => {
  it("turns a chain of IOUs into one payment", () => {
    // a owes b 100, b owes c 100  →  a pays c 100.
    const net = new Map([["a", -100], ["b", 0], ["c", 100]]);
    expect(simplifyDebts(net)).toEqual([{ from: "a", to: "c", amount: 100 }]);
  });

  it("collapses three pairwise debts into one payment", () => {
    const expenses = [
      equalExpense("a", 300, ["a", "b", "c"]),
      equalExpense("b", 300, ["a", "b", "c"]),
      equalExpense("c", 600, ["a", "b", "c"]),
      equalExpense("a", 600, ["a", "b", "c"]),
    ];
    // Pairwise: b→a 200, c→a 100, b→c 100. Net: a +300, b -300, c 0.
    expect(pairwiseDebts(expenses, [])).toEqual([
      { from: "b", to: "a", amount: 200 },
      { from: "c", to: "a", amount: 100 },
      { from: "b", to: "c", amount: 100 },
    ]);
    const net = netBalances(expenses, []);
    const transfers = simplifyDebts(net);
    expect(transfers).toEqual([{ from: "b", to: "a", amount: 300 }]);
    expect(settle(net, transfers)).toBe(true);
  });

  it("needs at most n-1 payments and always settles everyone", () => {
    let seed = 42;
    const rand = () => ((seed = (seed * 1103515245 + 12345) % 2 ** 31) / 2 ** 31);
    for (let round = 0; round < 200; round++) {
      const people = Array.from({ length: 2 + Math.floor(rand() * 8) }, (_, i) => `u${i}`);
      const expenses = Array.from({ length: 1 + Math.floor(rand() * 10) }, () => {
        const payer = people[Math.floor(rand() * people.length)]!;
        const amount = people.length * (1 + Math.floor(rand() * 5000));
        return equalExpense(payer, amount, people);
      });
      const net = netBalances(expenses, []);
      const transfers = simplifyDebts(net);
      expect(transfers.length).toBeLessThanOrEqual(people.length - 1);
      expect(transfers.every((t) => t.amount > 0 && t.from !== t.to)).toBe(true);
      expect(settle(net, transfers)).toBe(true);
    }
  });

  it("returns nothing when everyone is settled", () => {
    expect(simplifyDebts(new Map([["a", 0], ["b", 0]]))).toEqual([]);
  });

  it("is deterministic on ties", () => {
    const net = new Map([["b", -100], ["a", -100], ["d", 100], ["c", 100]]);
    expect(simplifyDebts(net)).toEqual([
      { from: "a", to: "c", amount: 100 },
      { from: "b", to: "d", amount: 100 },
    ]);
  });
});

describe("pairwiseDebts", () => {
  it("nets debts between the same two people", () => {
    const expenses = [equalExpense("a", 200, ["a", "b"]), equalExpense("b", 80, ["a", "b"])];
    expect(pairwiseDebts(expenses, [])).toEqual([{ from: "b", to: "a", amount: 60 }]);
  });
  it("applies payments, including overpayments", () => {
    const expenses = [equalExpense("a", 200, ["a", "b"])];
    expect(pairwiseDebts(expenses, [{ from: "b", to: "a", amount: 100 }])).toEqual([]);
    expect(pairwiseDebts(expenses, [{ from: "b", to: "a", amount: 150 }])).toEqual([
      { from: "a", to: "b", amount: 50 },
    ]);
  });
});
