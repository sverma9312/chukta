# Chukta: Implementation Plan

**Status:** Draft, awaiting approval. No implementation starts until the plan is approved and the open questions in section 7 are answered.

**Chukta** (चुकता, "paid off / settled"). A free, simple app for splitting expenses with friends and groups, with debt simplification built in. It will be served at `chukta.nextai-apps.com`.

## 1. Architecture (everything on free tiers)

| Layer | Choice | Free tier | Why |
|---|---|---|---|
| Frontend hosting | **Cloudflare Pages** | Unlimited bandwidth and requests, 500 builds/month | The domain is already on Cloudflare, so `chukta.nextai-apps.com` takes a couple of clicks |
| API | **Cloudflare Pages Functions** (Workers) + **Hono** | 100k requests/day | Same deploy as the frontend, no separate server, no cold starts |
| Database | **Cloudflare D1** (SQLite) | 5 GB storage, 5M reads/day, 100k writes/day | Relational data like groups, expenses and splits fits SQL well. It never pauses (Supabase's free tier pauses after 7 idle days) |
| Auth | **Firebase Authentication** | Google sign-in is free with unlimited users | A mature SSO SDK. The Worker checks the Firebase token and stores the user in D1 |
| Receipt images (optional) | **Cloudflare R2** | 10 GB, no egress fees | Only if we want receipt photos |
| CI/CD | **GitHub → Cloudflare Pages** auto-deploy | Free | Push to `main` deploys to production, and each PR gets its own preview URL |

**Tech stack:** React and TypeScript with Vite, Tailwind CSS, TanStack Query, Drizzle ORM (for D1) and Vitest. It ships as a **PWA**, so people can install it on Android or iOS from the browser with no app store fees.

## 2. Features (MVP)

1. **Login:** Google SSO and phone OTP (see question 1 in section 7), plus a profile with name, avatar initials and default currency.
2. **Groups:** create a group, choose a type (Trip, Home, Couple, Other) and invite people with a share link (works well with WhatsApp). You can add **members who haven't signed up yet**, by name or phone. They take over their spot when they join.
3. **Expenses:** amount, description, date, category and notes. Split options are **equal, exact amounts, percentages or shares**, with one or more payers. Expenses can be edited and deleted, with history kept.
4. **Balances:** a running balance per group, plus an overall summary on the home screen showing "You owe" and "You are owed".
5. **Simplify debts:** a per-group toggle. It works out each person's net balance, then pairs the biggest debtor with the biggest creditor. That gives at most n−1 payments (for example, 6 tangled IOUs become 2 payments). All money is stored as **integer paise/cents**, so there are no rounding errors. The algorithm will have full unit tests.
6. **Settle up:** record a payment (cash, UPI or other). It can also open a **UPI deep link** (`upi://pay?...`) so the payer goes straight to GPay, PhonePe or Paytm, which is free for us.
7. **Activity feed:** who added, edited or settled what.
8. **1:1 expenses with friends,** outside any group.

**Later phase:** receipt photos, CSV export, multi-currency, recurring expenses, push notifications and dark mode (dark mode could move into the MVP).

## 3. Design approach (all original)

- **Brand:** an original logo mark drawn by hand as clean geometric SVG: two interlocking arcs forming a tick, meaning "settled". No AI-generated images and nothing from Splitwise (their green and their leaf logo are both avoided).
- **Palette:** deep indigo as the primary colour, with warm accents. Owed amounts are teal and debts are coral, chosen to stay distinguishable for colour-blind users and to pass WCAG AA contrast.
- **Type:** *Inter* or *Plus Jakarta Sans* (open-source) with tabular numbers, so amounts line up.
- **Icons:** **Phosphor Icons** or **Lucide** (MIT-licensed, made by professional designers, consistent stroke style) instead of generated art.
- **Empty states:** a small set of simple line illustrations in the same style.
- **UX principles:** mobile first, adding an expense in 3 taps or fewer, large touch targets, a bottom tab bar (Home, Groups, Activity, Account) and a floating "+ Add expense" button. The key screens (home, group, add expense, settle up) are shared as static HTML/Tailwind mockups for sign-off before the rest is built.

## 4. Data model (D1)

`users`, `groups`, `group_members` (supports placeholder members), `expenses`, `expense_payers`, `expense_splits`, `settlements`, `invites`, `activity_log`. Every amount is stored as an integer in minor units.

## 5. Repo structure

```
chukta/
├── src/            # React app (pages, components, hooks, lib/simplify.ts)
├── functions/api/  # Hono API on Pages Functions
├── db/             # Drizzle schema + migrations
├── public/         # logo SVG, icons, PWA manifest
├── docs/           # this plan
└── tests/
```

## 6. Phases

1. **Setup:** scaffold, design tokens, logo and mockups for review.
2. **Auth:** Firebase Google and phone login, users in D1, protected API.
3. **Core:** groups, members, invites, expenses with every split type.
4. **Money logic:** balances, simplify debts, settle up, UPI links, plus tests.
5. **Polish:** activity feed, PWA install, empty states, accessibility pass.
6. **Deploy:** Cloudflare Pages, the `chukta.nextai-apps.com` custom domain, and the domain whitelisted in Firebase.

**Needed from the owner during the build:** run `wrangler login` (Cloudflare) once, create a Firebase project, and connect this repo to Cloudflare Pages from GitHub.

## 7. Open questions

None of these are answered yet.

1. **Phone OTP isn't free anywhere.** Every provider (Firebase, Supabase/Twilio, and others) pays the carrier for each SMS. Firebase requires a billing account for real phone-auth use, at roughly ₹1–4 per SMS in India. Options:
   - **(a)** Google plus **email magic link** at launch (100% free), with phone added later. *Recommended.*
   - **(b)** Phone OTP on Firebase's Blaze plan with a hard **budget alert** (small but nonzero cost).
   - **(c)** Google only.
2. **Web/PWA only, or native store apps?** The Play Store costs $25 once and the App Store costs $99/year. Recommendation: PWA only for now.
3. **Region and currency:** mainly India/INR, or multiple currencies from day one?
4. **UPI pay links:** include them? Recommendation: yes.
5. **Receipt photos:** in the MVP (uses R2, still free), or later?
6. **Email notifications** ("X added an expense"): Resend's free plan covers about 3,000/month. In the MVP, or skip?
7. **Branding:** is "Chukta" final, and are there any colour preferences or dislikes?
8. **Dark mode:** in the MVP?
