import {
  ArrowRightIcon,
  ArrowsLeftRightIcon,
  CheckIcon,
  CopyIcon,
  PencilSimpleIcon,
  ShareNetworkIcon,
  SparkleIcon,
  TrashIcon,
  UserPlusIcon,
  XIcon,
} from "@phosphor-icons/react";
import { useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import { Link, Navigate, useNavigate, useParams } from "react-router";
import { formatMoney } from "../../shared/money";
import type { Expense, GroupDetail as Group, Member, Settlement } from "../../shared/types";
import { Avatar, AvatarStack } from "../components/Avatar";
import { Segmented, Switch, inputClass } from "../components/controls";
import { EmptyState, ErrorNote, LoadError, Loading, Sheet } from "../components/feedback";
import { CategoryIcon, GroupIcon } from "../components/icons";
import { Money, useMoney } from "../components/Money";
import { Card, Screen } from "../components/Screen";
import { ApiError } from "../lib/api";
import { cn, firstName, formatDateRange, formatDay, formatMonth } from "../lib/format";
import { groupLedger, netShare } from "../lib/ledger";
import {
  useAddMember,
  useDeleteGroup,
  useDeleteSettlement,
  useFriends,
  useGroup,
  useRemoveMember,
  useUpdateGroup,
  useUpdateMember,
} from "../lib/queries";

type Entry = { kind: "expense"; item: Expense } | { kind: "payment"; item: Settlement };

/** Short display names for a group's members, with "You" for the signed-in user. */
export function useMemberName(group: Group) {
  const { t } = useTranslation();
  const byId = new Map(group.members.map((m) => [m.id, m]));
  return (id: string) => (id === group.myMemberId ? t("common.you") : firstName(byId.get(id)?.name ?? "?"));
}

function DateStack({ iso }: { iso: string }) {
  const { i18n } = useTranslation();
  const [day, month] = formatDay(iso, i18n.language).split(" ");
  return (
    <span className="w-9 shrink-0 text-center text-xs font-semibold uppercase leading-tight text-muted">
      <span className="num block text-lg font-bold text-ink">{day}</span>
      <span className="block">{month}</span>
    </span>
  );
}

function ExpenseRow({ e, group }: { e: Expense; group: Group }) {
  const { t } = useTranslation();
  const name = useMemberName(group);
  const money = useMoney();
  const payers = e.shares.filter((s) => s.paid > 0);
  const singlePayer = payers[0]?.memberId ?? "";
  const share = netShare(e, group.myMemberId);

  const payerText =
    payers.length <= 1
      ? singlePayer === group.myMemberId
        ? t("group.youPaid", { amount: money(e.amount, e.currency) })
        : t("group.paidBy", { name: name(singlePayer), amount: money(e.amount, e.currency) })
      : t("group.multiplePaid", {
          names: payers.map((p) => name(p.memberId)).join(", "),
          amount: money(e.amount, e.currency),
        });

  const isOffline = e.id.startsWith("offline_");

  return (
    <li>
      <Link to={`/groups/${group.id}/expenses/${e.id}`} className="flex items-center gap-3 px-4 py-3.5 hover:bg-canvas/60">
        <DateStack iso={e.date} />
        <CategoryIcon category={e.category} />
        <span className="min-w-0 flex-1">
          <span className="flex items-center gap-2 truncate font-semibold">
            <span className="truncate">{e.description}</span>
            {isOffline && (
              <span className="shrink-0 rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-semibold text-amber-800 dark:bg-amber-950/80 dark:text-amber-300">
                ⏳ {t("offline.savedOffline")}
              </span>
            )}
          </span>
          <span className="block truncate text-sm text-muted">{payerText}</span>
        </span>
        <span className="text-right">
          {!share ? (
            <span className="text-xs text-muted">{t("group.notInvolved")}</span>
          ) : (
            <>
              <span className={cn("block text-xs", share > 0 ? "text-owed-700" : "text-owe-600")}>
                {t(share > 0 ? "group.youLent" : "group.youBorrowed")}
              </span>
              <Money minor={share} currency={e.currency} tone="auto" className="font-bold" />
            </>
          )}
        </span>
      </Link>
    </li>
  );
}

function PaymentRow({ p, group }: { p: Settlement; group: Group }) {
  const { t } = useTranslation();
  const name = useMemberName(group);
  const money = useMoney();
  const remove = useDeleteSettlement(group.id);
  const isOffline = p.id.startsWith("offline_");

  return (
    <li className="flex items-center gap-3 py-2 pl-4 pr-2">
      <DateStack iso={p.date} />
      <span
        aria-hidden="true"
        className="inline-flex size-10 shrink-0 items-center justify-center rounded-xl bg-owed-50 text-owed-700"
      >
        <ArrowsLeftRightIcon size={20} weight="bold" />
      </span>
      <span className="min-w-0 flex-1 text-sm text-muted">
        <span className="flex items-center gap-2">
          <span>{t("group.paymentRow", { from: name(p.from), to: name(p.to) })}</span>
          {isOffline && (
            <span className="shrink-0 rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-semibold text-amber-800 dark:bg-amber-950/80 dark:text-amber-300">
              ⏳ {t("offline.savedOffline")}
            </span>
          )}
        </span>
        {p.note && <span className="block truncate text-xs">{p.note}</span>}
      </span>
      <Money minor={p.amount} currency={p.currency} className="text-sm font-semibold text-muted" />
      <button
        type="button"
        aria-label={t("group.deletePayment")}
        disabled={remove.isPending}
        onClick={() => {
          if (window.confirm(t("group.deletePaymentConfirm", { amount: money(p.amount, p.currency) }))) remove.mutate(p.id);
        }}
        className="inline-flex size-10 shrink-0 items-center justify-center rounded-full text-muted hover:bg-owe-50 hover:text-owe-600"
      >
        <TrashIcon size={18} />
      </button>
    </li>
  );
}

/** Invite link, adding people by name, and the member list. */
function PeopleSheet({ group, open, onClose }: { group: Group; open: boolean; onClose: () => void }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const add = useAddMember(group.id);
  const remove = useRemoveMember(group.id);
  const updateMember = useUpdateMember(group.id);
  const deleteGroup = useDeleteGroup(group.id);
  const friendsQuery = useFriends();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [justAdded, setJustAdded] = useState(false);
  const [copied, setCopied] = useState(false);
  const [editingMemberId, setEditingMemberId] = useState<string | null>(null);
  const [editName, setEditName] = useState("");
  const [editEmail, setEditEmail] = useState("");

  const existingNames = new Set(group.members.map((m) => m.name.toLowerCase().trim()));
  const existingEmails = new Set(
    group.members
      .map((m) => m.email?.toLowerCase().trim())
      .filter((e): e is string => Boolean(e)),
  );

  const suggestions = (friendsQuery.data ?? []).filter((f) => {
    if (existingNames.has(f.name.toLowerCase().trim())) return false;
    if (f.email && existingEmails.has(f.email.toLowerCase().trim())) return false;
    return true;
  });

  const link = `${location.origin}/join/${group.inviteToken}`;
  const shareText = t("group.shareText", { group: group.name });

  const submit = (e: FormEvent) => {
    e.preventDefault();
    add.mutate(
      { name: name.trim(), email: email.trim() || undefined },
      {
        onSuccess: () => {
          setName("");
          setEmail("");
          setJustAdded(true);
          setTimeout(() => setJustAdded(false), 2500);
        },
      },
    );
  };

  const handleSaveEdit = (e: FormEvent, memberId: string) => {
    e.preventDefault();
    updateMember.mutate(
      {
        memberId,
        name: editName.trim(),
        email: editEmail.trim() || null,
      },
      {
        onSuccess: () => {
          setEditingMemberId(null);
        },
      },
    );
  };

  return (
    <Sheet open={open} onClose={onClose} label={t("group.people")}>
      <div className="mb-4 flex items-center justify-between">
        <h2 className="text-xl font-extrabold tracking-tight">{t("group.people")}</h2>
        <button
          type="button"
          onClick={onClose}
          aria-label={t("common.close")}
          className="-mr-2 inline-flex size-10 items-center justify-center rounded-full text-muted hover:bg-line/60"
        >
          <XIcon size={20} weight="bold" />
        </button>
      </div>

      <Card className="p-4">
        <p className="font-bold">{t("group.inviteLink")}</p>
        <p className="mt-0.5 text-sm text-muted">{t("group.inviteHelp")}</p>
        <p className="mt-3 truncate rounded-xl bg-canvas px-3 py-2.5 text-sm text-muted">{link}</p>
        <div className="mt-3 flex gap-2">
          <button
            type="button"
            onClick={() => {
              void navigator.clipboard.writeText(link).then(() => {
                setCopied(true);
                setTimeout(() => setCopied(false), 2000);
              });
            }}
            className="inline-flex h-11 flex-1 items-center justify-center gap-2 rounded-xl border border-line bg-surface text-sm font-bold text-brand-800 hover:border-brand-300"
          >
            {copied ? <CheckIcon size={18} weight="bold" /> : <CopyIcon size={18} weight="bold" />}
            {copied ? t("group.copied") : t("group.copyLink")}
          </button>
          {"share" in navigator && (
            <button
              type="button"
              // Rejects when the person closes the share dialog; nothing to do then.
              onClick={() => void navigator.share({ text: shareText, url: link }).catch(() => undefined)}
              className="inline-flex h-11 flex-1 items-center justify-center gap-2 rounded-xl bg-brand-800 text-sm font-bold text-white hover:bg-brand-700"
            >
              <ShareNetworkIcon size={18} weight="bold" />
              {t("group.share")}
            </button>
          )}
        </div>
      </Card>

      <Card className="mt-4 p-4">
        <form onSubmit={submit} className="space-y-3">
          <p className="font-bold">{t("group.addPerson")}</p>
          {suggestions.length > 0 && (
            <div>
              <p className="mb-1.5 text-xs font-semibold text-muted">{t("common.suggestions")}</p>
              <div className="flex gap-1.5 overflow-x-auto pb-1 scrollbar-none">
                {suggestions.map((f, idx) => (
                  <button
                    key={f.email ?? f.name + idx}
                    type="button"
                    onClick={() => {
                      setName(f.name);
                      setEmail(f.email ?? "");
                      setJustAdded(false);
                    }}
                    className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-line bg-canvas/60 px-2.5 py-1 text-xs font-medium text-foreground hover:border-brand-400 hover:bg-brand-50 hover:text-brand-800 transition active:scale-95 dark:hover:bg-brand-900/30 dark:hover:text-brand-300"
                  >
                    <Avatar id={f.userId ?? f.name} name={f.name} avatar={f.avatar} size="xs" />
                    <span className="truncate max-w-[120px]">{f.name}</span>
                  </button>
                ))}
              </div>
            </div>
          )}
          <input
            required
            maxLength={60}
            aria-label={t("group.personName")}
            placeholder={t("group.personName")}
            value={name}
            onChange={(e) => {
              setName(e.target.value);
              setJustAdded(false);
            }}
            className={inputClass}
          />
          <input
            type="email"
            aria-label={t("group.personEmail")}
            placeholder={t("group.personEmail")}
            value={email}
            onChange={(e) => {
              setEmail(e.target.value);
              setJustAdded(false);
            }}
            className={inputClass}
          />
          <p className="px-1 text-xs text-muted">{t("group.personEmailHelp")}</p>
          <ErrorNote error={add.error} />
          <button
            type="submit"
            disabled={!name.trim() || add.isPending}
            className={cn(
              "inline-flex h-11 w-full items-center justify-center gap-2 rounded-xl text-sm font-bold transition",
              justAdded
                ? "bg-owed-600 text-white shadow-sm"
                : "bg-brand-800 text-white hover:bg-brand-700 disabled:bg-brand-200 dark:disabled:bg-brand-900/40 dark:disabled:text-brand-300/40",
            )}
          >
            {justAdded ? (
              <>
                <CheckIcon size={18} weight="bold" />
                {t("group.added")}
              </>
            ) : add.isPending ? (
              t("common.saving")
            ) : (
              <>
                <UserPlusIcon size={18} weight="bold" />
                {t("group.add")}
              </>
            )}
          </button>
        </form>
      </Card>

      <Card className="mt-4 overflow-hidden">
        <ul className="divide-y divide-line">
          {group.members.map((m: Member) => (
            <li key={m.id} className="p-4">
              {editingMemberId === m.id ? (
                <form onSubmit={(e) => handleSaveEdit(e, m.id)} className="space-y-3">
                  <p className="text-xs font-bold text-brand-800">{t("group.editPerson")}</p>
                  <input
                    required
                    maxLength={60}
                    value={editName}
                    onChange={(e) => setEditName(e.target.value)}
                    placeholder={t("group.namePlaceholder")}
                    className={inputClass}
                  />
                  <input
                    type="email"
                    value={editEmail}
                    onChange={(e) => setEditEmail(e.target.value)}
                    placeholder={t("group.emailPlaceholder")}
                    className={inputClass}
                  />
                  <div className="flex items-center justify-end gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => setEditingMemberId(null)}
                      className="rounded-xl px-3 py-1.5 text-xs font-semibold text-muted hover:bg-canvas"
                    >
                      {t("common.cancel")}
                    </button>
                    <button
                      type="submit"
                      disabled={updateMember.isPending || editName.trim() === ""}
                      className="rounded-xl bg-brand-800 px-3.5 py-1.5 text-xs font-bold text-white hover:bg-brand-700 disabled:opacity-50"
                    >
                      {updateMember.isPending ? t("common.saving") : t("common.save")}
                    </button>
                  </div>
                </form>
              ) : (
                <div className="flex items-center gap-3">
                  <Avatar id={m.id} name={m.name} avatar={m.avatar} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-semibold">
                      {m.name}
                      {m.id === group.myMemberId && <span className="font-normal text-muted"> · {t("common.you")}</span>}
                    </span>
                    {m.userId === null && (
                      <span className="block truncate text-sm text-muted">{m.email ?? t("group.notJoined")}</span>
                    )}
                  </span>
                  {m.userId === null && (
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        aria-label={t("group.editPerson")}
                        onClick={() => {
                          setEditingMemberId(m.id);
                          setEditName(m.name);
                          setEditEmail(m.email ?? "");
                        }}
                        className="inline-flex size-9 shrink-0 items-center justify-center rounded-full text-muted hover:bg-brand-50 hover:text-brand-800"
                      >
                        <PencilSimpleIcon size={18} />
                      </button>
                      <button
                        type="button"
                        aria-label={t("group.remove", { name: m.name })}
                        disabled={remove.isPending}
                        onClick={() => remove.mutate(m.id)}
                        className="inline-flex size-9 shrink-0 items-center justify-center rounded-full text-muted hover:bg-owe-50 hover:text-owe-600"
                      >
                        <TrashIcon size={18} />
                      </button>
                    </div>
                  )}
                </div>
              )}
            </li>
          ))}
        </ul>
      </Card>
      <div className="mt-3">
        <ErrorNote error={remove.error ?? updateMember.error ?? deleteGroup.error} />
      </div>

      <button
        type="button"
        disabled={deleteGroup.isPending}
        onClick={() => {
          const isIndividual = group.members.length === 2 && (group.type === "other" || group.type === "couple");
          const confirmMsg = isIndividual
            ? t("common.deleteConfirm", { what: group.name })
            : t("group.deleteGroupConfirm", { group: group.name });
          if (window.confirm(confirmMsg)) {
            deleteGroup.mutate(undefined, { onSuccess: () => navigate("/groups", { replace: true }) });
          }
        }}
        className="mt-4 flex w-full items-center justify-center gap-2 rounded-2xl border border-line bg-surface py-3 text-sm font-bold text-owe-600 hover:bg-owe-50"
      >
        <TrashIcon size={18} weight="bold" />
        {group.members.length === 2 && (group.type === "other" || group.type === "couple")
          ? t("common.delete")
          : t("group.deleteGroup")}
      </button>
    </Sheet>
  );
}

function GroupView({ group }: { group: Group }) {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const name = useMemberName(group);
  const update = useUpdateGroup(group.id);
  const deleteGroup = useDeleteGroup(group.id);
  const [tab, setTab] = useState<"expenses" | "balances">("expenses");
  const [peopleOpen, setPeopleOpen] = useState(false);
  const [isEditingName, setIsEditingName] = useState(false);
  const [groupName, setGroupName] = useState(group.name);
  const [copiedLink, setCopiedLink] = useState(false);

  const inviteLink = `${location.origin}/join/${group.inviteToken}`;
  const shareText = t("group.shareText", { group: group.name });

  const handleCopyLink = () => {
    void navigator.clipboard.writeText(inviteLink).then(() => {
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 2000);
    });
  };

  const handleShare = () => {
    if ("share" in navigator) {
      navigator.share({ text: shareText, url: inviteLink }).catch(() => undefined);
    } else {
      handleCopyLink();
    }
  };

  const handleSaveGroupName = (e?: FormEvent) => {
    if (e) e.preventDefault();
    const trimmed = groupName.trim();
    if (!trimmed || trimmed === group.name) {
      setGroupName(group.name);
      setIsEditingName(false);
      return;
    }
    update.mutate(
      { name: trimmed },
      {
        onSuccess: () => setIsEditingName(false),
      },
    );
  };

  const isIndividual = group.members.length === 2 && (group.type === "other" || group.type === "couple");
  const primaryCategory = group.expenses[0]?.category;

  const handleDeleteGroup = () => {
    const confirmMsg = isIndividual
      ? t("common.deleteConfirm", { what: group.name })
      : t("group.deleteGroupConfirm", { group: group.name });
    if (window.confirm(confirmMsg)) {
      deleteGroup.mutate(undefined, { onSuccess: () => navigate("/groups", { replace: true }) });
    }
  };

  // Show the new setting immediately while it saves.
  const simplify = update.isPending ? (update.variables.simplify ?? group.simplify) : group.simplify;
  const ledger = groupLedger(group, simplify);
  const memberById = new Map(group.members.map((m) => [m.id, m]));

  const entries: Entry[] = [
    ...group.expenses.map((item) => ({ kind: "expense" as const, item })),
    ...group.settlements.map((item) => ({ kind: "payment" as const, item })),
  ].sort((a, b) => b.item.date.localeCompare(a.item.date));

  const months = new Map<string, Entry[]>();
  for (const entry of entries) {
    const key = entry.item.date.slice(0, 7);
    months.set(key, [...(months.get(key) ?? []), entry]);
  }

  const currencies = Object.keys(ledger.transfers).sort((a, b) =>
    a === group.currency ? -1 : b === group.currency ? 1 : a.localeCompare(b),
  );
  const totalTransfers = currencies.reduce((n, c) => n + ledger.transfers[c]!.length, 0);
  const totalRaw = currencies.reduce((n, c) => n + ledger.rawCount[c]!, 0);
  const mine = Object.entries(ledger.mine).sort(([a], [b]) =>
    a === group.currency ? -1 : b === group.currency ? 1 : a.localeCompare(b),
  );

  const dateRange = formatDateRange(group.startDate, group.endDate, i18n.language);

  // Total expenses in the group per currency
  const totalGroupSpending: Record<string, number> = {};
  for (const e of group.expenses) {
    totalGroupSpending[e.currency] = (totalGroupSpending[e.currency] ?? 0) + e.amount;
  }
  const totalSpentEntries = Object.entries(totalGroupSpending);

  // Suggested transfer where I owe someone, if any
  const myOweTransfer = currencies
    .flatMap((cur) => ledger.transfers[cur] ?? [])
    .find((tr) => tr.from === group.myMemberId);

  const settleUrl = myOweTransfer
    ? `/groups/${group.id}/settle?from=${myOweTransfer.from}&to=${myOweTransfer.to}&amount=${myOweTransfer.amount}&currency=${group.currency}`
    : `/groups/${group.id}/settle`;

  return (
    <Screen back="/groups" tabs addExpenseFor={group.id}>
      <div className="flex items-start gap-4 px-1">
        {isIndividual && primaryCategory ? (
          <CategoryIcon category={primaryCategory} size="lg" />
        ) : (
          <GroupIcon type={group.type} size="lg" />
        )}
        <div className="min-w-0 flex-1">
          <div className="flex items-center justify-between gap-2">
            {isEditingName ? (
              <form onSubmit={handleSaveGroupName} className="flex min-w-0 flex-1 items-center gap-1.5 py-0.5">
                <input
                  type="text"
                  maxLength={60}
                  value={groupName}
                  onChange={(e) => setGroupName(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Escape") {
                      setGroupName(group.name);
                      setIsEditingName(false);
                    }
                  }}
                  className="min-w-0 flex-1 rounded-xl border border-brand-500 bg-surface px-2.5 py-1 text-xl font-extrabold text-ink shadow-sm focus:outline-none focus:ring-1 focus:ring-brand-500"
                  autoFocus
                />
                <button
                  type="submit"
                  disabled={update.isPending || !groupName.trim()}
                  className="inline-flex size-8 shrink-0 items-center justify-center rounded-full bg-brand-800 text-white hover:bg-brand-700 disabled:opacity-50 transition"
                  title={t("common.save")}
                  aria-label={t("common.save")}
                >
                  <CheckIcon size={16} weight="bold" />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setGroupName(group.name);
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
              <div className="flex min-w-0 items-center gap-2">
                <h1 className="truncate text-2xl font-extrabold tracking-tight">{group.name}</h1>
                {group.id.startsWith("offline_") && (
                  <span className="shrink-0 rounded-md bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold text-amber-800 dark:bg-amber-900/60 dark:text-amber-300">
                    ⏳ {t("offline.savedOffline")}
                  </span>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setGroupName(group.name);
                    setIsEditingName(true);
                  }}
                  aria-label={t("group.editName")}
                  title={t("group.editName")}
                  className="inline-flex size-8 shrink-0 items-center justify-center rounded-full text-muted hover:bg-canvas hover:text-ink transition"
                >
                  <PencilSimpleIcon size={16} />
                </button>
              </div>
            )}
            <button
              type="button"
              aria-label={isIndividual ? t("common.delete") : t("group.deleteGroup")}
              title={isIndividual ? t("common.delete") : t("group.deleteGroup")}
              disabled={deleteGroup.isPending}
              onClick={handleDeleteGroup}
              className="inline-flex size-9 shrink-0 items-center justify-center rounded-full text-muted hover:bg-owe-50 hover:text-owe-600 transition"
            >
              <TrashIcon size={18} />
            </button>
          </div>
          <p className="text-sm text-muted">
            {isIndividual ? (
              primaryCategory ? (
                <>
                  {t(`categories.${primaryCategory}`)} · {group.currency}
                </>
              ) : (
                <>
                  {t("common.members", { count: 2 })} · {group.currency}
                </>
              )
            ) : (
              <>
                {t(`groups.types.${group.type}`)} · {t("common.members", { count: group.members.length })} · {group.currency}
              </>
            )}
          </p>
          {dateRange && (
            <p className="mt-0.5 text-xs font-semibold text-brand-800">
              {dateRange}
            </p>
          )}
          <div className="mt-2.5 flex flex-wrap items-center gap-2">
            <AvatarStack people={group.members} />
            <button
              type="button"
              onClick={() => setPeopleOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-full border border-line bg-surface px-3 py-1.5 text-xs font-bold text-brand-800 hover:border-brand-300 hover:bg-canvas transition active:scale-95"
            >
              <UserPlusIcon size={14} weight="bold" />
              {t("group.invite")}
            </button>
            <button
              type="button"
              onClick={handleShare}
              className="inline-flex items-center gap-1.5 rounded-full border border-line bg-surface px-3 py-1.5 text-xs font-bold text-brand-800 hover:border-brand-300 hover:bg-brand-50 transition active:scale-95 dark:hover:bg-brand-900/30 dark:hover:text-brand-300"
              title={t("group.share")}
            >
              <ShareNetworkIcon size={14} weight="bold" />
              {t("group.share")}
            </button>
            <button
              type="button"
              onClick={handleCopyLink}
              className="inline-flex items-center gap-1.5 rounded-full border border-line bg-surface px-2.5 py-1.5 text-xs font-bold text-muted hover:text-ink hover:border-brand-300 transition active:scale-95"
              title={t("group.copyLink")}
              aria-label={t("group.copyLink")}
            >
              {copiedLink ? <CheckIcon size={14} weight="bold" className="text-owed-700" /> : <CopyIcon size={14} weight="bold" />}
              <span>{copiedLink ? t("group.copied") : t("group.copyLink")}</span>
            </button>
          </div>
        </div>
      </div>

      <div className="mt-3 empty:hidden">
        <ErrorNote error={update.error} />
      </div>

      <Card className="mt-5 p-4">
        <div className="flex flex-col gap-4">
          <div className="grid grid-cols-2 gap-4">
            <div className="border-r border-line pr-2">
              <p className="text-[11px] font-bold uppercase tracking-wider text-muted">
                {t("group.totalSpending")}
              </p>
              <div className="mt-1">
                {totalSpentEntries.length === 0 ? (
                  <p className="num text-xl font-extrabold text-ink">
                    {formatMoney(0, group.currency, i18n.language)}
                  </p>
                ) : (
                  totalSpentEntries.map(([cur, amt]) => (
                    <p key={cur} className="num text-xl font-extrabold text-ink">
                      {formatMoney(amt, cur, i18n.language)}
                    </p>
                  ))
                )}
              </div>
            </div>

            <div className="pl-1">
              <p className="text-[11px] font-bold uppercase tracking-wider text-muted">
                {t("group.yourBalance")}
              </p>
              <div className="mt-1">
                {mine.length === 0 ? (
                  group.settlements.length > 0 ? (
                    <p className="mt-1 text-sm font-bold text-muted first-letter:uppercase">{t("balance.settled")}</p>
                  ) : (
                    <p className="mt-1 text-sm font-bold text-muted first-letter:uppercase">{t("balance.noExpenses")}</p>
                  )
                ) : (
                  mine.map(([cur, v]) => (
                    <div key={cur} className="flex flex-col">
                      <span className={cn("text-xs font-bold first-letter:uppercase", v > 0 ? "text-owed-700" : "text-owe-600")}>
                        {t(v > 0 ? "balance.getBack" : "balance.owe")}
                      </span>
                      <Money minor={Math.abs(v)} currency={cur} tone={v > 0 ? "owed" : "owe"} className="text-xl font-extrabold" />
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>

          <div className="flex items-center justify-between border-t border-line pt-3">
            <span className="text-xs text-muted truncate mr-2">
              {myOweTransfer
                ? t("group.youOweTo", { name: name(myOweTransfer.to) })
                : t("group.settleHelp")}
            </span>
            <Link
              to={settleUrl}
              className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-brand-800 px-4 py-2 text-xs font-bold text-white transition hover:bg-brand-700 active:scale-[0.98] shadow-sm"
            >
              <ArrowsLeftRightIcon size={16} weight="bold" />
              {t("group.settleUp")}
            </Link>
          </div>
        </div>
      </Card>

      {entries.length === 0 ? (
        <div className="pb-8">
          <EmptyState
            title={t("group.noExpenses")}
            text={t("group.noExpensesText")}
            action={
              <div className="flex flex-wrap items-center justify-center gap-2.5">
                <button
                  type="button"
                  onClick={() => setPeopleOpen(true)}
                  className="inline-flex h-11 items-center gap-2 rounded-full border border-line bg-surface px-4 text-xs font-bold text-brand-800 hover:border-brand-300 transition active:scale-95 shadow-sm"
                >
                  <UserPlusIcon size={16} weight="bold" />
                  {t("group.addPerson")}
                </button>
                <button
                  type="button"
                  onClick={handleShare}
                  className="inline-flex h-11 items-center gap-2 rounded-full bg-brand-800 px-4 text-xs font-bold text-white hover:bg-brand-700 transition active:scale-95 shadow-sm"
                >
                  <ShareNetworkIcon size={16} weight="bold" />
                  {t("group.share")}
                </button>
                <button
                  type="button"
                  onClick={handleCopyLink}
                  className="inline-flex h-11 items-center gap-2 rounded-full border border-line bg-surface px-3.5 text-xs font-bold text-muted hover:text-ink hover:border-brand-300 transition active:scale-95 shadow-sm"
                >
                  {copiedLink ? <CheckIcon size={16} weight="bold" className="text-owed-700" /> : <CopyIcon size={16} weight="bold" />}
                  <span>{copiedLink ? t("group.copied") : t("group.copyLink")}</span>
                </button>
              </div>
            }
          />
        </div>
      ) : (
        <>
          <div className="mt-5">
            <Segmented
              label={group.name}
              value={tab}
              onChange={setTab}
              options={[
                { value: "expenses", label: t("group.expenses") },
                { value: "balances", label: t("group.balances") },
              ]}
            />
          </div>

          {tab === "expenses" ? (
            [...months].map(([month, items]) => (
              <section key={month} className="mt-5">
                <h2 className="mb-2 px-1 text-sm font-bold text-muted">{formatMonth(`${month}-01`, i18n.language)}</h2>
                <Card className="overflow-hidden">
                  <ul className="divide-y divide-line">
                    {items.map((entry) =>
                      entry.kind === "expense" ? (
                        <ExpenseRow key={entry.item.id} e={entry.item} group={group} />
                      ) : (
                        <PaymentRow key={entry.item.id} p={entry.item} group={group} />
                      ),
                    )}
                  </ul>
                </Card>
              </section>
            ))
          ) : (
            <>
              <Card className="mt-5 p-4">
                <div className="flex items-start gap-3">
                  <div className="flex-1">
                    <p className="font-bold">{t("group.simplify")}</p>
                    <p className="mt-0.5 text-sm text-muted">{t("group.simplifyHelp")}</p>
                  </div>
                  <Switch checked={simplify} onChange={(v) => update.mutate({ simplify: v })} label={t("group.simplify")} />
                </div>
                {simplify && totalRaw > totalTransfers && (
                  <p className="mt-3 inline-flex items-center gap-1.5 rounded-full bg-saffron-100 px-3 py-1 text-xs font-bold text-saffron-700">
                    <SparkleIcon size={14} weight="fill" />
                    {t("group.simplifySaved", { before: totalRaw, count: totalTransfers })}
                  </p>
                )}
                <div className="mt-3 empty:hidden">
                  <ErrorNote error={update.error} />
                </div>
              </Card>

              {totalTransfers === 0 ? (
                <p className="mt-8 text-center text-muted">{t("group.allSettled")}</p>
              ) : (
                currencies
                  .filter((cur) => ledger.transfers[cur]!.length > 0)
                  .map((cur) => (
                    <section key={cur} className="mt-5">
                      <h2 className="mb-2 px-1 text-sm font-bold text-muted">
                        {t("group.suggested")} · {cur}
                      </h2>
                      <Card className="overflow-hidden">
                        <ul className="divide-y divide-line">
                          {ledger.transfers[cur]!.map((tr) => (
                            <li key={`${tr.from}-${tr.to}`} className="flex items-center gap-3 px-4 py-3">
                              <span className="flex min-w-0 flex-1 items-center gap-2">
                                <Avatar id={tr.from} name={memberById.get(tr.from)?.name ?? "?"} avatar={memberById.get(tr.from)?.avatar} size="sm" />
                                <span className="truncate font-semibold">{name(tr.from)}</span>
                                <ArrowRightIcon size={14} weight="bold" className="shrink-0 text-muted" aria-label={t("group.pays")} />
                                <Avatar id={tr.to} name={memberById.get(tr.to)?.name ?? "?"} avatar={memberById.get(tr.to)?.avatar} size="sm" />
                                <span className="truncate font-semibold">{name(tr.to)}</span>
                              </span>
                              <span className="flex flex-col items-end gap-1">
                                <Money
                                  minor={tr.amount}
                                  currency={cur}
                                  tone={tr.to === group.myMemberId ? "owed" : tr.from === group.myMemberId ? "owe" : undefined}
                                  className="font-bold"
                                />
                                <Link
                                  to={`/groups/${group.id}/settle?from=${tr.from}&to=${tr.to}&amount=${tr.amount}&currency=${cur}`}
                                  className="rounded-full bg-brand-800 px-3 py-1 text-xs font-bold text-white hover:bg-brand-700"
                                >
                                  {t("group.settle")}
                                </Link>
                              </span>
                            </li>
                          ))}
                        </ul>
                      </Card>
                    </section>
                  ))
              )}
            </>
          )}
        </>
      )}

      <div className="mt-8 pb-6 text-center">
        <button
          type="button"
          disabled={deleteGroup.isPending}
          onClick={handleDeleteGroup}
          className="inline-flex items-center gap-2 rounded-2xl border border-line bg-surface px-4 py-2.5 text-xs font-bold text-owe-600 hover:bg-owe-50 transition"
        >
          <TrashIcon size={16} weight="bold" />
          {isIndividual ? t("common.delete") : t("group.deleteGroup")}
        </button>
      </div>

      <PeopleSheet group={group} open={peopleOpen} onClose={() => setPeopleOpen(false)} />
    </Screen>
  );
}

/** Loads a group for a screen, handling the loading, missing and failed states. */
export function GroupLoader({ back, children }: { back: string; children: (group: Group) => React.ReactNode }) {
  const { id } = useParams();
  const group = useGroup(id);
  if (group.data) return children(group.data);
  if (group.error instanceof ApiError && group.error.status === 404) return <Navigate to="/groups" replace />;
  return (
    <Screen back={back}>
      {group.isError ? <LoadError error={group.error} onRetry={() => void group.refetch()} /> : <Loading />}
    </Screen>
  );
}

export function GroupDetail() {
  return <GroupLoader back="/groups">{(group) => <GroupView key={group.id} group={group} />}</GroupLoader>;
}
