import { PencilSimpleIcon, SignOutIcon } from "@phosphor-icons/react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Avatar } from "../components/Avatar";
import { AvatarPicker } from "../components/AvatarPicker";
import { Segmented, Switch, inputClass } from "../components/controls";
import { CurrencyPicker } from "../components/CurrencyPicker";
import { ErrorNote } from "../components/feedback";
import { Card, Screen, SectionTitle } from "../components/Screen";
import { useSignOut, useUpdateMe, useUser } from "../lib/queries";
import { useTheme } from "../lib/theme";

const NOTIFICATIONS = [
  { key: "group", field: "notifyGroup" },
  { key: "expense", field: "notifyExpense" },
  { key: "payment", field: "notifyPayment" },
] as const;

export function Account() {
  const { t } = useTranslation();
  const me = useUser();
  const { preference, setTheme } = useTheme();
  const update = useUpdateMe();
  const signOut = useSignOut();
  const [name, setName] = useState(me.name);
  const [avatarPickerOpen, setAvatarPickerOpen] = useState(false);

  const saveName = () => {
    const next = name.trim();
    if (next && next !== me.name) update.mutate({ name: next });
    else setName(me.name);
  };

  return (
    <Screen tabs>
      <h1 className="mb-4 px-1 text-2xl font-extrabold tracking-tight">{t("account.title")}</h1>

      <Card className="flex items-center gap-4 p-4">
        <button
          type="button"
          onClick={() => setAvatarPickerOpen(true)}
          className="group relative shrink-0 rounded-full transition-transform hover:scale-105 active:scale-95 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600"
          title={t("avatar.change")}
        >
          <Avatar id={me.id} name={me.name} avatar={me.avatar} size="lg" />
          <span className="absolute -bottom-1 -right-1 flex size-5 items-center justify-center rounded-full border-2 border-surface bg-brand-800 text-white shadow-sm transition-transform group-hover:scale-110 dark:bg-[#4a44c6]">
            <PencilSimpleIcon size={10} weight="bold" />
          </span>
        </button>
        <div className="min-w-0 flex-1">
          <label htmlFor="name" className="sr-only">
            {t("account.name")}
          </label>
          <input
            id="name"
            maxLength={80}
            value={name}
            onChange={(e) => setName(e.target.value)}
            onBlur={saveName}
            onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
            className={inputClass}
          />
          <div className="mt-1 flex items-center justify-between gap-2 px-1">
            <p className="truncate text-xs text-muted">{me.email}</p>
            <button
              type="button"
              onClick={() => setAvatarPickerOpen(true)}
              className="shrink-0 text-xs font-bold text-brand-800 hover:underline dark:text-brand-300"
            >
              {t("avatar.change")}
            </button>
          </div>
        </div>
      </Card>
      <div className="mt-3 empty:hidden">
        <ErrorNote error={update.error ?? signOut.error} />
      </div>

      <SectionTitle>{t("account.currency")}</SectionTitle>
      <Card className="overflow-hidden">
        <CurrencyPicker
          value={me.currency}
          onChange={(currency) => update.mutate({ currency })}
          variant="row"
          label={t("account.currency")}
        />
      </Card>

      <SectionTitle>{t("account.asSeenInGroups")}</SectionTitle>
      <Card className="divide-y divide-line overflow-hidden">
        <div className="flex items-center gap-3 px-4 py-3">
          <Avatar id={me.id} name={me.name} avatar={me.avatar} size="md" />
          <div className="min-w-0 flex-1">
            <p className="font-bold text-ink">
              {me.name} <span className="text-xs font-normal text-muted">({t("common.you")})</span>
            </p>
          </div>
        </div>
        <div className="flex items-center gap-3 px-4 py-3 opacity-80">
          <Avatar id="friend-abhishek" name="Abhishek" avatar="🐼:#065f46" size="md" />
          <div className="min-w-0 flex-1">
            <p className="font-medium text-ink">Abhishek</p>
          </div>
        </div>
        <div className="flex items-center gap-3 px-4 py-3 opacity-80">
          <Avatar id="friend-pratyush" name="Pratyush" avatar="🦄:#881337" size="md" />
          <div className="min-w-0 flex-1">
            <p className="font-medium text-ink">Pratyush</p>
          </div>
        </div>
      </Card>

      <SectionTitle>{t("account.theme")}</SectionTitle>
      <Card className="p-2">
        <Segmented
          label={t("account.theme")}
          value={preference}
          onChange={setTheme}
          options={[
            { value: "light", label: t("theme.light") },
            { value: "dark", label: t("theme.dark") },
            { value: "system", label: t("theme.system") },
          ]}
        />
      </Card>

      <SectionTitle>{t("account.notifications")}</SectionTitle>
      <Card className="divide-y divide-line">
        {NOTIFICATIONS.map(({ key, field }) => (
          <div key={key} className="flex items-center justify-between gap-4 px-4 py-3.5">
            <span className="font-medium">{t(`account.notif.${key}`)}</span>
            <Switch checked={me[field]} onChange={(v) => update.mutate({ [field]: v })} label={t(`account.notif.${key}`)} />
          </div>
        ))}
      </Card>

      <button
        type="button"
        disabled={signOut.isPending}
        onClick={() => signOut.mutate()}
        className="mt-7 flex w-full items-center justify-center gap-2 rounded-2xl border border-line bg-surface py-3.5 font-bold text-owe-600 hover:bg-owe-50"
      >
        <SignOutIcon size={20} weight="bold" />
        {t("account.signOut")}
      </button>

      <p className="mt-6 text-center text-xs text-muted">{t("account.free")}</p>

      <AvatarPicker
        open={avatarPickerOpen}
        currentAvatar={me.avatar}
        userName={me.name}
        onClose={() => setAvatarPickerOpen(false)}
        onSave={(avatar) => {
          update.mutate({ avatar }, { onSuccess: () => setAvatarPickerOpen(false) });
        }}
        isPending={update.isPending}
      />
    </Screen>
  );
}
