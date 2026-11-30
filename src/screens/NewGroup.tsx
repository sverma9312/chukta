import { CheckIcon } from "@phosphor-icons/react";
import { useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router";
import { GROUP_TYPES, isGroupSettled, type GroupType } from "../../shared/types";
import { Field, inputClass } from "../components/controls";
import { CurrencyPicker } from "../components/CurrencyPicker";
import { ErrorNote } from "../components/feedback";
import { GROUP_ICONS } from "../components/icons";
import { Card, PrimaryButton, Screen } from "../components/Screen";
import { cn } from "../lib/format";
import { useCreateGroup, useGroups, useUser } from "../lib/queries";

export function NewGroup() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const me = useUser();
  const create = useCreateGroup();
  const groupsQuery = useGroups();
  const [name, setName] = useState("");
  const [type, setType] = useState<GroupType>("trip");
  const [currency, setCurrency] = useState(me.currency);
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");

  const existingActive = (groupsQuery.data ?? [])
    .filter((g) => !isGroupSettled(g) && !g.id.startsWith("offline_"))
    .find((g) => g.name.trim().toLowerCase() === name.trim().toLowerCase());

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (existingActive) return;
    create.mutate(
      {
        name: name.trim(),
        type,
        currency,
        startDate: startDate || null,
        endDate: endDate || null,
      },
      { onSuccess: ({ id }) => navigate(`/groups/${id}`, { replace: true }) },
    );
  };

  return (
    <Screen back="/groups">
      <form onSubmit={submit}>
        <h1 className="mb-4 px-1 text-2xl font-extrabold tracking-tight">{t("groups.create")}</h1>

        <Field label={t("groups.name")} htmlFor="name">
          <input
            id="name"
            required
            maxLength={60}
            autoFocus
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder={t("groups.namePlaceholder")}
            className={inputClass}
          />
          {existingActive && (
            <p className="mt-1.5 text-xs font-semibold text-owe-600">
              {t("errors.active_group_name_exists", { name: existingActive.name })}
            </p>
          )}
        </Field>

        <h2 className="mb-2 mt-6 px-1 text-sm font-semibold text-muted">{t("groups.typeLabel")}</h2>
        <div className="grid grid-cols-4 gap-2" role="radiogroup" aria-label={t("groups.typeLabel")}>
          {GROUP_TYPES.map((value) => {
            const Glyph = GROUP_ICONS[value];
            return (
              <button
                key={value}
                type="button"
                role="radio"
                aria-checked={type === value}
                onClick={() => setType(value)}
                className={cn(
                  "flex flex-col items-center gap-1.5 rounded-2xl border px-1 py-3 text-xs font-semibold transition",
                  type === value ? "border-brand-800 bg-brand-50 text-brand-800" : "border-line bg-surface text-muted hover:text-ink",
                )}
              >
                <Glyph size={22} weight={type === value ? "fill" : "duotone"} />
                {t(`groups.types.${value}`)}
              </button>
            );
          })}
        </div>

        <div className="mt-6 grid grid-cols-2 gap-3">
          <Field label={t("groups.startDate")} htmlFor="startDate">
            <input
              id="startDate"
              type="date"
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
              className={inputClass}
            />
          </Field>
          <Field label={t("groups.endDate")} htmlFor="endDate">
            <input
              id="endDate"
              type="date"
              value={endDate}
              min={startDate || undefined}
              onChange={(e) => setEndDate(e.target.value)}
              className={inputClass}
            />
          </Field>
        </div>

        <h2 className="mb-2 mt-6 px-1 text-sm font-semibold text-muted">{t("groups.currencyLabel")}</h2>
        <Card className="overflow-hidden">
          <CurrencyPicker value={currency} onChange={setCurrency} variant="row" label={t("groups.currencyLabel")} />
        </Card>

        <div className="mt-8 space-y-3">
          <ErrorNote error={create.error} />
          <PrimaryButton type="submit" disabled={name.trim() === "" || Boolean(existingActive) || create.isPending}>
            <CheckIcon size={20} weight="bold" />
            {t("groups.createButton")}
          </PrimaryButton>
        </div>
      </form>
    </Screen>
  );
}
