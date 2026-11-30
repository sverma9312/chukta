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

const CONFIG_CACHE_KEY = "chukta_config_cache";

function getCachedConfig(): AppConfig | undefined {
  if (typeof window === "undefined") return undefined;
  try {
    const raw = localStorage.getItem(CONFIG_CACHE_KEY);
    if (raw) return JSON.parse(raw);
  } catch {}
  return undefined;
}

export function useConfig() {
  return useQuery({
    queryKey: ["config"],
    queryFn: async () => {
      const res = await api<AppConfig>("GET", "/config");
      try {
        localStorage.setItem(CONFIG_CACHE_KEY, JSON.stringify(res));
      } catch {}
      return res;
    },
    initialData: getCachedConfig,
    staleTime: Infinity,
  });
}

/** The signed-in user, or null when signed out. */
export function useMe() {
  return useQuery({
    queryKey: ["me"],
    queryFn: () =>
      api<User>("GET", "/me").catch((err: unknown) => {
        if (err instanceof ApiError && err.status === 401) return null;
        throw err;
      }),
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
  return useQuery({ queryKey: ["groups"], queryFn: () => api<GroupSummary[]>("GET", "/groups") });
}

export function useGroup(id: string | undefined) {
  return useQuery({
    queryKey: ["group", id],
    queryFn: () => api<GroupDetail>("GET", `/groups/${id}`),
    enabled: id !== undefined,
  });
}

export function useActivity() {
  return useQuery({ queryKey: ["activity"], queryFn: () => api<ActivityItem[]>("GET", "/activity") });
}

export function useInvite(token: string) {
  return useQuery({ queryKey: ["invite", token], queryFn: () => api<InviteInfo>("GET", `/invites/${token}`) });
}

export function useFriends() {
  return useQuery({ queryKey: ["friends"], queryFn: () => api<FriendSuggestion[]>("GET", "/friends") });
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
    mutationFn: (g: { name: string; type: GroupType; currency: string; startDate?: string | null; endDate?: string | null }) =>
      api<{ id: string }>("POST", "/groups", g),
    onSuccess: () => refresh(),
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
    mutationFn: (e: ExpenseInput) =>
      expenseId ? api("PUT", `/expenses/${expenseId}`, e) : api("POST", `/groups/${groupId}/expenses`, e),
    onSuccess: () => refresh(groupId),
  });
}

export function useDeleteExpense(groupId: string) {
  return useMutation({
    mutationFn: (expenseId: string) => api("DELETE", `/expenses/${expenseId}`),
    onSuccess: () => refresh(groupId),
  });
}

export function useAddSettlement(groupId: string) {
  return useMutation({
    mutationFn: (s: SettlementInput) => api("POST", `/groups/${groupId}/settlements`, s),
    onSuccess: () => refresh(groupId),
  });
}

export function useDeleteSettlement(groupId: string) {
  return useMutation({
    mutationFn: (settlementId: string) => api("DELETE", `/settlements/${settlementId}`),
    onSuccess: () => refresh(groupId),
  });
}

export function useSendFeedback() {
  return useMutation({
    mutationFn: (data: FeedbackInput) => api<{ ok: boolean }>("POST", "/feedback", data),
  });
}

