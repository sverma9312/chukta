import { useTranslation } from "react-i18next";
import { formatMoney } from "../../shared/money";
import { cn } from "../lib/format";

/** An amount in minor units, coloured by direction when `tone` is set. */
export function Money({
  minor,
  currency,
  tone,
  className,
}: {
  minor: number;
  currency: string;
  tone?: "auto" | "owed" | "owe";
  className?: string;
}) {
  const { i18n } = useTranslation();
  const resolved = tone === "auto" ? (minor > 0 ? "owed" : minor < 0 ? "owe" : undefined) : tone;
  return (
    <span
      className={cn(
        "num whitespace-nowrap",
        resolved === "owed" && "text-owed-700",
        resolved === "owe" && "text-owe-600",
        className,
      )}
    >
      {formatMoney(tone === "auto" ? Math.abs(minor) : minor, currency, i18n.language)}
    </span>
  );
}

export function useMoney() {
  const { i18n } = useTranslation();
  return (minor: number, currency: string) => formatMoney(minor, currency, i18n.language);
}
