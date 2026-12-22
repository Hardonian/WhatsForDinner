/**
 * Hearthline Server-Side Entitlement Guard, Allergen-Isolated AI Cache,
 * and Atomic Quota Enforcement.
 *
 * Runtime: Web Standards only (runs natively in Deno Edge Functions and Node.js tests).
 *
 * Hard Security Invariants:
 *   1. NEVER trust client-supplied tier, entitlement, or user-id headers/body fields.
 *   2. Always verify Bearer JWT cryptographically via Supabase Auth before any lookup.
 *   3. Always resolve entitlement + grace period strictly from `public.user_entitlements`.
 *   4. Check `public.ai_response_cache` keyed by `(input_hash, canonical allergen_signature)`
 *      BEFORE consuming compute quota so identical safe queries share $0 hits with zero
 *      cross-user allergen cache poisoning.
 *   5. Enforce metered compute quotas atomically via Postgres `consume_compute_quota` RPC.
 *   6. Return structured 429 `quota_exceeded` JSON matching client `MobileError`.
 */

export type ServerPlanTier = "free" | "hearthline_plus";

export type ServerEntitlementStatus =
  | "active"
  | "trial"
  | "grace_period"
  | "expired"
  | "refunded"
  | "revoked";

export type ComputeAction =
  | "cloud_ai_recipes"
  | "pantry_photo_scan"
  | "family_cloud_sync"
  | "remote_squad_duel"
  | "kitchen_cosmetics";

export const COMPUTE_ACTIONS: readonly ComputeAction[] = [
  "cloud_ai_recipes",
  "pantry_photo_scan",
  "family_cloud_sync",
  "remote_squad_duel",
  "kitchen_cosmetics",
] as const;

/**
 * Synchronized with `public.hearthline_monthly_quota_limit` in
 * `supabase/migrations/20261222000000_hearthline_billing.sql`,
 * `mobile-mvp/src/billing/config.ts`, and `scripts/check-unit-economics.mjs`.
 */
export const SERVER_QUOTA_LIMITS: Record<
  ServerPlanTier,
  Record<ComputeAction, number>
> = {
  free: {
    cloud_ai_recipes: 5,
    pantry_photo_scan: 3,
    family_cloud_sync: 0,
    remote_squad_duel: 0,
    kitchen_cosmetics: 0,
  },
  hearthline_plus: {
    cloud_ai_recipes: 80,
    pantry_photo_scan: 40,
    family_cloud_sync: 500,
    remote_squad_duel: 200,
    kitchen_cosmetics: 100,
  },
};

/**
 * Headers a malicious or buggy client might attempt to spoof.
 * The guard detects them for telemetry/audit and ALWAYS ignores their values.
 */
export const CLIENT_SPOOF_HEADER_NAMES: readonly string[] = [
  "x-hearthline-tier",
  "x-user-tier",
  "x-tier",
  "x-entitlement",
  "x-entitlement-status",
  "x-subscription-status",
  "x-plan",
  "x-quota-bypass",
  "x-user-id",
  "x-billing-tier",
] as const;

export const DEFAULT_CORS_HEADERS: Record<string, string> = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

export interface ServerEntitlementRow {
  user_id: string;
  tier: ServerPlanTier;
  status: ServerEntitlementStatus;
  store_product_id: string | null;
  provider?: string | null;
  purchase_token_hash?: string | null;
  last_event_timestamp?: string | null;
  expires_at: string | null;
  grace_ends_at: string | null;
  updated_at: string;
}

export interface ResolvedEntitlement {
  userId: string;
  effectiveTier: ServerPlanTier;
  effectiveStatus: ServerEntitlementStatus;
  inGracePeriod: boolean;
  storeProductId: string | null;
  expiresAt: string | null;
  graceEndsAt: string | null;
}

export interface QuotaCheckResult {
  allowed: boolean;
  remaining: number;
  resets_at: string;
  tier: ServerPlanTier;
  used_units?: number;
  limit_units?: number;
}

export interface CachedAiEntry {
  input_hash: string;
  allergen_signature: string;
  action: "cloud_ai_recipes" | "pantry_photo_scan";
  response_payload: unknown;
  schema_version: number;
  expires_at: string;
}

export interface AllergenContext {
  diet: string | null | undefined;
  allergies: unknown;
}

export interface MobileErrorPayload {
  status: number;
  code: string;
  error: string;
  message: string;
  action?: ComputeAction;
  tier?: ServerPlanTier;
  remaining?: number;
  resets_at?: string;
  fallback?: "local_catalog";
  details?: Record<string, unknown>;
}

export interface EntitlementGuardDeps {
  verifyJwt: (token: string) => Promise<{ userId: string } | null>;
  getUserEntitlement: (userId: string) => Promise<ServerEntitlementRow | null>;
  getAiCache?: (
    inputHash: string,
    allergenSignature: string,
  ) => Promise<CachedAiEntry | null>;
  touchAiCacheHit?: (
    inputHash: string,
    allergenSignature: string,
  ) => Promise<void>;
  setAiCache?: (entry: CachedAiEntry) => Promise<void>;
  consumeComputeQuota: (
    userId: string,
    action: ComputeAction,
    cost: number,
  ) => Promise<QuotaCheckResult>;
  now?: () => Date;
}

export interface GuardRequestOptions {
  action: ComputeAction;
  cost?: number;
  allergenContext?: AllergenContext;
  cacheableInput?: unknown;
  schemaVersion?: number;
  corsHeaders?: Record<string, string>;
}

export interface GuardSuccessResult {
  ok: true;
  userId: string;
  entitlement: ResolvedEntitlement;
  cacheHit: boolean;
  cachedPayload?: unknown;
  quota: QuotaCheckResult | null;
  allergenSignature?: string;
  inputHash?: string;
  ignoredSpoofHeaders: string[];
}

export interface GuardFailureResult {
  ok: false;
  response: Response;
  ignoredSpoofHeaders: string[];
}

export type GuardOutcome = GuardSuccessResult | GuardFailureResult;

/**
 * Canonical allergen alias normalization matching `mobile-mvp/src/domain/recipes.ts`.
 * Ensures semantically equivalent allergen inputs produce distinct, deterministic keys.
 */
const CANONICAL_ALLERGEN_ALIASES: Record<string, string> = {
  milk: "dairy",
  dairy: "dairy",
  egg: "eggs",
  eggs: "eggs",
  peanut: "peanuts",
  peanuts: "peanuts",
  nuts: "tree nuts",
  "tree nut": "tree nuts",
  "tree nuts": "tree nuts",
  gluten: "wheat_gluten",
  wheat: "wheat_gluten",
  soy: "soy",
  sesame: "sesame",
  fish: "fish",
  shellfish: "shellfish",
};

function normalizeToken(value: string): string {
  return value.trim().toLowerCase().replace(/\s+/g, " ");
}

/**
 * Produces a deterministic, fail-closed canonical allergen+diet signature.
 * Throws if `allergies` is null, undefined, non-array, or contains blank/non-string entries
 * so unverified allergen profiles can NEVER read from or poison `ai_response_cache`.
 */
export function buildCanonicalAllergenSignature(
  context: AllergenContext,
): string {
  if (!context || !Array.isArray(context.allergies)) {
    throw new Error("Allergen list must be an explicit string array");
  }

  const rawAllergies: unknown[] = context.allergies;
  const normalized: string[] = [];

  for (const item of rawAllergies) {
    if (typeof item !== "string") {
      throw new Error("Allergen entries must be non-empty strings");
    }
    const clean = normalizeToken(item);
    if (!clean) {
      throw new Error("Blank allergen entry is invalid; failing closed");
    }
    normalized.push(CANONICAL_ALLERGEN_ALIASES[clean] ?? clean);
  }

  const uniqueSorted = Array.from(new Set(normalized)).sort();
  const diet = normalizeToken(context.diet ?? "none") || "none";

  return `v1|diet=${diet}|allergens=${uniqueSorted.join(",")}`;
}

function stableStringify(value: unknown): string {
  if (value === null || typeof value !== "object") {
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    return `[${value.map((item) => stableStringify(item)).join(",")}]`;
  }
  const entries = Object.entries(value as Record<string, unknown>)
    .filter(([, v]) => v !== undefined)
    .sort(([a], [b]) => a.localeCompare(b));
  return `{${entries
    .map(([k, v]) => `${JSON.stringify(k)}:${stableStringify(v)}`)
    .join(",")}}`;
}

export async function sha256Hex(input: string): Promise<string> {
  const bytes = new TextEncoder().encode(input);
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

export async function computeCanonicalInputHash(
  action: ComputeAction,
  payload: unknown,
  schemaVersion = 1,
): Promise<string> {
  const canonical = stableStringify({
    action,
    schemaVersion,
    payload,
  });
  return sha256Hex(canonical);
}

export function timingSafeEqualBytes(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) {
    diff |= a[i] ^ b[i];
  }
  return diff === 0;
}

function hexToBytes(hex: string): Uint8Array | null {
  const clean = hex.trim().toLowerCase().replace(/^sha256=/, "");
  if (clean.length === 0 || clean.length % 2 !== 0 || !/^[0-9a-f]+$/.test(clean)) {
    return null;
  }
  const out = new Uint8Array(clean.length / 2);
  for (let i = 0; i < out.length; i += 1) {
    out[i] = Number.parseInt(clean.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}

export async function computeHmacSha256Hex(
  secret: string,
  rawBody: string,
): Promise<string> {
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const sig = await crypto.subtle.sign(
    "HMAC",
    key,
    new TextEncoder().encode(rawBody),
  );
  return Array.from(new Uint8Array(sig))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

export async function verifyHmacSha256Hex(
  secret: string,
  rawBody: string,
  providedHex: string,
): Promise<boolean> {
  if (!secret || !providedHex) return false;
  const providedBytes = hexToBytes(providedHex);
  if (!providedBytes) return false;
  const expectedHex = await computeHmacSha256Hex(secret, rawBody);
  const expectedBytes = hexToBytes(expectedHex);
  if (!expectedBytes) return false;
  return timingSafeEqualBytes(expectedBytes, providedBytes);
}

export function detectSpoofedTierHeaders(headers: Headers): string[] {
  const detected: string[] = [];
  for (const name of CLIENT_SPOOF_HEADER_NAMES) {
    if (headers.has(name)) {
      detected.push(name);
    }
  }
  return detected;
}

/**
 * Resolves authoritative server-side entitlement state including grace-period windows.
 * Revoked, refunded, and expired rows ALWAYS resolve to `free`.
 */
export function resolveServerEntitlement(
  row: ServerEntitlementRow | null,
  now: Date = new Date(),
): ResolvedEntitlement {
  const nowMs = now.getTime();
  if (!row) {
    return {
      userId: "",
      effectiveTier: "free",
      effectiveStatus: "active",
      inGracePeriod: false,
      storeProductId: null,
      expiresAt: null,
      graceEndsAt: null,
    };
  }

  const expiresMs = row.expires_at ? Date.parse(row.expires_at) : null;
  const graceEndsMs = row.grace_ends_at ? Date.parse(row.grace_ends_at) : null;

  if (
    row.tier !== "hearthline_plus" ||
    row.status === "refunded" ||
    row.status === "revoked" ||
    row.status === "expired"
  ) {
    return {
      userId: row.user_id,
      effectiveTier: "free",
      effectiveStatus: row.tier === "hearthline_plus" ? row.status : "active",
      inGracePeriod: false,
      storeProductId: row.store_product_id,
      expiresAt: row.expires_at,
      graceEndsAt: row.grace_ends_at,
    };
  }

  if (row.status === "active" || row.status === "trial") {
    if (expiresMs === null || (!Number.isNaN(expiresMs) && expiresMs > nowMs)) {
      return {
        userId: row.user_id,
        effectiveTier: "hearthline_plus",
        effectiveStatus: row.status,
        inGracePeriod: false,
        storeProductId: row.store_product_id,
        expiresAt: row.expires_at,
        graceEndsAt: row.grace_ends_at,
      };
    }
    if (
      graceEndsMs !== null &&
      !Number.isNaN(graceEndsMs) &&
      graceEndsMs > nowMs
    ) {
      return {
        userId: row.user_id,
        effectiveTier: "hearthline_plus",
        effectiveStatus: "grace_period",
        inGracePeriod: true,
        storeProductId: row.store_product_id,
        expiresAt: row.expires_at,
        graceEndsAt: row.grace_ends_at,
      };
    }
    return {
      userId: row.user_id,
      effectiveTier: "free",
      effectiveStatus: "expired",
      inGracePeriod: false,
      storeProductId: row.store_product_id,
      expiresAt: row.expires_at,
      graceEndsAt: row.grace_ends_at,
    };
  }

  // grace_period
  if (
    graceEndsMs !== null &&
    !Number.isNaN(graceEndsMs) &&
    graceEndsMs > nowMs
  ) {
    return {
      userId: row.user_id,
      effectiveTier: "hearthline_plus",
      effectiveStatus: "grace_period",
      inGracePeriod: true,
      storeProductId: row.store_product_id,
      expiresAt: row.expires_at,
      graceEndsAt: row.grace_ends_at,
    };
  }

  return {
    userId: row.user_id,
    effectiveTier: "free",
    effectiveStatus: "expired",
    inGracePeriod: false,
    storeProductId: row.store_product_id,
    expiresAt: row.expires_at,
    graceEndsAt: row.grace_ends_at,
  };
}

export function buildMobileErrorResponse(
  status: number,
  code: string,
  message: string,
  extra?: Partial<MobileErrorPayload>,
  corsHeaders: Record<string, string> = DEFAULT_CORS_HEADERS,
): Response {
  const payload: MobileErrorPayload = {
    status,
    code,
    error: code,
    message,
    ...extra,
  };
  return new Response(JSON.stringify(payload), {
    status,
    headers: {
      ...corsHeaders,
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
    },
  });
}

export function extractBearerToken(headers: Headers): string | null {
  const authHeader = headers.get("authorization") ?? headers.get("Authorization");
  if (!authHeader) return null;
  const match = /^Bearer\s+([^\s]+)$/i.exec(authHeader.trim());
  return match ? match[1] : null;
}

/**
 * Primary server guard for compute-costing Edge Functions:
 *   1. Detects and ignores spoofed client tier/entitlement headers.
 *   2. Verifies Bearer JWT strictly server-side.
 *   3. Resolves server-side entitlement + grace period.
 *   4. Checks `ai_response_cache` keyed by `(input_hash, canonical allergen_signature)`
 *      BEFORE consuming compute quota ($0 shared cache hit, zero allergen cross-contact).
 *   5. Invokes atomic `consume_compute_quota` RPC on cache miss.
 *   6. Returns structured 429 `quota_exceeded` matching client `MobileError`.
 */
export async function guardComputeRequest(
  req: Request,
  options: GuardRequestOptions,
  deps: EntitlementGuardDeps,
): Promise<GuardOutcome> {
  const corsHeaders = options.corsHeaders ?? DEFAULT_CORS_HEADERS;
  const now = (deps.now ?? (() => new Date()))();
  const ignoredSpoofHeaders = detectSpoofedTierHeaders(req.headers);

  // 1. Verify Bearer JWT
  const token = extractBearerToken(req.headers);
  if (!token) {
    return {
      ok: false,
      ignoredSpoofHeaders,
      response: buildMobileErrorResponse(
        401,
        "unauthorized",
        "Missing or malformed Bearer token.",
        undefined,
        corsHeaders,
      ),
    };
  }

  const verified = await deps.verifyJwt(token);
  if (!verified || !verified.userId) {
    return {
      ok: false,
      ignoredSpoofHeaders,
      response: buildMobileErrorResponse(
        401,
        "unauthorized",
        "Invalid or expired session token.",
        undefined,
        corsHeaders,
      ),
    };
  }

  const { userId } = verified;

  // 2. Resolve server-side entitlement (ignores all client tier headers)
  const rawEntitlement = await deps.getUserEntitlement(userId);
  const entitlement: ResolvedEntitlement = {
    ...resolveServerEntitlement(rawEntitlement, now),
    userId,
  };

  // 3. Canonicalize allergen signature & check shared AI cache BEFORE quota consumption
  let allergenSignature: string | undefined;
  let inputHash: string | undefined;

  if (options.allergenContext !== undefined) {
    try {
      allergenSignature = buildCanonicalAllergenSignature(
        options.allergenContext,
      );
    } catch (error) {
      return {
        ok: false,
        ignoredSpoofHeaders,
        response: buildMobileErrorResponse(
          422,
          "invalid_allergen_context",
          error instanceof Error
            ? error.message
            : "Malformed allergen metadata; refusing to serve AI results.",
          { fallback: "local_catalog" },
          corsHeaders,
        ),
      };
    }

    if (options.cacheableInput !== undefined) {
      inputHash = await computeCanonicalInputHash(
        options.action,
        options.cacheableInput,
        options.schemaVersion ?? 1,
      );

      if (deps.getAiCache) {
        const cached = await deps.getAiCache(inputHash, allergenSignature);
        if (cached) {
          // Defense-in-depth: refuse any entry whose allergen_signature or input_hash
          // does not strictly match or whose TTL has expired.
          const expiresMs = Date.parse(cached.expires_at);
          const signatureMatches =
            cached.allergen_signature === allergenSignature;
          const hashMatches = cached.input_hash === inputHash;
          const notExpired = !Number.isNaN(expiresMs) && expiresMs > now.getTime();

          if (signatureMatches && hashMatches && notExpired) {
            if (deps.touchAiCacheHit) {
              try {
                await deps.touchAiCacheHit(inputHash, allergenSignature);
              } catch {
                // Non-critical telemetry increment; never block a verified cache hit.
              }
            }
            return {
              ok: true,
              userId,
              entitlement,
              cacheHit: true,
              cachedPayload: cached.response_payload,
              quota: null,
              allergenSignature,
              inputHash,
              ignoredSpoofHeaders,
            };
          }
        }
      }
    }
  }

  // 4. Atomic quota consumption via Postgres RPC `consume_compute_quota`
  const cost = options.cost ?? 1;
  if (!Number.isSafeInteger(cost) || cost <= 0) {
    return {
      ok: false,
      ignoredSpoofHeaders,
      response: buildMobileErrorResponse(
        400,
        "invalid_quota_cost",
        "Quota cost must be a positive integer.",
        undefined,
        corsHeaders,
      ),
    };
  }

  const quota = await deps.consumeComputeQuota(userId, options.action, cost);
  if (!quota.allowed) {
    return {
      ok: false,
      ignoredSpoofHeaders,
      response: buildMobileErrorResponse(
        429,
        "quota_exceeded",
        "Monthly cloud quota reached. Your local Hearthline picks, Fridge Board, and allergen safety remain fully available.",
        {
          action: options.action,
          tier: quota.tier,
          remaining: quota.remaining,
          resets_at: quota.resets_at,
          fallback: "local_catalog",
        },
        corsHeaders,
      ),
    };
  }

  return {
    ok: true,
    userId,
    entitlement,
    cacheHit: false,
    quota,
    allergenSignature,
    inputHash,
    ignoredSpoofHeaders,
  };
}

export async function storeAiCacheEntry(
  deps: Pick<EntitlementGuardDeps, "setAiCache" | "now">,
  params: {
    inputHash: string;
    allergenSignature: string;
    action: "cloud_ai_recipes" | "pantry_photo_scan";
    responsePayload: unknown;
    ttlSeconds?: number;
    schemaVersion?: number;
  },
): Promise<void> {
  if (!deps.setAiCache) return;
  if (!params.inputHash.trim() || !params.allergenSignature.trim()) {
    throw new Error("Cache entry requires non-empty inputHash and allergenSignature");
  }
  const now = (deps.now ?? (() => new Date()))();
  const ttlSeconds = params.ttlSeconds ?? 60 * 60 * 24 * 7; // 7 days default
  const expiresAt = new Date(now.getTime() + ttlSeconds * 1000).toISOString();

  await deps.setAiCache({
    input_hash: params.inputHash,
    allergen_signature: params.allergenSignature,
    action: params.action,
    response_payload: params.responsePayload,
    schema_version: params.schemaVersion ?? 1,
    expires_at: expiresAt,
  });
}
