import { useMutation, useQuery } from "@tanstack/react-query";
import type {
  ActivityItem,
  AppConfig,
  ExpenseInput,
  FeedbackInput,
  FriendSuggestion,
  GroupDetail,
  GroupSummary,
  GroupType,
  InviteInfo,
  SettlementInput,
  User,
} from "../../shared/types";
import { ApiError, api, queryClient } from "./api";
import { getCachedQuery } from "./offlineDb";
import {
  deleteOfflineExpense,
  deleteOfflineSettlement,
  isAppOnline,
  saveOfflineExpense,
  saveOfflineGroup,
  saveOfflineSettlement,
} from "./offlineSync";

export function useConfig() {
  return useQuery({ queryKey: ["config"], queryFn: () => api<AppConfig>("GET", "/config"), staleTime: Infinity });
}

/** The signed-in user, or null when signed out. */
export function useMe() {
  return useQuery({
    queryKey: ["me"],
    queryFn: async () => {
      try {
        return await api<User>("GET", "/me");
      } catch (err: unknown) {
        if (err instanceof ApiError) {
          if (err.status === 401) return null;
          if (err.status === 0) {
            const cached = queryClient.getQueryData<User>(["me"]);
            if (cached) return cached;
            const idb = await getCachedQuery<User>("me");
            if (idb) return idb;
          }
        }
        throw err;
      }
    },
    staleTime: 5 * 60_000,
  });
}

/** The signed-in user, for screens that are only rendered behind RequireAuth. */
export function useUser(): User {
  const { data } = useMe();
  if (!data) throw new Error("useUser needs a signed-in user");
  return data;
}

/**
 * Switch the cached session to `user` (null when signed out) and drop
 * everything loaded for the previous session. The "me" entry is updated in
 * place so screens watching it react straight away.
 */
function setSession(user: User | null) {
  queryClient.setQueryData(["me"], user);
  queryClient.removeQueries({ predicate: (q) => q.queryKey[0] !== "me" && q.queryKey[0] !== "config" });
}

export const signedIn = (user: User) => setSession(user);

export function useSignOut() {
  return useMutation({
    mutationFn: () => api("POST", "/auth/logout", {}),
    onSuccess: () => setSession(null),
  });
}

export function useUpdateMe() {
  return useMutation({
    mutationFn: (patch: Partial<Omit<User, "id" | "email">>) => api<User>("PATCH", "/me", patch),
    onSuccess: (user) => queryClient.setQueryData(["me"], user),
  });
}

export function useGroups() {
  return useQuery({
    queryKey: ["groups"],
    queryFn: async () => {
      try {
        return await api<GroupSummary[]>("GET", "/groups");
      } catch (err: unknown) {
        if (err instanceof ApiError && err.status === 0) {
          const cached = queryClient.getQueryData<GroupSummary[]>(["groups"]);
          if (cached) return cached;
          const idb = await getCachedQuery<GroupSummary[]>("groups");
          if (idb) return idb;
          return [];
        }
        throw err;
      }
    },
  });
}

export function useGroup(id: string | undefined) {
  return useQuery({
    queryKey: ["group", id],
    queryFn: async () => {
      if (id?.startsWith("offline_")) {
        const cached = queryClient.getQueryData<GroupDetail>(["group", id]);
        if (cached) return cached;
        const idb = await getCachedQuery<GroupDetail>(`group:${id}`);
        if (idb) return idb;
        throw new ApiError(404, "not_found");
      }
      try {
        return await api<GroupDetail>("GET", `/groups/${id}`);
      } catch (err: unknown) {
        if (err instanceof ApiError && err.status === 0 && id) {
          const cached = queryClient.getQueryData<GroupDetail>(["group", id]);
          if (cached) return cached;
          const idb = await getCachedQuery<GroupDetail>(`group:${id}`);
          if (idb) return idb;
        }
        throw err;
      }
    },
    enabled: id !== undefined,
  });
}

export function useActivity() {
  return useQuery({
    queryKey: ["activity"],
    queryFn: async () => {
      try {
        return await api<ActivityItem[]>("GET", "/activity");
      } catch (err: unknown) {
        if (err instanceof ApiError && err.status === 0) {
          const cached = queryClient.getQueryData<ActivityItem[]>(["activity"]);
          if (cached) return cached;
          const idb = await getCachedQuery<ActivityItem[]>("activity");
          if (idb) return idb;
          return [];
        }
        throw err;
      }
    },
  });
}

export function useInvite(token: string) {
  return useQuery({ queryKey: ["invite", token], queryFn: () => api<InviteInfo>("GET", `/invites/${token}`) });
}

export function useFriends() {
  return useQuery({
    queryKey: ["friends"],
    queryFn: async () => {
      try {
        return await api<FriendSuggestion[]>("GET", "/friends");
      } catch (err: unknown) {
        if (err instanceof ApiError && err.status === 0) {
          const cached = queryClient.getQueryData<FriendSuggestion[]>(["friends"]);
          if (cached) return cached;
          const idb = await getCachedQuery<FriendSuggestion[]>("friends");
          if (idb) return idb;
          return [];
        }
        throw err;
      }
    },
  });
}

/** Anything that changes a group also changes the lists and the feed. */
function refresh(groupId?: string) {
  return Promise.all([
    queryClient.invalidateQueries({ queryKey: ["groups"] }),
    queryClient.invalidateQueries({ queryKey: ["activity"] }),
    queryClient.invalidateQueries({ queryKey: ["friends"] }),
    groupId ? queryClient.invalidateQueries({ queryKey: ["group", groupId] }) : null,
  ]);
}

export function useCreateGroup() {
  return useMutation({
    mutationFn: async (g: { name: string; type: GroupType; currency: string; startDate?: string | null; endDate?: string | null }) => {
      if (!isAppOnline()) {
        return saveOfflineGroup(queryClient, g);
      }
      try {
        return await api<{ id: string }>("POST", "/groups", g);
      } catch (err) {
        if (err instanceof ApiError && err.status === 0) {
          return saveOfflineGroup(queryClient, g);
        }
        throw err;
      }
    },
    onSuccess: (data) => {
      if (isAppOnline() && data?.id && !data.id.startsWith("offline_")) {
        void refresh(data.id);
      }
    },
  });
}

export function useUpdateGroup(groupId: string) {
  return useMutation({
    mutationFn: (patch: {
      name?: string;
      type?: GroupType;
      currency?: string;
      simplify?: boolean;
      startDate?: string | null;
      endDate?: string | null;
    }) => api("PATCH", `/groups/${groupId}`, patch),
    onSuccess: () => refresh(groupId),
  });
}

export function useDeleteGroup(groupId: string) {
  return useMutation({
    mutationFn: () => api("DELETE", `/groups/${groupId}`),
    onSuccess: () => {
      queryClient.removeQueries({ queryKey: ["group", groupId] });
      return refresh();
    },
  });
}

export function useRevertActivity() {
  return useMutation({
    mutationFn: (activityId: string) =>
      api<{ ok: boolean; type: string; id: string }>("POST", `/activity/${activityId}/revert`),
    onSuccess: () => refresh(),
  });
}

export function useAddMember(groupId: string) {
  return useMutation({
    mutationFn: (m: { name: string; email?: string }) => api("POST", `/groups/${groupId}/members`, m),
    onSuccess: () => refresh(groupId),
  });
}

export function useUpdateMember(groupId: string) {
  return useMutation({
    mutationFn: ({ memberId, ...patch }: { memberId: string; name?: string; email?: string | null }) =>
      api<{ id: string; name: string; email: string | null; userId: string | null }>(
        "PATCH",
        `/groups/${groupId}/members/${memberId}`,
        patch,
      ),
    onSuccess: () => refresh(groupId),
  });
}

export function useRemoveMember(groupId: string) {
  return useMutation({
    mutationFn: (memberId: string) => api("DELETE", `/groups/${groupId}/members/${memberId}`),
    onSuccess: () => refresh(groupId),
  });
}

export function useJoinGroup(token: string) {
  return useMutation({
    mutationFn: (memberId: string | undefined) => api<{ groupId: string }>("POST", `/invites/${token}/join`, { memberId }),
    onSuccess: () => refresh(),
  });
}

/** Create an expense, or replace one when `expenseId` is given. */
export function useSaveExpense(groupId: string, expenseId?: string) {
  return useMutation({
    mutationFn: async (e: ExpenseInput) => {
      if (groupId.startsWith("offline_") || !isAppOnline()) {
        return saveOfflineExpense(queryClient, groupId, e, expenseId);
      }
      try {
        return await (expenseId
          ? api<{ id?: string }>("PUT", `/expenses/${expenseId}`, e)
          : api<{ id: string }>("POST", `/groups/${groupId}/expenses`, e));
      } catch (err) {
        if (err instanceof ApiError && err.status === 0) {
          return saveOfflineExpense(queryClient, groupId, e, expenseId);
        }
        throw err;
      }
    },
    onSuccess: () => {
      if (isAppOnline() && !groupId.startsWith("offline_")) {
        void refresh(groupId);
      }
    },
  });
}

export function useDeleteExpense(groupId: string) {
  return useMutation({
    mutationFn: async (expenseId: string) => {
      if (groupId.startsWith("offline_") || !isAppOnline()) {
        return deleteOfflineExpense(queryClient, groupId, expenseId);
      }
      try {
        return await api("DELETE", `/expenses/${expenseId}`);
      } catch (err) {
        if (err instanceof ApiError && err.status === 0) {
          return deleteOfflineExpense(queryClient, groupId, expenseId);
        }
        throw err;
      }
    },
    onSuccess: () => {
      if (isAppOnline() && !groupId.startsWith("offline_")) {
        void refresh(groupId);
      }
    },
  });
}

export function useAddSettlement(groupId: string) {
  return useMutation({
    mutationFn: async (s: SettlementInput) => {
      if (groupId.startsWith("offline_") || !isAppOnline()) {
        return saveOfflineSettlement(queryClient, groupId, s);
      }
      try {
        return await api<{ id: string }>("POST", `/groups/${groupId}/settlements`, s);
      } catch (err) {
        if (err instanceof ApiError && err.status === 0) {
          return saveOfflineSettlement(queryClient, groupId, s);
        }
        throw err;
      }
    },
    onSuccess: () => {
      if (isAppOnline() && !groupId.startsWith("offline_")) {
        void refresh(groupId);
      }
    },
  });
}

export function useDeleteSettlement(groupId: string) {
  return useMutation({
    mutationFn: async (settlementId: string) => {
      if (groupId.startsWith("offline_") || !isAppOnline()) {
        return deleteOfflineSettlement(queryClient, groupId, settlementId);
      }
      try {
        return await api("DELETE", `/settlements/${settlementId}`);
      } catch (err) {
        if (err instanceof ApiError && err.status === 0) {
          return deleteOfflineSettlement(queryClient, groupId, settlementId);
        }
        throw err;
      }
    },
    onSuccess: () => {
      if (isAppOnline() && !groupId.startsWith("offline_")) {
        void refresh(groupId);
      }
    },
  });
}

export function useSendFeedback() {
  return useMutation({
    mutationFn: (data: FeedbackInput) => api<{ ok: boolean }>("POST", "/feedback", data),
  });
}

