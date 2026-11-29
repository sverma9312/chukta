import { ArrowsLeftRightIcon, ReceiptIcon, UsersThreeIcon, type Icon } from "@phosphor-icons/react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router";
import type { ActivityItem } from "../../shared/types";
import { LoadError, Loading } from "../components/feedback";
import { useMoney } from "../components/Money";
import { Card, Screen } from "../components/Screen";
import { cn, firstName, formatTimestamp } from "../lib/format";
import { useActivity, useGroups, useUser } from "../lib/queries";

function useDescribe() {
  const { t } = useTranslation();
  const money = useMoney();
  const me = useUser();

  return (item: ActivityItem): { text: string; detail: { text: string; good: boolean } | null } => {
    const d = item.data;
    const group = item.groupName;
    const mine = item.actorId === me.id;
    const actor = firstName(item.actorName);
    const who = mine ? t("activity.actorYou") : t("activity.actorOther", { name: actor });
    const amount = d.amount !== undefined && d.currency ? money(d.amount, d.currency) : "";
    const what = d.description ?? "";

    let text: string;
    switch (item.type) {
      case "group_created":
        text = t("activity.group_created", { who, group });
        break;
      case "member_added":
        text = t("activity.member_added", { who, group, name: d.userId === me.id ? t("common.you") : (d.name ?? "") });
        break;
      case "member_joined":
        text = t("activity.member_joined", { group, name: mine ? t("common.you") : actor });
        break;
      case "payment_added": {
        const from = firstName(d.fromName ?? "");
        const to = firstName(d.toName ?? "");
        if (d.fromUserId === me.id) text = t("activity.youPaid", { to, amount, group });
        else if (d.toUserId === me.id) text = t("activity.paidYou", { from, amount, group });
        else text = t("activity.paid", { from, to, amount, group });
        break;
      }
      case "payment_deleted":
        text = t("activity.payment_deleted", { who, amount, group });
        break;
      default:
        text = t(`activity.${item.type}`, { who, what, group });
    }

    const net = d.nets?.[me.id];
    const detail =
      net && d.currency && item.type !== "expense_deleted"
        ? { text: `${t(net > 0 ? "group.youLent" : "group.youBorrowed")} ${money(Math.abs(net), d.currency)}`, good: net > 0 }
        : null;
    return { text, detail };
  };
}

function iconFor(type: ActivityItem["type"]): { Glyph: Icon; tone: string } {
  if (type.startsWith("payment")) return { Glyph: ArrowsLeftRightIcon, tone: "bg-owed-50 text-owed-700" };
  if (type.startsWith("expense")) return { Glyph: ReceiptIcon, tone: "border border-line bg-canvas text-brand-700" };
  return { Glyph: UsersThreeIcon, tone: "bg-brand-50 text-brand-700" };
}

export function Activity() {
  const { t, i18n } = useTranslation();
  const activity = useActivity();
  const groups = useGroups();
  const describe = useDescribe();

  return (
    <Screen tabs addExpenseFor={(groups.data?.length ?? 0) > 0 ? true : undefined}>
      <h1 className="mb-4 px-1 text-2xl font-extrabold tracking-tight">{t("activity.title")}</h1>
      {activity.isPending ? (
        <Loading />
      ) : activity.isError ? (
        <LoadError error={activity.error} onRetry={() => void activity.refetch()} />
      ) : activity.data.length === 0 ? (
        <p className="px-6 py-16 text-center text-muted">{t("activity.empty")}</p>
      ) : (
        <Card className="overflow-hidden">
          <ul className="divide-y divide-line">
            {activity.data.map((item) => {
              const { text, detail } = describe(item);
              const { Glyph, tone } = iconFor(item.type);
              return (
                <li key={item.id}>
                  <Link to={`/groups/${item.groupId}`} className="flex items-start gap-3 px-4 py-3.5 hover:bg-canvas/60">
                    <span aria-hidden="true" className={cn("inline-flex size-10 shrink-0 items-center justify-center rounded-xl", tone)}>
                      <Glyph size={20} weight={item.type.startsWith("payment") ? "bold" : "duotone"} />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block text-[15px] leading-snug">{text}</span>
                      {detail && (
                        <span className={cn("num mt-0.5 block text-sm font-semibold", detail.good ? "text-owed-700" : "text-owe-600")}>
                          {detail.text}
                        </span>
                      )}
                    </span>
                    <span className="num shrink-0 text-xs text-muted">{formatTimestamp(item.createdAt, i18n.language)}</span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </Card>
      )}
    </Screen>
  );
}
