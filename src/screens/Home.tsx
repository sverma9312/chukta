import { EyeIcon, EyeSlashIcon, PlusIcon } from "@phosphor-icons/react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router";
import { formatMoney } from "../../shared/money";
import { isGroupSettled, isIndividualSplit } from "../../shared/types";
import { EmptyState, LoadError, Loading } from "../components/feedback";
import { GroupRow } from "../components/GroupRow";
import { LogoArcs } from "../components/Logo";
import { Card, Screen, SectionTitle } from "../components/Screen";
import { firstName } from "../lib/format";
import { useGroups, useUser } from "../lib/queries";

export function NewGroupLink() {
  const { t } = useTranslation();
  return (
    <Link
      to="/groups/new"
      className="inline-flex h-12 items-center gap-2 rounded-full bg-brand-800 px-6 font-bold text-white hover:bg-brand-700"
    >
      <PlusIcon size={18} weight="bold" />
      {t("groups.create")}
    </Link>
  );
}

export function Home() {
  const { t, i18n } = useTranslation();
  const lang = i18n.language;
  const me = useUser();
  const groups = useGroups();
  const [showSettled, setShowSettled] = useState(false);

  // Totals per currency, split into what I'm owed and what I owe.
  const owed: Record<string, number> = {};
  const owe: Record<string, number> = {};
  for (const g of groups.data ?? []) {
    for (const [cur, v] of Object.entries(g.mine)) {
      if (v > 0) owed[cur] = (owed[cur] ?? 0) + v;
      else owe[cur] = (owe[cur] ?? 0) - v;
    }
  }
  const main = me.currency;
  const mainNet = (owed[main] ?? 0) - (owe[main] ?? 0);
  const others = [...new Set([...Object.keys(owed), ...Object.keys(owe)])]
    .filter((cur) => cur !== main)
    .map((cur) => [cur, (owed[cur] ?? 0) - (owe[cur] ?? 0)] as const)
    .filter(([, v]) => v !== 0);

  const allItems = groups.data ?? [];
  const hasItems = allItems.length > 0;

  const allFriends = allItems.filter(isIndividualSplit);
  const allGroups = allItems.filter((g) => !isIndividualSplit(g));

  const activeFriends = allFriends.filter((g) => !isGroupSettled(g));
  const settledFriends = allFriends.filter(isGroupSettled);

  const activeGroups = allGroups.filter((g) => !isGroupSettled(g));
  const settledGroups = allGroups.filter(isGroupSettled);

  const totalSettled = settledFriends.length + settledGroups.length;

  return (
    <Screen tabs addExpenseFor={hasItems ? true : undefined}>
      <p className="px-1 text-sm font-medium text-muted">{t("home.greeting", { name: firstName(me.name) })}</p>

      <div className="relative mt-3 overflow-hidden rounded-card bg-brand-800 p-5 text-white shadow-float dark:bg-[#232244] dark:border dark:border-[#35335d] dark:shadow-none">
        <LogoArcs className="pointer-events-none absolute -right-14 -top-16 size-56 text-white/[0.045] dark:text-white/[0.02]" />
        <p className="text-sm font-medium text-brand-200 dark:text-muted">
          {mainNet === 0 ? t("home.allSettled") : mainNet > 0 ? t("home.overall") : t("home.overallOwe")}
        </p>
        <p className="num mt-1 text-4xl font-extrabold tracking-tight">{formatMoney(Math.abs(mainNet), main, lang)}</p>

        <div className="mt-5 grid grid-cols-2 gap-3">
          <div className="rounded-2xl bg-white/[0.08] dark:bg-black/30 dark:border dark:border-white/[0.06] px-3.5 py-3">
            <p className="text-xs font-medium text-brand-200 dark:text-muted">{t("home.youAreOwed")}</p>
            <p className="num mt-0.5 text-lg font-bold text-owed-300">{formatMoney(owed[main] ?? 0, main, lang)}</p>
          </div>
          <div className="rounded-2xl bg-white/[0.08] dark:bg-black/30 dark:border dark:border-white/[0.06] px-3.5 py-3">
            <p className="text-xs font-medium text-brand-200 dark:text-muted">{t("home.youOwe")}</p>
            <p className="num mt-0.5 text-lg font-bold text-owe-300">{formatMoney(owe[main] ?? 0, main, lang)}</p>
          </div>
        </div>

        {others.length > 0 && (
          <p className="mt-4 flex flex-wrap items-center gap-2 text-xs text-brand-200 dark:text-muted">
            {t("home.otherCurrencies")}
            {others.map(([cur, v]) => (
              <span
                key={cur}
                className={`num rounded-full bg-white/[0.08] dark:bg-black/30 dark:border dark:border-white/[0.06] px-2.5 py-1 font-bold ${v > 0 ? "text-owed-300" : "text-owe-300"}`}
              >
                {formatMoney(v, cur, lang, { signed: true })}
              </span>
            ))}
          </p>
        )}
      </div>

      {groups.isPending ? (
        <Loading />
      ) : groups.isError ? (
        <LoadError error={groups.error} onRetry={() => void groups.refetch()} />
      ) : !hasItems ? (
        <EmptyState title={t("home.emptyTitle")} text={t("home.emptyText")} action={<NewGroupLink />} />
      ) : (
        <>
          {/* Friends Section */}
          <div className="mt-5">
            <SectionTitle
              aside={
                <Link
                  to="/expense/new?tab=friend"
                  className="inline-flex items-center gap-1 text-xs font-bold text-brand-700 hover:underline dark:text-brand-300"
                >
                  <PlusIcon size={14} weight="bold" />
                  {t("home.splitWithFriend")}
                </Link>
              }
            >
              {t("home.friends")}
            </SectionTitle>

            <Card className="divide-y divide-line overflow-hidden">
              {activeFriends.length > 0 || (showSettled && settledFriends.length > 0) ? (
                <>
                  {activeFriends.map((g) => (
                    <GroupRow key={g.id} group={g} />
                  ))}
                  {showSettled &&
                    settledFriends.map((g) => (
                      <GroupRow key={g.id} group={g} />
                    ))}
                </>
              ) : (
                <div className="flex items-center justify-between p-4 text-xs text-muted">
                  <span>{t("home.friendsEmptyText")}</span>
                  <Link
                    to="/expense/new?tab=friend"
                    className="font-bold text-brand-800 hover:underline dark:text-brand-300 shrink-0 ml-2"
                  >
                    + {t("home.splitWithFriend")}
                  </Link>
                </div>
              )}
            </Card>
          </div>

          {/* Groups Section */}
          <div className="mt-6">
            <SectionTitle
              aside={
                <Link
                  to="/groups/new"
                  className="inline-flex items-center gap-1 text-xs font-bold text-brand-700 hover:underline dark:text-brand-300"
                >
                  <PlusIcon size={14} weight="bold" />
                  {t("groups.create")}
                </Link>
              }
            >
              {t("home.groupsOnly")}
            </SectionTitle>

            <Card className="divide-y divide-line overflow-hidden">
              {activeGroups.length > 0 || (showSettled && settledGroups.length > 0) ? (
                <>
                  {activeGroups.map((g) => (
                    <GroupRow key={g.id} group={g} />
                  ))}
                  {showSettled &&
                    settledGroups.map((g) => (
                      <GroupRow key={g.id} group={g} />
                    ))}
                </>
              ) : (
                <div className="flex items-center justify-between p-4 text-xs text-muted">
                  <span>{t("home.noGroupsText")}</span>
                  <Link
                    to="/groups/new"
                    className="font-bold text-brand-800 hover:underline dark:text-brand-300 shrink-0 ml-2"
                  >
                    + {t("groups.create")}
                  </Link>
                </div>
              )}
            </Card>
          </div>

          {/* Global Settled Toggle */}
          {totalSettled > 0 && (
            <div className="mt-5 flex justify-center">
              <button
                type="button"
                onClick={() => setShowSettled((s) => !s)}
                className="inline-flex items-center gap-1.5 rounded-full border border-line bg-surface px-4 py-2 text-xs font-bold text-muted transition hover:bg-canvas/50 hover:text-ink"
              >
                {showSettled ? (
                  <>
                    <EyeSlashIcon size={14} weight="bold" />
                    {t("home.hideSettled")}
                  </>
                ) : (
                  <>
                    <EyeIcon size={14} weight="bold" />
                    {t("home.showSettled", { count: totalSettled })}
                  </>
                )}
              </button>
            </div>
          )}
        </>
      )}
    </Screen>
  );
}
