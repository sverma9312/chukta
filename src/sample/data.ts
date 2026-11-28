/**
 * Sample data for the Phase 1 design preview. The shapes match what the API
 * will return; Phase 3 replaces this module with real queries.
 */
import { splitEqual } from "../../shared/split";

export type GroupType = "trip" | "home" | "couple" | "other";
export type Category =
  | "general"
  | "food"
  | "groceries"
  | "travel"
  | "stay"
  | "rent"
  | "utilities"
  | "shopping"
  | "entertainment"
  | "fuel";
export type PaymentMethod = "cash" | "upi" | "bank" | "other";

export interface Person {
  id: string;
  name: string;
}

export interface Group {
  id: string;
  name: string;
  type: GroupType;
  currency: string;
  simplify: boolean;
  memberIds: string[];
}

export interface Expense {
  id: string;
  groupId: string;
  description: string;
  category: Category;
  currency: string;
  amount: number;
  date: string;
  createdBy: string;
  paid: Record<string, number>;
  owed: Record<string, number>;
}

export interface Payment {
  id: string;
  groupId: string;
  currency: string;
  from: string;
  to: string;
  amount: number;
  date: string;
  method: PaymentMethod;
}

export const ME = "u_me";

export const people: Record<string, Person> = {
  u_me: { id: "u_me", name: "Aarav Mehta" },
  u_meera: { id: "u_meera", name: "Meera Iyer" },
  u_kabir: { id: "u_kabir", name: "Kabir Singh" },
  u_ishita: { id: "u_ishita", name: "Ishita Rao" },
  u_rohan: { id: "u_rohan", name: "Rohan Das" },
  u_zoya: { id: "u_zoya", name: "Zoya Khan" },
};

export const groups: Group[] = [
  {
    id: "g_goa",
    name: "Goa Trip",
    type: "trip",
    currency: "INR",
    simplify: true,
    memberIds: ["u_me", "u_meera", "u_kabir", "u_ishita"],
  },
  {
    id: "g_flat",
    name: "Flat 302",
    type: "home",
    currency: "INR",
    simplify: false,
    memberIds: ["u_me", "u_rohan", "u_zoya"],
  },
  {
    id: "g_dubai",
    name: "Dubai Stopover",
    type: "trip",
    currency: "AED",
    simplify: true,
    memberIds: ["u_me", "u_meera"],
  },
  {
    id: "g_lunch",
    name: "Office Lunches",
    type: "other",
    currency: "INR",
    simplify: true,
    memberIds: ["u_me", "u_kabir", "u_rohan"],
  },
];

let nextId = 0;
function equal(
  groupId: string,
  description: string,
  category: Category,
  rupees: number,
  payer: string,
  among: string[],
  date: string,
  currency = "INR",
): Expense {
  const amount = rupees * 100;
  const shares = splitEqual(amount, among.length);
  return {
    id: `e_${++nextId}`,
    groupId,
    description,
    category,
    currency,
    amount,
    date,
    createdBy: payer,
    paid: { [payer]: amount },
    owed: Object.fromEntries(among.map((id, i) => [id, shares[i]!])),
  };
}

const goa = ["u_me", "u_meera", "u_kabir", "u_ishita"];
const flat = ["u_me", "u_rohan", "u_zoya"];

export const expenses: Expense[] = [
  equal("g_goa", "Villa booking, 3 nights", "stay", 18000, "u_meera", goa, "2026-11-21"),
  equal("g_goa", "Scooter rentals", "travel", 2400, "u_me", goa, "2026-11-22"),
  equal("g_goa", "Dinner at the beach shack", "food", 4680, "u_kabir", goa, "2026-11-22"),
  equal("g_goa", "Groceries and snacks", "groceries", 1860, "u_ishita", goa, "2026-11-23"),
  equal("g_goa", "Parasailing", "entertainment", 6000, "u_me", ["u_me", "u_kabir", "u_ishita"], "2026-11-24"),
  equal("g_goa", "Fuel for the drive back", "fuel", 1500, "u_kabir", goa, "2026-11-27"),

  equal("g_flat", "Electricity bill", "utilities", 3450, "u_rohan", flat, "2026-11-05"),
  equal("g_flat", "Wi-Fi", "utilities", 999, "u_me", flat, "2026-11-08"),
  equal("g_flat", "Monthly groceries", "groceries", 4215, "u_me", flat, "2026-11-16"),
  equal("g_flat", "Cook's salary", "general", 6000, "u_zoya", flat, "2026-11-26"),

  equal("g_dubai", "Desert safari", "entertainment", 450, "u_meera", ["u_me", "u_meera"], "2026-10-12", "AED"),
  equal("g_dubai", "Metro cards", "travel", 60, "u_me", ["u_me", "u_meera"], "2026-10-12", "AED"),

  equal("g_lunch", "Team lunch", "food", 1500, "u_me", ["u_me", "u_kabir", "u_rohan"], "2026-11-03"),
];

export const payments: Payment[] = [
  { id: "p_1", groupId: "g_goa", currency: "INR", from: "u_kabir", to: "u_meera", amount: 200000, date: "2026-11-25", method: "upi" },
  { id: "p_2", groupId: "g_lunch", currency: "INR", from: "u_kabir", to: "u_me", amount: 50000, date: "2026-11-04", method: "upi" },
  { id: "p_3", groupId: "g_lunch", currency: "INR", from: "u_rohan", to: "u_me", amount: 50000, date: "2026-11-06", method: "cash" },
];
