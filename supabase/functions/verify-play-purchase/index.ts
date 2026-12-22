/**
 * Staged Edge Function: verify-play-purchase
 *
 * Strict server-side Google Play / RevenueCat subscription purchase verification
 * and acknowledgement contract.
 *
 * Security Invariants:
 *   1. Caller identity comes strictly from verified Supabase Bearer JWT (`auth.getUser`).
 *   2. `packageName` MUST match `GOOGLE_PLAY_PACKAGE_NAME` (default `com.hardonian.whatsfordinner`).
 *   3. `productId` MUST be in the server-side SKU allowlist.
 *   4. `purchaseToken` is SHA-256 hashed (`purchase_token_hash`) before storage/lookup —
 *      raw tokens are never logged or stored in plaintext.
 *   5. Prevents cross-account token replay (`409 token_already_claimed`).
 *   6. Enforces Play subscription acknowledgement (`acknowledgementState`) before granting
 *      active entitlement so Google Play does not auto-refund unacknowledged purchases after 3 days.
 *   7. Fails closed (`503 billing_provider_not_configured`) if billing secrets are not yet provisioned.
 */

import {
  DEFAULT_CORS_HEADERS,
  buildMobileErrorResponse,
  detectSpoofedTierHeaders,
  extractBearerToken,
  resolveServerEntitlement,
  sha256Hex,
  type ServerEntitlementRow,
  type ServerEntitlementStatus,
  type ServerPlanTier,
} from "../_shared/entitlementGuard.ts";

export const ALLOWED_PRODUCT_IDS = new Set<string>([
  "hearthline_plus_monthly",
  "hearthline_plus_annual",
]);

export const DEFAULT_PACKAGE_NAME = "com.hardonian.whatsfordinner";

export interface VerifyPlayPurchaseRequest {
  packageName: string;
  productId: string;
  purchaseToken: string;
  provider?: "google_play" | "revenuecat";
}

export type PlaySubscriptionState =
  | "SUBSCRIPTION_STATE_ACTIVE"
  | "SUBSCRIPTION_STATE_IN_GRACE_PERIOD"
  | "SUBSCRIPTION_STATE_ON_HOLD"
  | "SUBSCRIPTION_STATE_CANCELED"
  | "SUBSCRIPTION_STATE_EXPIRED"
  | "SUBSCRIPTION_STATE_PENDING";

export type PlayAcknowledgementState =
  | "ACKNOWLEDGEMENT_STATE_ACKNOWLEDGED"
  | "ACKNOWLEDGEMENT_STATE_PENDING";

export interface PlaySubscriptionVerificationResult {
  subscriptionState: PlaySubscriptionState;
  acknowledgementState: PlayAcknowledgementState;
  isTrial?: boolean;
  expiresAt: string | null;
  graceEndsAt?: string | null;
  orderId?: string;
}

export interface VerifyPlayPurchaseDeps {
  expectedPackageName: string;
  verifyJwt: (token: string) => Promise<{ userId: string } | null>;
  findEntitlementByTokenHash: (
    tokenHash: string,
  ) => Promise<ServerEntitlementRow | null>;
  upsertEntitlement: (row: ServerEntitlementRow) => Promise<ServerEntitlementRow>;
  recordVerificationEvent: (event: {
    event_id: string;
    provider: "play_verify";
    event_type: string;
    user_id: string;
    payload_hash: string;
    event_timestamp: string;
  }) => Promise<{ inserted: boolean }>;
  /**
   * Provider verification hook. When `null`, endpoint fails closed with 503
   * (`billing_provider_not_configured`) until real Google Play / RevenueCat
   * secrets are provisioned post-launch.
   */
  verifyWithStore:
    | ((params: {
        packageName: string;
        productId: string;
        purchaseToken: string;
        provider: "google_play" | "revenuecat";
      }) => Promise<PlaySubscriptionVerificationResult>)
    | null;
  acknowledgeWithStore?: (params: {
    packageName: string;
    productId: string;
    purchaseToken: string;
  }) => Promise<{ acknowledged: boolean }>;
  now?: () => Date;
}

function validatePurchasePayload(
  raw: unknown,
  expectedPackageName: string,
): { ok: true; value: VerifyPlayPurchaseRequest } | { ok: false; code: string; message: string } {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return {
      ok: false,
      code: "invalid_payload",
      message: "Request body must be a JSON object.",
    };
  }
  const obj = raw as Record<string, unknown>;
  const packageName = typeof obj.packageName === "string" ? obj.packageName.trim() : "";
  const productId = typeof obj.productId === "string" ? obj.productId.trim() : "";
  const purchaseToken =
    typeof obj.purchaseToken === "string" ? obj.purchaseToken.trim() : "";
  const provider =
    obj.provider === undefined
      ? "google_play"
      : obj.provider === "google_play" || obj.provider === "revenuecat"
        ? obj.provider
        : null;

  if (!packageName || packageName !== expectedPackageName) {
    return {
      ok: false,
      code: "invalid_package_name",
      message: "packageName does not match the registered Hearthline Android package.",
    };
  }
  if (!productId || !ALLOWED_PRODUCT_IDS.has(productId)) {
    return {
      ok: false,
      code: "invalid_product_id",
      message: "productId is not in the Hearthline+ allowlist.",
    };
  }
  if (
    purchaseToken.length < 16 ||
    purchaseToken.length > 2048 ||
    /[\s\r\n\0]/.test(purchaseToken)
  ) {
    return {
      ok: false,
      code: "invalid_purchase_token",
      message: "purchaseToken format is invalid.",
    };
  }
  if (!provider) {
    return {
      ok: false,
      code: "invalid_provider",
      message: "provider must be 'google_play' or 'revenuecat'.",
    };
  }

  return {
    ok: true,
    value: { packageName, productId, purchaseToken, provider },
  };
}

function mapPlayStateToEntitlement(
  result: PlaySubscriptionVerificationResult,
): { tier: ServerPlanTier; status: ServerEntitlementStatus } {
  switch (result.subscriptionState) {
    case "SUBSCRIPTION_STATE_ACTIVE":
      return {
        tier: "hearthline_plus",
        status: result.isTrial ? "trial" : "active",
      };
    case "SUBSCRIPTION_STATE_IN_GRACE_PERIOD":
      return {
        tier: "hearthline_plus",
        status: "grace_period",
      };
    case "SUBSCRIPTION_STATE_CANCELED":
    case "SUBSCRIPTION_STATE_ON_HOLD":
    case "SUBSCRIPTION_STATE_EXPIRED":
      return {
        tier: "free",
        status: "expired",
      };
    case "SUBSCRIPTION_STATE_PENDING":
      return {
        tier: "free",
        status: "expired",
      };
  }
}

export async function handleVerifyPlayPurchase(
  req: Request,
  deps: VerifyPlayPurchaseDeps,
): Promise<Response> {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: DEFAULT_CORS_HEADERS });
  }
  if (req.method !== "POST") {
    return buildMobileErrorResponse(405, "method_not_allowed", "Use POST.");
  }

  // Detect and explicitly ignore spoofed client tier headers
  detectSpoofedTierHeaders(req.headers);

  const token = extractBearerToken(req.headers);
  if (!token) {
    return buildMobileErrorResponse(
      401,
      "unauthorized",
      "Missing or malformed Bearer token.",
    );
  }

  const verified = await deps.verifyJwt(token);
  if (!verified?.userId) {
    return buildMobileErrorResponse(
      401,
      "unauthorized",
      "Invalid or expired session token.",
    );
  }
  const { userId } = verified;

  let rawBodyText = "";
  let parsedBody: unknown;
  try {
    rawBodyText = await req.text();
    parsedBody = JSON.parse(rawBodyText);
  } catch {
    return buildMobileErrorResponse(
      400,
      "invalid_json",
      "Request body must be valid JSON.",
    );
  }

  const validation = validatePurchasePayload(
    parsedBody,
    deps.expectedPackageName,
  );
  if (!validation.ok) {
    return buildMobileErrorResponse(400, validation.code, validation.message);
  }

  const { packageName, productId, purchaseToken, provider } = validation.value;
  const now = (deps.now ?? (() => new Date()))();
  const nowIso = now.toISOString();
  const tokenHash = await sha256Hex(`${packageName}:${purchaseToken}`);

  // Cross-account token replay & idempotency guard
  const existingForToken = await deps.findEntitlementByTokenHash(tokenHash);
  if (existingForToken && existingForToken.user_id !== userId) {
    return buildMobileErrorResponse(
      409,
      "token_already_claimed",
      "This purchase token is already linked to another account.",
    );
  }

  // Idempotent short-circuit if already verified and still active for this same user
  if (
    existingForToken &&
    existingForToken.user_id === userId &&
    existingForToken.store_product_id === productId
  ) {
    const resolved = resolveServerEntitlement(existingForToken, now);
    if (resolved.effectiveTier === "hearthline_plus") {
      return new Response(
        JSON.stringify({
          verified: true,
          idempotent: true,
          acknowledged: true,
          entitlement: resolved,
        }),
        {
          status: 200,
          headers: {
            ...DEFAULT_CORS_HEADERS,
            "Content-Type": "application/json; charset=utf-8",
            "Cache-Control": "no-store",
          },
        },
      );
    }
  }

  // Fail closed when Google Play / RevenueCat server secrets are not yet configured
  if (!deps.verifyWithStore) {
    return buildMobileErrorResponse(
      503,
      "billing_provider_not_configured",
      "Server billing verification is staged and not yet activated. Local Hearthline features remain fully available.",
      { fallback: "local_catalog" },
    );
  }

  const storeResult = await deps.verifyWithStore({
    packageName,
    productId,
    purchaseToken,
    provider: provider ?? "google_play",
  });

  // Enforce Play Store acknowledgement before activating entitlement
  let acknowledged =
    storeResult.acknowledgementState === "ACKNOWLEDGEMENT_STATE_ACKNOWLEDGED";
  if (
    !acknowledged &&
    (storeResult.subscriptionState === "SUBSCRIPTION_STATE_ACTIVE" ||
      storeResult.subscriptionState === "SUBSCRIPTION_STATE_IN_GRACE_PERIOD")
  ) {
    if (!deps.acknowledgeWithStore) {
      return buildMobileErrorResponse(
        502,
        "acknowledgement_not_configured",
        "Purchase requires Google Play acknowledgement before activation.",
      );
    }
    const ackRes = await deps.acknowledgeWithStore({
      packageName,
      productId,
      purchaseToken,
    });
    if (!ackRes.acknowledged) {
      return buildMobileErrorResponse(
        502,
        "acknowledgement_failed",
        "Could not acknowledge Google Play purchase; retry safely.",
      );
    }
    acknowledged = true;
  }

  const mapped = mapPlayStateToEntitlement(storeResult);
  const payloadHash = await sha256Hex(rawBodyText);
  const eventId = `play_verify:${tokenHash.slice(0, 32)}:${storeResult.orderId ?? storeResult.subscriptionState}`;

  await deps.recordVerificationEvent({
    event_id: eventId,
    provider: "play_verify",
    event_type: storeResult.subscriptionState,
    user_id: userId,
    payload_hash: payloadHash,
    event_timestamp: nowIso,
  });

  const savedRow = await deps.upsertEntitlement({
    user_id: userId,
    tier: mapped.tier,
    status: mapped.status,
    store_product_id: productId,
    provider: provider ?? "google_play",
    purchase_token_hash: tokenHash,
    last_event_timestamp: nowIso,
    expires_at: storeResult.expiresAt,
    grace_ends_at: storeResult.graceEndsAt ?? null,
    updated_at: nowIso,
  });

  return new Response(
    JSON.stringify({
      verified: true,
      idempotent: false,
      acknowledged,
      entitlement: resolveServerEntitlement(savedRow, now),
    }),
    {
      status: 200,
      headers: {
        ...DEFAULT_CORS_HEADERS,
        "Content-Type": "application/json; charset=utf-8",
        "Cache-Control": "no-store",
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
    const expectedPackageName =
      denoRuntime.env.get("GOOGLE_PLAY_PACKAGE_NAME") || DEFAULT_PACKAGE_NAME;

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

    // Post-launch activation hook: wire GOOGLE_PLAY_SERVICE_ACCOUNT_JSON or
    // REVENUECAT_SECRET_API_KEY verification client here when flipping live.
    const hasPlaySecret = Boolean(
      denoRuntime.env.get("GOOGLE_PLAY_SERVICE_ACCOUNT_JSON") ||
        denoRuntime.env.get("REVENUECAT_SECRET_API_KEY"),
    );

    return handleVerifyPlayPurchase(req, {
      expectedPackageName,
      verifyJwt: async (jwt) => {
        const { data, error } = await admin.auth.getUser(jwt);
        if (error || !data?.user?.id) return null;
        return { userId: data.user.id };
      },
      findEntitlementByTokenHash: async (tokenHash) => {
        const { data } = await admin
          .from("user_entitlements")
          .select("*")
          .eq("purchase_token_hash", tokenHash)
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
      recordVerificationEvent: async (event) => {
        const { error } = await admin
          .from("billing_webhook_events")
          .insert(event);
        if (error && error.code === "23505") {
          return { inserted: false };
        }
        if (error) throw new Error(error.message);
        return { inserted: true };
      },
      verifyWithStore: hasPlaySecret
        ? async () => {
            throw new Error(
              "Plug in Android Publisher v2 or RevenueCat REST verifier before flipping live",
            );
          }
        : null,
    });
  });
}
