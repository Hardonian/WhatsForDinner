# Infrastructure Supabase Migrations

This directory contains infrastructure-only SQL for metrics/observability
objects. It is separate from the web application's Supabase migrations and the
bootstrap master schema.

- Web app migrations: `apps/web/supabase/migrations`
- Master/bootstrap schema: `supabase/migrations/99999999999999_master_consolidated_schema.sql`
- Prisma migrations: `prisma/migrations`

Add infrastructure changes here only when they do not belong in the web app or
server migration set. `infra/selfcheck/validate-migrations.js` allowlists this
directory so accidental new migration trees fail loudly.