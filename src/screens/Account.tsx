import {
  CaretRightIcon,
  ChatCircleDotsIcon,
  CheckIcon,
  DeviceMobileIcon,
  PencilSimpleIcon,
  ShieldCheckIcon,
  SignOutIcon,
  XIcon,
} from "@phosphor-icons/react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Avatar } from "../components/Avatar";
import { AvatarPicker } from "../components/AvatarPicker";
import { Segmented, Switch } from "../components/controls";
import { CurrencyPicker } from "../components/CurrencyPicker";
import { ErrorNote } from "../components/feedback";
import { FeedbackSheet } from "../components/FeedbackSheet";
import { InstallPwaSheet } from "../components/InstallPwaSheet";
import { PrivacyPolicySheet } from "../components/PrivacyPolicySheet";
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
  const [isEditingName, setIsEditingName] = useState(false);
  const [name, setName] = useState(me.name);
  const [avatarPickerOpen, setAvatarPickerOpen] = useState(false);
  const [feedbackOpen, setFeedbackOpen] = useState(false);
  const [privacyOpen, setPrivacyOpen] = useState(false);
  const [installPwaOpen, setInstallPwaOpen] = useState(false);

  const saveName = () => {
    const next = name.trim();
    if (next && next !== me.name) {
      update.mutate({ name: next }, { onSuccess: () => setIsEditingName(false) });
    } else {
      setName(me.name);
      setIsEditingName(false);
    }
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
          {isEditingName ? (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                saveName();
              }}
              className="flex items-center gap-1.5"
            >
              <label htmlFor="name" className="sr-only">
                {t("account.name")}
              </label>
              <input
                id="name"
                maxLength={80}
                value={name}
                onChange={(e) => setName(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Escape") {
                    setName(me.name);
                    setIsEditingName(false);
                  }
                }}
                className="min-w-0 flex-1 rounded-xl border border-brand-500 bg-surface px-3 py-1.5 text-base font-bold text-ink shadow-sm focus:outline-none focus:ring-1 focus:ring-brand-500"
                autoFocus
              />
              <button
                type="submit"
                disabled={update.isPending || !name.trim()}
                className="inline-flex size-8 shrink-0 items-center justify-center rounded-full bg-brand-800 text-white hover:bg-brand-700 disabled:opacity-50 transition"
                title={t("common.save")}
                aria-label={t("common.save")}
              >
                <CheckIcon size={16} weight="bold" />
              </button>
              <button
                type="button"
                onClick={() => {
                  setName(me.name);
                  setIsEditingName(false);
                }}
                className="inline-flex size-8 shrink-0 items-center justify-center rounded-full text-muted hover:bg-canvas transition"
                title={t("common.cancel")}
                aria-label={t("common.cancel")}
              >
                <XIcon size={16} weight="bold" />
              </button>
            </form>
          ) : (
            <div className="flex items-center gap-2">
              <p className="truncate text-lg font-bold text-ink">{me.name}</p>
              <button
                type="button"
                onClick={() => {
                  setName(me.name);
                  setIsEditingName(true);
                }}
                className="inline-flex size-7 shrink-0 items-center justify-center rounded-full text-muted hover:bg-canvas hover:text-ink transition"
                title={t("account.editName")}
                aria-label={t("account.editName")}
              >
                <PencilSimpleIcon size={14} />
              </button>
            </div>
          )}
          <div className="mt-1 flex items-center justify-between gap-2 px-0.5">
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

      <SectionTitle>{t("account.appExperience")}</SectionTitle>
      <Card className="divide-y divide-line overflow-hidden">
        <button
          type="button"
          onClick={() => setInstallPwaOpen(true)}
          className="flex w-full items-center justify-between gap-3 px-4 py-3.5 text-left transition hover:bg-canvas/60 active:bg-canvas"
        >
          <div className="flex items-center gap-3 min-w-0">
            <span className="flex size-8 shrink-0 items-center justify-center rounded-xl bg-brand-50 text-brand-800 dark:bg-brand-900/40 dark:text-brand-300">
              <DeviceMobileIcon size={18} weight="duotone" />
            </span>
            <div className="min-w-0">
              <p className="font-semibold text-sm text-ink">{t("account.installPwa")}</p>
              <p className="text-xs text-muted truncate">{t("account.installPwaHelp")}</p>
            </div>
          </div>
          <CaretRightIcon size={16} weight="bold" className="shrink-0 text-muted" />
        </button>
      </Card>

      <SectionTitle>{t("account.supportAndFeedback")}</SectionTitle>
      <Card className="divide-y divide-line overflow-hidden">
        <button
          type="button"
          onClick={() => setFeedbackOpen(true)}
          className="flex w-full items-center justify-between gap-3 px-4 py-3.5 text-left transition hover:bg-canvas/60 active:bg-canvas"
        >
          <div className="flex items-center gap-3 min-w-0">
            <span className="flex size-8 shrink-0 items-center justify-center rounded-xl bg-brand-50 text-brand-800 dark:bg-brand-900/40 dark:text-brand-300">
              <ChatCircleDotsIcon size={18} weight="duotone" />
            </span>
            <div className="min-w-0">
              <p className="font-semibold text-sm text-ink">{t("account.supportAndFeedback")}</p>
              <p className="text-xs text-muted truncate">{t("account.supportAndFeedbackHelp")}</p>
            </div>
          </div>
          <CaretRightIcon size={16} weight="bold" className="shrink-0 text-muted" />
        </button>

        <button
          type="button"
          onClick={() => setPrivacyOpen(true)}
          className="flex w-full items-center justify-between gap-3 px-4 py-3.5 text-left transition hover:bg-canvas/60 active:bg-canvas"
        >
          <div className="flex items-center gap-3 min-w-0">
            <span className="flex size-8 shrink-0 items-center justify-center rounded-xl bg-brand-50 text-brand-800 dark:bg-brand-900/40 dark:text-brand-300">
              <ShieldCheckIcon size={18} weight="duotone" />
            </span>
            <div className="min-w-0">
              <p className="font-semibold text-sm text-ink">{t("account.privacyPolicy")}</p>
              <p className="text-xs text-muted truncate">{t("account.privacyPolicyHelp")}</p>
            </div>
          </div>
          <CaretRightIcon size={16} weight="bold" className="shrink-0 text-muted" />
        </button>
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

      <FeedbackSheet open={feedbackOpen} onClose={() => setFeedbackOpen(false)} user={me} />

      <PrivacyPolicySheet open={privacyOpen} onClose={() => setPrivacyOpen(false)} />

      <InstallPwaSheet open={installPwaOpen} onClose={() => setInstallPwaOpen(false)} />
    </Screen>
  );
}
