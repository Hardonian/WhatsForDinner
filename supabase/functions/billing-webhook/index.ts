/**
 * Staged Edge Function: billing-webhook
 *
 * Handles Google Play Real-Time Developer Notifications (RTDN) and RevenueCat
 * lifecycle webhooks with:
 *   1. Mandatory HMAC-SHA256 signature verification (constant-time comparison).
 *   2. Atomic idempotent event deduplication via `public.billing_webhook_events(event_id)`.
 *   3. Monotonic event-timestamp & deterministic state-transition rules so
 *      out-of-order deliveries can NEVER downgrade a newer active entitlement.
 *   4. Immediate revocation on `REFUND` / `SUBSCRIPTION_REVOKED` events.
 */

import {
  DEFAULT_CORS_HEADERS,
  buildMobileErrorResponse,
  resolveServerEntitlement,
  sha256Hex,
  verifyHmacSha256Hex,
  type ServerEntitlementRow,
  type ServerEntitlementStatus,
  type ServerPlanTier,
} from "../_shared/entitlementGuard.ts";

export type BillingWebhookProvider = "google_play" | "revenuecat";

export type NormalizedBillingEventType =
  | "TRIAL_STARTED"
  | "SUBSCRIPTION_PURCHASED"
  | "SUBSCRIPTION_RENEWED"
  | "SUBSCRIPTION_RECOVERED"
  | "SUBSCRIPTION_IN_GRACE_PERIOD"
  | "SUBSCRIPTION_EXPIRED"
  | "SUBSCRIPTION_CANCELED"
  | "SUBSCRIPTION_REFUNDED"
  | "SUBSCRIPTION_REVOKED";

export interface NormalizedBillingWebhookEvent {
  eventId: string;
  provider: BillingWebhookProvider;
  eventType: NormalizedBillingEventType;
  userId: string;
  productId: string | null;
  eventTimestamp: string;
  expiresAt: string | null;
  graceEndsAt: string | null;
}

export interface BillingWebhookDeps {
  hmacSecret: string;
  insertWebhookEvent: (row: {
    event_id: string;
    provider: BillingWebhookProvider;
    event_type: string;
    user_id: string;
    payload_hash: string;
    event_timestamp: string;
  }) => Promise<{ inserted: boolean }>;
  getUserEntitlement: (userId: string) => Promise<ServerEntitlementRow | null>;
  upsertEntitlement: (row: ServerEntitlementRow) => Promise<ServerEntitlementRow>;
  now?: () => Date;
}

const EVENT_TYPE_ALIASES: Record<string, NormalizedBillingEventType> = {
  // Google Play RTDN notification types
  TRIAL_STARTED: "TRIAL_STARTED",
  SUBSCRIPTION_PURCHASED: "SUBSCRIPTION_PURCHASED",
  SUBSCRIPTION_RENEWED: "SUBSCRIPTION_RENEWED",
  SUBSCRIPTION_RECOVERED: "SUBSCRIPTION_RECOVERED",
  SUBSCRIPTION_IN_GRACE_PERIOD: "SUBSCRIPTION_IN_GRACE_PERIOD",
  SUBSCRIPTION_ON_HOLD: "SUBSCRIPTION_EXPIRED",
  SUBSCRIPTION_EXPIRED: "SUBSCRIPTION_EXPIRED",
  SUBSCRIPTION_CANCELED: "SUBSCRIPTION_CANCELED",
  SUBSCRIPTION_REFUNDED: "SUBSCRIPTION_REFUNDED",
  SUBSCRIPTION_REVOKED: "SUBSCRIPTION_REVOKED",
  // RevenueCat webhook event types
  INITIAL_PURCHASE: "SUBSCRIPTION_PURCHASED",
  RENEWAL: "SUBSCRIPTION_RENEWED",
  BILLING_ISSUE: "SUBSCRIPTION_IN_GRACE_PERIOD",
  EXPIRATION: "SUBSCRIPTION_EXPIRED",
  CANCELLATION: "SUBSCRIPTION_CANCELED",
  REFUND: "SUBSCRIPTION_REFUNDED",
};

/**
 * Tie-breaker precedence when two distinct events share the exact same timestamp.
 * Higher precedence wins on equal-timestamp collisions; strictly newer timestamps
 * ALWAYS win (except stale deliveries which are ignored).
 */
const STATUS_TIE_PRECEDENCE: Record<ServerEntitlementStatus, number> = {
  expired: 10,
  trial: 20,
  grace_period: 30,
  active: 40,
  refunded: 90,
  revoked: 100,
};

export function mapWebhookEventToState(
  event: NormalizedBillingWebhookEvent,
  current: ServerEntitlementRow | null,
): { tier: ServerPlanTier; status: ServerEntitlementStatus; expires_at: string | null; grace_ends_at: string | null } {
  switch (event.eventType) {
    case "TRIAL_STARTED":
      return {
        tier: "hearthline_plus",
        status: "trial",
        expires_at: event.expiresAt,
        grace_ends_at: null,
      };
    case "SUBSCRIPTION_PURCHASED":
    case "SUBSCRIPTION_RENEWED":
    case "SUBSCRIPTION_RECOVERED":
      return {
        tier: "hearthline_plus",
        status: "active",
        expires_at: event.expiresAt,
        grace_ends_at: null,
      };
    case "SUBSCRIPTION_IN_GRACE_PERIOD":
      return {
        tier: "hearthline_plus",
        status: "grace_period",
        expires_at: event.expiresAt ?? current?.expires_at ?? null,
        grace_ends_at: event.graceEndsAt,
      };
    case "SUBSCRIPTION_CANCELED": {
      // Canceled subscriptions retain access until the end of the already-paid period.
      const expiresAt = event.expiresAt ?? current?.expires_at ?? null;
      const stillPaid =
        expiresAt !== null && Date.parse(expiresAt) > Date.parse(event.eventTimestamp);
      return {
        tier: stillPaid ? "hearthline_plus" : "free",
        status: stillPaid ? "active" : "expired",
        expires_at: expiresAt,
        grace_ends_at: null,
      };
    }
    case "SUBSCRIPTION_EXPIRED":
      return {
        tier: "free",
        status: "expired",
        expires_at: event.expiresAt ?? current?.expires_at ?? null,
        grace_ends_at: null,
      };
    case "SUBSCRIPTION_REFUNDED":
      return {
        tier: "free",
        status: "refunded",
        expires_at: event.eventTimestamp,
        grace_ends_at: null,
      };
    case "SUBSCRIPTION_REVOKED":
      return {
        tier: "free",
        status: "revoked",
        expires_at: event.eventTimestamp,
        grace_ends_at: null,
      };
  }
}

function parseWebhookPayload(
  raw: unknown,
): { ok: true; event: NormalizedBillingWebhookEvent } | { ok: false; message: string } {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return { ok: false, message: "Webhook payload must be a JSON object." };
  }
  const obj = raw as Record<string, unknown>;
  const eventId = typeof obj.event_id === "string" ? obj.event_id.trim() : "";
  const userId = typeof obj.user_id === "string" ? obj.user_id.trim() : "";
  const rawType =
    typeof obj.event_type === "string"
      ? obj.event_type.trim().toUpperCase()
      : "";
  const provider: BillingWebhookProvider =
    obj.provider === "revenuecat" ? "revenuecat" : "google_play";
  const eventTimestamp =
    typeof obj.event_timestamp === "string" ? obj.event_timestamp.trim() : "";

  if (!eventId || eventId.length > 256) {
    return { ok: false, message: "event_id is required." };
  }
  if (!userId) {
    return { ok: false, message: "user_id is required." };
  }
  const normalizedType = EVENT_TYPE_ALIASES[rawType];
  if (!normalizedType) {
    return { ok: false, message: `Unsupported event_type: ${rawType || "(empty)"}` };
  }
  if (!eventTimestamp || Number.isNaN(Date.parse(eventTimestamp))) {
    return { ok: false, message: "Valid ISO-8601 event_timestamp is required." };
  }

  return {
    ok: true,
    event: {
      eventId,
      provider,
      eventType: normalizedType,
      userId,
      productId:
        typeof obj.store_product_id === "string"
          ? obj.store_product_id.trim() || null
          : null,
      eventTimestamp,
      expiresAt:
        typeof obj.expires_at === "string" && !Number.isNaN(Date.parse(obj.expires_at))
          ? obj.expires_at
          : null,
      graceEndsAt:
        typeof obj.grace_ends_at === "string" &&
        !Number.isNaN(Date.parse(obj.grace_ends_at))
          ? obj.grace_ends_at
          : null,
    },
  };
}

/**
 * Determines whether an incoming webhook event is allowed to overwrite the
 * current entitlement row. Blocks stale / out-of-order downgrades deterministically.
 */
export function shouldApplyTransition(
  current: ServerEntitlementRow | null,
  incomingTimestampIso: string,
  nextStatus: ServerEntitlementStatus,
): { apply: boolean; reason: string } {
  if (!current || !current.last_event_timestamp) {
    return { apply: true, reason: "initial_state" };
  }
  const currentTs = Date.parse(current.last_event_timestamp);
  const incomingTs = Date.parse(incomingTimestampIso);

  if (!Number.isNaN(currentTs) && incomingTs < currentTs) {
    return { apply: false, reason: "stale_event_timestamp" };
  }

  if (
    !Number.isNaN(currentTs) &&
    incomingTs === currentTs &&
    STATUS_TIE_PRECEDENCE[nextStatus] < STATUS_TIE_PRECEDENCE[current.status]
  ) {
    return { apply: false, reason: "equal_timestamp_lower_precedence" };
  }

  return { apply: true, reason: "monotonic_advance" };
}

export async function handleBillingWebhook(
  req: Request,
  deps: BillingWebhookDeps,
): Promise<Response> {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: DEFAULT_CORS_HEADERS });
  }
  if (req.method !== "POST") {
    return buildMobileErrorResponse(405, "method_not_allowed", "Use POST.");
  }

  if (!deps.hmacSecret) {
    return buildMobileErrorResponse(
      503,
      "webhook_secret_not_configured",
      "Billing webhook HMAC secret is not configured.",
    );
  }

  const rawBody = await req.text();
  const signature =
    req.headers.get("x-hearthline-signature") ??
    req.headers.get("x-webhook-signature") ??
    "";

  const validSig = await verifyHmacSha256Hex(
    deps.hmacSecret,
    rawBody,
    signature,
  );
  if (!validSig) {
    return buildMobileErrorResponse(
      401,
      "invalid_signature",
      "Webhook signature verification failed.",
    );
  }

  let parsedJson: unknown;
  try {
    parsedJson = JSON.parse(rawBody);
  } catch {
    return buildMobileErrorResponse(
      400,
      "invalid_json",
      "Webhook body must be valid JSON.",
    );
  }

  const parsed = parseWebhookPayload(parsedJson);
  if (!parsed.ok) {
    return buildMobileErrorResponse(400, "invalid_webhook_payload", parsed.message);
  }

  const { event } = parsed;
  const now = (deps.now ?? (() => new Date()))();
  const payloadHash = await sha256Hex(rawBody);

  // Idempotent deduplication via billing_webhook_events(event_id PK)
  const dedup = await deps.insertWebhookEvent({
    event_id: event.eventId,
    provider: event.provider,
    event_type: event.eventType,
    user_id: event.userId,
    payload_hash: payloadHash,
    event_timestamp: event.eventTimestamp,
  });

  if (!dedup.inserted) {
    return new Response(
      JSON.stringify({
        ok: true,
        status: "duplicate_ignored",
        event_id: event.eventId,
      }),
      {
        status: 200,
        headers: {
          ...DEFAULT_CORS_HEADERS,
          "Content-Type": "application/json; charset=utf-8",
        },
      },
    );
  }

  const current = await deps.getUserEntitlement(event.userId);
  const mapped = mapWebhookEventToState(event, current);
  const decision = shouldApplyTransition(
    current,
    event.eventTimestamp,
    mapped.status,
  );

  if (!decision.apply) {
    return new Response(
      JSON.stringify({
        ok: true,
        status: "stale_event_ignored",
        reason: decision.reason,
        event_id: event.eventId,
        entitlement: current ? resolveServerEntitlement(current, now) : null,
      }),
      {
        status: 200,
        headers: {
          ...DEFAULT_CORS_HEADERS,
          "Content-Type": "application/json; charset=utf-8",
        },
      },
    );
  }

  const nextRow: ServerEntitlementRow = {
    user_id: event.userId,
    tier: mapped.tier,
    status: mapped.status,
    store_product_id: event.productId ?? current?.store_product_id ?? null,
    provider: event.provider,
    purchase_token_hash: current?.purchase_token_hash ?? null,
    last_event_timestamp: event.eventTimestamp,
    expires_at: mapped.expires_at,
    grace_ends_at: mapped.grace_ends_at,
    updated_at: now.toISOString(),
  };

  const saved = await deps.upsertEntitlement(nextRow);

  return new Response(
    JSON.stringify({
      ok: true,
      status: "applied",
      event_id: event.eventId,
      entitlement: resolveServerEntitlement(saved, now),
    }),
    {
      status: 200,
      headers: {
        ...DEFAULT_CORS_HEADERS,
        "Content-Type": "application/json; charset=utf-8",
      },
    },
  );
}

// -----------------------------------------------------------------------------
// Deno / Supabase Edge Function Entrypoint (no-op when imported in Node tests)
// -----------------------------------------------------------------------------
interface DenoRuntimeLike {
  env: { get(key: string): string | undefined };
  serve: (handler: (req: Request) => Promise<Response> | Response) => void;
}

const denoRuntime = (globalThis as { Deno?: DenoRuntimeLike }).Deno;

if (denoRuntime) {
  denoRuntime.serve(async (req: Request) => {
    const supabaseUrl = denoRuntime.env.get("SUPABASE_URL") ?? "";
    const serviceRoleKey = denoRuntime.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
    const hmacSecret = denoRuntime.env.get("BILLING_WEBHOOK_HMAC_SECRET") ?? "";

    if (!supabaseUrl || !serviceRoleKey) {
      return buildMobileErrorResponse(
        503,
        "server_not_configured",
        "Supabase billing environment is not configured.",
      );
    }

    const supabaseModuleSpecifier = "https://esm.sh/@supabase/supabase-js@2";
    const { createClient } = await import(supabaseModuleSpecifier);
    const admin = createClient(supabaseUrl, serviceRoleKey);

    return handleBillingWebhook(req, {
      hmacSecret,
      insertWebhookEvent: async (row) => {
        const { error } = await admin
          .from("billing_webhook_events")
          .insert(row);
        if (error && error.code === "23505") {
          return { inserted: false };
        }
        if (error) throw new Error(error.message);
        return { inserted: true };
      },
      getUserEntitlement: async (userId) => {
        const { data } = await admin
          .from("user_entitlements")
          .select("*")
          .eq("user_id", userId)
          .maybeSingle();
        return (data as ServerEntitlementRow | null) ?? null;
      },
      upsertEntitlement: async (row) => {
        const { data, error } = await admin
          .from("user_entitlements")
          .upsert(row, { onConflict: "user_id" })
          .select("*")
          .single();
        if (error) throw new Error(error.message);
        return data as ServerEntitlementRow;
      },
    });
  });
}
