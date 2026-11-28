import { numberLocale } from "../../shared/money";

export function cn(...parts: (string | false | null | undefined)[]): string {
  return parts.filter(Boolean).join(" ");
}

export function firstName(name: string): string {
  return name.split(" ")[0] ?? name;
}

export function initials(name: string): string {
  const words = name.trim().split(/\s+/);
  const first = words[0]?.[0] ?? "";
  const last = words.length > 1 ? (words[words.length - 1]?.[0] ?? "") : "";
  return (first + last).toUpperCase();
}

/** "2026-11-24" → "24 Nov" (or "24 नव॰" in Hindi). Parsed as a local date. */
export function formatDay(iso: string, lang: string, opts: Intl.DateTimeFormatOptions = {}): string {
  const [y, m, d] = iso.split("-").map(Number);
  return new Intl.DateTimeFormat(numberLocale(lang), { day: "numeric", month: "short", ...opts }).format(
    new Date(y!, m! - 1, d!),
  );
}

export function formatMonth(iso: string, lang: string): string {
  const [y, m] = iso.split("-").map(Number);
  return new Intl.DateTimeFormat(numberLocale(lang), { month: "long", year: "numeric" }).format(
    new Date(y!, m! - 1, 1),
  );
}

export function todayIso(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

/** A timestamp as a short local date, e.g. "24 Nov". */
export function formatTimestamp(ms: number, lang: string): string {
  return new Intl.DateTimeFormat(numberLocale(lang), { day: "numeric", month: "short" }).format(new Date(ms));
}
