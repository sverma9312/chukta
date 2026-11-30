import { CaretRightIcon } from "@phosphor-icons/react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router";
import type { GroupSummary } from "../../shared/types";
import { formatDateRange } from "../lib/format";
import { GroupIcon } from "./icons";
import { Money } from "./Money";

export function GroupRow({ group }: { group: GroupSummary }) {
  const { t, i18n } = useTranslation();
  // Group's own currency first, then any others used in the group.
  const lines = Object.entries(group.mine).sort(([a], [b]) =>
    a === group.currency ? -1 : b === group.currency ? 1 : a.localeCompare(b),
  );
  const dateRange = formatDateRange(group.startDate, group.endDate, i18n.language);

  return (
    <Link to={`/groups/${group.id}`} className="flex items-center gap-3 px-4 py-3.5 hover:bg-canvas/60">
      <GroupIcon type={group.type} />
      <span className="min-w-0 flex-1">
        <span className="flex items-center gap-2 truncate font-bold">
          <span className="truncate">{group.name}</span>
          {group.id.startsWith("offline_") && (
            <span className="shrink-0 rounded-md bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold text-amber-800 dark:bg-amber-900/60 dark:text-amber-300">
              ⏳ {t("offline.savedOffline")}
            </span>
          )}
        </span>
        <span className="block text-sm text-muted">
          {t("common.members", { count: group.memberCount })}
          {dateRange && <span> · {dateRange}</span>}
        </span>
      </span>
      <span className="text-right text-sm">
        {lines.length === 0 ? (
          (group.settlementCount ?? 0) > 0 ? (
            <span className="text-muted">{t("balance.settled")}</span>
          ) : (
            <span className="text-muted">{t("balance.noExpenses")}</span>
          )
        ) : (
          lines.map(([cur, v]) => (
            <span key={cur} className="block">
              <span className={v > 0 ? "block text-xs text-owed-700" : "block text-xs text-owe-600"}>
                {t(v > 0 ? "balance.getBack" : "balance.owe")}
              </span>
              <Money minor={Math.abs(v)} currency={cur} tone={v > 0 ? "owed" : "owe"} className="font-bold" />
            </span>
          ))
        )}
      </span>
      <CaretRightIcon size={16} className="text-muted" />
    </Link>
  );
}
