# Prisma Migrations

This directory is managed by Prisma's migration engine. It is **not** a Supabase
SQL migration directory and is not applied by `supabase db push`.

- Supabase web-app migrations: `apps/web/supabase/migrations`
- Supabase bootstrap/master schema: `supabase/migrations/99999999999999_master_consolidated_schema.sql`
- Server-owned SQL migrations: `packages/server/db/migrations`

Use `prisma migrate` for Prisma schema changes. Keep this directory separate
from the Supabase directories so the two migration histories do not drift.
`infra/selfcheck/validate-migrations.js` allowlists this directory.