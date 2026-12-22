# Onboarding

Welcome to WhatsForDinner. This guide gets a new developer from a clean clone
to a running local test setup. If something here is wrong, update it rather
than relying on tribal knowledge.

## Prerequisites

- **Node.js 22+** (the repo pins `22`; CI uses Node 22.24)
- **pnpm 11.28.5** (declared in `package.json` `packageManager`; Corepack can
  activate it, or install it globally)
- **Git**
- Optional for local Supabase/Emulator work: Docker, Supabase CLI, Redis
- Optional for mobile: Xcode (macOS) or Android Studio

Check the toolchain:

```bash
node --version   # >= 22
pnpm --version   # 11.28.5
```

## Repository layout

- `apps/web` — Next.js web application
- `apps/mobile` — Expo React Native app
- `apps/referral`, `apps/api-docs`, `apps/chef-marketplace`, `apps/community-portal` — small Next.js apps
- `apps/functions` — serverless/edge functions
- `packages/server` — TypeScript server/domain code
- `packages/ui`, `packages/utils`, `packages/config`, `packages/theme` — shared packages
- `supabase/migrations` — bootstrap/master schema and Supabase config
- `apps/web/supabase/migrations` — active incremental Supabase migrations
- `prisma/` — Prisma schema and migrations
- `infra/selfcheck/` — guardrails and local validation scripts
- `docs/` — architecture, onboarding, audits, and runbooks

Start with [LIVING_ARCHITECTURE_GUIDE.md](./LIVING_ARCHITECTURE_GUIDE.md) for
the system shape, then read the relevant audit/runbook before changing
infrastructure.

## First run

```bash
git clone <repo-url> WhatsForDinner
cd WhatsForDinner
corepack enable            # if pnpm is not already available
pnpm install --frozen-lockfile
cp .env.example .env.local # then fill in the values you need
```

The web app reads `.env.local` by default. The mobile app uses its own
environment setup; see `apps/mobile/.env.example` if present.

Useful scripts:

```bash
pnpm lint                  # ESLint
pnpm type-check            # TypeScript
pnpm test                  # workspace tests
pnpm build:packages        # build shared packages
pnpm build:web             # build the web app
pnpm ops doctor            # local operational checks
```

`pnpm build:web` uses the custom webpack config in
`apps/web/next.config.mjs`; the build script passes `--webpack` explicitly so
Next 16 does not fall back to Turbopack and reject that config.

## Database and migrations

There are two Supabase layers:

1. **Bootstrap/master schema:** `supabase/migrations/99999999999999_master_consolidated_schema.sql`
   — idempotent, for fresh databases.
2. **Active incremental migrations:** `apps/web/supabase/migrations/` — applied
   to existing databases and used by the Supabase CLI.

`prisma/migrations` and `packages/server/db/migrations` are separate systems
(Prisma and server-owned SQL). Do not merge them into the Supabase directory.
`infra/selfcheck/validate-migrations.js` enforces this layout and allowlists
the legacy systems.

For a fresh local database, run the master schema. For an existing database,
apply the pending incremental migrations through the Supabase CLI or the
project's documented migration workflow. Never edit an already-applied
migration; add a new one.

## Tests and checks

```bash
pnpm test                  # all workspace tests
pnpm test:ci               # CI-style tests with coverage where configured
pnpm lint
pnpm type-check
pnpm ops guardrails        # architectural invariants
pnpm ops sb-guard          # RLS/Supabase guard when credentials are configured
```

The guardrails live in `infra/selfcheck/guardrails.yaml` and are validated by
`infra/selfcheck/validate-guardrails.sh`. If you add a new invariant, update
the YAML and the checker together; do not weaken an expression to make a
failure go away.

## Mobile

`apps/mobile` is an Expo app. Use the project's established start/install
commands (for example `pnpm --filter @whats-for-dinner/mobile ios` or
`android`) after `pnpm install`. The mobile app has its own dependency set
(React 18 / React Native); do not let the web app's React 19 versions leak
into it.

## Deployment

- Web: Vercel (project/org IDs are repository secrets).
- Supabase: migrations are applied manually through the
  `Supabase Migrations` workflow (`workflow_dispatch`) with
  `SUPABASE_ACCESS_TOKEN` and `SUPABASE_PROJECT_REF` configured. Pushes do not
  auto-apply production migrations.
- Server/queue: Redis and the worker process are required for job execution;
  the web app can run without the worker for read-only paths.

## Getting help

- Check `docs/` for the relevant runbook/audit before asking.
- Run `pnpm ops doctor` and the guardrails script; include their output in
  bug reports.
- Keep changes small and reversible. If a change touches auth, RLS, billing,
  or migrations, call it out explicitly in the PR.