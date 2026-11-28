import { describe, expect, it } from "vitest";
import { exactSplitIsValid, splitByPercent, splitByWeights, splitEqual } from "../shared/split";

const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);

describe("splitEqual", () => {
  it("splits evenly when it divides", () => {
    expect(splitEqual(1200, 4)).toEqual([300, 300, 300, 300]);
  });
  it("hands leftover paise to the first people", () => {
    expect(splitEqual(1000, 3)).toEqual([334, 333, 333]);
  });
  it("always adds back to the total", () => {
    for (let total = 0; total < 500; total += 7) {
      for (let n = 1; n <= 9; n++) expect(sum(splitEqual(total, n))).toBe(total);
    }
  });
  it("rejects zero people", () => {
    expect(() => splitEqual(100, 0)).toThrow();
  });
});

describe("splitByWeights", () => {
  it("splits by shares", () => {
    expect(splitByWeights(1000, [2, 1, 1])).toEqual([500, 250, 250]);
  });
  it("gives leftovers to the largest remainders", () => {
    // 100 * [1,1,1] / 3 = 33.33 each; one unit left goes to index 0.
    expect(splitByWeights(100, [1, 1, 1])).toEqual([34, 33, 33]);
    // 10 * [1,2] / 3 = 3.33, 6.67; the leftover goes to the 0.67 remainder.
    expect(splitByWeights(10, [1, 2])).toEqual([3, 7]);
  });
  it("never gives anything to a zero weight", () => {
    expect(splitByWeights(101, [0, 1, 1])).toEqual([0, 51, 50]);
  });
  it("always adds back to the total", () => {
    const weights = [[3, 5, 7], [1, 1, 1, 1, 1, 1, 1], [10, 0, 3], [9999, 1]];
    for (const w of weights) {
      for (let total = 1; total < 1000; total += 13) expect(sum(splitByWeights(total, w))).toBe(total);
    }
  });
  it("rejects bad weights", () => {
    expect(() => splitByWeights(100, [0, 0])).toThrow();
    expect(() => splitByWeights(100, [1.5, 1])).toThrow();
    expect(() => splitByWeights(100, [-1, 2])).toThrow();
  });
});

describe("splitByPercent", () => {
  it("splits by percentages with decimals", () => {
    expect(splitByPercent(10000, [33.33, 33.33, 33.34])).toEqual([3333, 3333, 3334]);
    expect(splitByPercent(999, [50, 50])).toEqual([500, 499]);
  });
  it("requires exactly 100%", () => {
    expect(() => splitByPercent(1000, [50, 40])).toThrow();
    expect(() => splitByPercent(1000, [50, 50.01])).toThrow();
  });
});

describe("exactSplitIsValid", () => {
  it("accepts amounts that add up", () => {
    expect(exactSplitIsValid(1000, [600, 400])).toBe(true);
  });
  it("rejects amounts that don't", () => {
    expect(exactSplitIsValid(1000, [600, 399])).toBe(false);
    expect(exactSplitIsValid(1000, [1100, -100])).toBe(false);
  });
});
