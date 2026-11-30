import { formatMoney } from "../shared/money";
import type { ActivityData, ActivityType, Lang } from "../shared/types";
import type { Bindings } from "./env";

/**
 * Email through Resend's free plan (100 a day). Login codes always go out.
 * Notifications go out one by one until NOTIFY_DAILY_LIMIT is reached; after
 * that they wait in email_outbox and the daily cron sends each person a
 * single digest.
 */
const NOTIFY_DAILY_LIMIT = 80;
const DIGEST_DAILY_LIMIT = 95;
const DIGEST_MAX_LINES = 30;

export function emailConfigured(env: Bindings): boolean {
  return Boolean(env.RESEND_API_KEY);
}

const today = () => new Date().toISOString().slice(0, 10);

async function sentToday(env: Bindings): Promise<number> {
  const row = await env.DB.prepare("SELECT count FROM email_daily WHERE day = ?").bind(today()).first<{ count: number }>();
  return row?.count ?? 0;
}

async function send(
  env: Bindings,
  to: string,
  mail: { subject: string; html: string; text: string; replyTo?: string },
): Promise<boolean> {
  const { replyTo, ...restMail } = mail;
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${env.RESEND_API_KEY}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      from: env.EMAIL_FROM,
      to: [to],
      ...restMail,
      ...(replyTo ? { reply_to: replyTo } : {}),
    }),
  }).catch((err: unknown) => {
    console.error("email request failed", err);
    return null;
  });
  if (!res?.ok) {
    if (res) console.error("email rejected", res.status, await res.text());
    return false;
  }
  await env.DB.prepare(
    "INSERT INTO email_daily (day, count) VALUES (?, 1) ON CONFLICT (day) DO UPDATE SET count = count + 1",
  )
    .bind(today())
    .run();
  return true;
}

const esc = (s: string) =>
  s.replace(/[&<>"']/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[ch]!);

function layout(lang: Lang, bodyHtml: string, footer: string): string {
  return `<div lang="${lang}" style="font-family:-apple-system,'Segoe UI',Roboto,'Noto Sans Devanagari',sans-serif;max-width:480px;margin:0 auto;padding:24px;color:#16152B;font-size:16px;line-height:1.5">
<p style="font-size:22px;font-weight:800;color:#2B2A7A;margin:0 0 20px">${lang === "hi" ? "चुकता" : "Chukta"}</p>
${bodyHtml}
<p style="color:#6B6A7A;font-size:13px;margin:28px 0 0">${esc(footer)}</p>
</div>`;
}

export function sendLoginCode(env: Bindings, to: string, code: string, lang: Lang): Promise<boolean> {
  const t =
    lang === "hi"
      ? {
          subject: `${code} आपका चुकता लॉगिन कोड है`,
          intro: "साइन इन करने के लिए यह कोड डालें। यह 10 मिनट में समाप्त हो जाएगा।",
          footer: "अगर आपने यह कोड नहीं माँगा, तो इस ईमेल को अनदेखा करें।",
        }
      : {
          subject: `${code} is your Chukta login code`,
          intro: "Enter this code to sign in. It expires in 10 minutes.",
          footer: "If you didn't ask for this code, you can ignore this email.",
        };
  const html = layout(
    lang,
    `<p style="margin:0 0 16px">${esc(t.intro)}</p>
<p style="font-size:34px;font-weight:800;letter-spacing:8px;margin:0;color:#2B2A7A">${code}</p>`,
    t.footer,
  );
  return send(env, to, { subject: t.subject, html, text: `${t.intro}\n\n${code}\n\n${t.footer}` });
}

export interface NotifyItem {
  type: ActivityType;
  data: ActivityData;
  groupId: string;
  groupName: string;
  actorName: string;
}

/** One-line description of an event, plus what it means for the reader. */
function describe(item: NotifyItem, lang: Lang, viewerId: string): { line: string; detail: string | null } {
  const { data: d, actorName: actor, groupName: group } = item;
  const hi = lang === "hi";
  const amount = d.amount !== undefined && d.currency ? formatMoney(d.amount, d.currency, lang) : "";
  const what = d.description ?? "";

  let line: string;
  switch (item.type) {
    case "expense_added":
      line = hi ? `${actor} ने ${group} में “${what}” (${amount}) जोड़ा` : `${actor} added “${what}” (${amount}) in ${group}`;
      break;
    case "expense_updated":
      line = hi ? `${actor} ने ${group} में “${what}” (${amount}) बदला` : `${actor} edited “${what}” (${amount}) in ${group}`;
      break;
    case "expense_deleted":
      line = hi ? `${actor} ने ${group} से “${what}” (${amount}) हटाया` : `${actor} deleted “${what}” (${amount}) from ${group}`;
      break;
    case "payment_added":
      line = hi
        ? `${d.fromName} ने ${d.toName} को ${amount} दिए (${group})`
        : `${d.fromName} paid ${d.toName} ${amount} in ${group}`;
      break;
    case "payment_deleted":
      line = hi
        ? `${actor} ने ${d.fromName} से ${d.toName} को ${amount} का भुगतान हटाया (${group})`
        : `${actor} deleted the ${amount} payment from ${d.fromName} to ${d.toName} in ${group}`;
      break;
    case "group_deleted":
      line = hi ? `${actor} ने ${group} ग्रुप हटाया` : `${actor} deleted the group ${group}`;
      break;
    default:
      line = hi ? `${actor} ने आपको ${group} में जोड़ा` : `${actor} added you to ${group}`;
  }

  let detail: string | null = null;
  const net = d.nets?.[viewerId];
  if (net && d.currency && item.type !== "expense_deleted") {
    const share = formatMoney(Math.abs(net), d.currency, lang);
    if (hi) detail = net > 0 ? `आपको ${share} मिलेंगे` : `आपको ${share} देने हैं`;
    else detail = net > 0 ? `You get back ${share}` : `You owe ${share}`;
  }
  return { line, detail };
}

function renderNotification(env: Bindings, lang: Lang, viewerId: string, items: NotifyItem[]) {
  const hi = lang === "hi";
  const shown = items.slice(0, DIGEST_MAX_LINES).map((item) => describe(item, lang, viewerId));
  const more = items.length - shown.length;
  const single = items.length === 1;

  const subject = single
    ? shown[0]!.line
    : hi
      ? `चुकता पर ${items.length} नई गतिविधियाँ`
      : `${items.length} updates on Chukta`;
  const url = single ? `${env.APP_URL}/groups/${items[0]!.groupId}` : `${env.APP_URL}/activity`;
  const moreText = more > 0 ? (hi ? `और ${more} गतिविधियाँ` : `and ${more} more`) : "";
  const button = hi ? "चुकता खोलें" : "Open Chukta";
  const footer = hi
    ? "आप ये ईमेल चुकता के खाता पेज से बंद कर सकते हैं।"
    : "You can turn these emails off on the Account page in Chukta.";

  const rows = shown
    .map(
      ({ line, detail }) =>
        `<p style="margin:0 0 14px">${esc(line)}${detail ? `<br><span style="color:#6B6A7A">${esc(detail)}</span>` : ""}</p>`,
    )
    .join("\n");
  const html = layout(
    lang,
    `${rows}
${moreText ? `<p style="margin:0 0 14px;color:#6B6A7A">${esc(moreText)}</p>` : ""}
<p style="margin:22px 0 0"><a href="${esc(url)}" style="display:inline-block;background:#2B2A7A;color:#ffffff;padding:12px 22px;border-radius:12px;text-decoration:none;font-weight:700">${esc(button)}</a></p>`,
    footer,
  );
  const text = [
    ...shown.map(({ line, detail }) => (detail ? `${line}\n${detail}` : line)),
    ...(moreText ? [moreText] : []),
    url,
    footer,
  ].join("\n\n");
  return { subject, html, text };
}

const PREF_COLUMN: Partial<Record<ActivityType, "notify_group" | "notify_expense" | "notify_payment">> = {
  group_deleted: "notify_group",
  member_added: "notify_group",
  expense_added: "notify_expense",
  expense_updated: "notify_expense",
  expense_deleted: "notify_expense",
  payment_added: "notify_payment",
  payment_deleted: "notify_payment",
};

/**
 * Queue a notification about an activity for each of `userIds` who wants
 * that kind of email, then try to send them straight away. Returns a promise
 * to hand to waitUntil so the request doesn't wait on email.
 */
export async function queueNotifications(
  env: Bindings,
  activityId: string,
  item: NotifyItem,
  userIds: string[],
): Promise<void> {
  const pref = PREF_COLUMN[item.type];
  if (!emailConfigured(env) || !pref || userIds.length === 0) return;

  const marks = userIds.map(() => "?").join(", ");
  const { results: recipients } = await env.DB.prepare(
    `SELECT id, email, lang FROM users WHERE ${pref} = 1 AND id IN (${marks})`,
  )
    .bind(...userIds)
    .all<{ id: string; email: string; lang: Lang }>();
  if (recipients.length === 0) return;

  const now = Date.now();
  const queued = recipients.map((r) => ({ ...r, outboxId: crypto.randomUUID() }));
  await env.DB.batch(
    queued.map((r) =>
      env.DB.prepare("INSERT INTO email_outbox (id, user_id, activity_id, created_at) VALUES (?, ?, ?, ?)").bind(
        r.outboxId,
        r.id,
        activityId,
        now,
      ),
    ),
  );

  let sent = await sentToday(env);
  for (const r of queued) {
    // Over the limit: leave the rest queued for the daily digest.
    if (sent >= NOTIFY_DAILY_LIMIT) return;
    if (await send(env, r.email, renderNotification(env, r.lang, r.id, [item]))) {
      sent += 1;
      await env.DB.prepare("UPDATE email_outbox SET sent_at = ? WHERE id = ?").bind(Date.now(), r.outboxId).run();
    }
  }
}

/** Daily cron: one digest email per person with notifications still queued. */
export async function sendDigests(env: Bindings): Promise<void> {
  if (!emailConfigured(env)) return;
  const { results } = await env.DB.prepare(
    `SELECT o.user_id, o.created_at, u.email, u.lang, a.type, a.data, a.group_id, g.name AS group_name, au.name AS actor_name
     FROM email_outbox o
     JOIN users u ON u.id = o.user_id
     JOIN activity a ON a.id = o.activity_id
     JOIN groups g ON g.id = a.group_id
     JOIN users au ON au.id = a.actor_id
     WHERE o.sent_at IS NULL
     ORDER BY o.created_at
     LIMIT 2000`,
  ).all<{
    user_id: string;
    created_at: number;
    email: string;
    lang: Lang;
    type: ActivityType;
    data: string;
    group_id: string;
    group_name: string;
    actor_name: string;
  }>();

  const perUser = new Map<string, { email: string; lang: Lang; upTo: number; items: NotifyItem[] }>();
  for (const r of results) {
    const entry = perUser.get(r.user_id) ?? { email: r.email, lang: r.lang, upTo: 0, items: [] };
    entry.upTo = Math.max(entry.upTo, r.created_at);
    entry.items.push({
      type: r.type,
      data: JSON.parse(r.data) as ActivityData,
      groupId: r.group_id,
      groupName: r.group_name,
      actorName: r.actor_name,
    });
    perUser.set(r.user_id, entry);
  }

  let sent = await sentToday(env);
  for (const [userId, entry] of perUser) {
    if (sent >= DIGEST_DAILY_LIMIT) return;
    if (await send(env, entry.email, renderNotification(env, entry.lang, userId, entry.items))) {
      sent += 1;
      await env.DB.prepare(
        "UPDATE email_outbox SET sent_at = ? WHERE user_id = ? AND sent_at IS NULL AND created_at <= ?",
      )
        .bind(Date.now(), userId, entry.upTo)
        .run();
    }
  }
}

export const SUPPORT_EMAIL = "hello@chukta.nextai-apps.com";

export async function sendFeedbackEmail(
  env: Bindings,
  user: { id: string; email: string; name: string },
  feedback: { type: string; subject: string; message: string },
): Promise<boolean> {
  if (!emailConfigured(env)) {
    console.warn("Resend not configured; logging feedback:", feedback);
    return true;
  }

  const typeLabels: Record<string, string> = {
    suggestion: "Suggestion",
    bug: "Bug Report",
    query: "Question / Support",
  };
  const typeLabel = typeLabels[feedback.type] || feedback.type;
  const emailSubject = `[Chukta Feedback - ${typeLabel}] ${feedback.subject.trim()}`;

  const bodyHtml = `
<div style="background-color:#F5F4F9;border-radius:12px;padding:16px 20px;margin-bottom:20px;">
  <p style="margin:0 0 8px;font-size:14px;color:#6B6A7A;"><strong>Type:</strong> <span style="display:inline-block;padding:2px 8px;background:#E7E5F8;color:#2B2A7A;border-radius:6px;font-weight:600;">${esc(typeLabel)}</span></p>
  <p style="margin:0 0 8px;font-size:14px;color:#6B6A7A;"><strong>User:</strong> ${esc(user.name)} (${esc(user.email)})</p>
  <p style="margin:0;font-size:13px;color:#8F8E9C;"><strong>User ID:</strong> ${esc(user.id)}</p>
</div>
<div style="background-color:#FFFFFF;border:1px solid #E1E0EA;border-radius:12px;padding:20px;margin-bottom:20px;">
  <h3 style="margin:0 0 12px;font-size:16px;font-weight:700;color:#16152B;">${esc(feedback.subject.trim())}</h3>
  <div style="white-space:pre-wrap;line-height:1.6;font-size:15px;color:#2A2938;">${esc(feedback.message.trim())}</div>
</div>
<p style="font-size:12px;color:#8F8E9C;margin:0;">Submitted via Chukta Web App · Sent to ${SUPPORT_EMAIL}</p>
`;

  const html = layout("en", bodyHtml, "You can reply directly to this email to contact the user.");
  const text = `[Chukta Feedback - ${typeLabel}]\n\nSubject: ${feedback.subject.trim()}\nFrom: ${user.name} (${user.email})\nUser ID: ${user.id}\n\nMessage:\n${feedback.message.trim()}\n\nReply directly to ${user.email} to respond.`;

  return send(env, SUPPORT_EMAIL, {
    subject: emailSubject,
    html,
    text,
    replyTo: user.email,
  });
}

