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
import { Navigate, useNavigate, useParams, useSearchParams } from "react-router";
import { formatMoney, minorDigits, parseAmount } from "../../shared/money";
import { Avatar } from "../components/Avatar";
import { Field, inputClass } from "../components/controls";
import { CurrencyPicker } from "../components/CurrencyPicker";
import { Card, PrimaryButton, Screen } from "../components/Screen";
import { cn, firstName } from "../lib/format";
import { ME, groups, people, type PaymentMethod } from "../sample/data";

const METHODS: { value: PaymentMethod; icon: Icon }[] = [
  { value: "cash", icon: MoneyIcon },
  { value: "upi", icon: DeviceMobileIcon },
  { value: "bank", icon: BankIcon },
  { value: "other", icon: DotsThreeIcon },
];

function PersonSelect({ value, onChange, members, label }: { value: string; onChange: (v: string) => void; members: string[]; label: string }) {
  const { t } = useTranslation();
  const name = (id: string) => (id === ME ? t("common.you") : people[id]!.name);
  return (
    <label className="flex items-center gap-3">
      <Avatar id={value} name={people[value]!.name} size="lg" />
      <span className="sr-only">{label}</span>
      <select
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="min-w-0 flex-1 appearance-none rounded-xl bg-transparent py-2 text-lg font-bold text-ink focus:outline-none"
      >
        {members.map((m) => (
          <option key={m} value={m}>
            {name(m)}
          </option>
        ))}
      </select>
    </label>
  );
}

export function SettleUp() {
  const { id } = useParams();
  const [params] = useSearchParams();
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const group = groups.find((g) => g.id === id);

  const members = group?.memberIds ?? [];
  const [from, setFrom] = useState(params.get("from") ?? ME);
  const [to, setTo] = useState(params.get("to") ?? members.find((m) => m !== ME) ?? ME);
  const [currency, setCurrency] = useState(params.get("currency") ?? group?.currency ?? "INR");
  const suggested = Number(params.get("amount") ?? 0);
  const [amountText, setAmountText] = useState(() =>
    suggested > 0 ? (suggested / 10 ** minorDigits(currency)).toFixed(minorDigits(currency)).replace(/\.0+$/, "") : "",
  );
  const [method, setMethod] = useState<PaymentMethod>("upi");
  const [note, setNote] = useState("");

  if (!group || !members.includes(from) || !members.includes(to)) return <Navigate to="/groups" replace />;

  const amount = parseAmount(amountText, currency);
  const valid = amount !== null && from !== to;

  return (
    <Screen
      back={`/groups/${group.id}`}
      action={
        <PrimaryButton disabled={!valid} onClick={() => navigate(-1)}>
          <CheckIcon size={20} weight="bold" />
          {t("settle.record")}
          {amount !== null && <span className="num">· {formatMoney(amount, currency, i18n.language)}</span>}
        </PrimaryButton>
      }
    >
      <h1 className="mb-1 px-1 text-2xl font-extrabold tracking-tight">{t("settle.title")}</h1>
      <p className="mb-4 px-1 text-sm text-muted">{group.name}</p>

      <Card className="relative p-4">
        <PersonSelect value={from} onChange={setFrom} members={members} label={firstName(people[from]!.name)} />
        <div className="my-2 flex items-center gap-3 pl-4">
          <ArrowDownIcon size={22} weight="bold" className="text-saffron-400" />
          <span className="h-px flex-1 bg-line" />
          <button
            type="button"
            onClick={() => {
              setFrom(to);
              setTo(from);
            }}
            aria-label="Swap"
            className="inline-flex size-10 items-center justify-center rounded-full border border-line bg-surface text-brand-800 hover:border-brand-300"
          >
            <ArrowsDownUpIcon size={18} weight="bold" />
          </button>
        </div>
        <PersonSelect value={to} onChange={setTo} members={members} label={firstName(people[to]!.name)} />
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
          <input id="note" value={note} onChange={(e) => setNote(e.target.value)} className={inputClass} />
        </Field>
      </div>

      <p className="mt-5 flex gap-2 px-1 text-sm text-muted">
        <InfoIcon size={18} className="mt-0.5 shrink-0" />
        {t("settle.disclaimer")}
      </p>
    </Screen>
  );
}
