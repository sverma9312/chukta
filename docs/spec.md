# Chukta: Specification and Status

This file describes what the code does today, what has been verified, and what is not built. It is written so that a person or an AI agent with no other context can pick up the project. Where this file and the code disagree, the code is right; fix this file.

- Original plan and product decisions: [plan.md](plan.md)
- Diagrams: [architecture.md](architecture.md)
- Setup and commands: [../README.md](../README.md)

Last updated: 2026-11-28.

## 1. Product

Chukta is a free web app for splitting shared expenses in groups and settling debts with as few payments as possible. It runs at https://chukta.nextai-apps.com, in English and Hindi, and must cost nothing to host.

Hard constraints set by the owner:

- Every piece of infrastructure stays on a free tier.
- Nothing is copied from Splitwise (name, logo, colours, artwork, text).
- Icons and artwork are hand-drawn SVG or the MIT-licensed Phosphor set. No AI-generated images.
- The in-app header reads "Chukta" ("चुकता" in Hindi).
- No photo or receipt upload.

## 2. Status

| Area | State |
|---|---|
| Code for the MVP | Built, on branch `mvp-docs` (on GitHub) |
| Deployment | Live on Cloudflare as Worker `chukta`, deployed manually on 2026-11-28 |
| Database | D1 `chukta` (id `52357935-ee22-4bc9-b292-8120819a174b`), migration `0001_init.sql` applied |
| Google sign-in | Code complete. **Off in production** until the Worker secret `GOOGLE_CLIENT_ID` is set |
| Email codes and notifications | Code complete. **Off in production** until the Worker secret `RESEND_API_KEY` is set and the sending domain is verified in Resend |
| `main` branch | Holds only the LICENSE. Nothing has been merged |

Until one of the two secrets is set, nobody can sign in to the live site. Check the current state with:

```sh
curl https://chukta.nextai-apps.com/api/config
# {"googleClientId":null,"emailLogin":false} means both are off
```

On 2026-11-28 the Worker had one secret whose *name* was a Google client ID, which has no effect. The secret must be named `GOOGLE_CLIENT_ID` with the client ID as its value.

## 3. Stack

| Layer | Choice |
|---|---|
| Hosting and API | One Cloudflare Worker with static assets; API built with Hono |
| Database | Cloudflare D1 (SQLite), plain SQL migrations in `migrations/` |
| Front end | React 19, TypeScript, Vite 8, Tailwind CSS 4, React Router, TanStack Query, react-i18next |
| Auth | Google Identity Services ID tokens verified with `jose`; email one-time codes; own session cookies |
| Email | Resend HTTP API |
| Tests | Vitest unit tests; a scripted end-to-end API check |

Differences from the first plan, all deliberate: Workers instead of Pages (cron support), no Firebase (it has no email-code login), no Drizzle (plain SQL was enough).

## 4. Features that are built

### Sign-in and account

- Sign in with Google or with a 6-digit code sent by email. The login screen shows only the methods the server reports as configured.
- First sign-in creates the account. A Google sign-in with the same verified email as an existing email-code account links to that account.
- Account screen: edit name, language, default currency, three notification switches, sign out.
- Signed-out visits to any page redirect to `/login?next=...` and return after sign-in.

### Groups and people

- Create a group with a name, a type (trip, home, couple, other) and a currency.
- Add a person by name, optionally with an email. This creates a *seat* with no account attached.
- A seat is claimed in one of three ways: the person already has an account with that email (claimed at once), the person later signs in with that email (claimed at sign-in), or the person opens the invite link and picks their name.
- Each group has one invite link, `/join/<token>`. Anyone signed in with the link can join as a new member or claim an open seat.
- A seat can be removed only while unclaimed and unused by any expense or payment.
- The creator can delete the group (soft delete).

### Expenses

- Fields: amount, currency, description, category (10 fixed), date, one payer, split.
- Split modes: equal among selected members, exact amounts, percentages (two decimals, must total 100), shares (integer weights).
- Leftover minor units are assigned deterministically so shares always add up to the amount (`shared/split.ts`).
- Edit and delete. Editing reopens in the saved split mode with the percentages or share counts that were entered.
- Any group member can add, edit or delete any expense in the group.

### Balances and settling

- Balances are kept per currency and never converted.
- Per group: "simplify debts" toggle, stored on the group. On: greedy matching of largest debtor to largest creditor, at most n−1 payments. Off: debts netted pairwise.
- Settle up records a payment between two members with amount, currency, method (cash, UPI, bank, other) and an optional note. Payments can be deleted, not edited. The date is always today.
- Home shows the user's total owed and owing in their default currency, with other currencies listed separately.

### Activity and notifications

- Activity feed of the latest 100 events across the user's groups: group created, member added or joined, expense added, edited or deleted, payment added or deleted.
- Email notifications for: being added to a group, expense changes that involve the recipient, payments to or from the recipient. Each kind can be switched off. The person who made the change is never emailed.
- Daily cap: after 80 emails in a UTC day, notifications stay queued and a cron at 02:30 UTC (08:00 IST) sends one digest per person, up to 95 emails in total for the day. Login codes are not capped by this logic.

### Languages, currencies, install

- Full English and Hindi text for screens and emails. First visit follows the browser language; the choice is saved on the device and on the account.
- 160 ISO 4217 currencies, INR by default, names localised through `Intl.DisplayNames`. Amounts use Indian digit grouping.
- Web app manifest and icons, so the site can be added to a phone's home screen.

## 5. Not built

Planned for the MVP but left out:

- **Several payers on one expense.** The schema and API accept any `paid` split; the form offers one payer.
- **1:1 expenses outside a group.** A two-person group is the workaround.
- **Renaming a group or changing its type or currency.** `PATCH /api/groups/:id` supports it; no screen calls it except for the simplify toggle.
- **Leaving a group, and removing a member who has joined or has expenses.**
- **Editing a payment, and choosing a payment date.**
- **Moving an expense to another group.**

Never planned for the MVP (second phase in `plan.md`): Play Store app, phone OTP, UPI pay links, dark mode, currency conversion, CSV export, recurring expenses, push notifications.

Missing pieces an agent should know about before relying on them:

- No offline support and no service worker.
- No Terms or Privacy pages.
- No CI and no automatic deploys. The GitHub repo is not connected to Cloudflare.
- No pagination: the activity feed stops at 100 events, and a group's full expense history loads in one request.
- No clean-up job for expired rows in `sessions` and `email_otps`.
- No restore for soft-deleted groups, expenses or payments.
- Deletes are confirmed with the browser's `window.confirm`.
- Invite tokens cannot be rotated or revoked.

## 6. What has and has not been verified

Verified on 2026-11-28:

- 27 unit tests pass (`npm test`): splitting, debt simplification, money parsing and formatting.
- Typecheck and production build pass.
- `scripts/api-check.mjs` passes 50 checks against a local dev server, covering sign-in by email code, groups, seats, invites, expenses, payments, balances, activity, profile, and access control (outsiders get 404, signed-out requests get 401, cross-site writes get 403).
- A headless-browser run with three users (create group, add people, add and edit expenses, join by link in Hindi, settle up, sign out) passed with no console errors. That script is not in the repo.
- On the live site: pages and deep links load, `/api/*` rejects signed-out and cross-site requests, and both sign-in methods report as off.

Not verified:

- Google sign-in with a real client ID.
- Sending any real email through Resend, including login codes, notifications and the digest.
- The cron trigger firing in production.
- Any real-device or screen-reader testing. Layout was checked at 390 px wide in headless Chromium only.
- Load, or behaviour near D1 free-tier limits.

Local testing signs in through `DEV_LOGIN=1` (in `.dev.vars`), which returns the login code in the API response. It is not set in production and must never be.

## 7. API

All routes are under `/api`, take and return JSON, and report errors as `{"error": "<code>"}`. Codes map to translated messages under `errors.` in `src/i18n`.

Every non-GET request must carry an `Origin` header whose host matches the request host, or it gets `403 bad_origin`. Everything except the first five routes needs a session cookie, or it gets `401 not_signed_in`. Group routes return `404 group_not_found` to non-members.

| Method and path | Purpose |
|---|---|
| `GET /config` | Which sign-in methods are configured |
| `POST /auth/google` | `{credential, lang}` → session |
| `POST /auth/email/start` | `{email, lang}` → sends a code |
| `POST /auth/email/verify` | `{email, code, lang}` → session |
| `POST /auth/logout` | Ends the session |
| `GET /me`, `PATCH /me` | Read or update the profile |
| `GET /groups` | The user's groups with their net per currency |
| `POST /groups` | `{name, type, currency}` |
| `GET /groups/:id` | Group, members, all expenses and payments |
| `PATCH /groups/:id` | `{name?, type?, currency?, simplify?}` |
| `DELETE /groups/:id` | Creator only |
| `POST /groups/:id/members` | `{name, email?}` adds a seat |
| `DELETE /groups/:id/members/:memberId` | Unclaimed, unused seats only |
| `GET /invites/:token` | Group name and open seats |
| `POST /invites/:token/join` | `{memberId?}` joins or claims a seat |
| `POST /groups/:id/expenses` | Create an expense |
| `PUT /expenses/:id` | Replace an expense |
| `DELETE /expenses/:id` | Soft delete |
| `POST /groups/:id/settlements` | Record a payment |
| `DELETE /settlements/:id` | Soft delete |
| `GET /activity` | Latest 100 events |

Request and response shapes are the TypeScript types in `shared/types.ts`. An expense body is an `ExpenseInput`: the server requires that every share names a member of the group and that the `paid` values and the `owed` values each sum to `amount`.

## 8. Rules and limits in the code

| Rule | Value | Where |
|---|---|---|
| Money | Integer minor units; max 100,000,000,000 per expense or payment | `shared/money.ts` |
| Session | 60 days, cookie `chukta_session`, HttpOnly, SameSite=Lax, Secure on https | `worker/auth.ts` |
| Login code | 6 digits, valid 10 minutes, 5 tries, one send per 30 seconds per email | `worker/auth.ts` |
| Group size | 50 members | `worker/groups.ts` |
| Text lengths | Group and member name 60, user name 80, description 120, note 200 | `worker/` validators |
| Notification cap | 80 a day, then digest; digests stop at 95 a day | `worker/email.ts` |
| Digest | 02:30 UTC daily, up to 30 lines per email | `wrangler.jsonc`, `worker/email.ts` |
| Activity feed | 100 events | `worker/activity.ts` |

Tokens and codes are stored only as SHA-256 hashes (`sessions.id`, `email_otps.code_hash`).

## 9. Known risks and open questions

- **Login-code abuse.** Rate limits are per email address only. Nothing limits one client requesting codes for many addresses, which could use up the 100-a-day Resend allowance. A per-IP limit or Cloudflare Turnstile would close this.
- **Invite links are bearer tokens.** Anyone who gets the link can join and can claim any open seat, including one meant for someone else.
- **Adding by email needs no consent.** A member can add any existing user to a group by email, and that user is emailed (if opted in).
- **Seat emails are visible** to all members of the group until the seat is claimed.
- **HTTP is not redirected.** `http://chukta.nextai-apps.com` serves the site without redirecting to https, and over http the session cookie is not marked Secure. Turning on "Always Use HTTPS" for the `nextai-apps.com` zone in Cloudflare fixes this.
- **Email cap is approximate.** The daily counter is read and updated without a lock, so concurrent requests can overshoot 80 by a few.
- **npm install scripts.** `npm install` reports blocked install scripts for `esbuild` and `workerd`. Build, dev server and deploy worked without approving them on the development machine.

## 10. Working on the code

Conventions to keep:

- Money is always an integer in minor units. Parse with `parseAmount`, show with `formatMoney`. Never store or add floats.
- Logic needed by both the app and the API goes in `shared/` and gets unit tests in `tests/`.
- Every user-facing string goes in both `src/i18n/en.ts` and `src/i18n/hi.ts`. `hi.ts` is typed against `en.ts`, so a missing key fails the typecheck. Hindi sentences that name an actor use the `actorYou` / `actorOther` pattern so the "ने" marker attaches correctly.
- API errors are thrown as `ApiError(status, code)`; add a matching `errors.<code>` string if users can see it.
- A change and its activity row are written in one `db.batch`, so they succeed or fail together.
- Schema changes are new numbered files in `migrations/`. Do not edit `0001_init.sql`, because it is already applied to production.
- After changing `wrangler.jsonc`, run `npm run cf-typegen`.

Before calling a change done:

```sh
npm test
npm run typecheck
npm run build
npm run dev          # in one terminal
npm run check:api    # in another; needs DEV_LOGIN=1 in .dev.vars
```

Deploying changes production for real users. Run `npm run db:remote` only when there is a new migration, then `npm run deploy`.

## 11. Branches

| Branch | Contents |
|---|---|
| `main` | LICENSE only |
| `phase-1-design-preview` | Plan, design system, screens on sample data (on GitHub) |
| `mvp-docs` | Everything above plus the backend, live data and these docs (on GitHub). Work continues from here |

`docs/plan`, `feat/phase-1-setup` and `mvp-backend` are local-only branches whose commits are all contained in the branches above.
