import { Hono } from "hono";
import { isCurrency } from "../shared/currencies";
import { MAX_AMOUNT_MINOR } from "../shared/money";
import {
  CATEGORIES,
  PAYMENT_METHODS,
  SPLIT_MODES,
  type ActivityData,
  type ExpenseInput,
  type Member,
  type SettlementInput,
} from "../shared/types";
import { recordActivity } from "./activity";
import { ApiError, isoDate, newId, oneOf, readJson, str, type AppEnv, type Ctx } from "./env";
import { loadGroup, loadMembers, type GroupRow } from "./groups";

function amountOf(v: unknown, min: number): number {
  if (typeof v !== "number" || !Number.isSafeInteger(v) || v < min || v > MAX_AMOUNT_MINOR) {
    throw new ApiError(400, "invalid_input");
  }
  return v;
}

function currencyOf(v: unknown): string {
  const code = str(v, 3);
  if (!isCurrency(code)) throw new ApiError(400, "invalid_input");
  return code;
}

/** Validate an expense: shares must name group members and add up to the amount on both sides. */
function parseExpense(body: Record<string, unknown>, members: Member[]): ExpenseInput {
  const amount = amountOf(body.amount, 1);
  if (!Array.isArray(body.shares)) throw new ApiError(400, "invalid_input");

  const memberIds = new Set(members.map((m) => m.id));
  const seen = new Set<string>();
  const shares = (body.shares as unknown[])
    .map((raw) => {
      if (typeof raw !== "object" || raw === null) throw new ApiError(400, "invalid_input");
      const s = raw as Record<string, unknown>;
      const memberId = str(s.memberId, 40);
      if (!memberIds.has(memberId) || seen.has(memberId)) throw new ApiError(400, "invalid_input");
      seen.add(memberId);
      return { memberId, paid: amountOf(s.paid, 0), owed: amountOf(s.owed, 0) };
    })
    .filter((s) => s.paid > 0 || s.owed > 0);

  const total = (key: "paid" | "owed") => shares.reduce((sum, s) => sum + s[key], 0);
  if (total("paid") !== amount || total("owed") !== amount) throw new ApiError(400, "shares_do_not_add_up");

  const splitMode = oneOf(body.splitMode, SPLIT_MODES);
  let splitInputs: Record<string, number> | null = null;
  if ((splitMode === "percent" || splitMode === "shares") && typeof body.splitInputs === "object" && body.splitInputs !== null) {
    splitInputs = {};
    for (const [memberId, value] of Object.entries(body.splitInputs)) {
      if (!memberIds.has(memberId) || typeof value !== "number" || !(value >= 0 && value <= 1_000_000)) {
        throw new ApiError(400, "invalid_input");
      }
      splitInputs[memberId] = value;
    }
  }

  return {
    description: str(body.description, 120),
    category: oneOf(body.category, CATEGORIES),
    currency: currencyOf(body.currency),
    amount,
    date: isoDate(body.date),
    splitMode,
    splitInputs,
    shares,
  };
}

/** Activity details for an expense, including what it means for each signed-up member. */
function expenseActivity(e: Pick<ExpenseInput, "description" | "amount" | "currency" | "shares">, members: Member[]) {
  const userOf = new Map(members.map((m) => [m.id, m.userId]));
  const nets: Record<string, number> = {};
  const userIds: (string | null)[] = [];
  for (const s of e.shares) {
    const userId = userOf.get(s.memberId) ?? null;
    userIds.push(userId);
    if (userId) nets[userId] = s.paid - s.owed;
  }
  const data: ActivityData = { description: e.description, amount: e.amount, currency: e.currency, nets };
  return { data, userIds };
}

const inputsJson = (e: ExpenseInput) => (e.splitInputs ? JSON.stringify(e.splitInputs) : null);

function shareInserts(db: D1Database, expenseId: string, shares: ExpenseInput["shares"]) {
  return shares.map((s) =>
    db
      .prepare("INSERT INTO expense_shares (expense_id, member_id, paid, owed) VALUES (?, ?, ?, ?)")
      .bind(expenseId, s.memberId, s.paid, s.owed),
  );
}

/** The group that owns a live expense or payment, checking the user belongs to it. */
async function groupOf(c: Ctx, table: "expenses" | "settlements", id: string): Promise<GroupRow> {
  const row = await c.env.DB.prepare(`SELECT group_id FROM ${table} WHERE id = ? AND deleted_at IS NULL`)
    .bind(id)
    .first<{ group_id: string }>();
  if (!row) throw new ApiError(404, "not_found");
  return loadGroup(c, row.group_id);
}

export const ledger = new Hono<AppEnv>();

ledger.post("/groups/:id/expenses", async (c) => {
  const db = c.env.DB;
  const g = await loadGroup(c, c.req.param("id"));
  const members = await loadMembers(db, g.id);
  const e = parseExpense(await readJson(c), members);

  const id = newId();
  const now = Date.now();
  const { data, userIds } = expenseActivity(e, members);
  const act = recordActivity(c, g, "expense_added", data);
  await db.batch([
    db
      .prepare(
        `INSERT INTO expenses (id, group_id, description, category, currency, amount, date, split_mode, split_inputs, created_by, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .bind(id, g.id, e.description, e.category, e.currency, e.amount, e.date, e.splitMode, inputsJson(e), c.var.user.id, now, now),
    ...shareInserts(db, id, e.shares),
    act.stmt,
  ]);
  act.notify(userIds);
  return c.json({ id }, 201);
});

ledger.put("/expenses/:id", async (c) => {
  const db = c.env.DB;
  const id = c.req.param("id");
  const g = await groupOf(c, "expenses", id);
  const members = await loadMembers(db, g.id);
  const e = parseExpense(await readJson(c), members);

  const { data, userIds } = expenseActivity(e, members);
  const act = recordActivity(c, g, "expense_updated", data);
  await db.batch([
    db
      .prepare(
        "UPDATE expenses SET description = ?, category = ?, currency = ?, amount = ?, date = ?, split_mode = ?, split_inputs = ?, updated_at = ? WHERE id = ?",
      )
      .bind(e.description, e.category, e.currency, e.amount, e.date, e.splitMode, inputsJson(e), Date.now(), id),
    db.prepare("DELETE FROM expense_shares WHERE expense_id = ?").bind(id),
    ...shareInserts(db, id, e.shares),
    act.stmt,
  ]);
  act.notify(userIds);
  return c.json({});
});

ledger.delete("/expenses/:id", async (c) => {
  const db = c.env.DB;
  const id = c.req.param("id");
  const g = await groupOf(c, "expenses", id);
  const [row, shares, members] = await Promise.all([
    db.prepare("SELECT description, amount, currency FROM expenses WHERE id = ?").bind(id).first<{ description: string; amount: number; currency: string }>(),
    db.prepare("SELECT member_id AS memberId, paid, owed FROM expense_shares WHERE expense_id = ?").bind(id).all<ExpenseInput["shares"][number]>(),
    loadMembers(db, g.id),
  ]);

  const { data, userIds } = expenseActivity({ ...row!, shares: shares.results }, members);
  data.expenseId = id;
  const act = recordActivity(c, g, "expense_deleted", data);
  // The shares stay so the deleted expense can still be inspected later.
  await db.batch([db.prepare("UPDATE expenses SET deleted_at = ? WHERE id = ?").bind(Date.now(), id), act.stmt]);
  act.notify(userIds);
  return c.json({});
});

ledger.post("/groups/:id/settlements", async (c) => {
  const db = c.env.DB;
  const g = await loadGroup(c, c.req.param("id"));
  const members = await loadMembers(db, g.id);
  const body = await readJson(c);

  const from = members.find((m) => m.id === body.from);
  const to = members.find((m) => m.id === body.to);
  if (!from || !to || from.id === to.id) throw new ApiError(400, "invalid_input");
  const s: SettlementInput = {
    currency: currencyOf(body.currency),
    from: from.id,
    to: to.id,
    amount: amountOf(body.amount, 1),
    date: isoDate(body.date),
    method: oneOf(body.method, PAYMENT_METHODS),
    note: body.note === undefined || body.note === null || body.note === "" ? null : str(body.note, 200),
  };

  const id = newId();
  const act = recordActivity(c, g, "payment_added", {
    amount: s.amount,
    currency: s.currency,
    fromName: from.name,
    fromUserId: from.userId,
    toName: to.name,
    toUserId: to.userId,
  });
  await db.batch([
    db
      .prepare(
        `INSERT INTO settlements (id, group_id, currency, from_member, to_member, amount, date, method, note, created_by, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .bind(id, g.id, s.currency, s.from, s.to, s.amount, s.date, s.method, s.note, c.var.user.id, Date.now()),
    act.stmt,
  ]);
  act.notify([from.userId, to.userId]);
  return c.json({ id }, 201);
});

ledger.delete("/settlements/:id", async (c) => {
  const db = c.env.DB;
  const id = c.req.param("id");
  const g = await groupOf(c, "settlements", id);
  const row = (await db
    .prepare("SELECT currency, from_member, to_member, amount FROM settlements WHERE id = ?")
    .bind(id)
    .first<{ currency: string; from_member: string; to_member: string; amount: number }>())!;
  const members = await loadMembers(db, g.id);
  const from = members.find((m) => m.id === row.from_member);
  const to = members.find((m) => m.id === row.to_member);

  const act = recordActivity(c, g, "payment_deleted", {
    paymentId: id,
    amount: row.amount,
    currency: row.currency,
    fromName: from?.name,
    fromUserId: from?.userId,
    toName: to?.name,
    toUserId: to?.userId,
  });
  await db.batch([db.prepare("UPDATE settlements SET deleted_at = ? WHERE id = ?").bind(Date.now(), id), act.stmt]);
  act.notify([from?.userId ?? null, to?.userId ?? null]);
  return c.json({});
});
