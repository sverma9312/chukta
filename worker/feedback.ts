import { Hono } from "hono";
import type { FeedbackInput } from "../shared/types";
import { sendFeedbackEmail } from "./email";
import { ApiError, type AppEnv } from "./env";

export const feedback = new Hono<AppEnv>();

feedback.post("/feedback", async (c) => {
  const user = c.var.user;
  const body = await c.req.json<FeedbackInput>().catch(() => null);

  if (!body || !body.subject?.trim() || !body.message?.trim()) {
    throw new ApiError(400, "invalid_input");
  }

  const trimmedSubject = body.subject.trim().slice(0, 150);
  const trimmedMessage = body.message.trim().slice(0, 4000);
  const validTypes = ["suggestion", "bug", "query"];
  const type = validTypes.includes(body.type) ? body.type : "suggestion";

  const ok = await sendFeedbackEmail(c.env, user, {
    type,
    subject: trimmedSubject,
    message: trimmedMessage,
  });

  if (!ok) {
    throw new ApiError(502, "email_failed");
  }

  return c.json({ ok: true });
});
