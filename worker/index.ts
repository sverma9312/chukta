import { Hono } from "hono";
import { activity } from "./activity";
import { auth, requireUser } from "./auth";
import { sendDigests } from "./email";
import { ApiError, type AppEnv, type Bindings } from "./env";
import { feedback } from "./feedback";
import { groups } from "./groups";
import { ledger } from "./ledger";

const app = new Hono<AppEnv>().basePath("/api");

// The session cookie is SameSite=Lax; this also refuses any cross-site write.
app.use("*", async (c, next) => {
  if (c.req.method !== "GET" && c.req.method !== "HEAD") {
    const origin = c.req.header("Origin");
    if (!origin || new URL(origin).host !== new URL(c.req.url).host) throw new ApiError(403, "bad_origin");
  }
  await next();
});

// Sign-in routes are public; everything registered after this line needs a session.
app.route("/", auth);
app.use("*", requireUser);
app.route("/", groups);
app.route("/", ledger);
app.route("/", activity);
app.route("/", feedback);

app.notFound((c) => c.json({ error: "not_found" }, 404));

app.onError((err, c) => {
  if (err instanceof ApiError) return c.json({ error: err.code, ...(err.data ?? {}) }, err.status);
  console.error(err);
  return c.json({ error: "server_error" }, 500);
});

export default {
  fetch: app.fetch,
  scheduled(_event, env, ctx) {
    ctx.waitUntil(sendDigests(env));
  },
} satisfies ExportedHandler<Bindings>;
