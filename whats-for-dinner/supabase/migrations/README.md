# Legacy WhatsForDinner Migrations

This directory is a **legacy snapshot** of the original WhatsForDinner Supabase
migrations. It is not the active web-app migration source and is not applied by
the current Supabase workflow.

- Active web-app migrations: `apps/web/supabase/migrations`
- Bootstrap/master schema: `supabase/migrations/99999999999999_master_consolidated_schema.sql`
- Prisma migrations: `prisma/migrations`

Keep this directory for historical reference only. Do not add new migrations
here; use the active web-app directory. `infra/selfcheck/validate-migrations.js`
allowlists this directory so accidental new directories fail instead.