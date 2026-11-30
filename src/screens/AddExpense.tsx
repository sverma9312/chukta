import {
  CaretRightIcon,
  CheckCircleIcon,
  CheckIcon,
  EyeIcon,
  EyeSlashIcon,
  MinusIcon,
  PlusIcon,
  TrashIcon,
  UsersThreeIcon,
  XIcon,
} from "@phosphor-icons/react";
import { useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import { Link, Navigate, useNavigate, useParams, useSearchParams } from "react-router";
import { formatMoney, minorDigits, parseAmount } from "../../shared/money";
import { exactSplitIsValid, splitByPercent, splitByWeights, splitEqual } from "../../shared/split";
import {
  CATEGORIES,
  isGroupSettled,
  type Category,
  type Expense,
  type FriendSuggestion,
  type GroupDetail,
  type GroupSummary,
  type SplitMode,
} from "../../shared/types";
import { Avatar } from "../components/Avatar";
import { Chip, Field, Segmented, inputBase, inputClass } from "../components/controls";
import { CurrencyPicker } from "../components/CurrencyPicker";
import { ErrorNote, Loading, Sheet } from "../components/feedback";
import { CATEGORY_ICONS, GroupIcon } from "../components/icons";
import { Money } from "../components/Money";
import { Card, PrimaryButton, Screen } from "../components/Screen";
import { ApiError, api, queryClient } from "../lib/api";
import { cn, todayIso } from "../lib/format";
import { isAppOnline, saveOfflineMember } from "../lib/offlineSync";
import { useCreateGroup, useDeleteExpense, useFriends, useGroups, useSaveExpense, useUser } from "../lib/queries";
import { GroupLoader, useMemberName } from "./GroupDetail";

interface Status {
  key:
    | "expense.perPerson"
    | "expense.remaining"
    | "expense.over"
    | "expense.percentLeft"
    | "expense.percentOver"
    | "expense.sharesTotal";
  amount?: number;
  count?: number;
  value?: number;
}

/** Work out each member's share and whether the split is complete. */
function computeSplit(
  mode: SplitMode,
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
    const diff = total - values.reduce((a, b) => a + b, 0);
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

/** Minor units as the plain decimal text a person would type, e.g. 125050 → "1250.5". */
export function amountToText(minor: number, currency: string): string {
  const digits = minorDigits(currency);
  const text = (minor / 10 ** digits).toFixed(digits);
  return digits > 0 ? text.replace(/\.?0+$/, "") : text;
}

function ExpenseForm({ group, expense }: { group: GroupDetail; expense?: Expense }) {
  const { t, i18n } = useTranslation();
  const lang = i18n.language;
  const navigate = useNavigate();
  const groups = useGroups();
  const save = useSaveExpense(group.id, expense?.id);
  const remove = useDeleteExpense(group.id);
  const name = useMemberName(group);
  const members = group.members.map((m) => m.id);
  const backTo = `/groups/${group.id}`;

  // Reopen in the mode it was saved in. Percent and shares need what was typed
  // back then; without it, fall back to the resulting amounts.
  const savedInputs = expense?.splitInputs ?? null;
  const initialMode: SplitMode = !expense
    ? "equal"
    : (expense.splitMode === "percent" || expense.splitMode === "shares") && !savedInputs
      ? "exact"
      : expense.splitMode;
  const [currency, setCurrency] = useState(expense?.currency ?? group.currency);
  const [amountText, setAmountText] = useState(expense ? amountToText(expense.amount, expense.currency) : "");
  const [description, setDescription] = useState(expense?.description ?? "");
  const [category, setCategory] = useState<Category>(expense?.category ?? "general");
  const [date, setDate] = useState(expense?.date ?? todayIso());

  const payersInExpense = expense?.shares.filter((s) => s.paid > 0) ?? [];
  const initialIsMultiple = payersInExpense.length > 1;
  const [isMultiplePayer, setIsMultiplePayer] = useState(initialIsMultiple);
  const [payer, setPayer] = useState(
    payersInExpense.length === 1 ? payersInExpense[0]!.memberId : group.myMemberId,
  );
  const [multiplePaid, setMultiplePaid] = useState<Record<string, string>>(() => {
    if (expense && payersInExpense.length > 0) {
      return Object.fromEntries(
        expense.shares.map((s) => [s.memberId, s.paid > 0 ? amountToText(s.paid, expense.currency) : ""]),
      );
    }
    return {};
  });
  const [payerSheetOpen, setPayerSheetOpen] = useState(false);

  const [mode, setMode] = useState<SplitMode>(initialMode);
  const [included, setIncluded] = useState(
    () => new Set(expense && initialMode === "equal" ? expense.shares.filter((s) => s.owed > 0).map((s) => s.memberId) : members),
  );
  const [exact, setExact] = useState<Record<string, string>>(() =>
    expense && initialMode === "exact"
      ? Object.fromEntries(expense.shares.filter((s) => s.owed > 0).map((s) => [s.memberId, amountToText(s.owed, expense.currency)]))
      : {},
  );
  const [percent, setPercent] = useState<Record<string, string>>(() =>
    initialMode === "percent" ? Object.fromEntries(Object.entries(savedInputs ?? {}).map(([m, v]) => [m, String(v)])) : {},
  );
  const [shares, setShares] = useState<Record<string, number>>(() =>
    Object.fromEntries(members.map((m) => [m, initialMode === "shares" ? (savedInputs?.[m] ?? 0) : 1])),
  );

  const total = parseAmount(amountText, currency) ?? 0;
  const split = computeSplit(mode, total, members, included, exact, percent, shares, currency);

  const sumMultiplePaid = members.reduce(
    (sum, m) => sum + (parseAmount(multiplePaid[m] ?? "", currency) ?? 0),
    0,
  );
  const multiplePaidValid = !isMultiplePayer || (sumMultiplePaid === total && total > 0);

  const canSave = total > 0 && description.trim() !== "" && split.valid && multiplePaidValid && !save.isPending;

  const fmt = (minor: number) => formatMoney(Math.round(minor), currency, lang);
  const st = split.status;
  const statusText = st
    ? t(st.key, { amount: st.amount === undefined ? "" : fmt(st.amount), count: st.count ?? 0, value: st.value ?? 0 })
    : "";
  // Amount and percent splits must add up exactly before saving.
  const statusBad = (mode === "exact" || mode === "percent") && total > 0 && !split.valid;
  const decimals = minorDigits(currency);

  const submit = () =>
    save.mutate(
      {
        description: description.trim(),
        category,
        currency,
        amount: total,
        date,
        splitMode: mode,
        splitInputs:
          mode === "percent"
            ? Object.fromEntries(members.map((m) => [m, Number(percent[m] || 0)]))
            : mode === "shares"
              ? Object.fromEntries(members.map((m) => [m, shares[m] ?? 0]))
              : null,
        shares: members.map((m) => ({
          memberId: m,
          paid: isMultiplePayer
            ? (parseAmount(multiplePaid[m] ?? "", currency) ?? 0)
            : m === payer
              ? total
              : 0,
          owed: split.amounts[m] ?? 0,
        })),
      },
      { onSuccess: () => navigate(backTo, { replace: true }) },
    );

  return (
    <Screen
      back={backTo}
      action={
        <div className="space-y-2">
          <ErrorNote error={save.error ?? remove.error} />
          <PrimaryButton disabled={!canSave} onClick={submit}>
            <CheckIcon size={20} weight="bold" />
            {t("expense.save")}
          </PrimaryButton>
        </div>
      }
    >
      <div className="mb-4 flex items-center justify-between px-1">
        <h1 className="text-2xl font-extrabold tracking-tight">{t(expense ? "expense.editTitle" : "expense.title")}</h1>
        {expense && (
          <button
            type="button"
            aria-label={t("expense.delete")}
            disabled={remove.isPending}
            onClick={() => {
              if (window.confirm(t("expense.deleteConfirm", { what: expense.description }))) {
                remove.mutate(expense.id, { onSuccess: () => navigate(backTo, { replace: true }) });
              }
            }}
            className="inline-flex size-10 items-center justify-center rounded-full text-owe-600 hover:bg-owe-50"
          >
            <TrashIcon size={20} weight="bold" />
          </button>
        )}
      </div>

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
          autoFocus={!expense}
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
            maxLength={120}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder={t("expense.descriptionPlaceholder")}
            className={inputClass}
          />
        </div>

        <p className="mb-2 mt-4 px-1 text-sm font-semibold text-muted">{t("expense.category")}</p>
        <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 [scrollbar-width:none]">
          {CATEGORIES.map((c) => {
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
          <Field
            label={group.type === "couple" || group.type === "other" ? t("expense.splitWithLabel") : t("expense.group")}
            htmlFor="group"
          >
            <select
              id="group"
              value={group.id}
              // Moving an existing expense between groups isn't supported.
              disabled={Boolean(expense)}
              onChange={(e) => {
                if (e.target.value === "__new_friend__") {
                  navigate("/expense/new?tab=friend");
                } else {
                  navigate(`/groups/${e.target.value}/expenses/new`, { replace: true });
                }
              }}
              className={cn(inputClass, "disabled:text-muted")}
            >
              {(groups.data ?? [group]).map((g) => (
                <option key={g.id} value={g.id}>
                  {g.name}
                </option>
              ))}
              {!expense && <option value="__new_friend__">+ {t("expense.splitWithFriend")}</option>}
            </select>
          </Field>
          <Field label={t("expense.date")} htmlFor="date">
            <input id="date" type="date" required value={date} onChange={(e) => e.target.value && setDate(e.target.value)} className={inputClass} />
          </Field>
        </div>
      </Card>

      <h2 className="mb-2 mt-6 px-1 font-bold">{t("expense.paidBy")}</h2>
      <div className="flex flex-wrap gap-2">
        {group.members.map((m) => (
          <Chip
            key={m.id}
            selected={!isMultiplePayer && payer === m.id}
            onClick={() => {
              setIsMultiplePayer(false);
              setPayer(m.id);
            }}
          >
            <Avatar id={m.id} name={m.name} avatar={m.avatar} size="sm" />
            {name(m.id)}
          </Chip>
        ))}
        <Chip
          selected={isMultiplePayer}
          onClick={() => {
            setIsMultiplePayer(true);
            setPayerSheetOpen(true);
          }}
        >
          <UsersThreeIcon size={18} weight={isMultiplePayer ? "bold" : "regular"} />
          {t("expense.multiplePeople")}
        </Chip>
      </div>

      {isMultiplePayer && (
        <div className="mt-3 flex items-center justify-between rounded-2xl border border-line bg-canvas p-3.5">
          <div className="min-w-0 flex-1 text-xs">
            <p className="truncate font-bold text-ink">
              {members.filter((m) => (parseAmount(multiplePaid[m] ?? "", currency) ?? 0) > 0).length > 0
                ? members
                    .filter((m) => (parseAmount(multiplePaid[m] ?? "", currency) ?? 0) > 0)
                    .map((m) => `${name(m)}: ${formatMoney(parseAmount(multiplePaid[m] ?? "", currency) ?? 0, currency, lang)}`)
                    .join(", ")
                : t("expense.noPayersYet")}
            </p>
            {total > 0 && (
              <p className={cn("mt-1 font-semibold", sumMultiplePaid === total ? "text-owed-700" : "text-owe-600")}>
                {sumMultiplePaid === total
                  ? `✓ ${t("expense.totalPaid", { paid: fmt(sumMultiplePaid), total: fmt(total) })}`
                  : sumMultiplePaid < total
                    ? t("expense.paidMismatch", {
                        paid: fmt(sumMultiplePaid),
                        total: fmt(total),
                        diff: fmt(total - sumMultiplePaid),
                      })
                    : t("expense.paidOver", {
                        paid: fmt(sumMultiplePaid),
                        total: fmt(total),
                        diff: fmt(sumMultiplePaid - total),
                      })}
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={() => setPayerSheetOpen(true)}
            className="ml-3 shrink-0 rounded-xl border border-line bg-surface px-3 py-1.5 text-xs font-bold text-brand-800 hover:bg-brand-50"
          >
            {t("common.edit")}
          </button>
        </div>
      )}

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
          {group.members.map(({ id: m, name: fullName, avatar }) => {
            const share = split.amounts[m];
            return (
              <li key={m} className="flex items-center gap-3 px-4 py-3">
                <Avatar id={m} name={fullName} avatar={avatar} />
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
                      aria-label={t("expense.fewer")}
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
                      aria-label={t("expense.more")}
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

      <Sheet open={payerSheetOpen} onClose={() => setPayerSheetOpen(false)} label={t("expense.multiplePaidTitle")}>
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-xl font-extrabold tracking-tight">{t("expense.multiplePaidTitle")}</h2>
          <button
            type="button"
            onClick={() => setPayerSheetOpen(false)}
            aria-label={t("common.close")}
            className="-mr-2 inline-flex size-10 items-center justify-center rounded-full text-muted hover:bg-line/60"
          >
            <XIcon size={20} weight="bold" />
          </button>
        </div>
        <p className="mb-4 text-sm text-muted">{t("expense.multiplePaidSubtitle")}</p>
        <Card className="divide-y divide-line overflow-hidden">
          {group.members.map((m) => (
            <div key={m.id} className="flex items-center gap-3 p-3.5">
              <Avatar id={m.id} name={m.name} avatar={m.avatar} size="sm" />
              <span className="min-w-0 flex-1 truncate font-semibold">{name(m.id)}</span>
              <div className="flex w-36 items-center rounded-xl border border-line bg-surface px-3 py-1.5 focus-within:border-brand-800">
                <input
                  type="text"
                  inputMode="decimal"
                  placeholder="0"
                  value={multiplePaid[m.id] ?? ""}
                  onChange={(e) => {
                    const next = e.target.value.replace(/[^0-9.]/g, "");
                    setMultiplePaid((prev) => ({ ...prev, [m.id]: next }));
                  }}
                  className="w-full bg-transparent text-right font-bold text-ink focus:outline-none"
                />
              </div>
            </div>
          ))}
        </Card>
        <div className="mt-4 space-y-3">
          <div className="flex items-center justify-between px-1 text-sm font-semibold">
            <span className="text-muted">
              {t("expense.totalPaid", { paid: fmt(sumMultiplePaid), total: total > 0 ? fmt(total) : "–" })}
            </span>
            {sumMultiplePaid === total && total > 0 && <span className="text-xs font-bold text-owed-700">✓ Matches</span>}
            {sumMultiplePaid !== total && total > 0 && (
              <span className="text-xs font-bold text-owe-600">
                {sumMultiplePaid < total ? `${fmt(total - sumMultiplePaid)} left` : `${fmt(sumMultiplePaid - total)} over`}
              </span>
            )}
          </div>
          {total !== sumMultiplePaid && sumMultiplePaid > 0 && (
            <button
              type="button"
              onClick={() => setAmountText(amountToText(sumMultiplePaid, currency))}
              className="w-full rounded-2xl border border-brand-200 bg-brand-50 py-2.5 text-xs font-bold text-brand-800 hover:bg-brand-100"
            >
              {t("expense.useAsTotal", { amount: fmt(sumMultiplePaid) })}
            </button>
          )}
          <PrimaryButton
            type="button"
            onClick={() => {
              if (total === 0 && sumMultiplePaid > 0) {
                setAmountText(amountToText(sumMultiplePaid, currency));
              }
              setPayerSheetOpen(false);
            }}
          >
            <CheckIcon size={20} weight="bold" />
            {t("common.done")}
          </PrimaryButton>
        </div>
      </Sheet>
    </Screen>
  );
}

/** /groups/:id/expenses/new and /groups/:id/expenses/:expenseId */
export function ExpenseScreen() {
  const { expenseId } = useParams();
  return (
    <GroupLoader back="/groups">
      {(group) => {
        const expense = expenseId ? group.expenses.find((e) => e.id === expenseId) : undefined;
        // The expense was deleted, perhaps by someone else.
        if (expenseId && !expense) return <Navigate to={`/groups/${group.id}`} replace />;
        return <ExpenseForm key={`${group.id}:${expenseId ?? "new"}`} group={group} expense={expense} />;
      }}
    </GroupLoader>
  );
}

function DestinationGroupRow({
  group,
  isSettled,
  onClick,
}: {
  group: GroupSummary;
  isSettled?: boolean;
  onClick: () => void;
}) {
  const { t } = useTranslation();
  const lines = Object.entries(group.mine).sort(([a], [b]) =>
    a === group.currency ? -1 : b === group.currency ? 1 : a.localeCompare(b),
  );

  return (
    <li>
      <button
        type="button"
        onClick={onClick}
        className="flex w-full items-center justify-between px-4 py-3.5 text-left transition hover:bg-canvas/60"
      >
        <div className="flex min-w-0 items-center gap-3">
          <GroupIcon type={group.type} />
          <div className="truncate">
            <p className="truncate font-bold text-ink">{group.name}</p>
            <p className="text-xs text-muted">{t("common.members", { count: group.memberCount })}</p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          {isSettled || ((group.settlementCount ?? 0) > 0 && lines.length === 0) ? (
            <span className="text-xs font-semibold text-muted">{t("balance.settled")}</span>
          ) : lines.length === 0 ? (
            <span className="text-xs font-semibold text-muted">{t("balance.noExpenses")}</span>
          ) : (
            <div className="text-right text-xs">
              {lines.map(([cur, v]) => (
                <div key={cur}>
                  <span className={v > 0 ? "block text-[10px] text-owed-700" : "block text-[10px] text-owe-600"}>
                    {t(v > 0 ? "balance.getBack" : "balance.owe")}
                  </span>
                  <Money minor={Math.abs(v)} currency={cur} tone={v > 0 ? "owed" : "owe"} className="font-bold" />
                </div>
              ))}
            </div>
          )}
          <CaretRightIcon size={16} className="ml-1 shrink-0 text-muted" />
        </div>
      </button>
    </li>
  );
}

/** /expense/new: Choose between adding in an existing group or splitting with a friend / quick split */
export function NewExpenseRedirect() {
  const { t } = useTranslation();
  const [params, setParams] = useSearchParams();
  const navigate = useNavigate();
  const me = useUser();
  const groups = useGroups();
  const createGroup = useCreateGroup();
  const friendsQuery = useFriends();
  const [showSettled, setShowSettled] = useState(false);

  const initialTab = params.get("tab") === "friend" ? "friend" : "group";
  const [tab, setTab] = useState<"group" | "friend">(initialTab);

  // Direct friend / one-time split state
  const [friends, setFriends] = useState<{ id: string; name: string; email: string }[]>([
    { id: "1", name: "", email: "" },
  ]);
  const [currency, setCurrency] = useState(me.currency);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [isCreating, setIsCreating] = useState(false);

  const allGroups = groups.data ?? [];
  const settledGroups = allGroups.filter(isGroupSettled);
  const activeGroups = allGroups.filter((g) => !isGroupSettled(g));

  const selectedNames = new Set(friends.map((f) => f.name.toLowerCase().trim()).filter(Boolean));
  const selectedEmails = new Set(friends.map((f) => f.email.toLowerCase().trim()).filter(Boolean));

  const suggestions = (friendsQuery.data ?? []).filter((s) => {
    if (selectedNames.has(s.name.toLowerCase().trim())) return false;
    if (s.email && selectedEmails.has(s.email.toLowerCase().trim())) return false;
    return true;
  });

  const handlePickSuggestion = (s: FriendSuggestion) => {
    const emptyRow = friends.find((f) => f.name.trim() === "");
    if (emptyRow) {
      setFriends((prev) =>
        prev.map((f) => (f.id === emptyRow.id ? { ...f, name: s.name, email: s.email ?? "" } : f)),
      );
    } else {
      setFriends((prev) => [...prev, { id: String(Date.now()), name: s.name, email: s.email ?? "" }]);
    }
  };

  const addFriendRow = () => {
    setFriends((prev) => [...prev, { id: String(Date.now()), name: "", email: "" }]);
  };

  const removeFriendRow = (id: string) => {
    if (friends.length <= 1) return;
    setFriends((prev) => prev.filter((f) => f.id !== id));
  };

  const updateFriend = (id: string, field: "name" | "email", val: string) => {
    setFriends((prev) => prev.map((f) => (f.id === id ? { ...f, [field]: val } : f)));
  };

  const handleCreateFriendSplit = async (e: FormEvent) => {
    e.preventDefault();
    const validFriends = friends.filter((f) => f.name.trim() !== "");
    if (validFriends.length === 0) {
      setErrorMsg(t("errors.invalid_input"));
      return;
    }
    setErrorMsg(null);
    setIsCreating(true);

    try {
      // Determine group name
      const groupName =
        validFriends.length === 1
          ? validFriends[0]!.name.trim()
          : validFriends.map((f) => f.name.trim()).join(", ");

      // If an active (unsettled) group with this friend/name already exists, reuse it directly!
      const existingActiveGroup = activeGroups.find(
        (g) => g.name.trim().toLowerCase() === groupName.toLowerCase(),
      );

      if (existingActiveGroup) {
        navigate(`/groups/${existingActiveGroup.id}/expenses/new`, { replace: true });
        return;
      }

      const { id: groupId } = await createGroup.mutateAsync({
        name: groupName,
        type: "individual",
        currency,
      });

      // Add each friend to the group
      for (const friend of validFriends) {
        if (groupId.startsWith("offline_") || !isAppOnline()) {
          await saveOfflineMember(queryClient, groupId, friend.name, friend.email);
        } else {
          try {
            await api("POST", `/groups/${groupId}/members`, {
              name: friend.name.trim(),
              email: friend.email.trim() || undefined,
            });
          } catch (err) {
            if (err instanceof ApiError && err.status === 0) {
              await saveOfflineMember(queryClient, groupId, friend.name, friend.email);
            } else {
              throw err;
            }
          }
        }
      }

      navigate(`/groups/${groupId}/expenses/new`, { replace: true });
    } catch (err: unknown) {
      if (err instanceof ApiError) {
        const key = `errors.${err.code}`;
        setErrorMsg(t(key as "errors.generic", (err.data ?? {}) as Record<string, string | number>));
      } else {
        setErrorMsg(t("errors.generic"));
      }
      setIsCreating(false);
    }
  };

  if (groups.isPending) return <Loading />;

  return (
    <Screen back="/">
      <h1 className="mb-2 px-1 text-2xl font-extrabold tracking-tight">{t("expense.title")}</h1>
      <div className="mb-4 flex items-center justify-between px-1">
        <p className="text-sm text-muted">{t("expense.chooseDestination")}</p>
        {tab === "group" && settledGroups.length > 0 && activeGroups.length > 0 && (
          <button
            type="button"
            onClick={() => setShowSettled((s) => !s)}
            className="inline-flex items-center gap-1 text-xs font-bold text-brand-700 hover:underline dark:text-brand-300"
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
      </div>

      <div className="mb-5">
        <Segmented
          label={t("expense.title")}
          value={tab}
          onChange={(v) => {
            setTab(v);
            setParams(v === "friend" ? { tab: "friend" } : {});
          }}
          options={[
            { value: "group", label: t("expense.inGroup") },
            { value: "friend", label: t("expense.directFriend") },
          ]}
        />
      </div>

      {tab === "group" ? (
        <div className="space-y-4">
          <Card className="overflow-hidden">
            {allGroups.length === 0 ? (
              <p className="p-4 text-center text-sm text-muted">{t("home.emptyTitle")}</p>
            ) : activeGroups.length > 0 ? (
              <>
                <ul className="divide-y divide-line">
                  {activeGroups.map((g) => (
                    <DestinationGroupRow
                      key={g.id}
                      group={g}
                      onClick={() => navigate(`/groups/${g.id}/expenses/new`)}
                    />
                  ))}
                  {showSettled &&
                    settledGroups.map((g) => (
                      <DestinationGroupRow
                        key={g.id}
                        group={g}
                        isSettled
                        onClick={() => navigate(`/groups/${g.id}/expenses/new`)}
                      />
                    ))}
                </ul>
                {settledGroups.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setShowSettled((s) => !s)}
                    className="flex w-full items-center justify-center gap-1.5 border-t border-line py-3 text-xs font-bold text-muted transition hover:bg-canvas/50 hover:text-ink"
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
                <ul className="divide-y divide-line">
                  {settledGroups.map((g) => (
                    <DestinationGroupRow
                      key={g.id}
                      group={g}
                      isSettled
                      onClick={() => navigate(`/groups/${g.id}/expenses/new`)}
                    />
                  ))}
                </ul>
                <button
                  type="button"
                  onClick={() => setShowSettled(false)}
                  className="flex w-full items-center justify-center gap-1.5 border-t border-line py-3 text-xs font-bold text-muted transition hover:bg-canvas/50 hover:text-ink"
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

          <Link
            to="/groups/new"
            className="flex items-center justify-center gap-2 rounded-2xl border border-line bg-surface py-3 text-sm font-bold text-brand-800 hover:border-brand-300 dark:text-brand-300"
          >
            <PlusIcon size={18} weight="bold" />
            {t("groups.create")}
          </Link>
        </div>
      ) : (
        <form onSubmit={handleCreateFriendSplit} className="space-y-4">
          <Card className="space-y-4 p-4">
            {suggestions.length > 0 && (
              <div>
                <p className="mb-1.5 text-xs font-semibold text-muted">{t("common.suggestions")}</p>
                <div className="flex gap-1.5 overflow-x-auto pb-1 scrollbar-none">
                  {suggestions.map((s, idx) => (
                    <button
                      key={s.email ?? s.name + idx}
                      type="button"
                      onClick={() => handlePickSuggestion(s)}
                      className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-line bg-canvas/60 px-2.5 py-1 text-xs font-medium text-foreground hover:border-brand-400 hover:bg-brand-50 hover:text-brand-800 transition active:scale-95 dark:hover:bg-brand-900/30 dark:hover:text-brand-300"
                    >
                      <Avatar id={s.userId ?? s.name} name={s.name} avatar={s.avatar} size="xs" />
                      <span className="truncate max-w-[120px]">{s.name}</span>
                    </button>
                  ))}
                </div>
              </div>
            )}

            <div className="space-y-3">
              {friends.map((f, idx) => (
                <div key={f.id} className="relative rounded-2xl border border-line bg-canvas/40 p-3">
                  <div className="mb-2 flex items-center justify-between">
                    <span className="text-xs font-bold text-brand-800">
                      {friends.length === 1 ? t("expense.friendName") : `${t("group.people")} #${idx + 1}`}
                    </span>
                    {friends.length > 1 && (
                      <button
                        type="button"
                        onClick={() => removeFriendRow(f.id)}
                        className="p-1 text-muted hover:text-owe-600"
                        aria-label="Remove"
                      >
                        <TrashIcon size={16} />
                      </button>
                    )}
                  </div>
                  <div className="grid grid-cols-1 gap-2">
                    <input
                      required
                      maxLength={60}
                      value={f.name}
                      onChange={(e) => updateFriend(f.id, "name", e.target.value)}
                      placeholder={t("group.namePlaceholder")}
                      className={inputClass}
                      autoFocus={idx === 0}
                    />
                    <input
                      type="email"
                      value={f.email}
                      onChange={(e) => updateFriend(f.id, "email", e.target.value)}
                      placeholder={t("group.emailPlaceholder")}
                      className={inputClass}
                    />
                  </div>
                </div>
              ))}
            </div>

            <button
              type="button"
              onClick={addFriendRow}
              className="inline-flex items-center gap-1.5 text-xs font-bold text-brand-800 hover:text-brand-900"
            >
              <PlusIcon size={14} weight="bold" />
              {t("expense.addAnotherFriend")}
            </button>

            <div>
              <p className="mb-2 text-xs font-semibold text-muted">{t("expense.currency")}</p>
              <CurrencyPicker value={currency} onChange={setCurrency} variant="row" label={t("expense.currency")} />
            </div>
          </Card>

          {errorMsg && (
            <p role="alert" className="rounded-xl bg-owe-50 px-3.5 py-2.5 text-sm font-medium text-owe-600">
              {errorMsg}
            </p>
          )}

          <PrimaryButton type="submit" disabled={isCreating || friends.every((f) => f.name.trim() === "")}>
            <CheckIcon size={20} weight="bold" />
            {isCreating ? t("common.loading") : t("expense.continueToExpense")}
          </PrimaryButton>
        </form>
      )}
    </Screen>
  );
}
