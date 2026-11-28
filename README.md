# Chukta

A free, simple app for splitting expenses with friends and groups, in English and Hindi. It will be served at `chukta.nextai-apps.com`.

See [docs/plan.md](docs/plan.md) for the full plan.

## Status

Phase 1 (design preview): every screen is built and runs on sample data in `src/sample/data.ts`. Login, saving and the API come in Phases 2 and 3.

## Development

```sh
npm install
npm run dev        # app + API at http://localhost:5173
npm test           # unit tests (splits, debt simplification, money)
npm run typecheck
npm run build
```

## Layout

- `src/`: React app (screens, components, English/Hindi text in `src/i18n`)
- `worker/`: API on Cloudflare Workers (Hono)
- `shared/`: code used by both, including money handling and debt simplification
- `tests/`: unit tests
