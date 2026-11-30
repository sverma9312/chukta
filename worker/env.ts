import type { Context } from "hono";
import type { Lang } from "../shared/types";

export type Bindings = Env & {
  GOOGLE_CLIENT_ID?: string;
  RESEND_API_KEY?: string;
  /** "1" in local development only: login codes are returned instead of emailed. */
  DEV_LOGIN?: string;
};

export interface UserRow {
  id: string;
  email: string;
  name: string;
  google_sub: string | null;
  lang: Lang;
  currency: string;
  avatar?: string | null;
  notify_group: number;
  notify_expense: number;
  notify_payment: number;
  created_at: number;
}

export type AppEnv = { Bindings: Bindings; Variables: { user: UserRow } };
export type Ctx = Context<AppEnv>;

/** An error the client can act on: `code` is a stable machine-readable string. */
export class ApiError extends Error {
  constructor(
    public status: 400 | 401 | 403 | 404 | 409 | 429 | 502 | 503,
    public code: string,
    public data?: Record<string, unknown>,
  ) {
    super(code);
  }
}

function base64url(bytes: Uint8Array): string {
  let s = "";
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

/** 128 random bits, URL-safe. Used for row ids, invite tokens and session tokens. */
export function newId(): string {
  return base64url(crypto.getRandomValues(new Uint8Array(16)));
}

export async function sha256(text: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

export async function readJson(c: Ctx): Promise<Record<string, unknown>> {
  const body: unknown = await c.req.json().catch(() => null);
  if (typeof body !== "object" || body === null || Array.isArray(body)) throw new ApiError(400, "invalid_input");
  return body as Record<string, unknown>;
}

/** A trimmed string of 1..max characters, or a 400. */
export function str(v: unknown, max: number): string {
  if (typeof v !== "string") throw new ApiError(400, "invalid_input");
  const s = v.trim();
  if (s.length === 0 || s.length > max) throw new ApiError(400, "invalid_input");
  return s;
}

export function oneOf<T extends string>(v: unknown, allowed: readonly T[]): T {
  if (typeof v !== "string" || !allowed.includes(v as T)) throw new ApiError(400, "invalid_input");
  return v as T;
}

export function email(v: unknown): string {
  const s = str(v, 254).toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s)) throw new ApiError(400, "invalid_email");
  return s;
}

/** A real calendar date in YYYY-MM-DD form. */
export function isoDate(v: unknown): string {
  const s = str(v, 10);
  const d = new Date(`${s}T00:00:00Z`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s) || Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== s) {
    throw new ApiError(400, "invalid_input");
  }
  return s;
}
