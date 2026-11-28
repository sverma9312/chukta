import { SignOutIcon } from "@phosphor-icons/react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router";
import { DEFAULT_CURRENCY } from "../../shared/currencies";
import { Avatar } from "../components/Avatar";
import { Switch } from "../components/controls";
import { CurrencyPicker } from "../components/CurrencyPicker";
import { LanguageToggle } from "../components/LanguageToggle";
import { Card, Screen, SectionTitle } from "../components/Screen";
import { ME, people } from "../sample/data";

export function Account() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const me = people[ME]!;
  const [currency, setCurrency] = useState(DEFAULT_CURRENCY);
  const [notif, setNotif] = useState({ group: true, expense: true, payment: true });

  return (
    <Screen tabs>
      <h1 className="mb-4 px-1 text-2xl font-extrabold tracking-tight">{t("account.title")}</h1>

      <Card className="flex items-center gap-4 p-4">
        <Avatar id={me.id} name={me.name} size="lg" />
        <div className="min-w-0">
          <p className="truncate text-lg font-bold">{me.name}</p>
          <p className="truncate text-sm text-muted">aarav@example.com</p>
        </div>
      </Card>

      <SectionTitle>{t("account.language")}</SectionTitle>
      <LanguageToggle size="lg" />

      <SectionTitle>{t("account.currency")}</SectionTitle>
      <Card className="overflow-hidden">
        <CurrencyPicker value={currency} onChange={setCurrency} variant="row" />
      </Card>

      <SectionTitle>{t("account.notifications")}</SectionTitle>
      <Card className="divide-y divide-line">
        {(["group", "expense", "payment"] as const).map((key) => (
          <div key={key} className="flex items-center justify-between gap-4 px-4 py-3.5">
            <span className="font-medium">{t(`account.notif.${key}`)}</span>
            <Switch
              checked={notif[key]}
              onChange={(v) => setNotif({ ...notif, [key]: v })}
              label={t(`account.notif.${key}`)}
            />
          </div>
        ))}
      </Card>

      <button
        type="button"
        onClick={() => navigate("/login")}
        className="mt-7 flex w-full items-center justify-center gap-2 rounded-2xl border border-line bg-surface py-3.5 font-bold text-owe-600 hover:bg-owe-50"
      >
        <SignOutIcon size={20} weight="bold" />
        {t("account.signOut")}
      </button>

      <p className="mt-6 text-center text-xs text-muted">{t("account.free")}</p>
    </Screen>
  );
}
