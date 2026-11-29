import { describe, expect, it } from "vitest";
import { formatMoney, parseAmount } from "../shared/money";

describe("parseAmount", () => {
  it("parses to minor units without float error", () => {
    expect(parseAmount("0.29", "INR")).toBe(29);
    expect(parseAmount("1,250.5", "INR")).toBe(125050);
    expect(parseAmount("1250", "INR")).toBe(125000);
    expect(parseAmount("1500", "JPY")).toBe(1500);
    expect(parseAmount("1.234", "KWD")).toBe(1234);
  });
  it("rejects too many decimals, zero and junk", () => {
    expect(parseAmount("1.234", "INR")).toBeNull();
    expect(parseAmount("1.5", "JPY")).toBeNull();
    expect(parseAmount("0", "INR")).toBeNull();
    expect(parseAmount("-5", "INR")).toBeNull();
    expect(parseAmount("abc", "INR")).toBeNull();
    expect(parseAmount("", "INR")).toBeNull();
  });
});

describe("formatMoney", () => {
  it("uses Indian digit grouping and drops .00", () => {
    expect(formatMoney(12345600, "INR", "en")).toBe("₹1,23,456");
    expect(formatMoney(12345650, "INR", "en")).toBe("₹1,23,456.50");
    expect(formatMoney(12345600, "INR", "hi")).toBe("₹1,23,456");
  });
  it("formats other currencies", () => {
    expect(formatMoney(1500, "JPY", "en")).toBe("¥1,500");
    expect(formatMoney(1050, "USD", "en")).toBe("$10.50");
  });
});
