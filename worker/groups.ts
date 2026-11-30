import { Hono } from "hono";
import { isCurrency } from "../shared/currencies";
import {
  ALL_GROUP_TYPES,
  type Category,
  type Expense,
  type FriendSuggestion,
  type GroupDetail,
  type GroupSummary,
  type GroupType,
  type InviteInfo,
  type Member,
  type PaymentMethod,
  type Settlement,
  type SplitMode,
} from "../shared/types";
import { recordActivity } from "./activity";
import { ApiError, email, newId, oneOf, readJson, str, type AppEnv, type Ctx } from "./env";

const MAX_MEMBERS = 50;

export interface GroupRow {
  id: string;
  name: string;
  type: GroupType;
  currency: string;
  simplify: number;
  invite_token: string;
  created_by: string;
  start_date: string | null;
  end_date: string | null;
  /** The signed-in user's seat in this group. */
  my_member: string;
}

/** The group, if it exists and the signed-in user is a member; otherwise 404. */
export async function loadGroup(c: Ctx, groupId: string): Promise<GroupRow> {
  const row = await c.env.DB.prepare(
    `SELECT g.id, g.name, g.type, g.currency, g.simplify, g.invite_token, g.created_by, g.start_date, g.end_date, m.id AS my_member
     FROM groups g JOIN group_members m ON m.group_id = g.id AND m.user_id = ?
     WHERE g.id = ? AND g.deleted_at IS NULL`,
  )
    .bind(c.var.user.id, groupId)
    .first<GroupRow>();
  if (!row) throw new ApiError(404, "group_not_found");
  return row;
}

/** Members in join order. Emails are only exposed for seats nobody has claimed. */
export async function loadMembers(db: D1Database, groupId: string): Promise<Member[]> {
  const { results } = await db
    .prepare(
      `SELECT m.id, COALESCE(u.name, m.name) AS name, m.email, m.user_id, u.avatar
       FROM group_members m LEFT JOIN users u ON u.id = m.user_id
       WHERE m.group_id = ? ORDER BY m.created_at, m.id`,
    )
    .bind(groupId)
    .all<{ id: string; name: string; email: string | null; user_id: string | null; avatar: string | null }>();
  return results.map((r) => ({ id: r.id, name: r.name, email: r.user_id ? null : r.email, userId: r.user_id, avatar: r.avatar ?? null }));
}

/**
 * Checks if the user is already a member of an active (non-deleted, unsettled) group
 * with the given name (case-insensitive, trimmed).
 */
export async function findActiveGroupWithName(
  db: D1Database,
  userId: string,
  name: string,
  excludeGroupId?: string,
): Promise<{ exists: boolean; id?: string; name?: string }> {
  const trimmed = name.trim();
  if (!trimmed) return { exists: false };

  const { results: matchingGroups } = await db
    .prepare(
      `SELECT g.id, g.name,
              (SELECT COUNT(*) FROM settlements WHERE group_id = g.id AND deleted_at IS NULL) AS settlement_count
       FROM groups g
       JOIN group_members m ON m.group_id = g.id AND m.user_id = ?1
       WHERE g.deleted_at IS NULL
         AND LOWER(TRIM(g.name)) = LOWER(?2)
         AND (?3 IS NULL OR g.id != ?3)`,
    )
    .bind(userId, trimmed, excludeGroupId ?? null)
    .all<{ id: string; name: string; settlement_count: number }>();

  if (matchingGroups.length === 0) return { exists: false };

  for (const grp of matchingGroups) {
    if (grp.settlement_count === 0) {
      return { exists: true, id: grp.id, name: grp.name };
    }

    const [fromExp, fromPay] = await db.batch<{ currency: string; net: number }>([
      db
        .prepare(
          `SELECT e.currency, SUM(s.paid - s.owed) AS net
           FROM expense_shares s
           JOIN expenses e ON e.id = s.expense_id
           JOIN group_members m ON m.id = s.member_id
           WHERE m.user_id = ?1 AND e.group_id = ?2 AND e.deleted_at IS NULL
           GROUP BY e.currency`,
        )
        .bind(userId, grp.id),
      db
        .prepare(
          `SELECT st.currency,
                  SUM(CASE WHEN fm.user_id = ?1 THEN st.amount ELSE -st.amount END) AS net
           FROM settlements st
           JOIN group_members fm ON fm.id = st.from_member
           JOIN group_members tm ON tm.id = st.to_member
           WHERE st.group_id = ?2 AND st.deleted_at IS NULL AND (fm.user_id = ?1 OR tm.user_id = ?1)
           GROUP BY st.currency`,
        )
        .bind(userId, grp.id),
    ]);

    const perCurrency: Record<string, number> = {};
    for (const r of [...fromExp.results, ...fromPay.results]) {
      perCurrency[r.currency] = (perCurrency[r.currency] ?? 0) + r.net;
    }

    const isSettled = Object.values(perCurrency).every((v) => v === 0);
    if (!isSettled) {
      return { exists: true, id: grp.id, name: grp.name };
    }
  }

  return { exists: false };
}


export const groups = new Hono<AppEnv>();

groups.get("/friends", async (c) => {
  const me = c.var.user;
  const { results } = await c.env.DB.prepare(
    `SELECT
       COALESCE(u.name, m.name) AS name,
       COALESCE(u.email, m.email) AS email,
       u.avatar,
       m.user_id AS userId,
       MAX(m.created_at) AS last_active
     FROM group_members my_m
     JOIN group_members m ON m.group_id = my_m.group_id AND m.id != my_m.id
     JOIN groups g ON g.id = my_m.group_id AND g.deleted_at IS NULL
     LEFT JOIN users u ON u.id = m.user_id
     WHERE my_m.user_id = ?
       AND (m.user_id IS NULL OR m.user_id != ?)
       AND (m.email IS NULL OR LOWER(m.email) != LOWER(?))
       AND TRIM(COALESCE(u.name, m.name)) != ''
     GROUP BY COALESCE(LOWER(u.email), LOWER(m.email), LOWER(m.name))
     ORDER BY last_active DESC
     LIMIT 30`,
  )
    .bind(me.id, me.id, me.email)
    .all<{ name: string; email: string | null; avatar: string | null; userId: string | null }>();

  return c.json<FriendSuggestion[]>(
    results.map((r) => ({
      name: r.name,
      email: r.email ?? null,
      avatar: r.avatar ?? null,
      userId: r.userId ?? null,
    })),
  );
});

groups.get("/groups", async (c) => {
  const db = c.env.DB;
  const me = c.var.user.id;
  const [list, fromExpenses, fromPayments] = await db.batch<Record<string, unknown>>([
    db
      .prepare(
        `SELECT g.id, g.name, g.type, g.currency, g.start_date, g.end_date,
                (SELECT COUNT(*) FROM group_members WHERE group_id = g.id) AS member_count,
                (SELECT COUNT(*) FROM expenses WHERE group_id = g.id AND deleted_at IS NULL) AS expense_count,
                (SELECT COUNT(*) FROM settlements WHERE group_id = g.id AND deleted_at IS NULL) AS settlement_count
         FROM groups g JOIN group_members m ON m.group_id = g.id AND m.user_id = ?
         WHERE g.deleted_at IS NULL ORDER BY g.created_at DESC`,
      )
      .bind(me),
    db
      .prepare(
        `SELECT e.group_id, e.currency, SUM(s.paid - s.owed) AS net
         FROM expense_shares s
         JOIN expenses e ON e.id = s.expense_id
         JOIN group_members m ON m.id = s.member_id
         WHERE m.user_id = ? AND e.deleted_at IS NULL
         GROUP BY e.group_id, e.currency`,
      )
      .bind(me),
    // Paying someone raises my balance; being paid lowers it.
    db
      .prepare(
        `SELECT st.group_id, st.currency,
                SUM(CASE WHEN fm.user_id = ?1 THEN st.amount ELSE -st.amount END) AS net
         FROM settlements st
         JOIN group_members fm ON fm.id = st.from_member
         JOIN group_members tm ON tm.id = st.to_member
         WHERE st.deleted_at IS NULL AND (fm.user_id = ?1 OR tm.user_id = ?1)
         GROUP BY st.group_id, st.currency`,
      )
      .bind(me),
  ]);

  const mine = new Map<string, Record<string, number>>();
  for (const r of [...fromExpenses!.results, ...fromPayments!.results] as { group_id: string; currency: string; net: number }[]) {
    const perCurrency = mine.get(r.group_id) ?? {};
    perCurrency[r.currency] = (perCurrency[r.currency] ?? 0) + r.net;
    mine.set(r.group_id, perCurrency);
  }

  type ListRow = {
    id: string;
    name: string;
    type: GroupType;
    currency: string;
    start_date: string | null;
    end_date: string | null;
    member_count: number;
    expense_count: number;
    settlement_count: number;
  };
  return c.json<GroupSummary[]>(
    (list!.results as ListRow[]).map((g) => ({
      id: g.id,
      name: g.name,
      type: g.type,
      currency: g.currency,
      startDate: g.start_date,
      endDate: g.end_date,
      memberCount: g.member_count,
      expenseCount: g.expense_count ?? 0,
      settlementCount: g.settlement_count ?? 0,
      mine: Object.fromEntries(Object.entries(mine.get(g.id) ?? {}).filter(([, v]) => v !== 0)),
    })),
  );
});

groups.post("/groups", async (c) => {
  const body = await readJson(c);
  const name = str(body.name, 60);
  const type = oneOf(body.type, ALL_GROUP_TYPES);
  const currency = str(body.currency, 3);
  if (!isCurrency(currency)) throw new ApiError(400, "invalid_input");
  const startDate = body.startDate ? str(body.startDate, 10) : null;
  const endDate = body.endDate ? str(body.endDate, 10) : null;

  const db = c.env.DB;
  const user = c.var.user;

  const activeGroup = await findActiveGroupWithName(db, user.id, name);
  if (activeGroup.exists) {
    throw new ApiError(409, "active_group_name_exists", { name: activeGroup.name || name });
  }

  const id = newId();
  const now = Date.now();
  await db.batch([
    db
      .prepare("INSERT INTO groups (id, name, type, currency, invite_token, created_by, start_date, end_date, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)")
      .bind(id, name, type, currency, newId(), user.id, startDate, endDate, now),
    db
      .prepare("INSERT INTO group_members (id, group_id, user_id, name, email, created_at) VALUES (?, ?, ?, ?, ?, ?)")
      .bind(newId(), id, user.id, user.name, user.email, now),
    recordActivity(c, { id, name }, "group_created", {}).stmt,
  ]);
  return c.json({ id }, 201);
});

groups.get("/groups/:id", async (c) => {
  const db = c.env.DB;
  const g = await loadGroup(c, c.req.param("id"));

  const [expenseRows, shareRows, settlementRows] = await db.batch<Record<string, unknown>>([
    db
      .prepare(
        `SELECT id, description, category, currency, amount, date, split_mode, split_inputs FROM expenses
         WHERE group_id = ? AND deleted_at IS NULL ORDER BY date DESC, created_at DESC`,
      )
      .bind(g.id),
    db
      .prepare(
        `SELECT s.expense_id, s.member_id, s.paid, s.owed FROM expense_shares s
         JOIN expenses e ON e.id = s.expense_id WHERE e.group_id = ? AND e.deleted_at IS NULL`,
      )
      .bind(g.id),
    db
      .prepare(
        `SELECT id, currency, from_member, to_member, amount, date, method, note FROM settlements
         WHERE group_id = ? AND deleted_at IS NULL ORDER BY date DESC, created_at DESC`,
      )
      .bind(g.id),
  ]);

  const shares = new Map<string, Expense["shares"]>();
  for (const s of shareRows!.results as { expense_id: string; member_id: string; paid: number; owed: number }[]) {
    shares.set(s.expense_id, [...(shares.get(s.expense_id) ?? []), { memberId: s.member_id, paid: s.paid, owed: s.owed }]);
  }

  type ExpenseRow = { id: string; description: string; category: Category; currency: string; amount: number; date: string; split_mode: SplitMode; split_inputs: string | null };
  type SettlementRow = { id: string; currency: string; from_member: string; to_member: string; amount: number; date: string; method: PaymentMethod; note: string | null };

  return c.json<GroupDetail>({
    id: g.id,
    name: g.name,
    type: g.type,
    currency: g.currency,
    startDate: g.start_date,
    endDate: g.end_date,
    simplify: g.simplify === 1,
    inviteToken: g.invite_token,
    createdBy: g.created_by,
    myMemberId: g.my_member,
    members: await loadMembers(db, g.id),
    expenses: (expenseRows!.results as ExpenseRow[]).map((e) => ({
      id: e.id,
      groupId: g.id,
      description: e.description,
      category: e.category,
      currency: e.currency,
      amount: e.amount,
      date: e.date,
      splitMode: e.split_mode,
      splitInputs: e.split_inputs ? (JSON.parse(e.split_inputs) as Record<string, number>) : null,
      shares: shares.get(e.id) ?? [],
    })),
    settlements: (settlementRows!.results as SettlementRow[]).map(
      (s): Settlement => ({
        id: s.id,
        groupId: g.id,
        currency: s.currency,
        from: s.from_member,
        to: s.to_member,
        amount: s.amount,
        date: s.date,
        method: s.method,
        note: s.note,
      }),
    ),
  });
});

groups.patch("/groups/:id", async (c) => {
  const g = await loadGroup(c, c.req.param("id"));
  const body = await readJson(c);
  const name = body.name === undefined ? g.name : str(body.name, 60);

  if (body.name !== undefined && name.trim().toLowerCase() !== g.name.trim().toLowerCase()) {
    const activeGroup = await findActiveGroupWithName(c.env.DB, c.var.user.id, name, g.id);
    if (activeGroup.exists) {
      throw new ApiError(409, "active_group_name_exists", { name: activeGroup.name || name });
    }
  }

  const type = body.type === undefined ? g.type : oneOf(body.type, ALL_GROUP_TYPES);
  const currency = body.currency === undefined ? g.currency : str(body.currency, 3);
  if (!isCurrency(currency)) throw new ApiError(400, "invalid_input");
  const simplify = body.simplify === undefined ? g.simplify : body.simplify === true ? 1 : 0;
  const startDate = body.startDate === undefined ? g.start_date : body.startDate ? str(body.startDate, 10) : null;
  const endDate = body.endDate === undefined ? g.end_date : body.endDate ? str(body.endDate, 10) : null;
  await c.env.DB.prepare("UPDATE groups SET name = ?, type = ?, currency = ?, simplify = ?, start_date = ?, end_date = ? WHERE id = ?")
    .bind(name, type, currency, simplify, startDate, endDate, g.id)
    .run();
  return c.json({});
});

groups.delete("/groups/:id", async (c) => {
  const g = await loadGroup(c, c.req.param("id"));
  const members = await loadMembers(c.env.DB, g.id);
  const act = recordActivity(c, g, "group_deleted", { name: g.name, groupId: g.id });
  await c.env.DB.batch([
    c.env.DB.prepare("UPDATE groups SET deleted_at = ? WHERE id = ?").bind(Date.now(), g.id),
    act.stmt,
  ]);
  act.notify(members.map((m) => m.userId));
  return c.json({});
});

groups.post("/groups/:id/members", async (c) => {
  const db = c.env.DB;
  const g = await loadGroup(c, c.req.param("id"));
  const body = await readJson(c);
  const address = body.email === undefined || body.email === "" ? null : email(body.email);
  let name = str(body.name, 60);

  const count = await db.prepare("SELECT COUNT(*) AS n FROM group_members WHERE group_id = ?").bind(g.id).first<{ n: number }>();
  if ((count?.n ?? 0) >= MAX_MEMBERS) throw new ApiError(409, "group_full");

  // Someone who already has an account gets the seat straight away.
  let userId: string | null = null;
  if (address) {
    const existing = await db.prepare("SELECT id, name FROM users WHERE email = ?").bind(address).first<{ id: string; name: string }>();
    const taken = await db
      .prepare("SELECT 1 FROM group_members WHERE group_id = ?1 AND (email = ?2 OR user_id = ?3)")
      .bind(g.id, address, existing?.id ?? "")
      .first();
    if (taken) throw new ApiError(409, "already_member");
    if (existing) {
      userId = existing.id;
      name = existing.name;
    }
  }

  const id = newId();
  const act = recordActivity(c, g, "member_added", { name, userId });
  await db.batch([
    db
      .prepare("INSERT INTO group_members (id, group_id, user_id, name, email, created_at) VALUES (?, ?, ?, ?, ?, ?)")
      .bind(id, g.id, userId, name, address, Date.now()),
    act.stmt,
  ]);
  act.notify([userId]);
  return c.json({ id }, 201);
});

/** Removes a seat added by mistake: only unclaimed seats with no expenses or payments. */
groups.delete("/groups/:id/members/:memberId", async (c) => {
  const db = c.env.DB;
  const g = await loadGroup(c, c.req.param("id"));
  const memberId = c.req.param("memberId");
  const seat = await db
    .prepare("SELECT user_id FROM group_members WHERE id = ? AND group_id = ?")
    .bind(memberId, g.id)
    .first<{ user_id: string | null }>();
  if (!seat) throw new ApiError(404, "member_not_found");
  const used = await db
    .prepare(
      `SELECT 1 FROM expense_shares WHERE member_id = ?1
       UNION ALL SELECT 1 FROM settlements WHERE from_member = ?1 OR to_member = ?1 LIMIT 1`,
    )
    .bind(memberId)
    .first();
  if (seat.user_id || used) throw new ApiError(409, "member_in_use");
  await db.prepare("DELETE FROM group_members WHERE id = ?").bind(memberId).run();
  return c.json({});
});

/** Update member name and/or email. Allows linking email for unclaimed members. */
groups.patch("/groups/:id/members/:memberId", async (c) => {
  const db = c.env.DB;
  const g = await loadGroup(c, c.req.param("id"));
  const memberId = c.req.param("memberId");
  const member = await db
    .prepare("SELECT id, name, email, user_id FROM group_members WHERE id = ? AND group_id = ?")
    .bind(memberId, g.id)
    .first<{ id: string; name: string; email: string | null; user_id: string | null }>();
  if (!member) throw new ApiError(404, "member_not_found");

  const body = await readJson(c);
  let name = body.name !== undefined ? str(body.name, 60) : member.name;
  let address =
    body.email === undefined
      ? member.email
      : body.email === null || body.email === ""
        ? null
        : email(body.email);

  let userId = member.user_id;

  if (member.user_id && address !== member.email) {
    throw new ApiError(400, "already_claimed");
  }

  if (!member.user_id && address) {
    const existing = await db.prepare("SELECT id, name FROM users WHERE email = ?").bind(address).first<{ id: string; name: string }>();
    const taken = await db
      .prepare("SELECT 1 FROM group_members WHERE group_id = ?1 AND id != ?2 AND (email = ?3 OR user_id = ?4)")
      .bind(g.id, memberId, address, existing?.id ?? "")
      .first();
    if (taken) throw new ApiError(409, "already_member");

    if (existing) {
      userId = existing.id;
      name = body.name ? str(body.name, 60) : existing.name;
    }
  }

  await db
    .prepare("UPDATE group_members SET name = ?, email = ?, user_id = ? WHERE id = ?")
    .bind(name, address, userId, memberId)
    .run();

  return c.json({ id: memberId, name, email: userId ? null : address, userId });
});

interface InviteRow {
  id: string;
  name: string;
  type: GroupType;
}

async function loadInvite(c: Ctx): Promise<InviteRow> {
  const row = await c.env.DB.prepare("SELECT id, name, type FROM groups WHERE invite_token = ? AND deleted_at IS NULL")
    .bind(c.req.param("token"))
    .first<InviteRow>();
  if (!row) throw new ApiError(404, "invite_not_found");
  return row;
}

groups.get("/invites/:token", async (c) => {
  const g = await loadInvite(c);
  const members = await loadMembers(c.env.DB, g.id);
  return c.json<InviteInfo>({
    groupId: g.id,
    groupName: g.name,
    groupType: g.type,
    alreadyMember: members.some((m) => m.userId === c.var.user.id),
    openSeats: members.filter((m) => m.userId === null).map((m) => ({ id: m.id, name: m.name })),
  });
});

groups.post("/invites/:token/join", async (c) => {
  const db = c.env.DB;
  const user = c.var.user;
  const g = await loadInvite(c);
  const body = await readJson(c);

  const mine = await db.prepare("SELECT 1 FROM group_members WHERE group_id = ? AND user_id = ?").bind(g.id, user.id).first();
  if (mine) return c.json({ groupId: g.id });

  const act = recordActivity(c, g, "member_joined", { name: user.name });
  if (body.memberId !== undefined) {
    // Take over a seat a friend created for them. The WHERE keeps it atomic.
    const claimed = await db
      .prepare("UPDATE group_members SET user_id = ? WHERE id = ? AND group_id = ? AND user_id IS NULL")
      .bind(user.id, str(body.memberId, 40), g.id)
      .run();
    if (claimed.meta.changes === 0) throw new ApiError(409, "seat_taken");
    await act.stmt.run();
  } else {
    const count = await db.prepare("SELECT COUNT(*) AS n FROM group_members WHERE group_id = ?").bind(g.id).first<{ n: number }>();
    if ((count?.n ?? 0) >= MAX_MEMBERS) throw new ApiError(409, "group_full");
    await db.batch([
      db
        .prepare("INSERT INTO group_members (id, group_id, user_id, name, email, created_at) VALUES (?, ?, ?, ?, ?, ?)")
        .bind(newId(), g.id, user.id, user.name, user.email, Date.now()),
      act.stmt,
    ]);
  }
  return c.json({ groupId: g.id });
});
