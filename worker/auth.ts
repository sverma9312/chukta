import { Hono } from "hono";
import { deleteCookie, getCookie, setCookie } from "hono/cookie";
import { createMiddleware } from "hono/factory";
import { createRemoteJWKSet, jwtVerify } from "jose";
import { isCurrency } from "../shared/currencies";
import { LANGS, type AppConfig, type Lang, type User } from "../shared/types";
import { emailConfigured, sendLoginCode } from "./email";
import { ApiError, email, newId, oneOf, readJson, sha256, str, type AppEnv, type Ctx, type UserRow } from "./env";

const COOKIE = "chukta_session";
const SESSION_MS = 60 * 24 * 60 * 60 * 1000;
const CODE_TTL_MS = 10 * 60 * 1000;
const CODE_RESEND_MS = 30 * 1000;
const CODE_MAX_ATTEMPTS = 5;

const googleKeys = createRemoteJWKSet(new URL("https://www.googleapis.com/oauth2/v3/certs"));

export function toUser(row: UserRow): User {
  return {
    id: row.id,
    email: row.email,
    name: row.name,
    lang: row.lang,
    currency: row.currency,
    avatar: row.avatar ?? null,
    notifyGroup: row.notify_group === 1,
    notifyExpense: row.notify_expense === 1,
    notifyPayment: row.notify_payment === 1,
  };
}

/** Rejects requests without a valid session cookie and sets c.var.user. */
export const requireUser = createMiddleware<AppEnv>(async (c, next) => {
  const token = getCookie(c, COOKIE);
  const row = token
    ? await c.env.DB.prepare(
        "SELECT u.* FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.id = ? AND s.expires_at > ?",
      )
        .bind(await sha256(token), Date.now())
        .first<UserRow>()
    : null;
  if (!row) throw new ApiError(401, "not_signed_in");
  c.set("user", row);
  await next();
});

async function startSession(c: Ctx, userId: string) {
  const token = newId() + newId();
  const now = Date.now();
  await c.env.DB.prepare("INSERT INTO sessions (id, user_id, expires_at, created_at) VALUES (?, ?, ?, ?)")
    .bind(await sha256(token), userId, now + SESSION_MS, now)
    .run();
  setCookie(c, COOKIE, token, {
    httpOnly: true,
    secure: new URL(c.req.url).protocol === "https:",
    sameSite: "Lax",
    path: "/",
    maxAge: SESSION_MS / 1000,
  });
}

/**
 * Find the account for a verified email address, creating it on first
 * sign-in. Any seats that friends saved under this email become theirs.
 */
async function findOrCreateUser(
  db: D1Database,
  who: { email: string; name: string; googleSub?: string; lang: Lang },
): Promise<UserRow> {
  let user = who.googleSub
    ? await db.prepare("SELECT * FROM users WHERE google_sub = ?").bind(who.googleSub).first<UserRow>()
    : null;
  if (!user) {
    user = await db.prepare("SELECT * FROM users WHERE email = ?").bind(who.email).first<UserRow>();
    if (user && who.googleSub && !user.google_sub) {
      await db.prepare("UPDATE users SET google_sub = ? WHERE id = ?").bind(who.googleSub, user.id).run();
    }
  }
  if (!user) {
    const id = newId();
    await db
      .prepare("INSERT INTO users (id, email, name, google_sub, lang, created_at) VALUES (?, ?, ?, ?, ?, ?)")
      .bind(id, who.email, who.name, who.googleSub ?? null, who.lang, Date.now())
      .run();
    user = (await db.prepare("SELECT * FROM users WHERE id = ?").bind(id).first<UserRow>())!;
  }
  // OR IGNORE: skip a seat if they already hold another one in that group.
  await db
    .prepare("UPDATE OR IGNORE group_members SET user_id = ?1 WHERE user_id IS NULL AND email = ?2")
    .bind(user.id, user.email)
    .run();
  return user;
}

function langOf(v: unknown): Lang {
  return LANGS.includes(v as Lang) ? (v as Lang) : "en";
}

/** "aarav.mehta@x.com" → "Aarav Mehta", a starting name for email sign-ups. */
function nameFromEmail(address: string): string {
  const words = address.split("@")[0]!.split(/[._+-]+/).filter(Boolean);
  const name = words.map((w) => w[0]!.toUpperCase() + w.slice(1)).join(" ");
  return name || address;
}

export const auth = new Hono<AppEnv>();

auth.get("/config", (c) =>
  c.json<AppConfig>({
    googleClientId: c.env.GOOGLE_CLIENT_ID ?? null,
    emailLogin: emailConfigured(c.env) || c.env.DEV_LOGIN === "1",
  }),
);

auth.post("/auth/google", async (c) => {
  const clientId = c.env.GOOGLE_CLIENT_ID;
  if (!clientId) throw new ApiError(503, "google_login_unavailable");
  const body = await readJson(c);
  const credential = str(body.credential, 4096);

  const { payload } = await jwtVerify(credential, googleKeys, {
    issuer: ["https://accounts.google.com", "accounts.google.com"],
    audience: clientId,
  }).catch(() => {
    throw new ApiError(401, "google_token_invalid");
  });
  if (typeof payload.sub !== "string" || typeof payload.email !== "string" || payload.email_verified !== true) {
    throw new ApiError(401, "google_token_invalid");
  }
  const address = payload.email.toLowerCase();
  const user = await findOrCreateUser(c.env.DB, {
    email: address,
    name: typeof payload.name === "string" && payload.name.trim() ? payload.name.trim().slice(0, 80) : nameFromEmail(address),
    googleSub: payload.sub,
    lang: langOf(body.lang),
  });
  await startSession(c, user.id);
  return c.json(toUser(user));
});

auth.post("/auth/email/start", async (c) => {
  const dev = c.env.DEV_LOGIN === "1";
  if (!emailConfigured(c.env) && !dev) throw new ApiError(503, "email_login_unavailable");
  const body = await readJson(c);
  const address = email(body.email);
  const now = Date.now();

  const last = await c.env.DB.prepare("SELECT sent_at FROM email_otps WHERE email = ?").bind(address).first<{ sent_at: number }>();
  if (last && now - last.sent_at < CODE_RESEND_MS) throw new ApiError(429, "code_too_soon");

  const code = String(crypto.getRandomValues(new Uint32Array(1))[0]! % 1_000_000).padStart(6, "0");
  await c.env.DB.prepare(
    `INSERT INTO email_otps (email, code_hash, expires_at, attempts, sent_at) VALUES (?1, ?2, ?3, 0, ?4)
     ON CONFLICT (email) DO UPDATE SET code_hash = ?2, expires_at = ?3, attempts = 0, sent_at = ?4`,
  )
    .bind(address, await sha256(`${address}:${code}`), now + CODE_TTL_MS, now)
    .run();

  if (emailConfigured(c.env)) {
    if (!(await sendLoginCode(c.env, address, code, langOf(body.lang)))) throw new ApiError(502, "email_failed");
    return c.json({});
  }
  console.log(`[dev] login code for ${address}: ${code}`);
  return c.json({ devCode: code });
});

auth.post("/auth/email/verify", async (c) => {
  const body = await readJson(c);
  const address = email(body.email);
  const code = str(body.code, 6);
  const db = c.env.DB;

  const row = await db
    .prepare("SELECT code_hash, expires_at, attempts FROM email_otps WHERE email = ?")
    .bind(address)
    .first<{ code_hash: string; expires_at: number; attempts: number }>();
  if (!row || row.expires_at < Date.now()) throw new ApiError(400, "code_expired");
  if (row.attempts >= CODE_MAX_ATTEMPTS) throw new ApiError(400, "code_too_many_attempts");
  if (row.code_hash !== (await sha256(`${address}:${code}`))) {
    await db.prepare("UPDATE email_otps SET attempts = attempts + 1 WHERE email = ?").bind(address).run();
    throw new ApiError(400, "code_wrong");
  }
  await db.prepare("DELETE FROM email_otps WHERE email = ?").bind(address).run();

  const user = await findOrCreateUser(db, { email: address, name: nameFromEmail(address), lang: langOf(body.lang) });
  await startSession(c, user.id);
  return c.json(toUser(user));
});

auth.post("/auth/logout", async (c) => {
  const token = getCookie(c, COOKIE);
  if (token) await c.env.DB.prepare("DELETE FROM sessions WHERE id = ?").bind(await sha256(token)).run();
  deleteCookie(c, COOKIE, { path: "/" });
  return c.json({});
});

auth.get("/me", requireUser, (c) => c.json(toUser(c.var.user)));

auth.patch("/me", requireUser, async (c) => {
  const body = await readJson(c);
  const u = c.var.user;
  const name = body.name === undefined ? u.name : str(body.name, 80);
  const lang = body.lang === undefined ? u.lang : oneOf(body.lang, LANGS);
  const currency = body.currency === undefined ? u.currency : str(body.currency, 3);
  const avatar = body.avatar === undefined ? (u.avatar ?? null) : body.avatar ? str(body.avatar, 64) : null;
  if (!isCurrency(currency)) throw new ApiError(400, "invalid_input");
  const flag = (v: unknown, current: number) => (v === undefined ? current : v === true ? 1 : 0);
  const next: UserRow = {
    ...u,
    name,
    lang,
    currency,
    avatar,
    notify_group: flag(body.notifyGroup, u.notify_group),
    notify_expense: flag(body.notifyExpense, u.notify_expense),
    notify_payment: flag(body.notifyPayment, u.notify_payment),
  };
  await c.env.DB.prepare(
    "UPDATE users SET name = ?, lang = ?, currency = ?, avatar = ?, notify_group = ?, notify_expense = ?, notify_payment = ? WHERE id = ?",
  )
    .bind(next.name, next.lang, next.currency, next.avatar, next.notify_group, next.notify_expense, next.notify_payment, u.id)
    .run();
  return c.json(toUser(next));
});
