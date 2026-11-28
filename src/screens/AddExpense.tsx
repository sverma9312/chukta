import { CheckIcon, MinusIcon, PlusIcon } from "@phosphor-icons/react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate, useSearchParams } from "react-router";
import { formatMoney, minorDigits, parseAmount } from "../../shared/money";
import { exactSplitIsValid, splitByPercent, splitByWeights, splitEqual } from "../../shared/split";
import { Avatar } from "../components/Avatar";
import { Chip, Field, Segmented, inputBase, inputClass } from "../components/controls";
import { CurrencyPicker } from "../components/CurrencyPicker";
import { CATEGORY_ICONS } from "../components/icons";
import { Card, PrimaryButton, Screen } from "../components/Screen";
import { cn, firstName } from "../lib/format";
import { ME, groups, people, type Category } from "../sample/data";

type Mode = "equal" | "exact" | "percent" | "shares";

function todayIso(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

interface Status {
  key: "expense.perPerson" | "expense.remaining" | "expense.over" | "expense.percentLeft" | "expense.percentOver" | "expense.sharesTotal";
  amount?: number;
  count?: number;
  value?: number;
}

/** Work out each member's share and whether the split is complete. */
function computeSplit(
  mode: Mode,
  total: number,
  members: string[],
  included: Set<string>,
  exact: Record<string, string>,
  percent: Record<string, string>,
  shares: Record<string, number>,
  currency: string,
): { amounts: Record<string, number>; status: Status | null; valid: boolean } {
  const amounts: Record<string, number> = {};
  if (mode === "equal") {
    const list = members.filter((m) => included.has(m));
    if (list.length === 0 || total === 0) return { amounts, status: null, valid: false };
    splitEqual(total, list.length).forEach((v, i) => (amounts[list[i]!] = v));
    return { amounts, status: { key: "expense.perPerson", amount: total / list.length }, valid: true };
  }
  if (mode === "exact") {
    const values = members.map((m) => (exact[m] ? (parseAmount(exact[m], currency) ?? 0) : 0));
    members.forEach((m, i) => (amounts[m] = values[i]!));
    const sum = values.reduce((a, b) => a + b, 0);
    const diff = total - sum;
    return {
      amounts,
      status: diff >= 0 ? { key: "expense.remaining", amount: diff } : { key: "expense.over", amount: -diff },
      valid: total > 0 && exactSplitIsValid(total, values),
    };
  }
  if (mode === "percent") {
    const values = members.map((m) => Number(percent[m] || 0));
    const sumBps = values.reduce((a, p) => a + Math.round(p * 100), 0);
    const left = (10_000 - sumBps) / 100;
    const ok = sumBps === 10_000 && values.every((v) => v >= 0) && total > 0;
    if (ok) splitByPercent(total, values).forEach((v, i) => (amounts[members[i]!] = v));
    return {
      amounts,
      status: left >= 0 ? { key: "expense.percentLeft", value: left } : { key: "expense.percentOver", value: -left },
      valid: ok,
    };
  }
  const weights = members.map((m) => shares[m] ?? 0);
  const count = weights.reduce((a, b) => a + b, 0);
  if (count > 0 && total > 0) splitByWeights(total, weights).forEach((v, i) => (amounts[members[i]!] = v));
  return { amounts, status: { key: "expense.sharesTotal", count }, valid: count > 0 && total > 0 };
}

export function AddExpense() {
  const { t, i18n } = useTranslation();
  const lang = i18n.language;
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const initial = groups.find((g) => g.id === params.get("group")) ?? groups[0]!;

  const [groupId, setGroupId] = useState(initial.id);
  const group = groups.find((g) => g.id === groupId)!;
  const members = group.memberIds;

  const [currency, setCurrency] = useState(initial.currency);
  const [amountText, setAmountText] = useState("");
  const [description, setDescription] = useState("");
  const [category, setCategory] = useState<Category>("general");
  const [date, setDate] = useState(todayIso());
  const [payer, setPayer] = useState(ME);
  const [mode, setMode] = useState<Mode>("equal");
  const [included, setIncluded] = useState(() => new Set(members));
  const [exact, setExact] = useState<Record<string, string>>({});
  const [percent, setPercent] = useState<Record<string, string>>({});
  const [shares, setShares] = useState<Record<string, number>>(() => Object.fromEntries(members.map((m) => [m, 1])));

  const changeGroup = (id: string) => {
    const g = groups.find((x) => x.id === id)!;
    setGroupId(id);
    setCurrency(g.currency);
    setPayer(ME);
    setIncluded(new Set(g.memberIds));
    setExact({});
    setPercent({});
    setShares(Object.fromEntries(g.memberIds.map((m) => [m, 1])));
  };

  const total = parseAmount(amountText, currency) ?? 0;
  const split = computeSplit(mode, total, members, included, exact, percent, shares, currency);
  const canSave = total > 0 && description.trim() !== "" && split.valid;

  const fmt = (minor: number) => formatMoney(Math.round(minor), currency, lang);
  const st = split.status;
  const statusText = st
    ? t(st.key, { amount: st.amount === undefined ? "" : fmt(st.amount), count: st.count ?? 0, value: st.value ?? 0 })
    : "";
  // Amount and percent splits must add up exactly before saving.
  const statusBad = (mode === "exact" || mode === "percent") && total > 0 && !split.valid;
  const name = (id: string) => (id === ME ? t("common.you") : firstName(people[id]!.name));
  const decimals = minorDigits(currency);

  return (
    <Screen
      back={`/groups/${groupId}`}
      action={
        <PrimaryButton disabled={!canSave} onClick={() => navigate(-1)}>
          <CheckIcon size={20} weight="bold" />
          {t("expense.save")}
        </PrimaryButton>
      }
    >
      <h1 className="mb-4 px-1 text-2xl font-extrabold tracking-tight">{t("expense.title")}</h1>

      <Card className="p-4">
        <div className="flex items-center justify-between">
          <label htmlFor="amount" className="text-sm font-semibold text-muted">
            {t("expense.amount")}
          </label>
          <CurrencyPicker value={currency} onChange={setCurrency} />
        </div>
        <input
          id="amount"
          inputMode={decimals > 0 ? "decimal" : "numeric"}
          autoComplete="off"
          placeholder="0"
          value={amountText}
          onChange={(e) => setAmountText(e.target.value.replace(/[^\d.,]/g, ""))}
          className="num mt-1 w-full bg-transparent text-5xl font-extrabold tracking-tight text-ink placeholder:text-line focus:outline-none"
        />

        <div className="mt-4">
          <label htmlFor="description" className="sr-only">
            {t("expense.description")}
          </label>
          <input
            id="description"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder={t("expense.descriptionPlaceholder")}
            className={inputClass}
          />
        </div>

        <p className="mb-2 mt-4 px-1 text-sm font-semibold text-muted">{t("expense.category")}</p>
        <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 [scrollbar-width:none]">
          {(Object.keys(CATEGORY_ICONS) as Category[]).map((c) => {
            const Glyph = CATEGORY_ICONS[c];
            const selected = c === category;
            return (
              <button
                key={c}
                type="button"
                aria-pressed={selected}
                onClick={() => setCategory(c)}
                className={cn(
                  "flex w-20 shrink-0 flex-col items-center gap-1.5 rounded-2xl border px-1 py-2.5 text-[11px] font-semibold leading-tight transition",
                  selected ? "border-brand-800 bg-brand-50 text-brand-800" : "border-line text-muted hover:text-ink",
                )}
              >
                <Glyph size={22} weight={selected ? "fill" : "duotone"} />
                <span className="text-center">{t(`categories.${c}`)}</span>
              </button>
            );
          })}
        </div>

        <div className="mt-4 grid grid-cols-2 gap-3">
          <Field label={t("expense.group")} htmlFor="group">
            <select id="group" value={groupId} onChange={(e) => changeGroup(e.target.value)} className={inputClass}>
              {groups.map((g) => (
                <option key={g.id} value={g.id}>
                  {g.name}
                </option>
              ))}
            </select>
          </Field>
          <Field label={t("expense.date")} htmlFor="date">
            <input id="date" type="date" value={date} onChange={(e) => setDate(e.target.value)} className={inputClass} />
          </Field>
        </div>
      </Card>

      <h2 className="mb-2 mt-6 px-1 font-bold">{t("expense.paidBy")}</h2>
      <div className="flex flex-wrap gap-2">
        {members.map((m) => (
          <Chip key={m} selected={payer === m} onClick={() => setPayer(m)}>
            <Avatar id={m} name={people[m]!.name} size="sm" />
            {name(m)}
          </Chip>
        ))}
      </div>

      <h2 className="mb-2 mt-6 px-1 font-bold">{t("expense.splitHow")}</h2>
      <Segmented
        label={t("expense.splitHow")}
        value={mode}
        onChange={setMode}
        options={(["equal", "exact", "percent", "shares"] as const).map((m) => ({
          value: m,
          label: t(`expense.modes.${m}`),
        }))}
      />

      <Card className="mt-3 overflow-hidden">
        <ul className="divide-y divide-line">
          {members.map((m) => {
            const share = split.amounts[m];
            return (
              <li key={m} className="flex items-center gap-3 px-4 py-3">
                <Avatar id={m} name={people[m]!.name} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-semibold">{name(m)}</span>
                  {mode !== "exact" && (
                    <span className="num block text-sm text-muted">{share !== undefined && total > 0 ? fmt(share) : "–"}</span>
                  )}
                </span>

                {mode === "equal" && (
                  <input
                    type="checkbox"
                    aria-label={t("expense.shareOf", { name: name(m) })}
                    checked={included.has(m)}
                    onChange={(e) => {
                      const next = new Set(included);
                      if (e.target.checked) next.add(m);
                      else next.delete(m);
                      setIncluded(next);
                    }}
                    className="size-6 accent-brand-800"
                  />
                )}
                {mode === "exact" && (
                  <input
                    inputMode="decimal"
                    aria-label={t("expense.shareOf", { name: name(m) })}
                    placeholder="0"
                    value={exact[m] ?? ""}
                    onChange={(e) => setExact({ ...exact, [m]: e.target.value.replace(/[^\d.]/g, "") })}
                    className={cn(inputBase, "num w-28 text-right")}
                  />
                )}
                {mode === "percent" && (
                  <span className="relative">
                    <input
                      inputMode="decimal"
                      aria-label={t("expense.shareOf", { name: name(m) })}
                      placeholder="0"
                      value={percent[m] ?? ""}
                      onChange={(e) => setPercent({ ...percent, [m]: e.target.value.replace(/[^\d.]/g, "") })}
                      className={cn(inputBase, "num w-24 pr-8 text-right")}
                    />
                    <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-muted">%</span>
                  </span>
                )}
                {mode === "shares" && (
                  <span className="flex items-center gap-1">
                    <button
                      type="button"
                      aria-label="−"
                      onClick={() => setShares({ ...shares, [m]: Math.max(0, (shares[m] ?? 0) - 1) })}
                      className="inline-flex size-9 items-center justify-center rounded-full border border-line hover:bg-canvas"
                    >
                      <MinusIcon size={16} weight="bold" />
                    </button>
                    <span className="num w-8 text-center text-lg font-bold" aria-live="polite">
                      {shares[m] ?? 0}
                    </span>
                    <button
                      type="button"
                      aria-label="+"
                      onClick={() => setShares({ ...shares, [m]: (shares[m] ?? 0) + 1 })}
                      className="inline-flex size-9 items-center justify-center rounded-full border border-line hover:bg-canvas"
                    >
                      <PlusIcon size={16} weight="bold" />
                    </button>
                  </span>
                )}
              </li>
            );
          })}
        </ul>
        {statusText && total > 0 && (
          <p
            aria-live="polite"
            className={cn(
              "num border-t border-line px-4 py-3 text-sm font-semibold",
              statusBad ? "bg-owe-50 text-owe-600" : "bg-canvas text-muted",
            )}
          >
            {statusText}
          </p>
        )}
      </Card>
    </Screen>
  );
}
