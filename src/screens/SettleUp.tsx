import {
  ArrowDownIcon,
  ArrowsDownUpIcon,
  BankIcon,
  CheckIcon,
  DeviceMobileIcon,
  DotsThreeIcon,
  InfoIcon,
  MoneyIcon,
  type Icon,
} from "@phosphor-icons/react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate, useSearchParams } from "react-router";
import { isCurrency } from "../../shared/currencies";
import { formatMoney, parseAmount } from "../../shared/money";
import type { GroupDetail, PaymentMethod } from "../../shared/types";
import { Avatar } from "../components/Avatar";
import { Field, inputClass } from "../components/controls";
import { CurrencyPicker } from "../components/CurrencyPicker";
import { ErrorNote } from "../components/feedback";
import { Card, PrimaryButton, Screen } from "../components/Screen";
import { cn, todayIso } from "../lib/format";
import { useAddSettlement } from "../lib/queries";
import { amountToText } from "./AddExpense";
import { GroupLoader } from "./GroupDetail";

const METHODS: { value: PaymentMethod; icon: Icon }[] = [
  { value: "cash", icon: MoneyIcon },
  { value: "upi", icon: DeviceMobileIcon },
  { value: "bank", icon: BankIcon },
  { value: "other", icon: DotsThreeIcon },
];

function PersonSelect({
  group,
  value,
  onChange,
  label,
}: {
  group: GroupDetail;
  value: string;
  onChange: (v: string) => void;
  label: string;
}) {
  const { t } = useTranslation();
  const current = group.members.find((m) => m.id === value);
  return (
    <label className="flex items-center gap-3">
      <Avatar id={value} name={current?.name ?? "?"} avatar={current?.avatar} size="lg" />
      <span className="sr-only">{label}</span>
      <select
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="min-w-0 flex-1 appearance-none rounded-xl bg-transparent py-2 text-lg font-bold text-ink focus:outline-none"
      >
        {group.members.map((m) => (
          <option key={m.id} value={m.id}>
            {m.id === group.myMemberId ? t("common.you") : m.name}
          </option>
        ))}
      </select>
    </label>
  );
}

function SettleForm({ group }: { group: GroupDetail }) {
  const [params] = useSearchParams();
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const add = useAddSettlement(group.id);
  const backTo = `/groups/${group.id}`;

  // The link from the Balances tab pre-fills who pays whom and how much.
  const memberParam = (key: string) => group.members.find((m) => m.id === params.get(key))?.id;
  const paramCurrency = params.get("currency") ?? "";
  const suggested = Number(params.get("amount"));

  const [from, setFrom] = useState(memberParam("from") ?? group.myMemberId);
  const [to, setTo] = useState(
    () => memberParam("to") ?? group.members.find((m) => m.id !== group.myMemberId)?.id ?? group.myMemberId,
  );
  const [currency, setCurrency] = useState(isCurrency(paramCurrency) ? paramCurrency : group.currency);
  const [amountText, setAmountText] = useState(() =>
    Number.isSafeInteger(suggested) && suggested > 0 ? amountToText(suggested, currency) : "",
  );
  const [method, setMethod] = useState<PaymentMethod>("upi");
  const [note, setNote] = useState("");

  const amount = parseAmount(amountText, currency);
  const valid = amount !== null && from !== to && !add.isPending;

  const submit = () =>
    add.mutate(
      { currency, from, to, amount: amount!, date: todayIso(), method, note: note.trim() || null },
      { onSuccess: () => navigate(backTo, { replace: true }) },
    );

  return (
    <Screen
      back={backTo}
      action={
        <div className="space-y-2">
          <ErrorNote error={add.error} />
          <PrimaryButton disabled={!valid} onClick={submit}>
            <CheckIcon size={20} weight="bold" />
            {t("settle.record")}
            {amount !== null && <span className="num">· {formatMoney(amount, currency, i18n.language)}</span>}
          </PrimaryButton>
        </div>
      }
    >
      <h1 className="mb-1 px-1 text-2xl font-extrabold tracking-tight">{t("settle.title")}</h1>
      <p className="mb-4 px-1 text-sm text-muted">{group.name}</p>

      <Card className="relative p-4">
        <PersonSelect group={group} value={from} onChange={setFrom} label={t("settle.payer")} />
        <div className="my-2 flex items-center gap-3 pl-4">
          <ArrowDownIcon size={22} weight="bold" className="text-saffron-400" />
          <span className="h-px flex-1 bg-line" />
          <button
            type="button"
            onClick={() => {
              setFrom(to);
              setTo(from);
            }}
            aria-label={t("settle.swap")}
            className="inline-flex size-10 items-center justify-center rounded-full border border-line bg-surface text-brand-800 hover:border-brand-300"
          >
            <ArrowsDownUpIcon size={18} weight="bold" />
          </button>
        </div>
        <PersonSelect group={group} value={to} onChange={setTo} label={t("settle.receiver")} />
      </Card>

      <Card className="mt-4 p-4">
        <div className="flex items-center justify-between">
          <label htmlFor="amount" className="text-sm font-semibold text-muted">
            {t("settle.amount")}
          </label>
          <CurrencyPicker value={currency} onChange={setCurrency} />
        </div>
        <input
          id="amount"
          inputMode="decimal"
          autoComplete="off"
          placeholder="0"
          value={amountText}
          onChange={(e) => setAmountText(e.target.value.replace(/[^\d.,]/g, ""))}
          className="num mt-1 w-full bg-transparent text-5xl font-extrabold tracking-tight text-ink placeholder:text-line focus:outline-none"
        />
      </Card>

      <h2 className="mb-2 mt-6 px-1 font-bold">{t("settle.method")}</h2>
      <div className="grid grid-cols-4 gap-2" role="radiogroup" aria-label={t("settle.method")}>
        {METHODS.map(({ value, icon: Glyph }) => (
          <button
            key={value}
            type="button"
            role="radio"
            aria-checked={method === value}
            onClick={() => setMethod(value)}
            className={cn(
              "flex flex-col items-center gap-1.5 rounded-2xl border px-1 py-3 text-xs font-semibold transition",
              method === value ? "border-brand-800 bg-brand-50 text-brand-800" : "border-line bg-surface text-muted hover:text-ink",
            )}
          >
            <Glyph size={22} weight={method === value ? "fill" : "duotone"} />
            {t(`settle.methods.${value}`)}
          </button>
        ))}
      </div>

      <div className="mt-6">
        <Field label={t("settle.note")} htmlFor="note">
          <input id="note" maxLength={200} value={note} onChange={(e) => setNote(e.target.value)} className={inputClass} />
        </Field>
      </div>

      <p className="mt-5 flex gap-2 px-1 text-sm text-muted">
        <InfoIcon size={18} className="mt-0.5 shrink-0" />
        {t("settle.disclaimer")}
      </p>
    </Screen>
  );
}

export function SettleUp() {
  return <GroupLoader back="/groups">{(group) => <SettleForm key={group.id} group={group} />}</GroupLoader>;
}
