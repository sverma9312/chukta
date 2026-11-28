# Chukta: Architecture

Diagrams of the system as built. They are written in Mermaid, which GitHub renders and which reads as plain text. For behaviour, limits and what is not built, see [spec.md](spec.md).

## 1. System overview

One Cloudflare Worker serves both the static React app and the JSON API. There is no other server.

```mermaid
flowchart LR
  subgraph Device["Phone or desktop browser"]
    SPA["React app (installable PWA)<br/>src/"]
  end

  subgraph CF["Cloudflare (free tier)"]
    DNS["DNS + TLS<br/>chukta.nextai-apps.com"]
    subgraph Worker["Worker 'chukta'"]
      Assets["Static assets<br/>dist/client, SPA fallback"]
      API["Hono API<br/>worker/, routes under /api"]
      Cron["Scheduled handler<br/>02:30 UTC daily"]
    end
    D1[("D1 database 'chukta'<br/>SQLite, region APAC")]
  end

  Google["Google Identity Services<br/>sign-in button + ID token"]
  Certs["Google public keys<br/>oauth2/v3/certs"]
  Resend["Resend email API"]

  SPA -->|"HTTPS"| DNS
  DNS -->|"any path except /api/*"| Assets
  DNS -->|"/api/*"| API
  API -->|"SQL"| D1
  Cron -->|"SQL"| D1
  SPA -.->|"loads gsi/client script"| Google
  API -.->|"fetch keys to verify ID token"| Certs
  API -.->|"login codes, notifications"| Resend
  Cron -.->|"daily digest"| Resend
```

Dashed lines are calls to outside services. Both are optional at runtime: the API reports which sign-in methods are configured (`GET /api/config`) and the app shows only those.

## 2. Code layout and dependencies

```mermaid
flowchart TB
  subgraph src["src/ (browser)"]
    Screens["screens/<br/>Login, Home, Groups, NewGroup, GroupDetail,<br/>AddExpense, SettleUp, Join, Activity, Account"]
    Components["components/<br/>Screen, controls, feedback, CurrencyPicker, ..."]
    Lib["lib/<br/>api.ts (fetch), queries.ts (TanStack Query hooks),<br/>ledger.ts (balances for one group), format.ts"]
    I18n["i18n/<br/>en.ts, hi.ts"]
  end

  subgraph shared["shared/ (browser and Worker)"]
    Types["types.ts<br/>API shapes"]
    Money["money.ts, currencies.ts<br/>integer minor units, ISO 4217"]
    Split["split.ts<br/>equal, weights, percent, exact"]
    Simplify["simplify.ts<br/>net balances, debt simplification"]
  end

  subgraph worker["worker/ (Cloudflare Worker)"]
    Index["index.ts<br/>app, origin check, error handler, cron"]
    Auth["auth.ts<br/>Google, email codes, sessions, /me"]
    Groups["groups.ts<br/>groups, members, invites"]
    Ledger["ledger.ts<br/>expenses, settlements"]
    Activity["activity.ts<br/>feed + recordActivity"]
    Email["email.ts<br/>Resend, daily cap, digest"]
    Env["env.ts<br/>bindings, ApiError, validators"]
  end

  Migrations["migrations/0001_init.sql"]

  Screens --> Components
  Screens --> Lib
  Screens --> I18n
  Lib --> Types
  Lib --> Simplify
  Screens --> Money
  Screens --> Split
  Index --> Auth
  Index --> Groups
  Index --> Ledger
  Index --> Activity
  Index --> Email
  Auth --> Email
  Groups --> Activity
  Ledger --> Activity
  Ledger --> Groups
  Activity --> Email
  Email --> Money
  Auth --> Types
  Ledger --> Money
  worker -.->|"schema"| Migrations
```

`shared/` must stay free of browser-only and Worker-only APIs, because both sides import it.

## 3. Sign-in

```mermaid
sequenceDiagram
  autonumber
  participant B as Browser
  participant W as Worker API
  participant D as D1
  participant G as Google
  participant R as Resend

  B->>W: GET /api/config
  W-->>B: { googleClientId, emailLogin }

  alt Google
    B->>G: Google button (client_id)
    G-->>B: ID token (JWT)
    B->>W: POST /api/auth/google { credential }
    W->>G: fetch signing keys (cached)
    W->>W: verify signature, issuer, audience, email_verified
  else Email code
    B->>W: POST /api/auth/email/start { email }
    W->>D: store SHA-256(email:code), 10 min expiry
    W->>R: send 6-digit code
    B->>W: POST /api/auth/email/verify { email, code }
    W->>D: check hash, expiry, attempts (max 5), then delete
  end

  W->>D: find or create user (by google_sub, then email)
  W->>D: claim unclaimed seats saved under this email
  W->>D: insert session (id = SHA-256 of token)
  W-->>B: Set-Cookie chukta_session (HttpOnly, SameSite=Lax, 60 days)
  B->>W: later requests carry the cookie
  W->>D: look up session, load user
```

## 4. Adding an expense

```mermaid
sequenceDiagram
  autonumber
  participant B as Browser
  participant W as Worker API
  participant D as D1
  participant R as Resend

  B->>B: compute shares with shared/split.ts
  B->>W: POST /api/groups/:id/expenses { amount, shares[], ... }
  W->>D: session + membership check
  W->>W: validate: members exist, sum(paid) = sum(owed) = amount
  W->>D: one batch: expense + expense_shares + activity row
  W-->>B: 201 { id }
  B->>W: refetch group, groups, activity
  Note over W,R: After the response (waitUntil)
  W->>D: queue email_outbox rows for affected users who opted in
  alt under 80 emails sent today
    W->>R: send one email each, mark sent
  else at or over 80
    Note over D: rows stay queued for the 02:30 UTC digest
  end
```

Balances are never stored. The group screen derives them in the browser from the group's expenses and settlements (`src/lib/ledger.ts` using `shared/simplify.ts`); the group list derives each user's net with SQL sums (`GET /api/groups`).

## 5. Data model

```mermaid
erDiagram
  users ||--o{ sessions : has
  users ||--o{ group_members : "claims seat"
  users ||--o{ groups : created
  groups ||--|{ group_members : has
  groups ||--o{ expenses : has
  groups ||--o{ settlements : has
  groups ||--o{ activity : has
  expenses ||--|{ expense_shares : "split into"
  group_members ||--o{ expense_shares : "paid / owes"
  group_members ||--o{ settlements : "from / to"
  users ||--o{ activity : actor
  activity ||--o{ email_outbox : notifies
  users ||--o{ email_outbox : recipient

  users {
    text id PK
    text email UK
    text name
    text google_sub UK "null for email-only accounts"
    text lang "en or hi"
    text currency "default INR"
    int notify_group
    int notify_expense
    int notify_payment
  }
  sessions {
    text id PK "SHA-256 of cookie token"
    text user_id FK
    int expires_at
  }
  email_otps {
    text email PK
    text code_hash
    int expires_at
    int attempts
    int sent_at
  }
  groups {
    text id PK
    text name
    text type "trip, home, couple, other"
    text currency
    int simplify
    text invite_token UK
    text created_by FK
    int deleted_at "soft delete"
  }
  group_members {
    text id PK
    text group_id FK
    text user_id FK "null until claimed"
    text name
    text email "optional, for auto-claim"
  }
  expenses {
    text id PK
    text group_id FK
    text description
    text category
    text currency
    int amount "minor units"
    text date "YYYY-MM-DD"
    text split_mode "equal, exact, percent, shares"
    text split_inputs "JSON, percent and shares only"
    int deleted_at "soft delete"
  }
  expense_shares {
    text expense_id PK
    text member_id PK
    int paid
    int owed
  }
  settlements {
    text id PK
    text group_id FK
    text currency
    text from_member FK
    text to_member FK
    int amount
    text date
    text method "cash, upi, bank, other"
    text note
    int deleted_at "soft delete"
  }
  activity {
    text id PK
    text group_id FK
    text actor_id FK
    text type
    text data "JSON snapshot"
    int created_at
  }
  email_outbox {
    text id PK
    text user_id FK
    text activity_id FK
    int sent_at "null while queued"
  }
  email_daily {
    text day PK "UTC date"
    int count
  }
```

All ids are random 128-bit URL-safe strings. All timestamps are Unix milliseconds. All money is an integer in the currency's minor unit.

## 6. Build and deploy

```mermaid
flowchart LR
  Dev["npm run dev<br/>Vite + Cloudflare plugin<br/>local D1 in .wrangler/"] --> Build["npm run build<br/>tsc -b, vite build"]
  Build --> Out["dist/client (assets)<br/>dist/chukta (worker bundle)"]
  Out --> Deploy["wrangler deploy"]
  Mig["npm run db:remote<br/>wrangler d1 migrations apply"] --> D1[("D1 'chukta'")]
  Deploy --> Worker["Worker 'chukta'<br/>custom domain + cron trigger"]
  Secrets["wrangler secret put<br/>GOOGLE_CLIENT_ID, RESEND_API_KEY"] --> Worker
```

Deploys are manual from a developer machine. No CI is set up.
