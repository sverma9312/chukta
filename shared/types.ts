/** Shapes exchanged between the API (worker/) and the app (src/). */

export const GROUP_TYPES = ["trip", "home", "couple", "other"] as const;
export const ALL_GROUP_TYPES = ["trip", "home", "couple", "other", "individual"] as const;
export type GroupType = (typeof ALL_GROUP_TYPES)[number];

export const CATEGORIES = [
  "general",
  "food",
  "groceries",
  "travel",
  "stay",
  "rent",
  "utilities",
  "shopping",
  "entertainment",
  "fuel",
] as const;
export type Category = (typeof CATEGORIES)[number];

export const PAYMENT_METHODS = ["cash", "upi", "bank", "other"] as const;
export type PaymentMethod = (typeof PAYMENT_METHODS)[number];

export const SPLIT_MODES = ["equal", "exact", "percent", "shares"] as const;
export type SplitMode = (typeof SPLIT_MODES)[number];

export const LANGS = ["en", "hi"] as const;
export type Lang = (typeof LANGS)[number];

export interface User {
  id: string;
  email: string;
  name: string;
  lang: Lang;
  currency: string;
  avatar?: string | null;
  notifyGroup: boolean;
  notifyExpense: boolean;
  notifyPayment: boolean;
}

export interface AppConfig {
  /** Null until a Google OAuth client ID is configured. */
  googleClientId: string | null;
  emailLogin: boolean;
}

/** A seat in a group. userId is null until a signed-up person claims it. */
export interface Member {
  id: string;
  name: string;
  email: string | null;
  userId: string | null;
  avatar?: string | null;
}

export interface FriendSuggestion {
  name: string;
  email: string | null;
  avatar: string | null;
  userId: string | null;
}

export interface Share {
  memberId: string;
  paid: number;
  owed: number;
}

export interface Expense {
  id: string;
  groupId: string;
  description: string;
  category: Category;
  currency: string;
  amount: number;
  date: string;
  splitMode: SplitMode;
  /** What was typed for a percent or shares split (member id → value), so it can be edited later. */
  splitInputs: Record<string, number> | null;
  shares: Share[];
}

export type ExpenseInput = Omit<Expense, "id" | "groupId">;

export interface Settlement {
  id: string;
  groupId: string;
  currency: string;
  from: string;
  to: string;
  amount: number;
  date: string;
  method: PaymentMethod;
  note: string | null;
}

export type SettlementInput = Omit<Settlement, "id" | "groupId">;

export interface GroupSummary {
  id: string;
  name: string;
  type: GroupType;
  currency: string;
  startDate?: string | null;
  endDate?: string | null;
  memberCount: number;
  /** My net position per currency: positive means I get money back. */
  mine: Record<string, number>;
  expenseCount?: number;
  settlementCount?: number;
}

export function isGroupSettled(group: GroupSummary): boolean {
  return (group.settlementCount ?? 0) > 0 && Object.values(group.mine).every((v) => v === 0);
}

export function isIndividualSplit(group: GroupSummary | GroupDetail): boolean {
  if (group.type === "individual") return true;
  const count = "memberCount" in group ? group.memberCount : group.members?.length ?? 1;
  return (group.type === "other" || group.type === "couple") && count <= 2;
}

export interface GroupDetail {
  id: string;
  name: string;
  type: GroupType;
  currency: string;
  startDate?: string | null;
  endDate?: string | null;
  simplify: boolean;
  inviteToken: string;
  createdBy: string;
  myMemberId: string;
  members: Member[];
  expenses: Expense[];
  settlements: Settlement[];
}

export interface InviteInfo {
  groupId: string;
  groupName: string;
  groupType: GroupType;
  alreadyMember: boolean;
  /** Seats nobody has claimed yet; the person joining may be one of them. */
  openSeats: { id: string; name: string }[];
}

export type ActivityType =
  | "group_created"
  | "group_deleted"
  | "member_added"
  | "member_joined"
  | "expense_added"
  | "expense_updated"
  | "expense_deleted"
  | "payment_added"
  | "payment_deleted";

export interface ActivityData {
  /** member_added / member_joined / group_deleted */
  name?: string;
  groupId?: string;
  /** expense_deleted */
  expenseId?: string;
  /** payment_deleted */
  paymentId?: string;
  /** User id of the person added, when they already have an account. */
  userId?: string | null;
  /** expense_* */
  description?: string;
  /** Net effect per user id: positive lent, negative borrowed. */
  nets?: Record<string, number>;
  /** expense_* and payment_* */
  amount?: number;
  currency?: string;
  /** payment_* */
  fromName?: string;
  fromUserId?: string | null;
  toName?: string;
  toUserId?: string | null;
}

export interface ActivityItem {
  id: string;
  groupId: string;
  groupName: string;
  groupDeleted?: boolean;
  canRevert?: boolean;
  actorId: string;
  actorName: string;
  type: ActivityType;
  data: ActivityData;
  createdAt: number;
}

export type FeedbackType = "suggestion" | "bug" | "query";

export interface FeedbackInput {
  type: FeedbackType;
  subject: string;
  message: string;
}

