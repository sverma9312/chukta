import { PlusIcon } from "@phosphor-icons/react";
import { useTranslation } from "react-i18next";
import { GroupRow } from "../components/GroupRow";
import { Card, Screen } from "../components/Screen";
import { groupLedger } from "../lib/ledger";
import { ME, expenses, groups, payments } from "../sample/data";

export function Groups() {
  const { t } = useTranslation();
  return (
    <Screen tabs addExpenseFor>
      <div className="mb-4 flex items-center justify-between px-1">
        <h1 className="text-2xl font-extrabold tracking-tight">{t("groups.title")}</h1>
        <button
          type="button"
          className="inline-flex items-center gap-1.5 rounded-full border border-line bg-surface px-4 py-2 text-sm font-bold text-brand-800 hover:border-brand-300"
        >
          <PlusIcon size={16} weight="bold" />
          {t("groups.create")}
        </button>
      </div>
      <Card className="divide-y divide-line overflow-hidden">
        {groups.map((g) => (
          <GroupRow key={g.id} group={g} mine={groupLedger(g, expenses, payments, ME).mine} />
        ))}
      </Card>
    </Screen>
  );
}
