# Chukta: Implementation Plan

**Status:** The MVP is built and deployed at `chukta.nextai-apps.com` (2026-11-28). Sign-in stays off until a Google client ID is set, and email codes and notifications stay off until a Resend key is set; the README has the steps. Section 9 lists what this build leaves out.

**Chukta** (चुकता, "paid off / settled"). A free, simple web app for splitting expenses with friends and groups, with debt simplification built in. It will be served at `chukta.nextai-apps.com`, in English and Hindi.

## 1. Architecture (everything on free tiers)

| Layer | Choice | Free tier | Why |
|---|---|---|---|
| Hosting + API | **Cloudflare Workers** with static assets + **Hono** | Static files are free and unlimited; 100k API requests/day | One deploy serves the React app and the API. The domain is already on Cloudflare. Unlike Pages, Workers support cron triggers, which the email digest needs |
| Database | **Cloudflare D1** (SQLite) | 5 GB storage, 5M reads/day, 100k writes/day | Relational data like groups, expenses and splits fits SQL well. It never pauses |
| Login | **Google Sign-In** (Google Identity Services) + **email OTP** (6-digit code) | Free | The Worker verifies Google's ID token itself and issues the session. No Firebase is needed, because Firebase has no email OTP-code option |
| Email | **Resend** | 3,000 emails/month, **100/day** | Login codes and notifications, sent from `chukta.nextai-apps.com` (DNS records added in Cloudflare) |
| CI/CD | **GitHub → Cloudflare Workers Builds** | Free | Push to `main` deploys to production, and each PR gets a preview URL |

**Tech stack:** React and TypeScript with Vite, Tailwind CSS, TanStack Query, react-i18next, D1 with hand-written SQL migrations, and Vitest. It's a web app installable as a **PWA**.

## 2. Features (MVP)

1. **Login:** Google Sign-In, or an email address plus a 6-digit code (valid for 10 minutes, rate-limited, stored hashed). Sessions use a secure HttpOnly cookie. The profile holds name, avatar initials, language and default currency.
2. **Groups:** create a group, choose a type (Trip, Home, Couple, Other) and a default currency, and invite people with a share link (works well with WhatsApp). You can add **members who haven't signed up yet**, by name or email. They take over their spot when they join.
3. **Expenses:** amount, currency, description, date, category and notes. Split options are **equal, exact amounts, percentages or shares**, with one or more payers. Expenses can be edited and deleted, with history kept.
4. **Currencies:** the list includes **every ISO 4217 currency**, with names shown in English or Hindi, and **INR is the default**. Each expense uses the group's currency unless the user picks another. Balances are kept **per currency**, with no conversion.
5. **Balances:** a running balance per group, plus an overall summary on the home screen showing "You owe" and "You are owed".
6. **Simplify debts:** a per-group toggle. It works out each person's net balance, then pairs the biggest debtor with the biggest creditor. That gives at most n−1 payments (for example, 6 tangled IOUs become 2 payments), calculated separately for each currency. Money is stored as **integer minor units** (paise, cents; 0 decimals for JPY, 3 for KWD), so there are no rounding errors. The algorithm will have full unit tests.
7. **Settle up:** record a payment made by cash, UPI, bank transfer or other.
8. **Email notifications:** sent when you're added to a group, when an expense involving you is added, edited or deleted, and when a payment to or from you is recorded. They're written in your language, and each type can be turned off in Account.
9. **Activity feed:** who added, edited or settled what.
10. **1:1 expenses with friends,** outside any group.
11. **English and Hindi:** the whole interface and every email are in both languages. The first visit picks a language from the browser, and you can switch any time from the login screen or Account. Amounts use Indian digit grouping (1,00,000).

### Email limit handling

Resend's free plan allows 100 emails a day, and login codes have priority. Once notifications reach a daily threshold of about 80, further notifications are queued in D1. A daily cron then sends each person **one digest email**. The in-app activity feed always shows everything, so nothing is lost.

## 3. Design approach (all original)

- **Name and header:** the app is **Chukta**. Every screen's top header reads **"Chukta"** (**"चुकता"** in Hindi mode).
- **Brand:** an original logo mark drawn by hand as clean geometric SVG: two interlocking arcs forming a tick, meaning "settled". No AI-generated images and nothing from Splitwise (their green and their leaf logo are both avoided).
- **Palette:** deep indigo as the primary colour, with warm accents. Owed amounts are teal and debts are coral, chosen to stay distinguishable for colour-blind users and to pass WCAG AA contrast.
- **Type:** *Plus Jakarta Sans* for Latin text and *Noto Sans Devanagari* for Hindi, both open-source and self-hosted (no calls to Google Fonts). Numbers are tabular, so amounts line up.
- **Icons:** **Phosphor Icons** (MIT-licensed, made by professional designers, consistent stroke style) instead of generated art.
- **Empty states:** a small set of simple line illustrations in the same style.
- **UX principles:** mobile first, adding an expense in 3 taps or fewer, large touch targets, a bottom tab bar (Home, Groups, Activity, Account) and a floating "+ Add expense" button. The key screens (login, home, group, add expense, settle up) are built with sample data first and shared for sign-off before the backend is connected.

## 4. Data model (D1)

`users` (including notification preferences), `sessions`, `email_otps`, `groups` (including the invite token), `group_members` (supports placeholder members), `expenses`, `expense_shares` (what each member paid and owes), `settlements`, `activity`, `email_outbox`, `email_daily`. Every amount is an integer in minor units, stored with its currency code.

## 5. Repo structure

```
chukta/
├── src/            # React app (screens, components, i18n, lib/money.ts, lib/simplify.ts)
├── worker/         # Hono API running on Cloudflare Workers
├── shared/         # Code used by both: types, money, splitting, debt simplification
├── migrations/     # D1 schema (SQL)
├── scripts/        # End-to-end API check
├── public/         # logo SVG, icons, PWA manifest
├── docs/           # this plan
└── tests/
```

## 6. Phases (MVP)

1. **Setup:** scaffold, design tokens, logo, English/Hindi setup, and the key screens with sample data for review.
2. **Auth:** Google Sign-In and email OTP, users and sessions in D1, protected API.
3. **Core:** groups, members, invites, expenses with every split type and currency.
4. **Money logic:** balances, simplify debts, settle up, plus tests.
5. **Notifications and polish:** email notifications and digest, activity feed, PWA install, empty states, accessibility pass.
6. **Deploy:** Cloudflare Workers, the `chukta.nextai-apps.com` custom domain, and Resend domain verification.

**Needed from the owner during the build:**
- Run `wrangler login` (Cloudflare) once.
- Create a Google Cloud OAuth client ID (free). I'll give the exact steps.
- Create a Resend account and add its DNS records in Cloudflare.
- Connect this repo to Cloudflare Workers Builds from GitHub.

## 7. Decisions (2026-11-28)

| Question | Decision |
|---|---|
| Login | Google Sign-In + email OTP. Phone OTP moves to the second phase |
| Platform | Web app (PWA) only. The Play Store app comes in the second phase |
| Currency | Every ISO 4217 currency, INR by default |
| UPI pay links | Moved to the second phase |
| Receipt photos | Not included |
| Email notifications | In the MVP |
| Name | Chukta, also used as the in-app header (changed from "Chukta Karo" on review) |
| Languages | English and Hindi |
| Dark mode | Completed (light, dark, and system with 1-tap header toggle and account setting) |
| Email limit | Notifications above the daily threshold are batched into one digest per person |
| Phase 1 design | Approved as built |

## 8. Second phase (after MVP)

- Android app on the Play Store, as a Trusted Web Activity wrapper around the PWA (one-time $25 developer fee)
- Phone number OTP login (SMS has a per-message cost)
- UPI pay links in Settle up (`upi://pay?...`)
- Currency conversion between balances
- CSV export, recurring expenses and push notifications

## 9. Implemented ahead of schedule

- **Multiple payers on one expense.** Enter multiple contributions under "Who paid?" (`[ 👥 Multiple ]`) with live calculation, validation, and debt simplification.
- **Direct 1:1 friend / quick split.** Add one-time expenses with 1 or multiple friends without creating a formal group first.
- **Group deletion for all members.** Any group member can manage and delete groups directly on the group page.
- **Activity log with Undo / Revert.** Deleted groups, expenses, and payments are logged in Activity with a 1-tap `[ ↩ Revert ]` action.
- **Dark mode theme.** Full dark mode across all screens, zero-flash loading, system auto-detection, header quick toggle, and Account theme selector.

## 10. Not in this build yet

- **Leaving a group, renaming a group, and removing someone who has joined.** Only seats nobody has claimed, with no expenses or payments, can be removed.
- **Offline use.** The app installs to the home screen but needs a connection.
- **Per-device rate limits on login codes.** Codes are limited per email address (one every 30 seconds, five tries each), not per device.
