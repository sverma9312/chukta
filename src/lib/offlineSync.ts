import { useEffect, useState } from "react";
import type { QueryClient } from "@tanstack/react-query";
import type {
  ActivityItem,
  Expense,
  ExpenseInput,
  FriendSuggestion,
  GroupDetail,
  GroupSummary,
  Settlement,
  SettlementInput,
  User,
} from "../../shared/types";
import { api, queryClient } from "./api";
import {
  addOutboxAction,
  getAllCachedQueries,
  getPendingOutboxActions,
  removeOutboxAction,
  saveCachedQuery,
  updateOutboxActionStatus,
} from "./offlineDb";

type SyncListener = () => void;
const listeners = new Set<SyncListener>();
function notify() {
  listeners.forEach((l) => l());
}

let isSyncing = false;
let pendingCount = 0;

export async function refreshPendingCount(): Promise<number> {
  const actions = await getPendingOutboxActions();
  pendingCount = actions.length;
  notify();
  return pendingCount;
}

export function useOnlineStatus() {
  const [online, setOnline] = useState(() => (typeof navigator !== "undefined" ? navigator.onLine : true));
  const [syncing, setSyncing] = useState(isSyncing);
  const [pending, setPending] = useState(pendingCount);

  useEffect(() => {
    const handleOnline = () => {
      setOnline(true);
      void syncOutbox(queryClient);
    };
    const handleOffline = () => {
      setOnline(false);
      void refreshPendingCount();
    };

    window.addEventListener("online", handleOnline);
    window.addEventListener("offline", handleOffline);

    const updateState = () => {
      setSyncing(isSyncing);
      setPending(pendingCount);
    };
    listeners.add(updateState);

    void refreshPendingCount();

    return () => {
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", handleOffline);
      listeners.delete(updateState);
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

  try {
    for (const action of actions) {
      try {
        await updateOutboxActionStatus(action.id, "syncing");

        if (action.type === "create_expense") {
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
        touchedGroupIds.add(action.groupId);
      } catch (err: any) {
        console.error("Failed to sync outbox action", action, err);
        await updateOutboxActionStatus(action.id, "failed", err?.message || "Sync failed");
      }
    }
  } finally {
    isSyncing = false;
    await refreshPendingCount();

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
