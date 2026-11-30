import { useEffect, useState } from "react";
import type { QueryClient } from "@tanstack/react-query";
import type {
  ActivityItem,
  Expense,
  ExpenseInput,
  FriendSuggestion,
  GroupDetail,
  GroupSummary,
  GroupType,
  Settlement,
  SettlementInput,
  User,
} from "../../shared/types";
import { api, onNetworkError, onNetworkSuccess, queryClient } from "./api";
import {
  addOutboxAction,
  getAllCachedQueries,
  getPendingOutboxActions,
  removeOutboxAction,
  saveCachedQuery,
  updateOutboxActionStatus,
  updateOutboxGroupId,
} from "./offlineDb";

type SyncListener = () => void;
const listeners = new Set<SyncListener>();
function notify() {
  listeners.forEach((l) => l());
}

type SyncSuccessListener = (count: number) => void;
const syncSuccessListeners = new Set<SyncSuccessListener>();
export function onSyncSuccess(fn: SyncSuccessListener) {
  syncSuccessListeners.add(fn);
  return () => syncSuccessListeners.delete(fn);
}
function notifySyncSuccess(count: number) {
  syncSuccessListeners.forEach((fn) => fn(count));
}

let isSyncing = false;
let pendingCount = 0;
let globalOnline = typeof navigator !== "undefined" ? navigator.onLine : true;

export function isAppOnline(): boolean {
  if (typeof navigator !== "undefined" && !navigator.onLine) return false;
  return globalOnline;
}

onNetworkError(() => {
  if (globalOnline) {
    globalOnline = false;
    notify();
  }
});

onNetworkSuccess(() => {
  if (!globalOnline) {
    globalOnline = true;
    notify();
    void syncOutbox(queryClient);
  }
});

export async function refreshPendingCount(): Promise<number> {
  const actions = await getPendingOutboxActions();
  pendingCount = actions.length;
  notify();
  return pendingCount;
}

export function useOnlineStatus() {
  const [online, setOnline] = useState(globalOnline);
  const [syncing, setSyncing] = useState(isSyncing);
  const [pending, setPending] = useState(pendingCount);

  useEffect(() => {
    const handleOnline = () => {
      globalOnline = true;
      setOnline(true);
      void syncOutbox(queryClient);
    };
    const handleOffline = () => {
      globalOnline = false;
      setOnline(false);
      void refreshPendingCount();
    };

    window.addEventListener("online", handleOnline);
    window.addEventListener("offline", handleOffline);

    const updateState = () => {
      setOnline(globalOnline);
      setSyncing(isSyncing);
      setPending(pendingCount);
    };
    listeners.add(updateState);

    void refreshPendingCount();

    // Heartbeat check for desktop browsers where navigator.onLine doesn't reliably fire on Wi-Fi reconnect
    const timer = setInterval(() => {
      if (!globalOnline) {
        fetch("/sw.js", { method: "HEAD", cache: "no-store" })
          .then((r) => {
            if (r.ok && !globalOnline) {
              globalOnline = true;
              notify();
              void syncOutbox(queryClient);
            }
          })
          .catch(() => {});
      }
    }, 5000);

    return () => {
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", handleOffline);
      listeners.delete(updateState);
      clearInterval(timer);
    };
  }, []);

  return { isOnline: online, isSyncing: syncing, pendingCount: pending };
}

/** Synchronize all pending offline actions in the outbox to Cloudflare */
export async function syncOutbox(client: QueryClient): Promise<void> {
  if (isSyncing || typeof navigator === "undefined" || !navigator.onLine) return;

  const actions = await getPendingOutboxActions();
  if (actions.length === 0) {
    pendingCount = 0;
    notify();
    return;
  }

  isSyncing = true;
  notify();

  const touchedGroupIds = new Set<string>();
  let syncedCount = 0;

  try {
    for (const action of actions) {
      try {
        await updateOutboxActionStatus(action.id, "syncing");

        if (action.type === "create_group") {
          const res = await api<{ id: string }>("POST", "/groups", action.payload);
          const serverGroupId = res.id;
          await updateOutboxGroupId(action.groupId, serverGroupId);
          const tempGroup = client.getQueryData<GroupDetail>(["group", action.groupId]);
          if (tempGroup) {
            client.removeQueries({ queryKey: ["group", action.groupId] });
            client.setQueryData(["group", serverGroupId], { ...tempGroup, id: serverGroupId, pendingOffline: false });
          }
          touchedGroupIds.add(serverGroupId);
        } else if (action.type === "add_member") {
          await api("POST", `/groups/${action.groupId}/members`, action.payload);
          touchedGroupIds.add(action.groupId);
        } else if (action.type === "create_expense") {
          await api("POST", `/groups/${action.groupId}/expenses`, action.payload);
        } else if (action.type === "update_expense") {
          if (action.targetId) {
            await api("PUT", `/expenses/${action.targetId}`, action.payload);
          }
        } else if (action.type === "delete_expense") {
          if (action.targetId) {
            await api("DELETE", `/expenses/${action.targetId}`);
          }
        } else if (action.type === "create_settlement") {
          await api("POST", `/groups/${action.groupId}/settlements`, action.payload);
        } else if (action.type === "delete_settlement") {
          if (action.targetId) {
            await api("DELETE", `/settlements/${action.targetId}`);
          }
        }

        await removeOutboxAction(action.id);
        syncedCount++;
        touchedGroupIds.add(action.groupId);
      } catch (err: any) {
        console.error("Failed to sync outbox action", action, err);
        await updateOutboxActionStatus(action.id, "failed", err?.message || "Sync failed");
      }
    }
  } finally {
    isSyncing = false;
    await refreshPendingCount();

    if (syncedCount > 0) {
      notifySyncSuccess(syncedCount);
    }

    // Re-fetch affected groups and feeds to reconcile with authoritative server state
    if (touchedGroupIds.size > 0) {
      void client.invalidateQueries({ queryKey: ["groups"] });
      void client.invalidateQueries({ queryKey: ["activity"] });
      for (const gid of touchedGroupIds) {
        void client.invalidateQueries({ queryKey: ["group", gid] });
      }
    }
  }
}

/** Save a group created offline into local cache & outbox */
export async function saveOfflineGroup(
  client: QueryClient,
  g: { name: string; type: GroupType; currency: string; startDate?: string | null; endDate?: string | null },
): Promise<{ id: string }> {
  const tempId = `offline_grp_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  const me = client.getQueryData<User>(["me"]);
  const myMemberId = `mem_me_${tempId}`;

  const offlineGroup: GroupDetail = {
    id: tempId,
    name: g.name.trim(),
    type: g.type,
    currency: g.currency,
    startDate: g.startDate ?? null,
    endDate: g.endDate ?? null,
    simplify: false,
    inviteToken: tempId,
    createdBy: me?.id ?? "me",
    myMemberId,
    members: [
      {
        id: myMemberId,
        name: me?.name ?? "You",
        email: me?.email ?? null,
        userId: me?.id ?? null,
      },
    ],
    expenses: [],
    settlements: [],
  };

  const offlineSummary: GroupSummary = {
    id: tempId,
    name: g.name.trim(),
    type: g.type,
    currency: g.currency,
    memberCount: 1,
    mine: {},
  };

  // 1. Update TanStack Query
  client.setQueryData(["group", tempId], offlineGroup);
  client.setQueryData<GroupSummary[]>(["groups"], (prev = []) => [offlineSummary, ...prev]);

  // 2. Persist to IndexedDB
  await saveCachedQuery(`group:${tempId}`, offlineGroup);
  const currentGroups = client.getQueryData<GroupSummary[]>(["groups"]) ?? [offlineSummary];
  await saveCachedQuery("groups", currentGroups);

  // 3. Add to Outbox
  await addOutboxAction({
    id: `act_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    type: "create_group",
    groupId: tempId,
    payload: g,
  });

  await refreshPendingCount();
  return { id: tempId };
}

/** Add a member to a group offline into local cache & outbox */
export async function saveOfflineMember(
  client: QueryClient,
  groupId: string,
  name: string,
  email?: string | null,
): Promise<{ id: string }> {
  const memberId = `mem_off_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;

  // Update group detail in cache
  const group = client.getQueryData<GroupDetail>(["group", groupId]);
  if (group) {
    const updated: GroupDetail = {
      ...group,
      members: [
        ...group.members,
        {
          id: memberId,
          name: name.trim(),
          email: email?.trim() || null,
          userId: null,
        },
      ],
    };
    client.setQueryData(["group", groupId], updated);
    await saveCachedQuery(`group:${groupId}`, updated);
  }

  // Update group summary memberCount
  client.setQueryData<GroupSummary[]>(["groups"], (prev = []) =>
    prev.map((g) => (g.id === groupId ? { ...g, memberCount: g.memberCount + 1 } : g)),
  );

  // Add to outbox
  await addOutboxAction({
    id: `act_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    type: "add_member",
    groupId,
    payload: { name: name.trim(), email: email?.trim() || undefined },
  });

  await refreshPendingCount();
  return { id: memberId };
}

/** Pre-populate TanStack Query from IndexedDB cache on app launch */
export async function hydrateQueryCache(client: QueryClient): Promise<void> {
  try {
    const cached = await getAllCachedQueries();
    for (const [key, data] of Object.entries(cached)) {
      if (key === "me") {
        client.setQueryData(["me"], data);
      } else if (key === "groups") {
        client.setQueryData(["groups"], data);
      } else if (key === "activity") {
        client.setQueryData(["activity"], data);
      } else if (key === "friends") {
        client.setQueryData(["friends"], data);
      } else if (key === "config") {
        client.setQueryData(["config"], data);
      } else if (key.startsWith("group:")) {
        const id = key.slice("group:".length);
        client.setQueryData(["group", id], data);
      }
    }
  } catch (e) {
    console.warn("Failed to hydrate cache from IndexedDB", e);
  }
}

/** Initialize offline support: register SW, watch queries for caching, and hydrate cache */
export function initOfflineSupport(client: QueryClient): void {
  // 1. Register Service Worker in production/PWA mode
  if (typeof window !== "undefined" && "serviceWorker" in navigator) {
    const reg = () => {
      navigator.serviceWorker.register("/sw.js").then((r) => r.update()).catch((err) => {
        console.warn("ServiceWorker registration failed", err);
      });
    };
    if (document.readyState === "complete") {
      reg();
    } else {
      window.addEventListener("load", reg);
    }
  }

  // 2. Hydrate TanStack Query from IndexedDB cache
  void hydrateQueryCache(client).then(() => {
    // If online, try syncing any lingering outbox actions
    if (navigator.onLine) {
      void syncOutbox(client);
    }
  });

  // 3. Keep IndexedDB updated whenever queries finish successfully, and prefetch related tabs
  client.getQueryCache().subscribe((event) => {
    if (event.type === "updated" && event.action.type === "success") {
      const qKey = event.query.queryKey;
      const data = event.query.state.data;
      if (!data) return;

      if (qKey[0] === "me") {
        void saveCachedQuery("me", data);
        // Pre-cache activity and friends so all bottom navigation tabs work offline immediately
        if (typeof navigator !== "undefined" && navigator.onLine) {
          void client.prefetchQuery({ queryKey: ["activity"], queryFn: () => api<ActivityItem[]>("GET", "/activity") });
          void client.prefetchQuery({ queryKey: ["friends"], queryFn: () => api<FriendSuggestion[]>("GET", "/friends") });
        }
      } else if (qKey[0] === "groups") {
        void saveCachedQuery("groups", data);
        // Pre-cache group details for existing groups so clicking any group works offline
        if (typeof navigator !== "undefined" && navigator.onLine && Array.isArray(data)) {
          for (const g of (data as GroupSummary[]).slice(0, 15)) {
            void client.prefetchQuery({ queryKey: ["group", g.id], queryFn: () => api<GroupDetail>("GET", `/groups/${g.id}`) });
          }
        }
      } else if (qKey[0] === "group" && typeof qKey[1] === "string") {
        void saveCachedQuery(`group:${qKey[1]}`, data);
      } else if (qKey[0] === "activity") {
        void saveCachedQuery("activity", data);
      } else if (qKey[0] === "friends") {
        void saveCachedQuery("friends", data);
      } else if (qKey[0] === "config") {
        void saveCachedQuery("config", data);
      }
    }
  });
}

/** Helper to optimistically save an expense while offline */
export async function saveOfflineExpense(
  client: QueryClient,
  groupId: string,
  e: ExpenseInput,
  expenseId?: string,
): Promise<{ id: string }> {
  const id = expenseId || `offline_${crypto.randomUUID()}`;
  const currentUser = client.getQueryData<User>(["me"]);

  const fullExpense: Expense = {
    id,
    groupId,
    description: e.description,
    category: e.category,
    currency: e.currency,
    amount: e.amount,
    date: e.date,
    splitMode: e.splitMode,
    splitInputs: e.splitInputs ?? null,
    shares: e.shares,
  };

  // Optimistically update group detail
  client.setQueryData<GroupDetail>(["group", groupId], (old) => {
    if (!old) return old;
    const existingIdx = old.expenses.findIndex((item) => item.id === id);
    let nextExpenses = [...old.expenses];
    if (existingIdx >= 0) {
      nextExpenses[existingIdx] = fullExpense;
    } else {
      nextExpenses = [fullExpense, ...nextExpenses];
    }
    const updated = { ...old, expenses: nextExpenses };
    void saveCachedQuery(`group:${groupId}`, updated);
    return updated;
  });

  // Optimistically update group summary in groups list
  client.setQueryData<GroupSummary[]>(["groups"], (old) => {
    if (!old) return old;
    const next = old.map((g) => {
      if (g.id !== groupId) return g;
      const myShare = e.shares.find((s) => s.memberId === g.id || s.memberId === currentUser?.id);
      const netChange = myShare ? myShare.paid - myShare.owed : 0;
      const currentNet = g.mine[e.currency] ?? 0;
      return {
        ...g,
        expenseCount: (g.expenseCount ?? 0) + (expenseId ? 0 : 1),
        mine: { ...g.mine, [e.currency]: currentNet + netChange },
      };
    });
    void saveCachedQuery("groups", next);
    return next;
  });

  // Add to outbox
  await addOutboxAction({
    id,
    type: expenseId ? "update_expense" : "create_expense",
    groupId,
    targetId: expenseId,
    payload: e,
  });

  await refreshPendingCount();
  return { id };
}

/** Helper to optimistically save a settlement while offline */
export async function saveOfflineSettlement(
  client: QueryClient,
  groupId: string,
  s: SettlementInput,
): Promise<{ id: string }> {
  const id = `offline_${crypto.randomUUID()}`;

  const fullSettlement: Settlement = {
    id,
    groupId,
    currency: s.currency,
    from: s.from,
    to: s.to,
    amount: s.amount,
    date: s.date,
    method: s.method,
    note: s.note,
  };

  client.setQueryData<GroupDetail>(["group", groupId], (old) => {
    if (!old) return old;
    const updated = {
      ...old,
      settlements: [fullSettlement, ...old.settlements],
    };
    void saveCachedQuery(`group:${groupId}`, updated);
    return updated;
  });

  await addOutboxAction({
    id,
    type: "create_settlement",
    groupId,
    payload: s,
  });

  await refreshPendingCount();
  return { id };
}

/** Helper to optimistically delete an expense while offline */
export async function deleteOfflineExpense(
  client: QueryClient,
  groupId: string,
  expenseId: string,
): Promise<void> {
  client.setQueryData<GroupDetail>(["group", groupId], (old) => {
    if (!old) return old;
    const updated = {
      ...old,
      expenses: old.expenses.filter((e) => e.id !== expenseId),
    };
    void saveCachedQuery(`group:${groupId}`, updated);
    return updated;
  });

  await addOutboxAction({
    id: `del_exp_${crypto.randomUUID()}`,
    type: "delete_expense",
    groupId,
    targetId: expenseId,
  });

  await refreshPendingCount();
}

/** Helper to optimistically delete a settlement while offline */
export async function deleteOfflineSettlement(
  client: QueryClient,
  groupId: string,
  settlementId: string,
): Promise<void> {
  client.setQueryData<GroupDetail>(["group", groupId], (old) => {
    if (!old) return old;
    const updated = {
      ...old,
      settlements: old.settlements.filter((s) => s.id !== settlementId),
    };
    void saveCachedQuery(`group:${groupId}`, updated);
    return updated;
  });

  await addOutboxAction({
    id: `del_set_${crypto.randomUUID()}`,
    type: "delete_settlement",
    groupId,
    targetId: settlementId,
  });

  await refreshPendingCount();
}
