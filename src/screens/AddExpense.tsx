import { CaretRightIcon, CheckIcon, MinusIcon, PlusIcon, TrashIcon } from "@phosphor-icons/react";
import { useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import { Link, Navigate, useNavigate, useParams, useSearchParams } from "react-router";
import { formatMoney, minorDigits, parseAmount } from "../../shared/money";
import { exactSplitIsValid, splitByPercent, splitByWeights, splitEqual } from "../../shared/split";
import { CATEGORIES, type Category, type Expense, type GroupDetail, type SplitMode } from "../../shared/types";
import { Avatar } from "../components/Avatar";
import { Chip, Field, Segmented, inputBase, inputClass } from "../components/controls";
import { CurrencyPicker } from "../components/CurrencyPicker";
import { ErrorNote, Loading } from "../components/feedback";
import { CATEGORY_ICONS, GroupIcon } from "../components/icons";
import { Card, PrimaryButton, Screen } from "../components/Screen";
import { api } from "../lib/api";
import { cn, todayIso } from "../lib/format";
import { useCreateGroup, useDeleteExpense, useGroups, useSaveExpense, useUser } from "../lib/queries";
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
  const [payer, setPayer] = useState(expense?.shares.find((s) => s.paid > 0)?.memberId ?? group.myMemberId);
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
  const canSave = total > 0 && description.trim() !== "" && split.valid && !save.isPending;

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
        shares: members.map((m) => ({ memberId: m, paid: m === payer ? total : 0, owed: split.amounts[m] ?? 0 })),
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
          <Chip key={m.id} selected={payer === m.id} onClick={() => setPayer(m.id)}>
            <Avatar id={m.id} name={m.name} size="sm" />
            {name(m.id)}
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
          {group.members.map(({ id: m, name: fullName }) => {
            const share = split.amounts[m];
            return (
              <li key={m} className="flex items-center gap-3 px-4 py-3">
                <Avatar id={m} name={fullName} />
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

/** /expense/new: Choose between adding in an existing group or splitting with a friend / quick split */
export function NewExpenseRedirect() {
  const { t } = useTranslation();
  const [params, setParams] = useSearchParams();
  const navigate = useNavigate();
  const me = useUser();
  const groups = useGroups();
  const createGroup = useCreateGroup();

  const initialTab = params.get("tab") === "friend" ? "friend" : "group";
  const [tab, setTab] = useState<"group" | "friend">(initialTab);

  // Direct friend / one-time split state
  const [friends, setFriends] = useState<{ id: string; name: string; email: string }[]>([
    { id: "1", name: "", email: "" },
  ]);
  const [currency, setCurrency] = useState(me.currency);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [isCreating, setIsCreating] = useState(false);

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

      const { id: groupId } = await createGroup.mutateAsync({
        name: groupName,
        type: validFriends.length === 1 ? "couple" : "other",
        currency,
      });

      // Add each friend to the group
      for (const friend of validFriends) {
        await api("POST", `/groups/${groupId}/members`, {
          name: friend.name.trim(),
          email: friend.email.trim() || undefined,
        });
      }

      navigate(`/groups/${groupId}/expenses/new`, { replace: true });
    } catch {
      setErrorMsg(t("errors.generic"));
      setIsCreating(false);
    }
  };

  if (groups.isPending) return <Loading />;

  return (
    <Screen back="/">
      <h1 className="mb-2 px-1 text-2xl font-extrabold tracking-tight">{t("expense.title")}</h1>
      <p className="mb-4 px-1 text-sm text-muted">{t("expense.chooseDestination")}</p>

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
            {!groups.data || groups.data.length === 0 ? (
              <p className="p-4 text-center text-sm text-muted">{t("home.emptyTitle")}</p>
            ) : (
              <ul className="divide-y divide-line">
                {groups.data.map((g) => (
                  <li key={g.id}>
                    <button
                      type="button"
                      onClick={() => navigate(`/groups/${g.id}/expenses/new`)}
                      className="flex w-full items-center justify-between px-4 py-3.5 text-left transition hover:bg-canvas/60"
                    >
                      <div className="flex min-w-0 items-center gap-3">
                        <GroupIcon type={g.type} />
                        <div className="truncate">
                          <p className="truncate font-bold text-ink">{g.name}</p>
                          <p className="text-xs text-muted">{t("common.members", { count: g.memberCount })}</p>
                        </div>
                      </div>
                      <CaretRightIcon size={16} className="ml-2 shrink-0 text-muted" />
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </Card>

          <Link
            to="/groups/new"
            className="flex items-center justify-center gap-2 rounded-2xl border border-line bg-surface py-3 text-sm font-bold text-brand-800 hover:border-brand-300"
          >
            <PlusIcon size={18} weight="bold" />
            {t("groups.create")}
          </Link>
        </div>
      ) : (
        <form onSubmit={handleCreateFriendSplit} className="space-y-4">
          <Card className="space-y-4 p-4">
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
