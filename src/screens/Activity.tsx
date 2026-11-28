import { ArrowsLeftRightIcon } from "@phosphor-icons/react";
import { useTranslation } from "react-i18next";
import { CategoryIcon } from "../components/icons";
import { useMoney } from "../components/Money";
import { Card, Screen } from "../components/Screen";
import { cn, firstName, formatDay } from "../lib/format";
import { myShareOf } from "../lib/ledger";
import { ME, expenses, groups, payments, people } from "../sample/data";

export function Activity() {
  const { t, i18n } = useTranslation();
  const money = useMoney();
  const groupName = (id: string) => groups.find((g) => g.id === id)?.name ?? "";
  const name = (id: string) => firstName(people[id]?.name ?? "?");

  const items = [
    ...expenses.map((e) => {
      const share = myShareOf(e, ME);
      return {
        id: e.id,
        date: e.date,
        icon: <CategoryIcon category={e.category} />,
        text:
          e.createdBy === ME
            ? t("activity.youAdded", { what: e.description, group: groupName(e.groupId) })
            : t("activity.added", { who: name(e.createdBy), what: e.description, group: groupName(e.groupId) }),
        sub:
          share === 0
            ? null
            : {
                text: t(share > 0 ? "group.youLent" : "group.youBorrowed") + " " + money(Math.abs(share), e.currency),
                good: share > 0,
              },
      };
    }),
    ...payments.map((p) => ({
      id: p.id,
      date: p.date,
      icon: (
        <span className="inline-flex size-10 shrink-0 items-center justify-center rounded-xl bg-owed-50 text-owed-700">
          <ArrowsLeftRightIcon size={20} weight="bold" />
        </span>
      ),
      text:
        p.from === ME
          ? t("activity.youPaid", { to: name(p.to), amount: money(p.amount, p.currency) })
          : p.to === ME
            ? t("activity.paidYou", { from: name(p.from), amount: money(p.amount, p.currency) })
            : t("activity.paid", { from: name(p.from), to: name(p.to), amount: money(p.amount, p.currency) }),
      sub: null,
    })),
  ].sort((a, b) => b.date.localeCompare(a.date));

  return (
    <Screen tabs addExpenseFor>
      <h1 className="mb-4 px-1 text-2xl font-extrabold tracking-tight">{t("activity.title")}</h1>
      <Card className="overflow-hidden">
        <ul className="divide-y divide-line">
          {items.map((item) => (
            <li key={item.id} className="flex items-start gap-3 px-4 py-3.5">
              {item.icon}
              <span className="min-w-0 flex-1">
                <span className="block text-[15px] leading-snug">{item.text}</span>
                {item.sub && (
                  <span className={cn("num mt-0.5 block text-sm font-semibold", item.sub.good ? "text-owed-700" : "text-owe-600")}>
                    {item.sub.text}
                  </span>
                )}
              </span>
              <span className="num shrink-0 text-xs text-muted">{formatDay(item.date, i18n.language)}</span>
            </li>
          ))}
        </ul>
      </Card>
    </Screen>
  );
}
