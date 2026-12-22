import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";

import {
  CLOUD_FEATURE_KEYS,
  SACRED_FREE_FEATURES,
  createMockBillingAdapter,
  createPlayBillingAdapter,
  evaluateFeatureAccess,
  resolveEffectiveEntitlement,
} from "../src/billing/index.ts";
import { createMockAdapter } from "../src/adapters/mockAdapter.ts";
import {
  fridgeBoosts,
  initial,
  kitchen,
  permits,
  rankPicksWithFridge,
  readPlaybox,
  savePlaybox,
  tableProfile,
  weekNeeds,
  type FridgeItem,
} from "../src/domain/hearth.ts";
import {
  createEmptyPreferenceLearning,
  generateDinnerPicksLocal,
} from "../src/domain/recipes.ts";
import {
  STORAGE_KEYS,
  createMemoryStorage,
  recordLocalTelemetry,
  wipeAllLocalData,
} from "../src/storage/localStore.ts";

import {
  SERVER_QUOTA_LIMITS,
  buildCanonicalAllergenSignature,
  computeHmacSha256Hex,
  guardComputeRequest,
  storeAiCacheEntry,
  type CachedAiEntry,
  type ComputeAction,
  type EntitlementGuardDeps,
  type QuotaCheckResult,
  type ServerEntitlementRow,
} from "../../supabase/functions/_shared/entitlementGuard.ts";
import {
  DEFAULT_PACKAGE_NAME,
  handleVerifyPlayPurchase,
} from "../../supabase/functions/verify-play-purchase/index.ts";
import { handleBillingWebhook } from "../../supabase/functions/billing-webhook/index.ts";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, "..", "..");

function createAtomicInMemoryQuotaHarness(
  entitlements: Map<string, ServerEntitlementRow>,
  now: () => Date,
) {
  const ledger = new Map<string, { used: number; limit: number }>();

  const consumeComputeQuota = async (
    userId: string,
    action: ComputeAction,
    cost: number,
  ): Promise<QuotaCheckResult> => {
    const currentNow = now();
    const periodMonth = currentNow.toISOString().slice(0, 7);
    const resetsAt = new Date(
      Date.UTC(
        currentNow.getUTCFullYear(),
        currentNow.getUTCMonth() + 1,
        1,
        0,
        0,
        0,
        0,
      ),
    ).toISOString();

    const row = entitlements.get(userId);
    const nowMs = currentNow.getTime();
    let tier: "free" | "hearthline_plus" = "free";
    if (row && row.tier === "hearthline_plus") {
      const expMs = row.expires_at ? Date.parse(row.expires_at) : null;
      const graceMs = row.grace_ends_at ? Date.parse(row.grace_ends_at) : null;
      if (
        (row.status === "active" || row.status === "trial") &&
        (expMs === null || expMs > nowMs)
      ) {
        tier = "hearthline_plus";
      } else if (
        (row.status === "grace_period" ||
          row.status === "active" ||
          row.status === "trial") &&
        graceMs !== null &&
        graceMs > nowMs
      ) {
        tier = "hearthline_plus";
      }
    }

    const limit = SERVER_QUOTA_LIMITS[tier][action];
    const key = `${userId}:${periodMonth}:${action}`;
    // Single-threaded atomic conditional update mirroring Postgres ON CONFLICT DO UPDATE WHERE
    const existing = ledger.get(key) ?? { used: 0, limit };
    if (existing.used + cost <= limit) {
      const updated = { used: existing.used + cost, limit };
      ledger.set(key, updated);
      return {
        allowed: true,
        remaining: Math.max(0, limit - updated.used),
        resets_at: resetsAt,
        tier,
        used_units: updated.used,
        limit_units: limit,
      };
    }

    return {
      allowed: false,
      remaining: Math.max(0, limit - existing.used),
      resets_at: resetsAt,
      tier,
      used_units: existing.used,
      limit_units: limit,
    };
  };

  return { ledger, consumeComputeQuota };
}

describe("Adversarial 1: Spoofed client tier headers cannot bypass server guard", () => {
  it("ignores forged client tier/entitlement/bypass headers and enforces server-side free/revoked quota", async () => {
    const fixedNow = new Date("2026-12-22T12:00:00.000Z");
    const entitlements = new Map<string, ServerEntitlementRow>([
      [
        "user-free",
        {
          user_id: "user-free",
          tier: "free",
          status: "active",
          store_product_id: null,
          expires_at: null,
          grace_ends_at: null,
          updated_at: fixedNow.toISOString(),
        },
      ],
      [
        "user-revoked",
        {
          user_id: "user-revoked",
          tier: "hearthline_plus",
          status: "revoked",
          store_product_id: "hearthline_plus_monthly",
          expires_at: "2027-01-22T12:00:00.000Z",
          grace_ends_at: null,
          updated_at: fixedNow.toISOString(),
        },
      ],
    ]);

    const { consumeComputeQuota } = createAtomicInMemoryQuotaHarness(
      entitlements,
      () => fixedNow,
    );

    const deps: EntitlementGuardDeps = {
      verifyJwt: async (token) => {
        if (token === "jwt-free") return { userId: "user-free" };
        if (token === "jwt-revoked") return { userId: "user-revoked" };
        return null;
      },
      getUserEntitlement: async (uid) => entitlements.get(uid) ?? null,
      consumeComputeQuota,
      now: () => fixedNow,
    };

    const spoofHeaders = {
      "x-hearthline-tier": "hearthline_plus",
      "x-user-tier": "hearthline_plus",
      "x-tier": "hearthline_plus",
      "x-entitlement": "active",
      "x-quota-bypass": "true",
      "x-user-id": "user-plus-victim",
    };

    // Free user spoofing Plus headers attempting Plus-only family_cloud_sync
    const reqFree = new Request("https://edge.test/functions/v1/sync", {
      method: "POST",
      headers: {
        Authorization: "Bearer jwt-free",
        ...spoofHeaders,
      },
    });
    const resFree = await guardComputeRequest(
      reqFree,
      { action: "family_cloud_sync", cost: 1 },
      deps,
    );
    assert.equal(resFree.ok, false);
    assert.ok(resFree.ignoredSpoofHeaders.includes("x-hearthline-tier"));
    assert.ok(resFree.ignoredSpoofHeaders.includes("x-quota-bypass"));
    assert.equal(resFree.response.status, 429);
    const bodyFree = (await resFree.response.json()) as Record<string, unknown>;
    assert.equal(bodyFree.code, "quota_exceeded");
    assert.equal(bodyFree.tier, "free");
    assert.equal(bodyFree.remaining, 0);
    assert.equal(bodyFree.fallback, "local_catalog");

    // Revoked user spoofing Plus headers also denied Plus-only remote_squad_duel
    const reqRevoked = new Request("https://edge.test/functions/v1/duel", {
      method: "POST",
      headers: {
        Authorization: "Bearer jwt-revoked",
        ...spoofHeaders,
      },
    });
    const resRevoked = await guardComputeRequest(
      reqRevoked,
      { action: "remote_squad_duel", cost: 1 },
      deps,
    );
    assert.equal(resRevoked.ok, false);
    assert.equal(resRevoked.response.status, 429);
    const bodyRevoked = (await resRevoked.response.json()) as Record<
      string,
      unknown
    >;
    assert.equal(bodyRevoked.tier, "free");

    // Unauthenticated request with forged headers must fail with 401
    const reqNoAuth = new Request("https://edge.test/functions/v1/sync", {
      method: "POST",
      headers: spoofHeaders,
    });
    const resNoAuth = await guardComputeRequest(
      reqNoAuth,
      { action: "cloud_ai_recipes", cost: 1 },
      deps,
    );
    assert.equal(resNoAuth.ok, false);
    assert.equal(resNoAuth.response.status, 401);
  });
});

describe("Adversarial 2: Parallel burst against quota guard cannot exceed limit_units", () => {
  it("admits exactly limit_units (5) out of 25 parallel requests and rejects 20 with 429 quota_exceeded", async () => {
    const fixedNow = new Date("2026-12-22T12:00:00.000Z");
    const entitlements = new Map<string, ServerEntitlementRow>([
      [
        "user-burst",
        {
          user_id: "user-burst",
          tier: "free",
          status: "active",
          store_product_id: null,
          expires_at: null,
          grace_ends_at: null,
          updated_at: fixedNow.toISOString(),
        },
      ],
    ]);

    const { ledger, consumeComputeQuota } = createAtomicInMemoryQuotaHarness(
      entitlements,
      () => fixedNow,
    );

    const deps: EntitlementGuardDeps = {
      verifyJwt: async () => ({ userId: "user-burst" }),
      getUserEntitlement: async (uid) => entitlements.get(uid) ?? null,
      consumeComputeQuota,
      now: () => fixedNow,
    };

    const burstSize = 25;
    const outcomes = await Promise.all(
      Array.from({ length: burstSize }, (_, idx) =>
        guardComputeRequest(
          new Request(`https://edge.test/functions/v1/ai?n=${idx}`, {
            method: "POST",
            headers: { Authorization: "Bearer jwt-burst" },
          }),
          { action: "cloud_ai_recipes", cost: 1 },
          deps,
        ),
      ),
    );

    const allowedCount = outcomes.filter((o) => o.ok).length;
    const denied = outcomes.filter((o) => !o.ok);

    assert.equal(allowedCount, SERVER_QUOTA_LIMITS.free.cloud_ai_recipes);
    assert.equal(denied.length, burstSize - SERVER_QUOTA_LIMITS.free.cloud_ai_recipes);
    for (const item of denied) {
      assert.equal(item.ok, false);
      assert.equal(item.response.status, 429);
      const payload = (await item.response.json()) as Record<string, unknown>;
      assert.equal(payload.code, "quota_exceeded");
      assert.equal(payload.remaining, 0);
    }

    const row = ledger.get("user-burst:2026-12:cloud_ai_recipes");
    assert.equal(row?.used, 5);
    assert.equal(row?.limit, 5);
  });

  it("staged SQL migration enforces strict RLS on all 4 tables and single-statement atomic quota upsert", () => {
    const sqlPath = path.join(
      repoRoot,
      "supabase",
      "migrations",
      "20261222000000_hearthline_billing.sql",
    );
    const sql = fs.readFileSync(sqlPath, "utf8");

    for (const table of [
      "public.user_entitlements",
      "public.compute_usage_ledger",
      "public.billing_webhook_events",
      "public.ai_response_cache",
    ]) {
      assert.match(sql, new RegExp(`CREATE TABLE IF NOT EXISTS ${table.replace(".", "\\.")}`));
      assert.match(sql, new RegExp(`ALTER TABLE ${table.replace(".", "\\.")}\\s+ENABLE ROW LEVEL SECURITY`));
      assert.match(sql, new RegExp(`REVOKE ALL ON TABLE ${table.replace(".", "\\.")}\\s+FROM PUBLIC, anon, authenticated`));
    }

    assert.match(sql, /PRIMARY KEY \(input_hash, allergen_signature\)/);
    assert.match(sql, /PRIMARY KEY \(user_id, period_month, action\)/);
    assert.match(sql, /CREATE OR REPLACE FUNCTION public\.consume_compute_quota/);
    assert.match(
      sql,
      /WHERE public\.compute_usage_ledger\.used_units \+ EXCLUDED\.used_units <= EXCLUDED\.limit_units/,
    );
    assert.match(
      sql,
      /REVOKE ALL ON FUNCTION public\.consume_compute_quota\(uuid, text, integer\)\s+FROM PUBLIC, anon, authenticated/,
    );
  });
});

describe("Adversarial 3: ai_response_cache prevents cross-user allergen cache poisoning", () => {
  it("refuses cached entries whose allergen_signature differs, shares $0 hits for canonical matches, and fails closed on malformed allergens", async () => {
    const fixedNow = new Date("2026-12-22T12:00:00.000Z");
    const entitlements = new Map<string, ServerEntitlementRow>();
    const cache = new Map<string, CachedAiEntry>();
    let quotaCalls = 0;

    const { consumeComputeQuota } = createAtomicInMemoryQuotaHarness(
      entitlements,
      () => fixedNow,
    );

    const deps: EntitlementGuardDeps = {
      verifyJwt: async (token) => ({ userId: token }),
      getUserEntitlement: async () => null,
      getAiCache: async (inputHash, allergenSignature) =>
        cache.get(`${inputHash}::${allergenSignature}`) ?? null,
      setAiCache: async (entry) => {
        cache.set(`${entry.input_hash}::${entry.allergen_signature}`, entry);
      },
      consumeComputeQuota: async (uid, action, cost) => {
        quotaCalls += 1;
        return consumeComputeQuota(uid, action, cost);
      },
      now: () => fixedNow,
    };

    const sharedPantryQuery = {
      pantry: ["noodles", "peanut butter", "carrot", "rice"],
      cook_time_minutes: 20,
    };

    // User A (no allergies) misses cache, consumes 1 quota unit, populates cache with peanut noodles
    const userARes = await guardComputeRequest(
      new Request("https://edge.test/ai", {
        method: "POST",
        headers: { Authorization: "Bearer user-A" },
      }),
      {
        action: "cloud_ai_recipes",
        allergenContext: { diet: "none", allergies: [] },
        cacheableInput: sharedPantryQuery,
      },
      deps,
    );
    assert.equal(userARes.ok, true);
    assert.equal(userARes.cacheHit, false);
    assert.equal(quotaCalls, 1);

    await storeAiCacheEntry(deps, {
      inputHash: userARes.inputHash!,
      allergenSignature: userARes.allergenSignature!,
      action: "cloud_ai_recipes",
      responsePayload: { picks: [{ id: "peanut-noodles", allergen_flags: ["peanuts"] }] },
    });

    // User B (peanut allergy!) sends IDENTICAL pantry query -> MUST MISS cache (zero allergen poisoning)
    const userBRes = await guardComputeRequest(
      new Request("https://edge.test/ai", {
        method: "POST",
        headers: { Authorization: "Bearer user-B" },
      }),
      {
        action: "cloud_ai_recipes",
        allergenContext: { diet: "none", allergies: ["peanuts"] },
        cacheableInput: sharedPantryQuery,
      },
      deps,
    );
    assert.equal(userBRes.ok, true);
    assert.equal(userBRes.cacheHit, false);
    assert.equal(userBRes.inputHash, userARes.inputHash);
    assert.notEqual(userBRes.allergenSignature, userARes.allergenSignature);
    assert.equal(quotaCalls, 2);

    // Defense-in-depth: even if DB returns a mismatched allergen_signature row, guard refuses it!
    const poisonedDeps: EntitlementGuardDeps = {
      ...deps,
      getAiCache: async () =>
        cache.get(`${userARes.inputHash}::${userARes.allergenSignature}`) ?? null,
    };
    const userBPoisonAttempt = await guardComputeRequest(
      new Request("https://edge.test/ai", {
        method: "POST",
        headers: { Authorization: "Bearer user-B" },
      }),
      {
        action: "cloud_ai_recipes",
        allergenContext: { diet: "none", allergies: ["peanuts"] },
        cacheableInput: sharedPantryQuery,
      },
      poisonedDeps,
    );
    assert.equal(userBPoisonAttempt.ok, true);
    assert.equal(userBPoisonAttempt.cacheHit, false);

    // User C & User D share canonical allergen signatures despite order/casing/alias differences
    // ("Milk ", "PEANUT") === ("dairy", "peanuts") -> $0 cache hit without consuming quota!
    const sig1 = buildCanonicalAllergenSignature({
      diet: "Vegan ",
      allergies: ["Milk ", "PEANUT"],
    });
    const sig2 = buildCanonicalAllergenSignature({
      diet: "vegan",
      allergies: ["peanuts", "dairy"],
    });
    assert.equal(sig1, sig2);

    await storeAiCacheEntry(deps, {
      inputHash: userARes.inputHash!,
      allergenSignature: sig1,
      action: "cloud_ai_recipes",
      responsePayload: { picks: [{ id: "rice", allergen_flags: [] }] },
    });

    const beforeHitQuotaCalls = quotaCalls;
    const userDHit = await guardComputeRequest(
      new Request("https://edge.test/ai", {
        method: "POST",
        headers: { Authorization: "Bearer user-D" },
      }),
      {
        action: "cloud_ai_recipes",
        allergenContext: { diet: "vegan", allergies: ["peanuts", "dairy"] },
        cacheableInput: sharedPantryQuery,
      },
      deps,
    );
    assert.equal(userDHit.ok, true);
    assert.equal(userDHit.cacheHit, true);
    assert.equal(quotaCalls, beforeHitQuotaCalls, "Cache hit must consume 0 quota units");

    // Malformed allergen profile fails closed with 422 before touching cache or quota
    const malformedRes = await guardComputeRequest(
      new Request("https://edge.test/ai", {
        method: "POST",
        headers: { Authorization: "Bearer user-bad" },
      }),
      {
        action: "cloud_ai_recipes",
        allergenContext: { diet: "none", allergies: null },
        cacheableInput: sharedPantryQuery,
      },
      deps,
    );
    assert.equal(malformedRes.ok, false);
    assert.equal(malformedRes.response.status, 422);
    assert.equal(quotaCalls, beforeHitQuotaCalls);
  });
});

describe("Adversarial 4: Play purchase verification & webhook replay / out-of-order protection", () => {
  it("validates purchase contract, enforces acknowledgement, blocks cross-account token replay, and deduplicates webhooks", async () => {
    const fixedNow = new Date("2026-12-22T12:00:00.000Z");
    const byUser = new Map<string, ServerEntitlementRow>();
    const byTokenHash = new Map<string, ServerEntitlementRow>();
    const webhookEvents = new Set<string>();
    let acknowledgeCalls = 0;

    const verifyDeps = {
      expectedPackageName: DEFAULT_PACKAGE_NAME,
      verifyJwt: async (jwt: string) =>
        jwt === "jwt-u1"
          ? { userId: "u1" }
          : jwt === "jwt-u2"
            ? { userId: "u2" }
            : null,
      findEntitlementByTokenHash: async (hash: string) =>
        byTokenHash.get(hash) ?? null,
      upsertEntitlement: async (row: ServerEntitlementRow) => {
        byUser.set(row.user_id, row);
        if (row.purchase_token_hash) {
          byTokenHash.set(row.purchase_token_hash, row);
        }
        return row;
      },
      recordVerificationEvent: async (ev: { event_id: string }) => {
        if (webhookEvents.has(ev.event_id)) return { inserted: false };
        webhookEvents.add(ev.event_id);
        return { inserted: true };
      },
      verifyWithStore: async () => ({
        subscriptionState: "SUBSCRIPTION_STATE_ACTIVE" as const,
        acknowledgementState: "ACKNOWLEDGEMENT_STATE_PENDING" as const,
        expiresAt: "2027-01-22T12:00:00.000Z",
        orderId: "GPA.1234-5678",
      }),
      acknowledgeWithStore: async () => {
        acknowledgeCalls += 1;
        return { acknowledged: true };
      },
      now: () => fixedNow,
    };

    // Wrong packageName rejected
    const badPkg = await handleVerifyPlayPurchase(
      new Request("https://edge.test/verify", {
        method: "POST",
        headers: { Authorization: "Bearer jwt-u1" },
        body: JSON.stringify({
          packageName: "com.evil.clone",
          productId: "hearthline_plus_monthly",
          purchaseToken: "tok_valid_1234567890abcdef",
        }),
      }),
      verifyDeps,
    );
    assert.equal(badPkg.status, 400);

    // Valid purchase acknowledges with Google Play and activates u1
    const okRes = await handleVerifyPlayPurchase(
      new Request("https://edge.test/verify", {
        method: "POST",
        headers: { Authorization: "Bearer jwt-u1" },
        body: JSON.stringify({
          packageName: DEFAULT_PACKAGE_NAME,
          productId: "hearthline_plus_monthly",
          purchaseToken: "tok_valid_1234567890abcdef",
        }),
      }),
      verifyDeps,
    );
    assert.equal(okRes.status, 200);
    assert.equal(acknowledgeCalls, 1);

    // Cross-account hijack attempt by u2 with u1's token -> 409 token_already_claimed
    const hijackRes = await handleVerifyPlayPurchase(
      new Request("https://edge.test/verify", {
        method: "POST",
        headers: { Authorization: "Bearer jwt-u2" },
        body: JSON.stringify({
          packageName: DEFAULT_PACKAGE_NAME,
          productId: "hearthline_plus_monthly",
          purchaseToken: "tok_valid_1234567890abcdef",
        }),
      }),
      verifyDeps,
    );
    assert.equal(hijackRes.status, 409);

    // Webhook HMAC verification + idempotent deduplication + out-of-order anti-downgrade
    const secret = "test-webhook-hmac-secret-32-bytes";
    const webhookDeps = {
      hmacSecret: secret,
      insertWebhookEvent: async (row: { event_id: string }) => {
        if (webhookEvents.has(row.event_id)) return { inserted: false };
        webhookEvents.add(row.event_id);
        return { inserted: true };
      },
      getUserEntitlement: async (uid: string) => byUser.get(uid) ?? null,
      upsertEntitlement: async (row: ServerEntitlementRow) => {
        byUser.set(row.user_id, row);
        return row;
      },
      now: () => fixedNow,
    };

    const renewBody = JSON.stringify({
      event_id: "rtdn-renew-001",
      provider: "google_play",
      event_type: "SUBSCRIPTION_RENEWED",
      user_id: "u1",
      store_product_id: "hearthline_plus_monthly",
      event_timestamp: "2026-12-22T12:10:00.000Z",
      expires_at: "2027-02-22T12:10:00.000Z",
    });

    // Forged signature rejected with 401
    const badSigRes = await handleBillingWebhook(
      new Request("https://edge.test/webhook", {
        method: "POST",
        headers: { "x-hearthline-signature": "deadbeef" },
        body: renewBody,
      }),
      webhookDeps,
    );
    assert.equal(badSigRes.status, 401);

    // Validly signed renewal applied
    const renewSig = await computeHmacSha256Hex(secret, renewBody);
    const appliedRes = await handleBillingWebhook(
      new Request("https://edge.test/webhook", {
        method: "POST",
        headers: { "x-hearthline-signature": renewSig },
        body: renewBody,
      }),
      webhookDeps,
    );
    assert.equal(appliedRes.status, 200);
    assert.equal(((await appliedRes.json()) as { status: string }).status, "applied");

    // Exact replay of same event_id -> duplicate_ignored
    const replayRes = await handleBillingWebhook(
      new Request("https://edge.test/webhook", {
        method: "POST",
        headers: { "x-hearthline-signature": renewSig },
        body: renewBody,
      }),
      webhookDeps,
    );
    assert.equal(replayRes.status, 200);
    assert.equal(
      ((await replayRes.json()) as { status: string }).status,
      "duplicate_ignored",
    );

    // Out-of-order OLDER expired event CANNOT downgrade newer active renewal
    const staleExpireBody = JSON.stringify({
      event_id: "rtdn-stale-expire-000",
      provider: "google_play",
      event_type: "SUBSCRIPTION_EXPIRED",
      user_id: "u1",
      event_timestamp: "2026-12-22T12:05:00.000Z",
    });
    const staleSig = await computeHmacSha256Hex(secret, staleExpireBody);
    const staleRes = await handleBillingWebhook(
      new Request("https://edge.test/webhook", {
        method: "POST",
        headers: { "x-hearthline-signature": staleSig },
        body: staleExpireBody,
      }),
      webhookDeps,
    );
    assert.equal(staleRes.status, 200);
    assert.equal(
      ((await staleRes.json()) as { status: string }).status,
      "stale_event_ignored",
    );
    assert.equal(byUser.get("u1")?.status, "active");
    assert.equal(byUser.get("u1")?.tier, "hearthline_plus");
  });
});

describe("Adversarial 5: Full billing lifecycle & quota=0 preserve all user data and sacred free invariants", () => {
  it("transitions free -> trial -> active -> grace_period -> expired -> refunded -> revoked with zero data loss and intact allergen safety", async () => {
    const storage = createMemoryStorage();
    let clockMs = Date.parse("2026-12-22T12:00:00.000Z");

    const dataAdapter = createMockAdapter({
      storage,
      seedDemoData: true,
      persist: true,
    });
    const billing = createMockBillingAdapter({
      storage,
      persist: true,
      now: () => clockMs,
    });

    // Populate user data: soy allergen, extra pantry item, expiring Fridge Board item
    await dataAdapter.saveTaste({
      cuisines: ["mexican", "mediterranean"],
      diet: "none",
      allergies: ["soy"],
      cook_time_minutes: 30,
    });
    await dataAdapter.add([{ ingredient: "apple", quantity: 2 }]);
    const expiring: FridgeItem[] = [
      {
        id: "f-apple",
        name: "apple",
        expiry: "today",
        addedAt: new Date(clockMs).toISOString(),
      },
    ];
    savePlaybox({ ...initial, fridgeItems: expiring }, storage);

    const assertSacredInvariantsIntact = async (
      label: string,
      isOnline: boolean,
    ) => {
      const ent = await billing.getEntitlement();

      // 1. All 4 sacred free feature gates ALWAYS allowed
      for (const sacred of SACRED_FREE_FEATURES) {
        const decision = evaluateFeatureAccess(ent, sacred, {
          isOnline,
          nowMs: clockMs,
        });
        assert.equal(
          decision.allowed,
          true,
          `Sacred invariant "${sacred}" must be allowed in state "${label}"`,
        );
        assert.equal(decision.isSacredFree, true);
      }

      // 2. User pantry, Fridge Board, and allergen profile completely preserved
      const pantry = await dataAdapter.pantry();
      const [profile] = await dataAdapter.taste();
      const playbox = readPlaybox(storage);
      assert.ok(pantry.length >= 10, `Pantry lost in state "${label}"`);
      assert.deepEqual(profile.allergies, ["soy"]);
      assert.equal(playbox.fridgeItems.length, 1);

      // 3. 1-tap 5 PM pick + Fridge Board nudge + fail-closed soy exclusion work identically
      const picksRes = generateDinnerPicksLocal(
        pantry,
        profile,
        { cook_time_minutes: 30 },
        { ...createEmptyPreferenceLearning(), expiringBoosts: fridgeBoosts(playbox.fridgeItems) },
      );
      assert.equal(picksRes.status, "ok");
      const ranked = rankPicksWithFridge(picksRes, playbox.fridgeItems, profile);
      assert.equal(ranked.status, "ok");
      assert.equal(ranked.picks.length, 3);
      assert.ok(ranked.picks.every((p) => p.id !== "tofu" && permits(p, profile)));

      // 4. Pass-the-phone Squad Duel & Fridge Board weekNeeds work identically
      const squad = initial.cards.slice(0, 2);
      const table = tableProfile(profile, squad);
      assert.ok(table !== null);
      const { deck } = kitchen(pantry, profile, createEmptyPreferenceLearning(), 30, {}, squad);
      assert.ok(deck.length >= 3);
      assert.ok(deck.every((p) => p.id !== "tofu"));
      assert.ok(Array.isArray(weekNeeds({ Mon: ranked.picks[0] }, pantry, profile, {})));

      // 5. Fail-closed unknown allergen still returns insufficient_matches
      const failClosed = generateDinnerPicksLocal(
        pantry,
        { ...profile, allergies: ["unknown_mystery_allergen"] },
        { cook_time_minutes: 30 },
      );
      assert.equal(failClosed.status, "insufficient_matches");
    };

    // Free state
    await assertSacredInvariantsIntact("free", true);

    // Exhaust free cloud_ai_recipes & pantry_photo_scan to quota=0
    for (let i = 0; i < 5; i += 1) {
      const r = await billing.consumeQuota("cloud_ai_recipes", 1);
      assert.equal(r.allowed, true);
    }
    const overAi = await billing.consumeQuota("cloud_ai_recipes", 1);
    assert.equal(overAi.allowed, false);
    assert.equal(overAi.remaining, 0);

    const entQuotaZero = await billing.getEntitlement();
    const aiDecisionZero = evaluateFeatureAccess(entQuotaZero, "cloud_ai_recipes", {
      nowMs: clockMs,
    });
    assert.equal(aiDecisionZero.allowed, false);
    assert.equal(aiDecisionZero.reason, "quota_exhausted");
    assert.equal(aiDecisionZero.fallbackMode, "local_catalog");
    await assertSacredInvariantsIntact("free_quota_zero", true);
    await assertSacredInvariantsIntact("free_quota_zero_offline", false);

    // Trial -> Active -> Grace Period -> Expired -> Refunded -> Revoked
    const trialRes = await billing.startTrial("hearthline_plus_annual");
    assert.equal(trialRes.entitlement.status, "trial");
    assert.equal(trialRes.entitlement.tier, "hearthline_plus");
    await assertSacredInvariantsIntact("trial", true);

    const activeRes = await billing.purchase("hearthline_plus_monthly");
    assert.equal(activeRes.entitlement.status, "active");
    await assertSacredInvariantsIntact("active", true);

    const graceEnt = await billing.applyLifecycleEvent!({
      type: "enter_grace_period",
      graceDays: 3,
    });
    assert.equal(graceEnt.status, "grace_period");
    assert.equal(graceEnt.tier, "hearthline_plus");
    await assertSacredInvariantsIntact("grace_period", true);

    // Advance clock past grace period -> resolves cleanly to expired/free
    clockMs += 4 * 24 * 60 * 60 * 1000;
    const postGrace = resolveEffectiveEntitlement(graceEnt, clockMs);
    assert.equal(postGrace.status, "expired");
    assert.equal(postGrace.tier, "free");
    await assertSacredInvariantsIntact("expired", true);

    const refundedEnt = await billing.applyLifecycleEvent!({ type: "refund" });
    assert.equal(refundedEnt.status, "refunded");
    assert.equal(refundedEnt.tier, "free");
    await assertSacredInvariantsIntact("refunded", true);

    const revokedEnt = await billing.applyLifecycleEvent!({ type: "revoke" });
    assert.equal(revokedEnt.status, "revoked");
    assert.equal(revokedEnt.tier, "free");
    await assertSacredInvariantsIntact("revoked", true);
    await assertSacredInvariantsIntact("revoked_offline", false);

    // Every cloud feature degrades cleanly to local_catalog when offline
    for (const cloudFeature of CLOUD_FEATURE_KEYS) {
      const dec = evaluateFeatureAccess(revokedEnt, cloudFeature, {
        isOnline: false,
        nowMs: clockMs,
      });
      assert.equal(dec.allowed, false);
      assert.equal(dec.fallbackMode, "local_catalog");
      assert.ok(dec.userMessage && dec.userMessage.length > 0);
    }
  });
});

describe("Adversarial 6: Delete All My Data wipes billing & quota cache cleanly", () => {
  it("removes wfd_mvp_v1:billing_state and resets cached entitlement/quota while preserving unrelated keys", async () => {
    const storage = createMemoryStorage();
    storage.setItem("unrelated_key", "preserve-me");

    const dataAdapter = createMockAdapter({
      storage,
      seedDemoData: true,
      persist: true,
    });
    const billing = createMockBillingAdapter({ storage, persist: true });

    await billing.startTrial("hearthline_plus_annual");
    await billing.consumeQuota("cloud_ai_recipes", 4);
    await billing.consumeQuota("pantry_photo_scan", 2);
    recordLocalTelemetry("scan_started", storage);

    assert.ok(storage.getItem(STORAGE_KEYS.billingState) !== null);
    const beforeDelete = await billing.getEntitlement();
    assert.equal(beforeDelete.tier, "hearthline_plus");
    assert.equal(beforeDelete.quotas.cloud_ai_recipes.used, 4);

    // Execute full Delete All My Data flow
    await dataAdapter.deleteAccount();
    billing.clearLocalState();
    wipeAllLocalData(storage);

    assert.equal(storage.getItem(STORAGE_KEYS.billingState), null);
    assert.equal(storage.getItem("unrelated_key"), "preserve-me");

    const afterDelete = await billing.getEntitlement();
    assert.equal(afterDelete.tier, "free");
    assert.equal(afterDelete.status, "free");
    assert.equal(afterDelete.quotas.cloud_ai_recipes.used, 0);
    assert.equal(afterDelete.quotas.pantry_photo_scan.used, 0);

    // Verify PlayBillingAdapter seam fails closed cleanly when no native bridge is installed
    const playStub = createPlayBillingAdapter({
      supabaseUrl: "https://staging.example.supabase.co",
      publishableKey: "sb_publishable_test",
      accessToken: async () => "jwt-test",
    });
    const purchaseAttempt = await playStub.purchase("hearthline_plus_monthly");
    assert.equal(purchaseAttempt.ok, false);
    assert.equal(purchaseAttempt.status, "unavailable");
    assert.equal(purchaseAttempt.entitlement.tier, "free");
  });
});

describe("Adversarial 7: Unit-Economics Margin Gate", () => {
  it("passes with healthy worst-case uncached gross margin on defaults and exits 1 on money-losing caps", () => {
    const scriptPath = path.join(repoRoot, "scripts", "check-unit-economics.mjs");

    const passRun = spawnSync(process.execPath, [scriptPath], {
      cwd: repoRoot,
      encoding: "utf8",
    });
    assert.equal(passRun.status, 0, passRun.stderr || passRun.stdout);
    assert.match(passRun.stdout, /\[PASS\] Unit-economics gate passed/);

    // Inflate monthly uncached caps until worst-case uncached cost exceeds net revenue -> MUST FAIL (exit 1)
    const failRun = spawnSync(process.execPath, [scriptPath], {
      cwd: repoRoot,
      encoding: "utf8",
      env: {
        ...process.env,
        UE_PLUS_AI_CAP: "2000",
        UE_PLUS_SCAN_CAP: "500",
      },
    });
    assert.equal(failRun.status, 1, "Expected unit-economics gate to exit 1 on negative margin caps");
    assert.match(failRun.stderr, /\[FAIL\] Unit-economics margin gate FAILED/);
  });
});
