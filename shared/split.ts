/**
 * Splitting a total (in minor units) between people. Every function returns
 * integer shares that add up to exactly `total`; leftover paise are handed
 * out one at a time so nobody is short-changed by rounding.
 */

/** Equal split. The first `total % n` people carry one extra minor unit. */
export function splitEqual(total: number, n: number): number[] {
  if (n <= 0) throw new Error("splitEqual needs at least one person");
  const base = Math.floor(total / n);
  const extra = total - base * n;
  return Array.from({ length: n }, (_, i) => base + (i < extra ? 1 : 0));
}

/**
 * Weighted split by integer weights (shares like 2:1:1). Uses the
 * largest-remainder method: everyone gets floor(total * w / W), then the
 * leftover units go to the largest fractional parts (earliest index on ties).
 */
export function splitByWeights(total: number, weights: number[]): number[] {
  if (weights.some((w) => !Number.isInteger(w) || w < 0)) {
    throw new Error("weights must be non-negative integers");
  }
  const sum = weights.reduce((a, b) => a + b, 0);
  if (sum === 0) throw new Error("weights must not all be zero");
  if (!Number.isSafeInteger(total * sum)) throw new Error("amount too large to split");

  const shares = weights.map((w) => Math.floor((total * w) / sum));
  let left = total - shares.reduce((a, b) => a + b, 0);
  const order = weights
    .map((w, i) => ({ i, rem: (total * w) % sum }))
    .sort((a, b) => b.rem - a.rem || a.i - b.i);
  for (const { i } of order) {
    if (left === 0) break;
    if (weights[i] === 0) continue;
    shares[i]! += 1;
    left -= 1;
  }
  return shares;
}

/**
 * Percentage split. Percentages may have up to two decimals and must add up
 * to exactly 100; they're converted to basis points and split by weight.
 */
export function splitByPercent(total: number, percents: number[]): number[] {
  const bps = percents.map((p) => Math.round(p * 100));
  if (bps.some((b) => b < 0)) throw new Error("percentages must not be negative");
  if (bps.reduce((a, b) => a + b, 0) !== 10_000) throw new Error("percentages must add up to 100");
  return splitByWeights(total, bps);
}

/** Exact amounts: only valid when they add up to the total. */
export function exactSplitIsValid(total: number, amounts: number[]): boolean {
  return (
    amounts.every((a) => Number.isInteger(a) && a >= 0) &&
    amounts.reduce((a, b) => a + b, 0) === total
  );
}
