# Mobile release verification

Target source is the working tree on chore/hygiene-and-mobile-mvp-spec, based on 8a04a4e8. Promotion requires a verified staging target and the previous deployed function versions. Confirm the project reference before running any hosted operation. Keep AI Studio offline until the acceptance checks pass.

| Gate | Verification and rollback trigger |
| --- | --- |
| Cloud and primary web | Publish the existing Cloud allowlist draft in environment settings. Verify the Prisma checksum host, then run pnpm exec prisma generate, pnpm --filter @whats-for-dinner/web type-check, and pnpm --filter @whats-for-dinner/web build. Keep the current deployment if verification, generation or either check fails. |
| Nomad web | Install the Nomad workspace dependencies. Run pnpm --dir nomad --filter '@nomad/web^...' build, followed by pnpm --dir nomad --filter @nomad/web type-check and pnpm --dir nomad --filter @nomad/web build. |
| Staging database | Confirm the staging ref and inspect the policy and grant queries in the API contract. Compare owner IDs and review dependencies before applying the patch. Use psql with ON_ERROR_STOP and a single transaction. Record the existing policies and verify a restore point before the change. Roll back the transaction on any failure. Keep mobile offline if owner access or existing tenant workflows regress. |
| Staging functions | Deploy scan-pantry, generate_dinner_picks, shopping-lists and delete-account with supabase functions deploy and the verified staging ref. Set the OCR credential on the server. Set MOBILE_ALLOWED_ORIGINS to the exact browser origin when using AI Studio on the web. Check successful sign-in, OCR with a disposable receipt, reviewed pantry writes, three eligible dinner picks, stale-list conflicts, deletion and session revocation with disposable accounts. Roll back to the previous function versions and leave mobile offline if any flow fails. |
| AI Studio | Verify the intended app and staging origin, then use the publishable key and session callback with offline set to false. Smoke test via the intended browser or Android client. Set offline back to true if requests or ownership checks fail. |

## Account deletion coverage

The owner patch deletes pantry, private shopping lists, meal preferences, telemetry and legacy preferences rows through foreign keys to auth.users. Native PostgreSQL testing verified that another owner's rows survive. The public.users identity row is separate and remains after Auth identity deletion. Automatically removing it can affect shared households, memberships and billing.

- Review personal records that refer to public.users, including meal plans, health records, privacy settings, feature flags, analytics and lifecycle events. Decide whether to delete, anonymize or retain each under the applicable retention policy.
- Review shared records and ownership transfers for households, messages, recipes and shared grocery lists. Confirm the impact on other members before enabling any wider deletion.
- Define retention and deletion for billing, refunds, support, audit, DSAR and account-deletion records. Preserve required records with minimized identifiers and restricted access.
- Inventory Storage objects and external OCR, analytics, email and payment processors. The app sends images to the configured OCR provider. Verify the provider retention settings and any required deletion procedure before accepting real uploads.

The corrective SQL is in supabase/patches because the root chain already uses the highest 14-digit migration version. Avoid applying it against production as part of staging rehearsal.

## Verified in Cloud

- Nomad dependencies and production web build passed. Cloud used Node 24, which is newer than Nomad's declared range. The build now uses the existing fallback typography locally and no longer fetches Inter from Google during compilation.
- Both root SQL migrations and the mobile owner patch applied in file order on disposable PostgreSQL 17 with pgvector. Reapplying the owner patch passed. The full-schema smoke test verified ownership and account deletion. The PGlite suite also covered the legacy preferences table.
- A disposable Supabase CLI stack with Docker Hub images ran real Auth and PostgREST. A local Deno router exercised the same mobile handlers. The smoke test passed signup, pantry and preference persistence, dinner picks, shopping isolation and version conflicts, scan input validation, account deletion and session revocation. Storage and the hosted Edge Runtime were excluded from this run.
- The primary web build compiled, then failed at Prisma type checking. The checksum download host is excluded from the running Cloud policy. The allowlist change already exists in the unpublished environment draft.
- Hosted staging, live OCR, production metadata and the AI Studio app remain unverified. The local result supports proceeding with staging verification.

Run the smoke suite only against its disposable local project after applying the root migrations and owner patch. Use the scratch project directory named wfd-local-release and enable Auth and PostgREST.

~~~sh
node supabase/tests/mobile-local-stack.mjs /workspace/scratch/wfd-local-release
~~~
