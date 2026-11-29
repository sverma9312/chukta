# Chukta

A free, simple app for splitting expenses with friends and groups, in English and Hindi. Live at https://chukta.nextai-apps.com.

Documentation:

- [docs/spec.md](docs/spec.md): what is built, what is not, what has been verified, and the API. Start here.
- [docs/architecture.md](docs/architecture.md): system, sign-in, data model and deploy diagrams.
- [docs/plan.md](docs/plan.md): the original plan and product decisions.

## How it runs

One Cloudflare Worker serves the React app and the API (`/api/*`), with a D1 database. Everything is on free tiers.

## Turning on sign-in

Both are secrets on the Worker. Each takes effect as soon as it is set; no redeploy is needed.

### Google sign-in

1. Open https://console.cloud.google.com and create a project (any name).
2. Go to **Google Auth Platform**. Fill in **Branding** (app name and your email), set **Audience** to External, and publish the app. Only name, email and profile picture are requested, so Google needs no review.
3. Under **Clients**, create a client of type **Web application**. Add `https://chukta.nextai-apps.com` under **Authorized JavaScript origins** (add `http://localhost:5173` too for local development). No redirect URI is needed.
4. Copy the client ID (it ends in `.apps.googleusercontent.com`) and run:

   ```sh
   npx wrangler secret put GOOGLE_CLIENT_ID
   ```

### Email codes and notifications

1. Create a free account at https://resend.com.
2. Add `chukta.nextai-apps.com` as a domain and add the DNS records it shows to the `nextai-apps.com` zone in Cloudflare.
3. Create an API key and run:

   ```sh
   npx wrangler secret put RESEND_API_KEY
   ```

Emails are sent from the address in `EMAIL_FROM` in `wrangler.jsonc`.

## Development

```sh
npm install
cp .dev.vars.example .dev.vars   # local settings; DEV_LOGIN=1 shows login codes instead of emailing them
npm run db:local                 # create the local database
npm run dev                      # app + API at http://localhost:5173
```

Checks:

```sh
npm test            # unit tests: splits, debt simplification, money
npm run typecheck
npm run check:api   # end-to-end API check; needs `npm run dev` running
```

## Deploying

```sh
npm run db:remote   # only when there is a new file in migrations/
npm run deploy
```

## Layout

- `src/`: React app (screens, components, English/Hindi text in `src/i18n`)
- `worker/`: API on Cloudflare Workers (Hono)
- `shared/`: code used by both, including types, money handling and debt simplification
- `migrations/`: database schema
- `tests/`: unit tests
- `scripts/`: end-to-end API check

## Copyright

Copyright © 2026 Saurabh Verma. All rights reserved.

This software and source code are proprietary and confidential. Unauthorized copying, cloning, reproduction, distribution, or rebuilding of this project or any of its components, via any medium, is strictly prohibited without prior written permission.

