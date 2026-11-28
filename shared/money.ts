import { CURRENCY_DIGITS } from "./currencies";

/**
 * All money in Chukta is an integer count of the currency's minor unit
 * (paise for INR, cents for USD, whole yen for JPY). Floats never touch a
 * stored amount; they appear only at the display edge in formatMoney.
 */

/** Largest amount accepted for a single expense or payment, in minor units. */
export const MAX_AMOUNT_MINOR = 100_000_000_000; // ₹1,00,00,00,000.00

export function minorDigits(currency: string): number {
  return CURRENCY_DIGITS[currency] ?? 2;
}

/**
 * Parse a user-typed decimal like "1,250.5" into minor units.
 * Returns null for anything that isn't a positive amount with at most the
 * currency's number of decimals.
 */
export function parseAmount(input: string, currency: string): number | null {
  const digits = minorDigits(currency);
  const cleaned = input.replace(/[,\s]/g, "");
  const match = /^(\d+)(?:\.(\d*))?$/.exec(cleaned);
  if (!match) return null;
  const whole = match[1]!;
  const frac = match[2] ?? "";
  if (frac.length > digits) return null;
  const minor = Number(whole + frac.padEnd(digits, "0"));
  if (!Number.isSafeInteger(minor) || minor <= 0 || minor > MAX_AMOUNT_MINOR) return null;
  return minor;
}

/** Map a UI language to the locale used for numbers and dates. */
export function numberLocale(lang: string): string {
  return lang === "hi" ? "hi-IN" : "en-IN";
}

export function formatMoney(
  minor: number,
  currency: string,
  lang: string,
  opts: { signed?: boolean; compact?: boolean } = {},
): string {
  const digits = minorDigits(currency);
  const value = minor / 10 ** digits;
  // Drop ".00" on whole amounts so lists stay readable: ₹1,250 not ₹1,250.00.
  const whole = minor % 10 ** digits === 0;
  return new Intl.NumberFormat(numberLocale(lang), {
    style: "currency",
    currency,
    currencyDisplay: "narrowSymbol",
    minimumFractionDigits: whole || opts.compact ? 0 : digits,
    maximumFractionDigits: opts.compact ? 0 : digits,
    signDisplay: opts.signed ? "exceptZero" : "auto",
  }).format(value);
}

export function currencyName(code: string, lang: string): string {
  try {
    return new Intl.DisplayNames([lang], { type: "currency" }).of(code) ?? code;
  } catch {
    return code;
  }
}

export function currencySymbol(code: string, lang: string): string {
  const part = new Intl.NumberFormat(numberLocale(lang), {
    style: "currency",
    currency: code,
    currencyDisplay: "narrowSymbol",
  })
    .formatToParts(0)
    .find((p) => p.type === "currency");
  return part?.value ?? code;
}
