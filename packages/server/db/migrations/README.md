# Server Database Migrations

This directory contains server-owned SQL migrations for the backend database.
It is separate from Supabase's web-app migrations and the bootstrap master
schema.

- Supabase web-app migrations: `apps/web/supabase/migrations`
- Supabase bootstrap/master schema: `supabase/migrations/99999999999999_master_consolidated_schema.sql`
- Prisma migrations: `prisma/migrations`

Use this directory for server-only schema changes that must not be applied by
the Supabase CLI. `infra/selfcheck/validate-migrations.js` allowlists this
directory so accidental new migration trees fail loudly.