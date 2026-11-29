import { PlusIcon } from "@phosphor-icons/react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router";
import { EmptyState, LoadError, Loading } from "../components/feedback";
import { GroupRow } from "../components/GroupRow";
import { Card, Screen } from "../components/Screen";
import { useGroups } from "../lib/queries";
import { NewGroupLink } from "./Home";

export function Groups() {
  const { t } = useTranslation();
  const groups = useGroups();
  const hasGroups = (groups.data?.length ?? 0) > 0;

  return (
    <Screen tabs addExpenseFor={hasGroups ? true : undefined}>
      <div className="mb-4 flex items-center justify-between px-1">
        <h1 className="text-2xl font-extrabold tracking-tight">{t("groups.title")}</h1>
        <Link
          to="/groups/new"
          className="inline-flex items-center gap-1.5 rounded-full border border-line bg-surface px-4 py-2 text-sm font-bold text-brand-800 hover:border-brand-300"
        >
          <PlusIcon size={16} weight="bold" />
          {t("groups.create")}
        </Link>
      </div>
      {groups.isPending ? (
        <Loading />
      ) : groups.isError ? (
        <LoadError error={groups.error} onRetry={() => void groups.refetch()} />
      ) : !hasGroups ? (
        <EmptyState title={t("home.emptyTitle")} text={t("home.emptyText")} action={<NewGroupLink />} />
      ) : (
        <Card className="divide-y divide-line overflow-hidden">
          {groups.data.map((g) => (
            <GroupRow key={g.id} group={g} />
          ))}
        </Card>
      )}
    </Screen>
  );
}
