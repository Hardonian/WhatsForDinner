-- =============================================================================
-- Hearthline Monetization, Billing Lifecycle & Compute Cost-Control Schema
-- =============================================================================
-- STATUS: STAGED ONLY — DO NOT APPLY TO PRODUCTION AUTOMATICALLY.
-- Apply to staging first and verify with two-user RLS isolation tests before
-- promoting to production post-launch.
--
-- Security invariants:
--   1. Strict RLS enabled and forced on all four tables.
--   2. Authenticated users may SELECT ONLY their own rows in `user_entitlements`
--      and `compute_usage_ledger`.
--   3. INSERT / UPDATE / DELETE are explicitly revoked from `anon` and
--      `authenticated` on ALL tables; mutations happen strictly through
--      service-role Edge Functions and SECURITY DEFINER RPCs.
--   4. `billing_webhook_events` and `ai_response_cache` are completely opaque
--      to `anon` and `authenticated` (service_role only).
--   5. `consume_compute_quota` performs a single atomic conditional upsert so
--      concurrent bursts can never exceed `limit_units`.
-- =============================================================================

BEGIN;

-- -----------------------------------------------------------------------------
-- 1. user_entitlements: authoritative server-side subscription state
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.user_entitlements (
  user_id               uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  tier                  text NOT NULL DEFAULT 'free'
                        CHECK (tier IN ('free', 'hearthline_plus')),
  status                text NOT NULL DEFAULT 'active'
                        CHECK (status IN (
                          'active',
                          'trial',
                          'grace_period',
                          'expired',
                          'refunded',
                          'revoked'
                        )),
  store_product_id      text,
  provider              text NOT NULL DEFAULT 'google_play'
                        CHECK (provider IN ('google_play', 'revenuecat', 'mock', 'manual')),
  purchase_token_hash   text,
  last_event_timestamp  timestamptz,
  expires_at            timestamptz,
  grace_ends_at         timestamptz,
  updated_at            timestamptz NOT NULL DEFAULT now()
);

COMMENT ON TABLE public.user_entitlements IS
  'Authoritative server-side Hearthline entitlement state. Never populated from client tier headers.';

CREATE UNIQUE INDEX IF NOT EXISTS idx_user_entitlements_purchase_token_hash
  ON public.user_entitlements (purchase_token_hash)
  WHERE purchase_token_hash IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_user_entitlements_status_expires
  ON public.user_entitlements (status, expires_at);

-- -----------------------------------------------------------------------------
-- 2. compute_usage_ledger: per-user, per-month, per-action metered quota
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.compute_usage_ledger (
  user_id       uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  period_month  text NOT NULL CHECK (period_month ~ '^[0-9]{4}-[0-9]{2}$'),
  action        text NOT NULL CHECK (action IN (
                  'cloud_ai_recipes',
                  'pantry_photo_scan',
                  'family_cloud_sync',
                  'remote_squad_duel',
                  'kitchen_cosmetics'
                )),
  used_units    integer NOT NULL DEFAULT 0 CHECK (used_units >= 0),
  limit_units   integer NOT NULL CHECK (limit_units >= 0),
  updated_at    timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, period_month, action)
);

COMMENT ON TABLE public.compute_usage_ledger IS
  'Monthly compute quota ledger enforced atomically by consume_compute_quota().';

CREATE INDEX IF NOT EXISTS idx_compute_usage_ledger_period
  ON public.compute_usage_ledger (period_month, action);

-- -----------------------------------------------------------------------------
-- 3. billing_webhook_events: idempotent RTDN / RevenueCat replay ledger
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.billing_webhook_events (
  event_id         text PRIMARY KEY,
  provider         text NOT NULL DEFAULT 'google_play'
                   CHECK (provider IN ('google_play', 'revenuecat', 'play_verify')),
  event_type       text NOT NULL,
  user_id          uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  payload_hash     text NOT NULL,
  event_timestamp  timestamptz NOT NULL DEFAULT now(),
  processed_at     timestamptz NOT NULL DEFAULT now()
);

COMMENT ON TABLE public.billing_webhook_events IS
  'Idempotency ledger preventing duplicate processing of Google Play RTDN and RevenueCat webhooks.';

CREATE INDEX IF NOT EXISTS idx_billing_webhook_events_user_ts
  ON public.billing_webhook_events (user_id, event_timestamp DESC);

-- -----------------------------------------------------------------------------
-- 4. ai_response_cache: allergen-isolated shared $0 compute cache
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.ai_response_cache (
  input_hash          text NOT NULL,
  allergen_signature  text NOT NULL CHECK (length(trim(allergen_signature)) > 0),
  action              text NOT NULL CHECK (action IN (
                        'cloud_ai_recipes',
                        'pantry_photo_scan'
                      )),
  response_payload    jsonb NOT NULL,
  schema_version      integer NOT NULL DEFAULT 1,
  hit_count           integer NOT NULL DEFAULT 0 CHECK (hit_count >= 0),
  created_at          timestamptz NOT NULL DEFAULT now(),
  expires_at          timestamptz NOT NULL,
  PRIMARY KEY (input_hash, allergen_signature)
);

COMMENT ON TABLE public.ai_response_cache IS
  'Shared AI response cache keyed strictly by (input_hash, canonical allergen_signature) to prevent cross-user allergen poisoning.';

CREATE INDEX IF NOT EXISTS idx_ai_response_cache_expires
  ON public.ai_response_cache (expires_at);

-- -----------------------------------------------------------------------------
-- 5. Strict Row-Level Security & Least-Privilege Grants
-- -----------------------------------------------------------------------------
ALTER TABLE public.user_entitlements       ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_entitlements       FORCE  ROW LEVEL SECURITY;

ALTER TABLE public.compute_usage_ledger    ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.compute_usage_ledger    FORCE  ROW LEVEL SECURITY;

ALTER TABLE public.billing_webhook_events  ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.billing_webhook_events  FORCE  ROW LEVEL SECURITY;

ALTER TABLE public.ai_response_cache       ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ai_response_cache       FORCE  ROW LEVEL SECURITY;

-- Revoke all direct client privileges first (explicit deny on writes everywhere)
REVOKE ALL ON TABLE public.user_entitlements      FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.compute_usage_ledger   FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.billing_webhook_events FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.ai_response_cache      FROM PUBLIC, anon, authenticated;

-- Authenticated users may SELECT ONLY their own entitlement & quota rows
GRANT SELECT ON TABLE public.user_entitlements    TO authenticated;
GRANT SELECT ON TABLE public.compute_usage_ledger TO authenticated;

-- Service role retains full access for Edge Functions & background workers
GRANT ALL ON TABLE public.user_entitlements      TO service_role;
GRANT ALL ON TABLE public.compute_usage_ledger   TO service_role;
GRANT ALL ON TABLE public.billing_webhook_events TO service_role;
GRANT ALL ON TABLE public.ai_response_cache      TO service_role;

-- Idempotent RLS policies
DROP POLICY IF EXISTS user_entitlements_select_own ON public.user_entitlements;
CREATE POLICY user_entitlements_select_own
  ON public.user_entitlements
  FOR SELECT
  TO authenticated
  USING (auth.uid() = user_id);

DROP POLICY IF EXISTS compute_usage_ledger_select_own ON public.compute_usage_ledger;
CREATE POLICY compute_usage_ledger_select_own
  ON public.compute_usage_ledger
  FOR SELECT
  TO authenticated
  USING (auth.uid() = user_id);

-- Explicit no-client-access policies on service-only tables (default deny for anon/authenticated)
DROP POLICY IF EXISTS billing_webhook_events_deny_clients ON public.billing_webhook_events;
CREATE POLICY billing_webhook_events_deny_clients
  ON public.billing_webhook_events
  AS RESTRICTIVE
  FOR ALL
  TO anon, authenticated
  USING (false)
  WITH CHECK (false);

DROP POLICY IF EXISTS ai_response_cache_deny_clients ON public.ai_response_cache;
CREATE POLICY ai_response_cache_deny_clients
  ON public.ai_response_cache
  AS RESTRICTIVE
  FOR ALL
  TO anon, authenticated
  USING (false)
  WITH CHECK (false);

-- -----------------------------------------------------------------------------
-- 6. Server-side Monthly Quota Policy Helper
--    Keep values synchronized with mobile-mvp/src/billing/config.ts and
--    scripts/check-unit-economics.mjs.
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.hearthline_monthly_quota_limit(
  p_tier   text,
  p_action text
)
RETURNS integer
LANGUAGE sql
IMMUTABLE
STRICT
AS $$
  SELECT CASE
    WHEN p_tier = 'hearthline_plus' THEN
      CASE p_action
        WHEN 'cloud_ai_recipes'  THEN 80
        WHEN 'pantry_photo_scan' THEN 40
        WHEN 'family_cloud_sync' THEN 500
        WHEN 'remote_squad_duel' THEN 200
        WHEN 'kitchen_cosmetics' THEN 100
        ELSE 0
      END
    ELSE
      CASE p_action
        WHEN 'cloud_ai_recipes'  THEN 5
        WHEN 'pantry_photo_scan' THEN 3
        WHEN 'family_cloud_sync' THEN 0
        WHEN 'remote_squad_duel' THEN 0
        WHEN 'kitchen_cosmetics' THEN 0
        ELSE 0
      END
  END;
$$;

REVOKE ALL ON FUNCTION public.hearthline_monthly_quota_limit(text, text)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.hearthline_monthly_quota_limit(text, text)
  TO service_role;

-- -----------------------------------------------------------------------------
-- 7. Atomic Quota Consumption RPC: consume_compute_quota
--    Single-statement conditional upsert prevents parallel burst race-condition
--    over-consumption. Resolves authoritative tier + grace period server-side.
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.consume_compute_quota(
  p_user_id uuid,
  p_action  text,
  p_cost    integer DEFAULT 1
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_now          timestamptz := now();
  v_period_month text        := to_char(v_now AT TIME ZONE 'UTC', 'YYYY-MM');
  v_resets_at    timestamptz := (date_trunc('month', v_now AT TIME ZONE 'UTC') + interval '1 month') AT TIME ZONE 'UTC';
  v_ent          public.user_entitlements%ROWTYPE;
  v_tier         text        := 'free';
  v_limit        integer     := 0;
  v_used         integer     := 0;
  v_allowed      boolean     := false;
BEGIN
  IF p_user_id IS NULL THEN
    RAISE EXCEPTION 'p_user_id is required' USING ERRCODE = '22004';
  END IF;

  IF p_cost IS NULL OR p_cost <= 0 THEN
    RAISE EXCEPTION 'p_cost must be a positive integer' USING ERRCODE = '22023';
  END IF;

  IF p_action NOT IN (
    'cloud_ai_recipes',
    'pantry_photo_scan',
    'family_cloud_sync',
    'remote_squad_duel',
    'kitchen_cosmetics'
  ) THEN
    RAISE EXCEPTION 'Unsupported quota action: %', p_action USING ERRCODE = '22023';
  END IF;

  -- Authoritative server-side entitlement + grace-period resolution
  SELECT *
    INTO v_ent
    FROM public.user_entitlements
   WHERE user_id = p_user_id;

  IF FOUND AND v_ent.tier = 'hearthline_plus' THEN
    IF v_ent.status IN ('active', 'trial')
       AND (v_ent.expires_at IS NULL OR v_ent.expires_at > v_now) THEN
      v_tier := 'hearthline_plus';
    ELSIF v_ent.status IN ('grace_period', 'active', 'trial')
       AND v_ent.grace_ends_at IS NOT NULL
       AND v_ent.grace_ends_at > v_now THEN
      v_tier := 'hearthline_plus';
    ELSE
      v_tier := 'free';
    END IF;
  ELSE
    v_tier := 'free';
  END IF;

  v_limit := public.hearthline_monthly_quota_limit(v_tier, p_action);

  -- Single-statement atomic conditional upsert:
  --   * First call of the month inserts ONLY if p_cost <= v_limit.
  --   * Concurrent bursts serialize on the primary key conflict lock and
  --     update ONLY if (used_units + p_cost) <= limit_units.
  INSERT INTO public.compute_usage_ledger (
    user_id,
    period_month,
    action,
    used_units,
    limit_units,
    updated_at
  )
  SELECT
    p_user_id,
    v_period_month,
    p_action,
    p_cost,
    v_limit,
    v_now
  WHERE p_cost <= v_limit
  ON CONFLICT (user_id, period_month, action)
  DO UPDATE SET
    used_units  = public.compute_usage_ledger.used_units + EXCLUDED.used_units,
    limit_units = EXCLUDED.limit_units,
    updated_at  = v_now
  WHERE public.compute_usage_ledger.used_units + EXCLUDED.used_units <= EXCLUDED.limit_units
  RETURNING used_units, limit_units
    INTO v_used, v_limit;

  IF FOUND THEN
    v_allowed := true;
  ELSE
    v_allowed := false;
    SELECT used_units
      INTO v_used
      FROM public.compute_usage_ledger
     WHERE user_id = p_user_id
       AND period_month = v_period_month
       AND action = p_action;
    v_used := COALESCE(v_used, 0);
  END IF;

  RETURN jsonb_build_object(
    'allowed',     v_allowed,
    'remaining',   GREATEST(0, v_limit - v_used),
    'resets_at',   v_resets_at,
    'tier',        v_tier,
    'used_units',  v_used,
    'limit_units', v_limit
  );
END;
$$;

REVOKE ALL ON FUNCTION public.consume_compute_quota(uuid, text, integer)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.consume_compute_quota(uuid, text, integer)
  TO service_role;

COMMIT;
