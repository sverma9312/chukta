import { ArrowRightIcon, ArrowsLeftRightIcon, SparkleIcon, UserPlusIcon } from "@phosphor-icons/react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Link, Navigate, useParams } from "react-router";
import { Avatar, AvatarStack } from "../components/Avatar";
import { Segmented, Switch } from "../components/controls";
import { CategoryIcon, GroupIcon } from "../components/icons";
import { Money, useMoney } from "../components/Money";
import { Card, Screen } from "../components/Screen";
import { cn, firstName, formatDay, formatMonth } from "../lib/format";
import { groupLedger, myShareOf } from "../lib/ledger";
import { ME, expenses, groups, payments, people, type Expense, type Payment } from "../sample/data";

type Entry = { kind: "expense"; item: Expense } | { kind: "payment"; item: Payment };

function useName() {
  const { t } = useTranslation();
  return (id: string) => (id === ME ? t("common.you") : firstName(people[id]?.name ?? "?"));
}

function DateStack({ iso }: { iso: string }) {
  const { i18n } = useTranslation();
  const [day, month] = formatDay(iso, i18n.language).split(" ");
  return (
    <span className="w-9 shrink-0 text-center text-xs font-semibold uppercase leading-tight text-muted">
      <span className="num block text-lg font-bold text-ink">{day}</span>
      <span className="block">{month}</span>
    </span>
  );
}

function ExpenseRow({ e }: { e: Expense }) {
  const { t } = useTranslation();
  const name = useName();
  const money = useMoney();
  const payer = Object.keys(e.paid)[0]!;
  const share = myShareOf(e, ME);
  const involved = ME in e.paid || ME in e.owed;

  return (
    <li className="flex items-center gap-3 px-4 py-3.5">
      <DateStack iso={e.date} />
      <CategoryIcon category={e.category} />
      <span className="min-w-0 flex-1">
        <span className="block truncate font-semibold">{e.description}</span>
        <span className="block truncate text-sm text-muted">
          {payer === ME
            ? t("group.youPaid", { amount: money(e.amount, e.currency) })
            : t("group.paidBy", { name: name(payer), amount: money(e.amount, e.currency) })}
        </span>
      </span>
      <span className="text-right">
        {!involved || share === 0 ? (
          <span className="text-xs text-muted">{t("group.notInvolved")}</span>
        ) : (
          <>
            <span className={cn("block text-xs", share > 0 ? "text-owed-700" : "text-owe-600")}>
              {t(share > 0 ? "group.youLent" : "group.youBorrowed")}
            </span>
            <Money minor={share} currency={e.currency} tone="auto" className="font-bold" />
          </>
        )}
      </span>
    </li>
  );
}

function PaymentRow({ p }: { p: Payment }) {
  const { t } = useTranslation();
  const name = useName();
  return (
    <li className="flex items-center gap-3 px-4 py-3">
      <DateStack iso={p.date} />
      <span
        aria-hidden="true"
        className="inline-flex size-10 shrink-0 items-center justify-center rounded-xl bg-owed-50 text-owed-700"
      >
        <ArrowsLeftRightIcon size={20} weight="bold" />
      </span>
      <span className="min-w-0 flex-1 text-sm text-muted">
        {t("group.paymentRow", { from: name(p.from), to: name(p.to) })}
      </span>
      <Money minor={p.amount} currency={p.currency} className="text-sm font-semibold text-muted" />
    </li>
  );
}

export function GroupDetail() {
  const { id } = useParams();
  const { t, i18n } = useTranslation();
  const name = useName();
  const base = groups.find((g) => g.id === id);
  const [tab, setTab] = useState<"expenses" | "balances">("expenses");
  const [simplify, setSimplify] = useState(base?.simplify ?? true);

  if (!base) return <Navigate to="/groups" replace />;
  const group = { ...base, simplify };
  const ledger = groupLedger(group, expenses, payments, ME);
  const members = group.memberIds.map((m) => people[m]!);

  const entries: Entry[] = [
    ...expenses.filter((e) => e.groupId === group.id).map((item) => ({ kind: "expense" as const, item })),
    ...payments.filter((p) => p.groupId === group.id).map((item) => ({ kind: "payment" as const, item })),
  ].sort((a, b) => b.item.date.localeCompare(a.item.date));

  const months = new Map<string, Entry[]>();
  for (const entry of entries) {
    const key = entry.item.date.slice(0, 7);
    months.set(key, [...(months.get(key) ?? []), entry]);
  }

  const currencies = Object.keys(ledger.transfers).sort((a, b) =>
    a === group.currency ? -1 : b === group.currency ? 1 : a.localeCompare(b),
  );
  const totalTransfers = currencies.reduce((n, c) => n + ledger.transfers[c]!.length, 0);
  const totalRaw = currencies.reduce((n, c) => n + ledger.rawCount[c]!, 0);
  const mine = ledger.mine[group.currency] ?? 0;

  return (
    <Screen back="/groups" tabs addExpenseFor={group.id}>
      <div className="flex items-start gap-4 px-1">
        <GroupIcon type={group.type} size="lg" />
        <div className="min-w-0 flex-1">
          <h1 className="truncate text-2xl font-extrabold tracking-tight">{group.name}</h1>
          <p className="text-sm text-muted">
            {t(`groups.types.${group.type}`)} · {t("common.members", { count: members.length })} · {group.currency}
          </p>
          <div className="mt-2.5 flex items-center gap-3">
            <AvatarStack people={members} />
            <button
              type="button"
              className="inline-flex items-center gap-1.5 rounded-full border border-line bg-surface px-3 py-1 text-xs font-bold text-brand-800 hover:border-brand-300"
            >
              <UserPlusIcon size={14} weight="bold" />
              {t("group.invite")}
            </button>
          </div>
        </div>
      </div>

      <Card className="mt-5 flex items-center justify-between px-4 py-3.5">
        <span className={cn("font-semibold first-letter:uppercase", mine > 0 ? "text-owed-700" : mine < 0 ? "text-owe-600" : "text-muted")}>
          {mine === 0 ? t("balance.settled") : t(mine > 0 ? "balance.getBack" : "balance.owe")}
        </span>
        {mine !== 0 && <Money minor={mine} currency={group.currency} tone="auto" className="text-xl font-extrabold" />}
      </Card>

      <div className="mt-5">
        <Segmented
          label={group.name}
          value={tab}
          onChange={setTab}
          options={[
            { value: "expenses", label: t("group.expenses") },
            { value: "balances", label: t("group.balances") },
          ]}
        />
      </div>

      {tab === "expenses" ? (
        [...months].map(([month, items]) => (
          <section key={month} className="mt-5">
            <h2 className="mb-2 px-1 text-sm font-bold text-muted">{formatMonth(`${month}-01`, i18n.language)}</h2>
            <Card className="overflow-hidden">
              <ul className="divide-y divide-line">
                {items.map((entry) =>
                  entry.kind === "expense" ? (
                    <ExpenseRow key={entry.item.id} e={entry.item} />
                  ) : (
                    <PaymentRow key={entry.item.id} p={entry.item} />
                  ),
                )}
              </ul>
            </Card>
          </section>
        ))
      ) : (
        <>
          <Card className="mt-5 p-4">
            <div className="flex items-start gap-3">
              <div className="flex-1">
                <p id="simplify-label" className="font-bold">
                  {t("group.simplify")}
                </p>
                <p className="mt-0.5 text-sm text-muted">{t("group.simplifyHelp")}</p>
              </div>
              <Switch checked={simplify} onChange={setSimplify} label={t("group.simplify")} />
            </div>
            {simplify && totalRaw > totalTransfers && (
              <p className="mt-3 inline-flex items-center gap-1.5 rounded-full bg-saffron-100 px-3 py-1 text-xs font-bold text-saffron-700">
                <SparkleIcon size={14} weight="fill" />
                {t("group.simplifySaved", { before: totalRaw, count: totalTransfers })}
              </p>
            )}
          </Card>

          {totalTransfers === 0 ? (
            <p className="mt-8 text-center text-muted">{t("group.allSettled")}</p>
          ) : (
            currencies.map((cur) => (
              <section key={cur} className="mt-5">
                <h2 className="mb-2 px-1 text-sm font-bold text-muted">
                  {t("group.suggested")} · {cur}
                </h2>
                <Card className="overflow-hidden">
                  <ul className="divide-y divide-line">
                    {ledger.transfers[cur]!.map((tr) => {
                      const involvesMe = tr.from === ME || tr.to === ME;
                      return (
                        <li key={`${tr.from}-${tr.to}`} className="flex items-center gap-3 px-4 py-3">
                          <span className="flex min-w-0 flex-1 items-center gap-2">
                            <Avatar id={tr.from} name={people[tr.from]!.name} size="sm" />
                            <span className="truncate font-semibold">{name(tr.from)}</span>
                            <ArrowRightIcon size={14} weight="bold" className="shrink-0 text-muted" aria-label={t("group.pays")} />
                            <Avatar id={tr.to} name={people[tr.to]!.name} size="sm" />
                            <span className="truncate font-semibold">{name(tr.to)}</span>
                          </span>
                          <span className="flex flex-col items-end gap-1">
                            <Money
                              minor={tr.amount}
                              currency={cur}
                              tone={tr.to === ME ? "owed" : tr.from === ME ? "owe" : undefined}
                              className="font-bold"
                            />
                            {involvesMe && (
                              <Link
                                to={`/groups/${group.id}/settle?from=${tr.from}&to=${tr.to}&amount=${tr.amount}&currency=${cur}`}
                                className="rounded-full bg-brand-800 px-3 py-1 text-xs font-bold text-white hover:bg-brand-700"
                              >
                                {t("group.settle")}
                              </Link>
                            )}
                          </span>
                        </li>
                      );
                    })}
                  </ul>
                </Card>
              </section>
            ))
          )}
        </>
      )}
    </Screen>
  );
}
