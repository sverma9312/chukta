import { Hono } from "hono";
import type { ActivityData, ActivityItem, ActivityType } from "../shared/types";
import { queueNotifications } from "./email";
import { ApiError, newId, type AppEnv, type Ctx } from "./env";
import { findActiveGroupWithName } from "./groups";

/**
 * Prepare an activity-feed entry for the signed-in user's action. Run `stmt`
 * in the same batch as the change it describes, then call `notify` with the
 * user ids of the people affected (the actor is skipped automatically).
 */
export function recordActivity(c: Ctx, group: { id: string; name: string }, type: ActivityType, data: ActivityData) {
  const id = newId();
  const actor = c.var.user;
  const stmt = c.env.DB.prepare(
    "INSERT INTO activity (id, group_id, actor_id, type, data, created_at) VALUES (?, ?, ?, ?, ?, ?)",
  ).bind(id, group.id, actor.id, type, JSON.stringify(data), Date.now());

  const notify = (userIds: (string | null)[]) => {
    const ids = [...new Set(userIds.filter((u): u is string => u !== null && u !== actor.id))];
    const item = { type, data, groupId: group.id, groupName: group.name, actorName: actor.name };
    c.executionCtx.waitUntil(
      queueNotifications(c.env, id, item, ids).catch((err: unknown) => console.error("notify failed", err)),
    );
  };
  return { stmt, notify };
}

export const activity = new Hono<AppEnv>();

activity.get("/activity", async (c) => {
  const { results } = await c.env.DB.prepare(
    `SELECT a.id, a.group_id, g.name AS group_name, g.deleted_at AS group_deleted_at, a.actor_id, u.name AS actor_name, a.type, a.data, a.created_at
     FROM activity a
     JOIN groups g ON g.id = a.group_id
     JOIN users u ON u.id = a.actor_id
     WHERE (g.deleted_at IS NULL OR a.type = 'group_deleted')
       AND a.group_id IN (SELECT group_id FROM group_members WHERE user_id = ?)
     ORDER BY a.created_at DESC
     LIMIT 100`,
  )
    .bind(c.var.user.id)
    .all<{
      id: string;
      group_id: string;
      group_name: string;
      group_deleted_at: number | null;
      actor_id: string;
      actor_name: string;
      type: ActivityType;
      data: string;
      created_at: number;
    }>();

  const parsed = results.map((r) => ({
    ...r,
    data: JSON.parse(r.data) as ActivityData,
  }));

  const expenseIds = parsed
    .filter((r) => r.type === "expense_deleted" && r.data.expenseId)
    .map((r) => r.data.expenseId as string);

  const paymentIds = parsed
    .filter((r) => r.type === "payment_deleted" && r.data.paymentId)
    .map((r) => r.data.paymentId as string);

  const deletedExpenseSet = new Set<string>();
  if (expenseIds.length > 0) {
    const placeholders = expenseIds.map(() => "?").join(",");
    const rows = await c.env.DB.prepare(
      `SELECT id FROM expenses WHERE id IN (${placeholders}) AND deleted_at IS NOT NULL`,
    )
      .bind(...expenseIds)
      .all<{ id: string }>();
    rows.results.forEach((row) => deletedExpenseSet.add(row.id));
  }

  const deletedPaymentSet = new Set<string>();
  if (paymentIds.length > 0) {
    const placeholders = paymentIds.map(() => "?").join(",");
    const rows = await c.env.DB.prepare(
      `SELECT id FROM settlements WHERE id IN (${placeholders}) AND deleted_at IS NOT NULL`,
    )
      .bind(...paymentIds)
      .all<{ id: string }>();
    rows.results.forEach((row) => deletedPaymentSet.add(row.id));
  }

  return c.json<ActivityItem[]>(
    parsed.map((r) => {
      let canRevert = false;
      if (r.type === "group_deleted") {
        canRevert = r.group_deleted_at !== null;
      } else if (r.type === "expense_deleted") {
        canRevert = r.data.expenseId ? deletedExpenseSet.has(r.data.expenseId) : true;
      } else if (r.type === "payment_deleted") {
        canRevert = r.data.paymentId ? deletedPaymentSet.has(r.data.paymentId) : true;
      }

      return {
        id: r.id,
        groupId: r.group_id,
        groupName: r.group_name,
        groupDeleted: r.group_deleted_at !== null,
        canRevert,
        actorId: r.actor_id,
        actorName: r.actor_name,
        type: r.type,
        data: r.data,
        createdAt: r.created_at,
      };
    }),
  );
});

activity.post("/activity/:id/revert", async (c) => {
  const user = c.var.user;
  const id = c.req.param("id");

  const actRow = await c.env.DB.prepare(
    "SELECT id, group_id, type, data FROM activity WHERE id = ?",
  )
    .bind(id)
    .first<{ id: string; group_id: string; type: ActivityType; data: string }>();

  if (!actRow) throw new ApiError(404, "not_found");

  const member = await c.env.DB.prepare(
    "SELECT id FROM group_members WHERE group_id = ? AND user_id = ?",
  )
    .bind(actRow.group_id, user.id)
    .first();

  if (!member) throw new ApiError(403, "not_group_member");

  const d = JSON.parse(actRow.data) as ActivityData;

  if (actRow.type === "group_deleted") {
    const grp = await c.env.DB.prepare("SELECT name FROM groups WHERE id = ?")
      .bind(actRow.group_id)
      .first<{ name: string }>();
    const groupName = grp?.name ?? d.name;
    if (groupName) {
      const conflict = await findActiveGroupWithName(c.env.DB, user.id, groupName, actRow.group_id);
      if (conflict.exists) {
        throw new ApiError(409, "active_group_name_exists", { name: conflict.name || groupName });
      }
    }
    await c.env.DB.prepare("UPDATE groups SET deleted_at = NULL WHERE id = ?").bind(actRow.group_id).run();
    return c.json({ ok: true, type: actRow.type, id: actRow.group_id });
  }

  if (actRow.type === "expense_deleted") {
    let expenseId = d.expenseId;
    if (!expenseId) {
      const row = await c.env.DB.prepare(
        "SELECT id FROM expenses WHERE group_id = ? AND description = ? AND amount = ? AND deleted_at IS NOT NULL ORDER BY deleted_at DESC LIMIT 1",
      )
        .bind(actRow.group_id, d.description ?? "", d.amount ?? 0)
        .first<{ id: string }>();
      expenseId = row?.id;
    }
    if (!expenseId) throw new ApiError(404, "not_found");
    await c.env.DB.prepare("UPDATE expenses SET deleted_at = NULL WHERE id = ?").bind(expenseId).run();
    return c.json({ ok: true, type: actRow.type, id: expenseId });
  }

  if (actRow.type === "payment_deleted") {
    let paymentId = d.paymentId;
    if (!paymentId) {
      const row = await c.env.DB.prepare(
        "SELECT id FROM settlements WHERE group_id = ? AND amount = ? AND deleted_at IS NOT NULL ORDER BY deleted_at DESC LIMIT 1",
      )
        .bind(actRow.group_id, d.amount ?? 0)
        .first<{ id: string }>();
      paymentId = row?.id;
    }
    if (!paymentId) throw new ApiError(404, "not_found");
    await c.env.DB.prepare("UPDATE settlements SET deleted_at = NULL WHERE id = ?").bind(paymentId).run();
    return c.json({ ok: true, type: actRow.type, id: paymentId });
  }

  throw new ApiError(400, "cannot_revert");
});
