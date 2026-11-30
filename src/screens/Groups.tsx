import { CheckCircleIcon, EyeIcon, EyeSlashIcon, PlusIcon } from "@phosphor-icons/react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router";
import { isGroupSettled, isIndividualSplit } from "../../shared/types";
import { EmptyState, LoadError, Loading } from "../components/feedback";
import { GroupRow } from "../components/GroupRow";
import { Card, Screen } from "../components/Screen";
import { useGroups } from "../lib/queries";
import { NewGroupLink } from "./Home";

export function Groups() {
  const { t } = useTranslation();
  const groups = useGroups();
  const [showSettled, setShowSettled] = useState(false);

  // Groups tab displays only actual groups; friends are managed on Home tab
  const allGroups = (groups.data ?? []).filter((g) => !isIndividualSplit(g));
  const hasGroups = allGroups.length > 0;
  const settledGroups = allGroups.filter(isGroupSettled);
  const activeGroups = allGroups.filter((g) => !isGroupSettled(g));

  return (
    <Screen tabs addExpenseFor={hasGroups ? true : undefined}>
      <div className="mb-4 flex items-center justify-between px-1">
        <h1 className="text-2xl font-extrabold tracking-tight">{t("groups.title")}</h1>
        <div className="flex items-center gap-2">
          {settledGroups.length > 0 && activeGroups.length > 0 && (
            <button
              type="button"
              onClick={() => setShowSettled((s) => !s)}
              className="mr-1 inline-flex items-center gap-1 text-xs font-bold text-brand-700 hover:underline dark:text-brand-300"
            >
              {showSettled ? (
                <>
                  <EyeSlashIcon size={14} weight="bold" />
                  {t("home.hideSettled")}
                </>
              ) : (
                <>
                  <EyeIcon size={14} weight="bold" />
                  {t("home.showSettled", { count: settledGroups.length })}
                </>
              )}
            </button>
          )}
          <Link
            to="/groups/new"
            className="inline-flex items-center gap-1.5 rounded-full border border-line bg-surface px-4 py-2 text-sm font-bold text-brand-800 hover:border-brand-300 dark:text-brand-300"
          >
            <PlusIcon size={16} weight="bold" />
            {t("groups.create")}
          </Link>
        </div>
      </div>
      {groups.isPending ? (
        <Loading />
      ) : groups.isError ? (
        <LoadError error={groups.error} onRetry={() => void groups.refetch()} />
      ) : !hasGroups ? (
        <EmptyState title={t("home.emptyTitle")} text={t("home.emptyText")} action={<NewGroupLink />} />
      ) : (
        <Card className="divide-y divide-line overflow-hidden">
          {activeGroups.length > 0 ? (
            <>
              {activeGroups.map((g) => (
                <GroupRow key={g.id} group={g} />
              ))}
              {showSettled &&
                settledGroups.map((g) => (
                  <GroupRow key={g.id} group={g} />
                ))}
              {settledGroups.length > 0 && (
                <button
                  type="button"
                  onClick={() => setShowSettled((s) => !s)}
                  className="flex w-full items-center justify-center gap-1.5 py-3 text-xs font-bold text-muted transition hover:bg-canvas/50 hover:text-ink"
                >
                  {showSettled ? (
                    <>
                      <EyeSlashIcon size={14} weight="bold" />
                      {t("home.hideSettled")}
                    </>
                  ) : (
                    <>
                      <EyeIcon size={14} weight="bold" />
                      {t("home.showSettled", { count: settledGroups.length })}
                    </>
                  )}
                </button>
              )}
            </>
          ) : showSettled ? (
            <>
              {settledGroups.map((g) => (
                <GroupRow key={g.id} group={g} />
              ))}
              <button
                type="button"
                onClick={() => setShowSettled(false)}
                className="flex w-full items-center justify-center gap-1.5 py-3 text-xs font-bold text-muted transition hover:bg-canvas/50 hover:text-ink"
              >
                <EyeSlashIcon size={14} weight="bold" />
                {t("home.hideSettled")}
              </button>
            </>
          ) : (
            <div className="flex flex-col items-center justify-center px-4 py-8 text-center">
              <CheckCircleIcon size={40} weight="duotone" className="text-owed-700 dark:text-owed-300" />
              <p className="mt-2 text-sm font-bold text-ink">{t("home.allGroupsSettledTitle")}</p>
              <p className="mt-0.5 text-xs text-muted">{t("home.allGroupsSettledText")}</p>
              <button
                type="button"
                onClick={() => setShowSettled(true)}
                className="mt-3.5 inline-flex items-center gap-1.5 rounded-full border border-line bg-canvas px-4 py-1.5 text-xs font-bold text-brand-800 transition hover:bg-brand-50 active:scale-95 dark:text-brand-300"
              >
                <EyeIcon size={14} weight="bold" />
                {t("home.showSettled", { count: settledGroups.length })}
              </button>
            </div>
          )}
        </Card>
      )}
    </Screen>
  );
}
