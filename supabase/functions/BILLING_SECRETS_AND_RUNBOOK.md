# Hearthline Billing Secrets, Replay & Rollback Runbook

> **Status**: Staged for post-launch activation. Never commit real keys, service-account JSONs, or HMAC secrets into git or `mobile-mvp/.env*`.

---

## 1. Required Supabase Edge Function Secrets (Placeholders Only)

Set these via `supabase secrets set --project-ref <STAGING_OR_PROD_REF>` (never in client `VITE_*` variables):

| Secret Name | Scope | Placeholder Value | Purpose |
| --- | --- | --- | --- |
| `SUPABASE_URL` | All Edge Functions | `https://<project-ref>.supabase.co` | Project API origin (auto-injected by Supabase) |
| `SUPABASE_SERVICE_ROLE_KEY` | `verify-play-purchase`, `billing-webhook`, guarded AI functions | `sb_secret_replace_in_vault_only` | Service-role DB writes to `user_entitlements`, `compute_usage_ledger`, `billing_webhook_events`, `ai_response_cache` |
| `GOOGLE_PLAY_PACKAGE_NAME` | `verify-play-purchase` | `com.hardonian.whatsfordinner` | Strict Android package allowlist verification |
| `GOOGLE_PLAY_SERVICE_ACCOUNT_JSON` | `verify-play-purchase` | `{"type":"service_account","project_id":"<gcp-project>","private_key":"<vault-secret>"}` | Google Play Developer API `purchases.subscriptionsv2.get` + `acknowledge` (required when using direct Google Play Billing) |
| `REVENUECAT_SECRET_API_KEY` | `verify-play-purchase` | `sk_replace_in_vault_only` | Alternative server verification key if activating via RevenueCat |
| `BILLING_WEBHOOK_HMAC_SECRET` | `billing-webhook` | `whsec_replace_with_32_byte_random_hex` | Constant-time HMAC-SHA256 verification (`x-hearthline-signature`) for RTDN / RevenueCat relay |

### Client-Only Public Env Vars (`mobile-mvp/.env.example`)

| Variable Name | Default | Purpose |
| --- | --- | --- |
| `VITE_BILLING_PROVIDER` | `mock` | `"mock"` (offline default) or `"play"` / `"revenuecat"` post-launch |
| `VITE_PLAY_PRICE_MONTHLY` | `$4.99/mo` | Config-driven display fallback before native Play Billing `queryProducts()` resolves |
| `VITE_PLAY_PRICE_ANNUAL` | `$39.99/yr` | Config-driven display fallback before native Play Billing `queryProducts()` resolves |

---

## 2. Idempotent Webhook Replay Procedure

If Google Play RTDN or RevenueCat experiences transient delivery failure:

1. **Inspect already-processed events** (read-only):
   ```sql
   SELECT event_id, provider, event_type, user_id, event_timestamp, processed_at
   FROM public.billing_webhook_events
   WHERE user_id = '<target-user-uuid>'
   ORDER BY event_timestamp DESC
   LIMIT 25;
   ```
2. **Replay safely**:
   - Re-deliver the signed webhook payload with the original `event_id` and `x-hearthline-signature` HMAC header.
   - Already-processed `event_id` rows return `200 { "status": "duplicate_ignored" }` with zero side effects.
   - Older `event_timestamp` payloads return `200 { "status": "stale_event_ignored" }` and cannot downgrade a newer `active` subscription.
3. **Force manual reconciliation (only if store state diverged)**:
   - Have the user tap **Settings → Hearthline+ → Restore Purchases**, which invokes `POST /functions/v1/verify-play-purchase` using their current Play `purchaseToken` and reconciles `user_entitlements` directly against Google Play Developer API v2.

---

## 3. Emergency Rollback Procedure

1. **Instant client kill-switch (zero downtime, preserves all user data)**:
   - Keep `VITE_BILLING_PROVIDER=mock` (or revert client flag) so the app runs offline-first with Sacred Free invariants intact.
2. **Edge Function rollback**:
   - Unset `GOOGLE_PLAY_SERVICE_ACCOUNT_JSON` / `REVENUECAT_SECRET_API_KEY` or `BILLING_WEBHOOK_HMAC_SECRET`: both `verify-play-purchase` and `billing-webhook` fail closed (`503`) without corrupting existing entitlements or blocking local catalog picks.
3. **Database rollback (forward-only migration)**:
   - Never drop user tables hastily in production. If reverting billing tables in staging before launch, run a forward rollback migration dropping functions/tables in reverse dependency order (`consume_compute_quota`, `hearthline_monthly_quota_limit`, `ai_response_cache`, `billing_webhook_events`, `compute_usage_ledger`, `user_entitlements`).
   - All core Hearthline features (1-tap 5 PM pick, Fridge Board basics, pass-the-phone Squad Duel, fail-closed allergen safety) operate with zero dependency on billing tables.
