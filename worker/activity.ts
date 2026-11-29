import { Hono } from "hono";
import type { ActivityData, ActivityItem, ActivityType } from "../shared/types";
import { queueNotifications } from "./email";
import { newId, type AppEnv, type Ctx } from "./env";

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
    `SELECT a.id, a.group_id, g.name AS group_name, a.actor_id, u.name AS actor_name, a.type, a.data, a.created_at
     FROM activity a
     JOIN groups g ON g.id = a.group_id
     JOIN users u ON u.id = a.actor_id
     WHERE g.deleted_at IS NULL
       AND a.group_id IN (SELECT group_id FROM group_members WHERE user_id = ?)
     ORDER BY a.created_at DESC
     LIMIT 100`,
  )
    .bind(c.var.user.id)
    .all<{
      id: string;
      group_id: string;
      group_name: string;
      actor_id: string;
      actor_name: string;
      type: ActivityType;
      data: string;
      created_at: number;
    }>();
  return c.json<ActivityItem[]>(
    results.map((r) => ({
      id: r.id,
      groupId: r.group_id,
      groupName: r.group_name,
      actorId: r.actor_id,
      actorName: r.actor_name,
      type: r.type,
      data: JSON.parse(r.data) as ActivityData,
      createdAt: r.created_at,
    })),
  );
});
